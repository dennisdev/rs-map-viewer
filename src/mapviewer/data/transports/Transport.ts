import {
    TRANSPORTS_FILE,
    Tile,
    TransportNetworkData,
    TransportRowData,
    fetchWorldData,
} from "../WorldData";

export interface TransportEdge {
    origin: Tile;
    destination: Tile;
    objectId?: number;
    option?: string;
    target?: string;
    label?: string;
    network: string;
}

/** A teleport usable from anywhere (spell, jewellery, ...). */
export interface Teleport {
    destination: Tile;
    label: string;
    network: string;
}

/** A place a transport can take you, possibly covering several landing tiles. */
export interface TransportChoice {
    label: string;
    destinations: Tile[];
}

type Row = TransportRowData & { origin: Tile };

interface IndexedNetwork {
    name: string;
    threshold: number;
    /** Origin-only rows by map square id, to find stations near a tile. */
    originsBySquare: Map<number, Row[]>;
    /** Rows with both an origin and a destination, by object id. */
    edgesByObject: Map<number, Row[]>;
    /** Origin-only rows, connected to every destination-only row, by object id. */
    originsByObject: Map<number, Row[]>;
    destinations: (TransportRowData & { destination: Tile })[];
}

/** Destinations within this many tiles (same plane) are shown as one choice. */
const CHOICE_CLUSTER_RADIUS = 25;

/** Teleports of these networks are listed first, in this order; then the others by name. */
const TELEPORT_NETWORK_ORDER = [
    "Teleportation Spells",
    "Teleportation Items",
    "Teleportation Minigames",
    "Quetzal Whistle",
];

/** Transports shorter than this (doors, stairs, ...) aren't drawn on the world map. */
const MIN_MAP_LINK_DISTANCE = 32;
/** Underground areas sit thousands of tiles north; links to them aren't drawn. */
const MAX_MAP_LINK_DISTANCE = 2000;
/** Networks linking every stop to every other, too dense to draw. */
const UNDRAWN_NETWORKS = new Set(["Charter Ships", "Teleportation Portals Poh"]);

/** Transports for the world map: long links, and the stops of networks. */
export interface TransportMapLinks {
    /** Segments as [x0, y0, x1, y1]. */
    lines: number[][];
    stops: { x: number; y: number; label: string }[];
}

export class TransportIndex {
    private readonly networks: IndexedNetwork[];

    constructor(networks: TransportNetworkData[]) {
        this.networks = networks.map((network) => {
            const indexed: IndexedNetwork = {
                name: network.name,
                threshold: network.threshold,
                edgesByObject: new Map(),
                originsByObject: new Map(),
                originsBySquare: new Map(),
                destinations: [],
            };
            for (const row of network.rows) {
                if (row.origin && row.objectId !== undefined) {
                    const byObject = row.destination
                        ? indexed.edgesByObject
                        : indexed.originsByObject;
                    const rows = byObject.get(row.objectId) ?? [];
                    rows.push(row as Row);
                    byObject.set(row.objectId, rows);
                    if (!row.destination) {
                        const square = squareId(row.origin[0], row.origin[1]);
                        const squareRows = indexed.originsBySquare.get(square) ?? [];
                        squareRows.push(row as Row);
                        indexed.originsBySquare.set(square, squareRows);
                    }
                } else if (!row.origin && row.destination) {
                    indexed.destinations.push({ ...row, destination: row.destination });
                }
            }
            return indexed;
        });
    }

    static async load(): Promise<TransportIndex> {
        return new TransportIndex(await fetchWorldData<TransportNetworkData>(TRANSPORTS_FILE));
    }

