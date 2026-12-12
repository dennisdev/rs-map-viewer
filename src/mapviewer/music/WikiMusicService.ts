import { MusicTrack } from "./MusicTrackIndex";

/** The OSRS wiki serves the in-game recording of every track, with CORS enabled. */
const WIKI_AUDIO_BASE = "https://oldschool.runescape.wiki/images/";

/** Overlap between the outgoing and incoming track when switching tracks. */
const CROSSFADE_SECONDS = 0.8;
/** Short fade for pause/resume/seek, just enough to avoid clicks. */
const CLICK_FADE_SECONDS = 0.05;

/**
 * Compressed .ogg files kept in memory (a few MB each). Tracks are decoded
 * when played: decoded audio is ~90 MB for a 4 minute track, so only the
 * current one is kept decoded.
 */
const MAX_CACHED_FILES = 16;

const PROGRESS_INTERVAL_MS = 250;

export interface MusicPlaybackState {
    /** The current track, kept after stop/end so it can be replayed. */
    track: MusicTrack | undefined;
    /** A track being downloaded/decoded; the current track plays meanwhile. */
    loadingTrack: MusicTrack | undefined;
    playing: boolean;
    paused: boolean;
    elapsedSeconds: number;
    durationSeconds: number;
    error: string | undefined;
    /** Audio is waiting for a click or key press: browsers block autoplay until then. */
    blocked: boolean;
}

interface Voice {
    source: AudioBufferSourceNode;
    gain: GainNode;
}

/**
 * Streams world music from the OSRS wiki and plays it with the Web Audio API,
 * crossfading between tracks.
 */
export class WikiMusicService {
    private context?: AudioContext;
    private masterGain?: GainNode;
    private waitingForGesture = false;

    /** Compressed audio by URL, from least to most recently used. */
    private files = new Map<string, Promise<ArrayBuffer>>();

    private track?: MusicTrack;
    private buffer?: AudioBuffer;
    private loadingTrack?: MusicTrack;
    private error?: string;

    private voice?: Voice;
    /** Context time at which the current voice started. */
    private startedAt = 0;
    /** Track position (seconds) at `startedAt`, or where playback was paused. */
    private offset = 0;
    private paused = false;
    private progressTimer?: number;
    /** Bumped by every play/stop so superseded loads are dropped. */
    private requestId = 0;

    constructor(
        private volume: number,
        private readonly onChange: () => void,
        private readonly onTrackEnded: (track: MusicTrack) => void,
    ) {}

    getState(): MusicPlaybackState {
        return {
            track: this.track,
            loadingTrack: this.loadingTrack,
            playing: this.voice !== undefined,
            paused: this.paused,
            elapsedSeconds: this.position(),
            durationSeconds: this.buffer?.duration ?? 0,
            error: this.error,
            blocked: this.context?.state === "suspended" && this.voice !== undefined,
        };
    }

    setVolume(volume: number): void {
        this.volume = volume;
        if (this.masterGain) {
            this.masterGain.gain.value = volume;
        }
    }

    /** Downloads a track ahead of time so that playing it later starts quickly. */
    prefetch(track: MusicTrack): void {
        this.fetchFile(track).catch(() => {});
    }

    async play(track: MusicTrack): Promise<void> {
        const requestId = ++this.requestId;
        if (track === this.track && this.buffer) {
            this.loadingTrack = undefined;
            this.startVoice(this.buffer, 0, CROSSFADE_SECONDS);
            return;
        }

        this.loadingTrack = track;
        this.error = undefined;
        this.onChange();
        try {
            const file = await this.fetchFile(track);
            // decodeAudioData detaches its input; keep the cached copy intact.
            const buffer = await this.getContext().decodeAudioData(file.slice(0));
            if (requestId !== this.requestId) {
                return;
            }
            this.track = track;
            this.buffer = buffer;
            this.startVoice(buffer, 0, CROSSFADE_SECONDS);
        } catch (e) {
            if (requestId === this.requestId) {
                console.warn(`Failed to load music track ${track.name}`, e);
                this.error = `Couldn't load ${track.name}`;
            }
        } finally {
            if (requestId === this.requestId) {
                this.loadingTrack = undefined;
                this.onChange();
            }
        }
    }

    pause(): void {
        if (!this.voice) {
            return;
        }
        this.offset = this.position();
        this.paused = true;
        this.releaseVoice(CLICK_FADE_SECONDS);
        this.onChange();
    }

    resume(): void {
        if (this.paused && this.buffer) {
            this.startVoice(this.buffer, this.offset, CLICK_FADE_SECONDS);
        }
    }

