// Pure transforms from the upstream data sets to the trimmed files in
// public/data/. Kept free of I/O so they can be unit tested.
import type {
    LocationData,
    MusicTrackData,
    Tile,
    TransportNetworkData,
    TransportRowData,
} from "../../src/mapviewer/data/WorldData";

interface Point {
    x: number;
    y: number;
}

/** Polygons in parsed-osrs: `raw` is the source of truth ("x0,y0,x1,y1,..."). */
interface RawPolygon {
    raw?: string;
    centroid?: Point;
}

export interface RawMusic {
    name: string;
    aliases?: string[];
    fileName?: string;
    duration?: string;
    composer?: string;
    location?: string;
}

// OSRS wiki "bucket" rows. Booleans are keys that are present when true.

/** A row of the wiki `music` bucket. */
export interface WikiMusic {
    page_name: string;
    title: string;
    is_event?: string;
    is_jingle?: string;
}

/** A row of the wiki `map` bucket: one map shown on a page, as GeoJSON features. */
export interface WikiMap {
    page_name: string;
    is_historic?: string;
    features?: string;
}

export interface RawLocation {
    name: string;
    aliases?: string[];
    region?: string;
    position?: Point;
    polygon?: RawPolygon;
}

/** Parses "x0,y0,x1,y1,..." into flat numbers, or undefined if it is not a polygon. */
export function parsePolygon(raw: string | undefined): number[] | undefined {
    if (!raw) {
        return undefined;
    }
    const values = raw.split(",").map(Number);
    if (values.length < 6 || values.length % 2 !== 0 || !values.every(Number.isFinite)) {
        return undefined;
    }
    return values;
}

/**
 * The current (not historic) polygons drawn on each wiki page, as flat
 * [x0, y0, x1, y1, ...] outer rings.
 */
export function currentAreasByPage(maps: WikiMap[]): Map<string, number[][]> {
    const areas = new Map<string, number[][]>();
    for (const map of maps) {
        if (map.is_historic !== undefined || !map.features) {
            continue;
        }
        for (const feature of JSON.parse(map.features)) {
            const { type, coordinates } = feature.geometry ?? {};
            const rings: number[][][] =
                type === "Polygon"
                    ? [coordinates[0]]
                    : type === "MultiPolygon"
                      ? coordinates.map((polygon: number[][][]) => polygon[0])
                      : [];
            for (const ring of rings) {
                const page = areas.get(map.page_name) ?? [];
                page.push(ring.flat());
                areas.set(map.page_name, page);
            }
        }
    }
    return areas;
}

function distinctAliases(name: string, aliases: string[] | undefined): string[] | undefined {
    const lowerName = name.toLowerCase();
    const result = [
        ...new Set(
            (aliases ?? []).map((a) => a.trim()).filter((a) => a.toLowerCase() !== lowerName),
        ),
    ].filter((a) => a.length > 0);
    return result.length > 0 ? result : undefined;
}

/**
 * Playable world music tracks (jingles left out). Areas come from the wiki's
 * maps; holiday event tracks get none as they only play during the event.
 */
export function toMusicTracks(
    raw: RawMusic[],
    wikiMusic: WikiMusic[],
    wikiMaps: WikiMap[],
): MusicTrackData[] {
    const wikiByTitle = new Map(wikiMusic.map((row) => [row.title, row]));
    const areasByPage = currentAreasByPage(wikiMaps);
    const tracks: MusicTrackData[] = [];
    for (const entry of raw) {
        const wiki = wikiByTitle.get(entry.name);
        if (!entry.fileName || wiki?.is_jingle !== undefined) {
            continue;
        }
        const isEvent = wiki?.is_event !== undefined;
        tracks.push({
            name: entry.name,
            file: entry.fileName,
            duration: entry.duration || undefined,
            composer: entry.composer || undefined,
            location: entry.location || undefined,
            aliases: distinctAliases(entry.name, entry.aliases),
            areas: wiki && !isEvent ? areasByPage.get(wiki.page_name) : undefined,
        });
    }
    return tracks.sort((a, b) => a.name.localeCompare(b.name));
}

function polygonCentroid(values: number[]): Point {
    let sx = 0;
    let sy = 0;
    for (let i = 0; i < values.length; i += 2) {
        sx += values[i];
        sy += values[i + 1];
    }
    const n = values.length / 2;
    return { x: sx / n, y: sy / n };
}

