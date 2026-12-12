// Shapes of the generated world data files in public/data/, produced by
// `npm run generate-world-data` (scripts/world-data/generate.ts).

export interface WorldDataFile<T> {
    /** Upstream data the file was generated from. */
    source: string;
    license: string;
    data: T[];
}

export interface MusicTrackData {
    name: string;
    /** Audio file name on the OSRS wiki, e.g. "Sea_Shanty_2.ogg". */
    file: string;
    duration?: string;
    composer?: string;
    location?: string;
    aliases?: string[];
    /** World-tile polygons where the track plays, each as flat [x0, y0, x1, y1, ...]. */
    areas?: number[][];
}

export interface LocationData {
    name: string;
    region?: string;
    x: number;
    y: number;
}

export type Tile = [x: number, y: number, plane: number];

/**
 * One row of a transport network. Rows with both an origin and a destination
 * are concrete edges; networks such as fairy rings list origins and
 * destinations separately, and every origin connects to every destination.
 */
export interface TransportRowData {
    origin?: Tile;
    destination?: Tile;
    objectId?: number;
    /** In-game menu option on the object, e.g. "Travel". */
    option?: string;
    /** In-game menu target, e.g. "Spirit tree". */
    target?: string;
    /** Destination label, e.g. "Gnome Stronghold". */
    label?: string;
}

export interface TransportNetworkData {
    name: string;
    /** Origin/destination pairs within this many tiles are not connected. */
    threshold: number;
    rows: TransportRowData[];
}

export const MUSIC_FILE = "music.json";
export const LOCATIONS_FILE = "locations.json";
export const TRANSPORTS_FILE = "transports.json";

export async function fetchWorldData<T>(file: string): Promise<T[]> {
    const response = await fetch(`${import.meta.env.BASE_URL}data/${file}`);
    if (!response.ok) {
        throw new Error(`Failed to load ${file}: ${response.status} ${response.statusText}`);
    }
    const json = (await response.json()) as WorldDataFile<T>;
    return json.data;
}
