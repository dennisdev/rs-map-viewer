// Generates the world data files in public/data/:
//  - music tracks and locations from parsed-osrs (metadata scraped from the
//    OSRS Wiki), pinned below; music areas from the wiki's map data, which
//    is queried live (the wiki API is rate limited to one request a second),
//  - transports from the shortest-path RuneLite plugin, pinned below.
//
// Usage: npm run generate-world-data
// To update the pinned data, bump the refs below and re-run.
import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";

import type { WorldDataFile } from "../../src/mapviewer/data/WorldData";
import { LOCATIONS_FILE, MUSIC_FILE, TRANSPORTS_FILE } from "../../src/mapviewer/data/WorldData";
import {
    RawLocation,
    RawMusic,
    WikiMap,
    WikiMusic,
    parseTransportTsv,
    toLocations,
    toMusicTracks,
} from "./transform";

interface Source {
    repo: string;
    ref: string;
    license: string;
}

const PARSED_OSRS: Source = {
    repo: "Flipping-Utilities/parsed-osrs",
    ref: "a8c2bad04fb166d189e2568f6d36d456422faec7",
    license: "CC BY-NC-SA 3.0 (OSRS Wiki content)",
};

const SHORTEST_PATH: Source & { dir: string; files: string[] } = {
    repo: "Skretzo/shortest-path",
    ref: "b4651813736b3e853c7c033194f68c898b2c5997",
    license: "BSD-2-Clause",
    dir: "src/main/resources/transports",
    files: [
        "agility_shortcuts.tsv",
        "boats.tsv",
        "canoes.tsv",
        "charter_ships.tsv",
        "fairy_rings.tsv",
        "gnome_gliders.tsv",
        "hot_air_balloons.tsv",
        "magic_carpets.tsv",
        "magic_mushtrees.tsv",
        "minecarts.tsv",
        "quetzal_whistle.tsv",
        "quetzals.tsv",
        "ships.tsv",
        "spirit_trees.tsv",
        "teleportation_boxes.tsv",
        "teleportation_items.tsv",
        "teleportation_levers.tsv",
        "teleportation_minigames.tsv",
        "teleportation_portals.tsv",
        "teleportation_portals_poh.tsv",
        "teleportation_spells.tsv",
        "transports.tsv",
        "wilderness_obelisks.tsv",
    ],
};

const WIKI_API = "https://oldschool.runescape.wiki/api.php";
const WIKI_USER_AGENT =
    "rs-map-viewer world data generator (https://github.com/dennisdev/rs-map-viewer)";
const WIKI_LICENSE = "CC BY-NC-SA 3.0 (OSRS Wiki content)";

const OUTPUT_DIR = join(process.cwd(), "public", "data");

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

async function fetchText(repo: string, ref: string, path: string): Promise<string> {
    const url = `https://raw.githubusercontent.com/${repo}/${ref}/${path}`;
    const response = await fetch(url);
    if (!response.ok) {
        throw new Error(`${url}: ${response.status} ${response.statusText}`);
    }
    return response.text();
}

async function fetchParsedOsrs<T>(path: string): Promise<T> {
    return JSON.parse(await fetchText(PARSED_OSRS.repo, PARSED_OSRS.ref, path)) as T;
}

/** Runs a wiki bucket query (https://meta.weirdgloop.org/w/Extension:Bucket). */
async function queryWikiBucket<T>(query: string): Promise<T[]> {
    await sleep(1000);
    const params = new URLSearchParams({ action: "bucket", format: "json", query });
    const response = await fetch(`${WIKI_API}?${params}`, {
        headers: { "User-Agent": WIKI_USER_AGENT },
    });
    const json = await response.json();
    if (!response.ok || json.error) {
        throw new Error(`Wiki bucket query failed: ${json.error ?? response.status}`);
    }
    return json.bucket as T[];
}

/** The maps of the given wiki pages, queried in batches. */
async function fetchWikiMaps(pages: string[]): Promise<WikiMap[]> {
    // Bucket queries are Lua: quote page names as Lua strings.
    const quote = (s: string) => `'${s.replaceAll("\\", "\\\\").replaceAll("'", "\\'")}'`;
    const maps: WikiMap[] = [];
    for (let i = 0; i < pages.length; i += 50) {
        const pageFilter = pages
            .slice(i, i + 50)
            .map((page) => `{'page_name',${quote(page)}}`)
            .join(",");
        maps.push(
            ...(await queryWikiBucket<WikiMap>(
                `bucket('map').select('page_name','is_historic','features')` +
                    `.where(bucket.Or(${pageFilter})).limit(5000).run()`,
            )),
        );
    }
    return maps;
}

function githubSource(source: Source): string {
    return `https://github.com/${source.repo}/tree/${source.ref}`;
}

async function write<T>(file: string, source: string, license: string, data: T[]): Promise<void> {
    const content: WorldDataFile<T> = { source, license, data };
    await writeFile(join(OUTPUT_DIR, file), JSON.stringify(content) + "\n");
    console.log(`${file}: ${data.length} entries`);
}

async function main(): Promise<void> {
    await mkdir(OUTPUT_DIR, { recursive: true });

    const [music, locations] = await Promise.all([
        fetchParsedOsrs<RawMusic[]>("data/music/all-music.json"),
        fetchParsedOsrs<RawLocation[]>("data/locations/all-locations.json"),
    ]);
    const wikiMusic = await queryWikiBucket<WikiMusic>(
        "bucket('music').select('page_name','title','is_event','is_jingle').limit(5000).run()",
    );
    const wikiMaps = await fetchWikiMaps(wikiMusic.map((row) => row.page_name));
    await write(
        MUSIC_FILE,
        `${githubSource(PARSED_OSRS)} and ${WIKI_API} (music and map buckets)`,
        WIKI_LICENSE,
        toMusicTracks(music, wikiMusic, wikiMaps),
    );
    await write(
        LOCATIONS_FILE,
        githubSource(PARSED_OSRS),
        PARSED_OSRS.license,
        toLocations(locations),
    );

    const networks = [];
    for (const file of SHORTEST_PATH.files) {
        const tsv = await fetchText(
            SHORTEST_PATH.repo,
            SHORTEST_PATH.ref,
            `${SHORTEST_PATH.dir}/${file}`,
        );
        networks.push(parseTransportTsv(file, tsv));
    }
    await write(TRANSPORTS_FILE, githubSource(SHORTEST_PATH), SHORTEST_PATH.license, networks);
}

main().catch((error) => {
    console.error(error);
    process.exit(1);
});