function locationPosition(loc: RawLocation): Point | undefined {
    if (loc.position) {
        return loc.position;
    }
    if (loc.polygon?.centroid) {
        return loc.polygon.centroid;
    }
    const polygon = parsePolygon(loc.polygon?.raw);
    return polygon && polygonCentroid(polygon);
}

export function toLocations(raw: RawLocation[]): LocationData[] {
    const locations: LocationData[] = [];
    for (const loc of raw) {
        const position = locationPosition(loc);
        if (!position) {
            continue;
        }
        locations.push({
            name: loc.name,
            region: loc.region || undefined,
            x: Math.round(position.x),
            y: Math.round(position.y),
        });
    }
    return locations.sort((a, b) => a.name.localeCompare(b.name));
}

/**
 * Origin/destination pairs closer than this (tiles) are not connected when a
 * network lists origins and destinations separately: each origin sits next to
 * its own destination (mirrors shortest-path's per-type thresholds).
 */
const NETWORK_THRESHOLDS: Record<string, number> = {
    gnome_gliders: 6,
    hot_air_balloons: 7,
    magic_mushtrees: 5,
    spirit_trees: 5,
};

function networkName(fileName: string): string {
    return fileName
        .replace(/\.tsv$/, "")
        .replace(/_/g, " ")
        .replace(/\b\w/g, (c) => c.toUpperCase());
}

function parseTile(field: string | undefined): Tile | undefined {
    const parts = field?.trim().split(/\s+/).map(Number);
    if (!parts || parts.length < 3 || !parts.slice(0, 3).every(Number.isInteger)) {
        return undefined;
    }
    return [parts[0], parts[1], parts[2]];
}

/**
 * The "menuOption menuTarget objectID" column packs three values into one
 * field, e.g. "Travel Spirit tree 26261". The object id is the trailing number.
 */
function parseMenu(
    field: string | undefined,
): Pick<TransportRowData, "option" | "target" | "objectId"> {
    const tokens = field?.trim().split(/\s+/).filter(Boolean) ?? [];
    if (tokens.length === 0) {
        return {};
    }
    const last = tokens[tokens.length - 1];
    const hasId = /^\d+$/.test(last);
    const targetTokens = tokens.slice(1, hasId ? -1 : undefined);
    return {
        option: tokens[0],
        target: targetTokens.length > 0 ? targetTokens.join(" ") : undefined,
        objectId: hasId ? Number(last) : undefined,
    };
}

/**
 * Parses one shortest-path transport TSV. The header row ("# Origin\t
 * Destination\t...") names the columns; their order varies between files.
 */
export function parseTransportTsv(fileName: string, content: string): TransportNetworkData {
    const network: TransportNetworkData = {
        name: networkName(fileName),
        threshold: NETWORK_THRESHOLDS[fileName.replace(/\.tsv$/, "")] ?? 0,
        rows: [],
    };

    const lines = content.split(/\r?\n/);
    const headerIndex = lines.findIndex((line) => /^#?\s*(Origin|Destination)\t/i.test(line));
    if (headerIndex < 0) {
        return network;
    }
    const columns = lines[headerIndex]
        .replace(/^#\s?/, "")
        .split("\t")
        .map((c) => c.trim().toLowerCase());
    const col = (predicate: (name: string) => boolean) => columns.findIndex(predicate);
    const originCol = col((c) => c === "origin");
    const destCol = col((c) => c === "destination");
    const menuCol = col((c) => c.startsWith("menuoption"));
    const labelCol = col((c) => c === "display info");

    for (const line of lines.slice(headerIndex + 1)) {
        if (!line.trim() || line.startsWith("#")) {
            continue;
        }
        const fields = line.split("\t");
        const row: TransportRowData = {
            origin: originCol >= 0 ? parseTile(fields[originCol]) : undefined,
            destination: destCol >= 0 ? parseTile(fields[destCol]) : undefined,
            ...(menuCol >= 0 ? parseMenu(fields[menuCol]) : {}),
            label: (labelCol >= 0 && fields[labelCol]?.trim()) || undefined,
        };
        if (row.origin || row.destination) {
            network.rows.push(row);
        }
    }
    return network;
}