    seek(seconds: number): void {
        if (!this.buffer) {
            return;
        }
        const target = Math.max(0, Math.min(this.buffer.duration, seconds));
        if (this.voice) {
            this.startVoice(this.buffer, target, CLICK_FADE_SECONDS);
        } else {
            this.offset = target;
            this.onChange();
        }
    }

    stop(): void {
        this.requestId++;
        this.loadingTrack = undefined;
        this.releaseVoice(CLICK_FADE_SECONDS);
        this.paused = false;
        this.offset = 0;
        this.onChange();
    }

    dispose(): void {
        this.stop();
        // Closing the context also stops the voices that are still fading out.
        void this.context?.close();
        this.context = undefined;
        this.files.clear();
    }

    private getContext(): AudioContext {
        if (!this.context) {
            this.context = new AudioContext();
            this.masterGain = this.context.createGain();
            this.masterGain.gain.value = this.volume;
            this.masterGain.connect(this.context.destination);
            this.context.onstatechange = this.onChange;
        }
        if (this.context.state === "suspended") {
            // Browsers keep the context suspended until a user gesture; audio
            // scheduled meanwhile starts once it resumes.
            void this.context.resume();
            this.resumeOnGesture();
        }
        return this.context;
    }

    private resumeOnGesture(): void {
        if (this.waitingForGesture) {
            return;
        }
        this.waitingForGesture = true;
        const resume = () => {
            this.waitingForGesture = false;
            window.removeEventListener("pointerdown", resume, true);
            window.removeEventListener("keydown", resume, true);
            void this.context?.resume();
        };
        window.addEventListener("pointerdown", resume, true);
        window.addEventListener("keydown", resume, true);
    }

    private position(): number {
        if (!this.voice || !this.context || !this.buffer) {
            return this.offset;
        }
        const elapsed = this.offset + this.context.currentTime - this.startedAt;
        return Math.min(this.buffer.duration, elapsed);
    }

    /** Starts `buffer` at `offset`, fading out whatever was playing. */
    private startVoice(buffer: AudioBuffer, offset: number, fadeSeconds: number): void {
        const context = this.getContext();
        this.releaseVoice(fadeSeconds);

        const now = context.currentTime;
        const gain = context.createGain();
        gain.gain.setValueAtTime(0, now);
        gain.gain.linearRampToValueAtTime(1, now + fadeSeconds);
        const source = context.createBufferSource();
        source.buffer = buffer;
        source.connect(gain).connect(this.masterGain!);

        const voice: Voice = { source, gain };
        source.onended = () => {
            // Played to the end (replaced or stopped voices get another handler).
            this.voice = undefined;
            this.offset = 0;
            this.stopProgressTimer();
            disconnect(voice);
            this.onChange();
            if (this.track) {
                this.onTrackEnded(this.track);
            }
        };
        source.start(0, offset);

        this.voice = voice;
        this.startedAt = now;
        this.offset = offset;
        this.paused = false;
        this.startProgressTimer();
        this.onChange();
    }

    /** Fades out and stops the current voice, if any. */
    private releaseVoice(fadeSeconds: number): void {
        const voice = this.voice;
        this.voice = undefined;
        this.stopProgressTimer();
        if (!voice || !this.context) {
            return;
        }
        const now = this.context.currentTime;
        const gain = voice.gain.gain;
        // Hold the current (possibly mid-ramp) level, then ramp to silence.
        const level = gain.value;
        gain.cancelScheduledValues(now);
        gain.setValueAtTime(level, now);
        gain.linearRampToValueAtTime(0, now + fadeSeconds);
        voice.source.onended = () => disconnect(voice);
        voice.source.stop(now + fadeSeconds);
    }

    private startProgressTimer(): void {
        this.stopProgressTimer();
        this.progressTimer = window.setInterval(this.onChange, PROGRESS_INTERVAL_MS);
    }

    private stopProgressTimer(): void {
        window.clearInterval(this.progressTimer);
        this.progressTimer = undefined;
    }

    private fetchFile(track: MusicTrack): Promise<ArrayBuffer> {
        const url = WIKI_AUDIO_BASE + encodeURIComponent(track.file);
        let file = this.files.get(url);
        if (file) {
            // Mark as most recently used.
            this.files.delete(url);
        } else {
            file = fetch(url).then((response) => {
                if (!response.ok) {
                    throw new Error(`${response.status} ${response.statusText}`);
                }
                return response.arrayBuffer();
            });
            file.catch(() => this.files.delete(url));
        }
        this.files.set(url, file);
        for (const oldest of this.files.keys()) {
            if (this.files.size <= MAX_CACHED_FILES) {
                break;
            }
            this.files.delete(oldest);
        }
        return file;
    }
}

function disconnect(voice: Voice): void {
    voice.source.disconnect();
    voice.gain.disconnect();
}