    /**
     * Edges leaving an object in map square (mapX, mapY). Network objects share
     * an id (every fairy ring is the same object), so the map square picks the
     * one that was clicked.
     */
    findEdgesFromObject(objectId: number, mapX: number, mapY: number): TransportEdge[] {
        const edges: TransportEdge[] = [];
        const seen = new Set<string>();
        const add = (row: Row, destination: Tile, label: string | undefined, network: string) => {
            const key = `${destination.join(",")}|${label ?? ""}`;
            if (!seen.has(key)) {
                seen.add(key);
                edges.push({ ...row, destination, label, network });
            }
        };
        const inSquare = ([x, y]: Tile) => x >> 6 === mapX && y >> 6 === mapY;

        for (const network of this.networks) {
            for (const row of network.edgesByObject.get(objectId) ?? []) {
                if (inSquare(row.origin)) {
                    add(row, row.destination!, row.label, network.name);
                }
            }
            for (const origin of network.originsByObject.get(objectId) ?? []) {
                if (!inSquare(origin.origin)) {
                    continue;
                }
                for (const dest of network.destinations) {
                    // Skip the destination next to the origin itself.
                    if (!withinTiles(origin.origin, dest.destination, network.threshold)) {
                        add(origin, dest.destination, dest.label, network.name);
                    }
                }
            }
        }
        return edges;
    }

    getMapLinks(): TransportMapLinks {
        const lines = new Map<string, number[]>();
        const stops: TransportMapLinks["stops"] = [];
        for (const network of this.networks) {
            if (UNDRAWN_NETWORKS.has(network.name)) {
                continue;
            }
            for (const rows of network.edgesByObject.values()) {
                for (const { origin, destination } of rows) {
                    const [x0, y0] = origin;
                    const [x1, y1] = destination!;
                    const distance = Math.hypot(x1 - x0, y1 - y0);
                    if (distance >= MIN_MAP_LINK_DISTANCE && distance <= MAX_MAP_LINK_DISTANCE) {
                        // Two-way routes are drawn once.
                        const [a, b] = [`${x0},${y0}`, `${x1},${y1}`].sort();
                        lines.set(`${a}|${b}`, [x0, y0, x1, y1]);
                    }
                }
            }
            // Network stops (fairy rings, spirit trees, ...) are all connected:
            // mark them instead of drawing every pair.
            if (network.originsByObject.size > 0) {
                for (const { destination, label } of network.destinations) {
                    stops.push({
                        x: destination[0],
                        y: destination[1],
                        label: label ?? network.name,
                    });
                }
            }
        }
        return { lines: [...lines.values()], stops };
    }

    /**
     * Edges leaving network stations (fairy rings, spirit trees, ...) within
     * `radius` tiles of a tile, keyed by station object id. Some stations are
     * hard to click (a fairy ring is mostly decorative mushrooms), so they can
     * also be used from the tiles around them.
     */
    findStationEdgesNear(x: number, y: number, plane: number, radius: number): TransportEdge[] {
        const stations = new Map<number, Row>();
        for (const network of this.networks) {
            for (let sx = (x - radius) >> 6; sx <= (x + radius) >> 6; sx++) {
                for (let sy = (y - radius) >> 6; sy <= (y + radius) >> 6; sy++) {
                    for (const row of network.originsBySquare.get(squareId(sx << 6, sy << 6)) ??
                        []) {
                        const [ox, oy, oplane] = row.origin;
                        if (
                            oplane === plane &&
                            Math.abs(ox - x) <= radius &&
                            Math.abs(oy - y) <= radius
                        ) {
                            stations.set(row.objectId!, row);
                        }
                    }
                }
            }
        }
        return [...stations.values()].flatMap((station) =>
            this.findEdgesFromObject(
                station.objectId!,
                station.origin[0] >> 6,
                station.origin[1] >> 6,
            ),
        );
    }

    /** Destinations reachable without a fixed origin: spells, items, ... */
    getTeleports(): Teleport[] {
        const teleports: Teleport[] = [];
        const seen = new Set<string>();
        for (const network of this.networks) {
            for (const { destination, label } of network.destinations) {
                const name = label ?? formatTile(destination);
                const key = `${destination.join(",")}|${name}`;
                if (!seen.has(key)) {
                    seen.add(key);
                    teleports.push({ destination, label: name, network: network.name });
                }
            }
        }
        const rank = (network: string) => {
            const index = TELEPORT_NETWORK_ORDER.indexOf(network);
            return index >= 0 ? index : TELEPORT_NETWORK_ORDER.length;
        };
        return teleports.sort(
            (a, b) =>
                rank(a.network) - rank(b.network) ||
                a.network.localeCompare(b.network) ||
                a.label.localeCompare(b.label),
        );
    }
}

