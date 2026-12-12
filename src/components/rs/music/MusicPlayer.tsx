import { memo, useState } from "react";

import { WorldMusic } from "../../../mapviewer/music/useWorldMusic";
import "./MusicPlayer.css";

interface MusicPlayerProps {
    music: WorldMusic;
    onOpenLibrary: () => void;
}

export const MusicPlayer = memo(function MusicPlayer({
    music,
    onOpenLibrary,
}: MusicPlayerProps): JSX.Element {
    const [expanded, setExpanded] = useState(true);
    const { state, settings } = music;
    const { track, elapsedSeconds, durationSeconds } = state;

    if (!expanded) {
        return (
            <div className="hud left-bottom">
                <div
                    className="music-player-collapsed rs-border rs-background content-text"
                    onClick={() => setExpanded(true)}
                    title="Expand music player"
                >
                    ♪
                </div>
            </div>
        );
    }

    const notice = state.blocked
        ? "Click anywhere to enable music"
        : state.loadingTrack
          ? `Loading ${state.loadingTrack.name}…`
          : state.error;
    const status = notice ?? track?.composer ?? track?.location;
    const areaText =
        settings.mode === "auto" && music.area.tracks.length === 0
            ? `${music.area.name ? music.area.name + " · " : ""}No music here`
            : music.area.name;
    const progress = durationSeconds > 0 ? Math.min(1, elapsedSeconds / durationSeconds) : 0;

    const onProgressClick = (e: React.MouseEvent<HTMLDivElement>) => {
        if (durationSeconds <= 0) {
            return;
        }
        const rect = e.currentTarget.getBoundingClientRect();
        const ratio = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
        music.seek(ratio * durationSeconds);
    };

    return (
        <div className="hud left-bottom">
            <div className="music-player rs-border rs-background">
                <div className="music-player-header">
                    <span
                        className="music-player-mode content-text"
                        onClick={() => music.setMode(settings.mode === "auto" ? "manual" : "auto")}
                        title={
                            settings.mode === "auto"
                                ? "Playing the music of the area you're in (click for manual)"
                                : "Playing tracks picked from the library (click for auto)"
                        }
                    >
                        {settings.mode === "auto" ? "Auto" : "Manual"}
                    </span>
                    <span className="music-player-title content-text" title={track?.name}>
                        {track?.name ?? "No track"}
                    </span>
                    <span
                        className="music-player-collapse content-text"
                        onClick={() => setExpanded(false)}
                        title="Collapse"
                    >
                        –
                    </span>
                </div>
                {status && (
                    <div
                        className={
                            "content-text " +
                            (notice ? "music-player-status" : "music-player-subtitle")
                        }
                        title={status}
                    >
                        {status}
                    </div>
                )}
                {areaText && (
                    <div className="music-player-area content-text" title="Current area">
                        {areaText}
                    </div>
                )}
                <div
                    className="music-player-progress"
                    onClick={onProgressClick}
                    title={track ? "Seek" : undefined}
                >
                    <div
                        className="music-player-progress-fill"
                        style={{ width: `${progress * 100}%` }}
                    />
                </div>
                <div className="music-player-time content-text">
                    <span>{formatTime(elapsedSeconds)}</span>
                    <span>{formatTime(durationSeconds)}</span>
                </div>
                <div className="music-player-controls">
                    <button
                        className="music-player-btn rs-border rs-background content-text"
                        onClick={music.playPause}
                        disabled={!track}
                        title={state.playing ? "Pause" : "Play"}
                    >
                        {state.playing ? "❚❚" : "▶"}
                    </button>
                    <button
                        className="music-player-btn rs-border rs-background content-text"
                        onClick={music.stop}
                        disabled={!state.playing && !state.paused}
                        title="Stop"
                    >
                        ■
                    </button>
                    <button
                        className="music-player-btn rs-border rs-background content-text"
                        onClick={music.toggleMute}
                        title={settings.muted ? "Unmute" : "Mute"}
                    >
                        {settings.muted ? "🔇" : "🔊"}
                    </button>
                    <input
                        className="music-player-volume"
                        type="range"
                        min={0}
                        max={1}
                        step={0.01}
                        value={settings.muted ? 0 : settings.volume}
                        onChange={(e) => music.setVolume(parseFloat(e.target.value))}
                        title="Volume"
                    />
                    <button
                        className="music-player-btn rs-border rs-background content-text"
                        onClick={onOpenLibrary}
                        title="Music library"
                    >
                        ☰
                    </button>
                </div>
            </div>
        </div>
    );
});

function formatTime(seconds: number): string {
    const total = Math.floor(seconds);
    return `${Math.floor(total / 60)}:${(total % 60).toString().padStart(2, "0")}`;
}
