/** A place picked in the teleport panel. */
export interface Destination {
    label: string;
    x: number;
    y: number;
    plane: number;
    /** Secondary text, e.g. the teleport network or the region. */
    detail?: string;
}

const STORAGE_KEY = "recent-teleports";
const MAX_RECENT = 8;

export function loadRecentTeleports(): Destination[] {
    try {
        const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? "[]");
        return Array.isArray(saved) ? saved : [];
    } catch {
        return [];
    }
}

/** Moves (or adds) a destination to the front of the recent list and returns it. */
export function addRecentTeleport(destination: Destination): Destination[] {
    const key = (d: Destination) => `${d.label}|${d.x},${d.y},${d.plane}`;
    const recent = [
        destination,
        ...loadRecentTeleports().filter((d) => key(d) !== key(destination)),
    ].slice(0, MAX_RECENT);
    try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(recent));
    } catch {
        // Storage full or disabled: the list just won't persist.
    }
    return recent;
}
