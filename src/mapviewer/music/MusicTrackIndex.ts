import { MUSIC_FILE, MusicTrackData, fetchWorldData } from "../data/WorldData";

export type MusicTrack = MusicTrackData;

/** Spatial and text lookups over the world music tracks. */
export class MusicTrackIndex {
    private readonly areaTracks: (MusicTrack & { areas: number[][] })[];

    constructor(readonly tracks: MusicTrack[]) {
        this.areaTracks = tracks.filter((t): t is MusicTrack & { areas: number[][] } => !!t.areas);
    }

    static async load(): Promise<MusicTrackIndex> {
        return new MusicTrackIndex(await fetchWorldData<MusicTrack>(MUSIC_FILE));
    }

    /** Every track with an area containing the tile; areas can overlap. */
    findTracksAt(x: number, y: number): MusicTrack[] {
        return this.areaTracks.filter((t) => t.areas.some((area) => pointInPolygon(x, y, area)));
    }

    /** The `count` tracks with an area vertex closest to the tile. */
    findNearestTracks(x: number, y: number, count: number): MusicTrack[] {
        return this.areaTracks
            .map((track) => ({
                track,
                distSq: Math.min(...track.areas.map((area) => nearestVertexDistSq(x, y, area))),
            }))
            .sort((a, b) => a.distSq - b.distSq)
            .slice(0, count)
            .map((s) => s.track);
    }
}

export function matchesTrack(track: MusicTrack, query: string): boolean {
    const q = query.trim().toLowerCase();
    return [track.name, track.location, track.composer, ...(track.aliases ?? [])].some(
        (field) => !!field && field.toLowerCase().includes(q),
    );
}

/** Even-odd point in polygon test; `polygon` is flat [x0, y0, x1, y1, ...]. */
export function pointInPolygon(x: number, y: number, polygon: number[]): boolean {
    const n = polygon.length / 2;
    let inside = false;
    for (let i = 0, j = n - 1; i < n; j = i++) {
        const xi = polygon[i * 2];
        const yi = polygon[i * 2 + 1];
        const xj = polygon[j * 2];
        const yj = polygon[j * 2 + 1];
        if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) {
            inside = !inside;
        }
    }
    return inside;
}

function nearestVertexDistSq(x: number, y: number, polygon: number[]): number {
    let best = Infinity;
    for (let i = 0; i < polygon.length; i += 2) {
        const dx = polygon[i] - x;
        const dy = polygon[i + 1] - y;
        best = Math.min(best, dx * dx + dy * dy);
    }
    return best;
}
