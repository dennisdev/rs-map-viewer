import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import { LOCATIONS_FILE, LocationData, fetchWorldData } from "../data/WorldData";
import { MusicMode, MusicSettings, loadMusicSettings, saveMusicSettings } from "./MusicSettings";
import { MusicTrack, MusicTrackIndex } from "./MusicTrackIndex";
import { MusicPlaybackState, WikiMusicService } from "./WikiMusicService";

/** How often the camera position is checked against the music areas. */
const POSITION_CHECK_MS = 250;
/** Tracks of the nearest areas to download ahead, so crossing into them is instant. */
const PREFETCH_COUNT = 4;
/** How far (tiles) the nearest named location can be to name the current area. */
const AREA_NAME_DISTANCE = 64;

const IDLE_STATE: MusicPlaybackState = {
    track: undefined,
    loadingTrack: undefined,
    playing: false,
    paused: false,
    elapsedSeconds: 0,
    durationSeconds: 0,
    error: undefined,
    blocked: false,
};

export interface MusicArea {
    /** The nearest named location, if any is close. */
    name: string | undefined;
    /** Tracks that play here; empty where there is no music. */
    tracks: MusicTrack[];
}

export interface WorldMusic {
    state: MusicPlaybackState;
    settings: MusicSettings;
    tracks: MusicTrack[];
    area: MusicArea;
    playPause(): void;
    stop(): void;
    seek(seconds: number): void;
    setVolume(volume: number): void;
    toggleMute(): void;
    setMode(mode: MusicMode): void;
    /** Plays a track picked by the user, switching to manual mode. */
    playTrack(track: MusicTrack): void;
}

/**
 * World music: in auto mode, plays the music of the area at `getPosition()`
 * (a world tile), picking at random when areas overlap and moving on to
 * another track of the area when one ends.
 */
export function useWorldMusic(getPosition: () => { x: number; y: number }): WorldMusic {
    const [settings, setSettings] = useState(loadMusicSettings);
    const [index, setIndex] = useState<MusicTrackIndex>();
    const [state, setState] = useState(IDLE_STATE);
    const [area, setArea] = useState<MusicArea>({ name: undefined, tracks: [] });
    const [locations, setLocations] = useState<LocationData[]>([]);

    const serviceRef = useRef<WikiMusicService | undefined>(undefined);
    const settingsRef = useRef(settings);
    settingsRef.current = settings;
    /** Tracks of the area the camera is in. */
    const areaTracksRef = useRef<MusicTrack[]>([]);

    useEffect(() => {
        const service = new WikiMusicService(
            effectiveVolume(settingsRef.current),
            () => setState(service.getState()),
            (ended) => {
                const areaTracks = areaTracksRef.current;
                if (settingsRef.current.mode === "auto" && areaTracks.length > 0) {
                    void service.play(pickRandomTrack(areaTracks, ended));
                }
            },
        );
        serviceRef.current = service;
        MusicTrackIndex.load()
            .then(setIndex)
            .catch((e) => console.warn("Failed to load music tracks", e));
        fetchWorldData<LocationData>(LOCATIONS_FILE)
            .then(setLocations)
            .catch((e) => console.warn("Failed to load locations", e));
        return () => {
            service.dispose();
            serviceRef.current = undefined;
        };
    }, []);

    useEffect(() => {
        serviceRef.current?.setVolume(effectiveVolume(settings));
        saveMusicSettings(settings);
    }, [settings]);

    useEffect(() => {
        const service = serviceRef.current;
        if (!index || !service) {
            return;
        }
        const auto = settings.mode === "auto";
        let areaKey: string | undefined;
        const prefetched = new Set<MusicTrack>();

        const update = () => {
            const { x, y } = getPosition();
            const areaTracks = index.findTracksAt(x, y);
            const name = findNearestLocation(locations, x, y)?.name;
            const key = `${name}|${areaTracks.map((t) => t.name).join("|")}`;
            if (key !== areaKey) {
                areaKey = key;
                areaTracksRef.current = areaTracks;
                setArea({ name, tracks: areaTracks });
                // Keep the current track when it also plays in the new area.
                const { track, loadingTrack } = service.getState();
                const current = loadingTrack ?? track;
                if (auto && areaTracks.length > 0 && !(current && areaTracks.includes(current))) {
                    void service.play(pickRandomTrack(areaTracks));
                }
            }
            if (auto) {
                for (const track of index.findNearestTracks(x, y, PREFETCH_COUNT)) {
                    if (!prefetched.has(track)) {
                        prefetched.add(track);
                        service.prefetch(track);
                    }
                }
            }
        };

        update();
        const timer = window.setInterval(update, POSITION_CHECK_MS);
        return () => window.clearInterval(timer);
    }, [index, locations, settings.mode, getPosition]);

    const updateSettings = useCallback((patch: Partial<MusicSettings>) => {
        setSettings((prev) => ({ ...prev, ...patch }));
    }, []);

    return useMemo<WorldMusic>(
        () => ({
            state,
            settings,
            tracks: index?.tracks ?? [],
            area,
            playPause: () => {
                const service = serviceRef.current;
                if (!service) {
                    return;
                }
                if (state.paused) {
                    service.resume();
                } else if (state.playing) {
                    service.pause();
                } else if (state.track) {
                    void service.play(state.track);
                }
            },
            stop: () => serviceRef.current?.stop(),
            seek: (seconds) => serviceRef.current?.seek(seconds),
            setVolume: (volume) => updateSettings({ volume, muted: false }),
            toggleMute: () => updateSettings({ muted: !settings.muted }),
            setMode: (mode) => updateSettings({ mode }),
            playTrack: (track) => {
                updateSettings({ mode: "manual" });
                void serviceRef.current?.play(track);
            },
        }),
        [state, settings, index, area, updateSettings],
    );
}

function findNearestLocation(
    locations: LocationData[],
    x: number,
    y: number,
): LocationData | undefined {
    let nearest: LocationData | undefined;
    let nearestDistSq = AREA_NAME_DISTANCE * AREA_NAME_DISTANCE;
    for (const location of locations) {
        const distSq = (location.x - x) ** 2 + (location.y - y) ** 2;
        if (distSq < nearestDistSq) {
            nearest = location;
            nearestDistSq = distSq;
        }
    }
    return nearest;
}

function effectiveVolume(settings: MusicSettings): number {
    return settings.muted ? 0 : settings.volume;
}

/**
 * Picks a random track, avoiding `previous` when there is a choice so that
 * overlapping area tracks alternate instead of repeating.
 */
export function pickRandomTrack(tracks: MusicTrack[], previous?: MusicTrack): MusicTrack {
    const pool = tracks.length > 1 ? tracks.filter((t) => t !== previous) : tracks;
    return pool[Math.floor(Math.random() * pool.length)];
}
