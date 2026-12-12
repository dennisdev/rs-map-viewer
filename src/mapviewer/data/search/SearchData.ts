import { LOCATIONS_FILE, LocationData, fetchWorldData } from "../WorldData";
import { NpcSpawn } from "../npc/NpcSpawn";

/** A place to teleport to. */
export interface Place {
    label: string;
    x: number;
    y: number;
    plane: number;
}

/** An NPC and the distinct places it spawns. */
export interface NpcSearchEntry {
    name: string;
    places: Place[];
}

/** Places the teleport panel can search for. */
export interface SearchData {
    locations: LocationData[];
    npcs: NpcSearchEntry[];
}

/** Spawns of an NPC within this many tiles (same plane) are one place. */
const NPC_CLUSTER_RADIUS = 24;
/** How far (tiles) a named location can be to label an NPC's place. */
const LOCATION_LABEL_DISTANCE = 64;

let locations: Promise<LocationData[]> | undefined;

/** Loads the location list (once) and indexes it with the NPC spawns of the cache. */
export async function loadSearchData(npcSpawns: NpcSpawn[]): Promise<SearchData> {
    if (!locations) {
        locations = fetchWorldData<LocationData>(LOCATIONS_FILE);
        // Allow a retry the next time the panel opens.
        locations.catch(() => (locations = undefined));
    }
    const loaded = await locations;
    return { locations: loaded, npcs: buildNpcSearch(npcSpawns, loaded) };
}

/**
 * Groups NPC spawns by name, then clusters each NPC's spawns into places
 * (a goblin village is one place, not twenty goblins), labelled with the
 * nearest named location.
 */
export function buildNpcSearch(spawns: NpcSpawn[], locations: LocationData[]): NpcSearchEntry[] {
    const spawnsByName = new Map<string, NpcSpawn[]>();
    for (const spawn of spawns) {
        const name = spawn.name?.trim();
        // Skip unnamed and placeholder NPCs.
        if (!name || name === "null") {
            continue;
        }
        const list = spawnsByName.get(name) ?? [];
        list.push(spawn);
        spawnsByName.set(name, list);
    }

    const entries: NpcSearchEntry[] = [];
    for (const [name, npcSpawns] of spawnsByName) {
        const clusters: NpcSpawn[][] = [];
        for (const spawn of npcSpawns) {
            const cluster = clusters.find(
                ([first]) =>
                    first.level === spawn.level &&
                    Math.abs(first.x - spawn.x) <= NPC_CLUSTER_RADIUS &&
                    Math.abs(first.y - spawn.y) <= NPC_CLUSTER_RADIUS,
            );
            if (cluster) {
                cluster.push(spawn);
            } else {
                clusters.push([spawn]);
            }
        }
        const places = clusters.map(([first]) => ({
            label:
                findNearestLocation(locations, first.x, first.y)?.name ??
                `(${first.x}, ${first.y})`,
            x: first.x,
            y: first.y,
            plane: first.level,
        }));
        entries.push({ name, places });
    }
    return entries.sort((a, b) => a.name.localeCompare(b.name));
}

export function findNearestLocation(
    locations: LocationData[],
    x: number,
    y: number,
    maxDistance: number = LOCATION_LABEL_DISTANCE,
): LocationData | undefined {
    let nearest: LocationData | undefined;
    let nearestDistSq = maxDistance * maxDistance;
    for (const location of locations) {
        const distSq = (location.x - x) ** 2 + (location.y - y) ** 2;
        if (distSq < nearestDistSq) {
            nearest = location;
            nearestDistSq = distSq;
        }
    }
    return nearest;
}