/**
 * Collapses edges into the distinct places they lead to: landing tiles within
 * {@link CHOICE_CLUSTER_RADIUS} of each other become one choice (e.g. a cave
 * entrance with several landing tiles), labelled by its most common label.
 * Separate places that still share a label get their coordinates appended.
 */
export function buildTransportChoices(edges: TransportEdge[]): TransportChoice[] {
    const byDestination = new Map<string, TransportEdge>();
    for (const edge of edges) {
        const key = edge.destination.join(",");
        if (!byDestination.has(key)) {
            byDestination.set(key, edge);
        }
    }

    const clusters: TransportEdge[][] = [];
    for (const edge of byDestination.values()) {
        const cluster = clusters.find((c) =>
            c.some((e) => withinTiles(e.destination, edge.destination, CHOICE_CLUSTER_RADIUS)),
        );
        if (cluster) {
            cluster.push(edge);
        } else {
            clusters.push([edge]);
        }
    }

    const choices = clusters.map((cluster) => ({
        label: mostCommon(cluster.map(edgeLabel)),
        destinations: cluster.map((e) => e.destination),
    }));
    const labelCounts = new Map<string, number>();
    for (const choice of choices) {
        labelCounts.set(choice.label, (labelCounts.get(choice.label) ?? 0) + 1);
    }
    for (const choice of choices) {
        if (labelCounts.get(choice.label)! > 1) {
            choice.label = `${choice.label} ${formatTile(choice.destinations[0])}`;
        }
    }
    return choices.sort((a, b) => a.label.localeCompare(b.label));
}

/** Transport edges matched to the menu actions of an entity. */
export interface ActionTransports {
    /** Edges by index in `actions`. */
    byAction: Map<number, TransportEdge[]>;
    /** Edges whose option isn't one of the actions, by option. */
    unmatched: Map<string, TransportEdge[]>;
}

/**
 * Matches transport edges to an entity's menu actions. The data packs the
 * option and target in one text ("Swing across Monkeybars") and can't tell
 * where the option ends, so an edge goes to the longest action its text
 * starts with ("Swing-across"). Hyphens and case are ignored.
 */
export function matchActionsToTransports(
    actions: (string | null | undefined)[],
    edges: TransportEdge[],
): ActionTransports {
    const normalize = (s: string) => s.toLowerCase().replace(/-/g, " ").replace(/\s+/g, " ").trim();
    const normalizedActions = actions.map((action) => (action ? normalize(action) : undefined));
    const result: ActionTransports = { byAction: new Map(), unmatched: new Map() };
    const add = <K>(map: Map<K, TransportEdge[]>, key: K, edge: TransportEdge) =>
        map.set(key, [...(map.get(key) ?? []), edge]);

    for (const edge of edges) {
        const text = normalize(`${edge.option ?? ""} ${edge.target ?? ""}`);
        let best = -1;
        normalizedActions.forEach((action, i) => {
            const matches = !!action && (text === action || text.startsWith(action + " "));
            if (matches && (best < 0 || action!.length > normalizedActions[best]!.length)) {
                best = i;
            }
        });
        if (best >= 0) {
            add(result.byAction, best, edge);
        } else {
            add(result.unmatched, edge.option ?? "Travel", edge);
        }
    }
    return result;
}

/** A random landing tile of the choice, like the game picks one. */
export function pickDestination(choice: TransportChoice): Tile {
    return choice.destinations[Math.floor(Math.random() * choice.destinations.length)];
}

function squareId(x: number, y: number): number {
    return ((x >> 6) << 8) | (y >> 6);
}

function edgeLabel(edge: TransportEdge): string {
    return edge.label ?? edge.target ?? formatTile(edge.destination);
}

function formatTile([x, y]: Tile): string {
    return `(${x}, ${y})`;
}

function withinTiles(a: Tile, b: Tile, distance: number): boolean {
    const dx = a[0] - b[0];
    const dy = a[1] - b[1];
    return a[2] === b[2] && dx * dx + dy * dy <= distance * distance;
}

function mostCommon(values: string[]): string {
    const counts = new Map<string, number>();
    let best = values[0];
    for (const value of values) {
        const count = (counts.get(value) ?? 0) + 1;
        counts.set(value, count);
        if (count > counts.get(best)!) {
            best = value;
        }
    }
    return best;
}
