import { memo, useMemo, useState } from "react";
import Modal from "react-modal";

import { MusicTrack, matchesTrack } from "../../../mapviewer/music/MusicTrackIndex";
import "./MusicLibraryModal.css";

interface MusicLibraryModalProps {
    isOpen: boolean;
    tracks: MusicTrack[];
    currentTrack: MusicTrack | undefined;
    onRequestClose: () => void;
    onSelect: (track: MusicTrack) => void;
}

export const MusicLibraryModal = memo(function MusicLibraryModal({
    isOpen,
    tracks,
    currentTrack,
    onRequestClose,
    onSelect,
}: MusicLibraryModalProps): JSX.Element {
    const [query, setQuery] = useState("");

    const filtered = useMemo(
        () => (query.trim() ? tracks.filter((track) => matchesTrack(track, query)) : tracks),
        [tracks, query],
    );

    return (
        <Modal
            className="music-library-modal rs-border rs-background"
            overlayClassName="music-library-overlay"
            isOpen={isOpen}
            onRequestClose={onRequestClose}
            onAfterClose={() => setQuery("")}
        >
            <div className="music-library-close content-text" onClick={onRequestClose}>
                ×
            </div>
            <div className="music-library-header content-text">Music Library</div>
            <input
                className="music-library-search rs-border content-text"
                type="text"
                placeholder="Search by name, location, composer…"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                autoFocus
            />
            <div className="music-library-count content-text">
                {filtered.length} track{filtered.length === 1 ? "" : "s"}
            </div>
            <div className="music-library-list">
                {filtered.map((track) => (
                    <div
                        key={track.name}
                        className={
                            "music-library-row content-text" +
                            (track === currentTrack ? " current" : "")
                        }
                        onClick={() => {
                            onSelect(track);
                            onRequestClose();
                        }}
                        title={track.location}
                    >
                        <div className="music-library-row-name">
                            {track === currentTrack && (
                                <span className="music-library-playing">▶</span>
                            )}
                            {track.name}
                        </div>
                        <div className="music-library-row-meta">
                            {track.composer && <span>{track.composer}</span>}
                            {track.duration && <span>{track.duration}</span>}
                        </div>
                    </div>
                ))}
                {filtered.length === 0 && (
                    <div className="music-library-empty content-text">No tracks found</div>
                )}
            </div>
        </Modal>
    );
});
