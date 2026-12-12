/** "auto" plays the music of the area the camera is in; "manual" plays picked tracks. */
export type MusicMode = "auto" | "manual";

export interface MusicSettings {
    volume: number;
    muted: boolean;
    mode: MusicMode;
}

const STORAGE_KEY = "music-settings";

const DEFAULT_SETTINGS: MusicSettings = {
    volume: 0.7,
    muted: false,
    mode: "auto",
};

export function loadMusicSettings(): MusicSettings {
    try {
        const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? "{}");
        return { ...DEFAULT_SETTINGS, ...saved };
    } catch {
        return { ...DEFAULT_SETTINGS };
    }
}

export function saveMusicSettings(settings: MusicSettings): void {
    try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(settings));
    } catch {
        // Storage full or disabled: settings just won't persist.
    }
}
