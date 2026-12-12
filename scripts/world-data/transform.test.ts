import { parsePolygon, parseTransportTsv, toLocations, toMusicTracks } from "./transform";

describe("parsePolygon", () => {
    it("parses decimal coordinates", () => {
        expect(parsePolygon("2633.7,4074.3,2633.7,4073.7,2635,4072")).toEqual([
            2633.7, 4074.3, 2633.7, 4073.7, 2635, 4072,
        ]);
    });

    it("rejects anything that is not a polygon", () => {
        expect(parsePolygon(undefined)).toBeUndefined();
        expect(parsePolygon("1,2,3,4")).toBeUndefined();
        expect(parsePolygon("1,2,3,4,5")).toBeUndefined();
        expect(parsePolygon("a,b,c,d,e,f")).toBeUndefined();
    });
});

describe("toMusicTracks", () => {
    const square = (x: number) => [
        [x, 0],
        [x + 10, 0],
        [x + 10, 10],
        [x, 10],
    ];
    const polygon = (ring: number[][]) => ({
        type: "Feature",
        geometry: { type: "Polygon", coordinates: [ring] },
        properties: { mapID: -1, plane: 0 },
    });
    const wikiMusic = [
        { page_name: "Harmony (music track)", title: "Harmony" },
        { page_name: "Easter Jig", title: "Easter Jig", is_event: "" },
        { page_name: "Quest Complete", title: "Quest Complete", is_jingle: "" },
    ];
    const wikiMaps = [
        // Two current maps (e.g. a transcluded area plus an inline one)...
        { page_name: "Harmony (music track)", features: JSON.stringify([polygon(square(0))]) },
        { page_name: "Harmony (music track)", features: JSON.stringify([polygon(square(100))]) },
        // ...and a historic one, ignored.
        {
            page_name: "Harmony (music track)",
            is_historic: "",
            features: JSON.stringify([polygon(square(200))]),
        },
        { page_name: "Easter Jig", features: JSON.stringify([polygon(square(0))]) },
    ];

    const tracks = toMusicTracks(
        [
            {
                name: "Harmony",
                aliases: ["harmony", "Harmony 1"],
                fileName: "Harmony.ogg",
                composer: "Ian Taylor",
            },
            { name: "Easter Jig", fileName: "Easter_Jig.ogg" },
            { name: "Quest Complete", fileName: "Quest_Complete.ogg" },
            { name: "No audio" },
        ],
        wikiMusic,
        wikiMaps,
    );

    it("keeps every current area of a track", () => {
        expect(tracks[1]).toEqual({
            name: "Harmony",
            file: "Harmony.ogg",
            composer: "Ian Taylor",
            aliases: ["Harmony 1"],
            areas: [square(0).flat(), square(100).flat()],
            duration: undefined,
            location: undefined,
        });
    });

    it("drops jingles and tracks without audio, and the areas of event tracks", () => {
        expect(tracks.map((t) => t.name)).toEqual(["Easter Jig", "Harmony"]);
        expect(tracks[0].areas).toBeUndefined();
    });
});

describe("toLocations", () => {
    it("places locations by position or polygon centroid", () => {
        expect(
            toLocations([
                { name: "Varrock", aliases: ["varrock city"], position: { x: 3213, y: 3424 } },
                { name: "Falador", region: "Asgarnia", position: { x: 2964, y: 3378 } },
                { name: "Arboretum", polygon: { raw: "0,0,10,0,10,10,0,10" } },
                { name: "Nowhere" },
            ]),
        ).toEqual([
            { name: "Arboretum", region: undefined, x: 5, y: 5 },
            { name: "Falador", region: "Asgarnia", x: 2964, y: 3378 },
            { name: "Varrock", region: undefined, x: 3213, y: 3424 },
        ]);
    });
});

describe("parseTransportTsv", () => {
    it("maps columns by header and splits the menu field", () => {
        const tsv = [
            "# Origin\tDestination\tmenuOption menuTarget objectID\tSkills\tItems\tDuration\tDisplay info",
            "# Port Sarim",
            "3029 3217 0\t2956 3146 0\tTravel Captain Tobias 14979\t\tCOINS=30\t10\tMusa Point",
            "",
            "2543 3167 0\t\tTravel Spirit tree 26261",
            "\t2542 3170 0\t\t\t\t3\t1: Tree Gnome Village",
        ].join("\n");
        expect(parseTransportTsv("spirit_trees.tsv", tsv)).toEqual({
            name: "Spirit Trees",
            threshold: 5,
            rows: [
                {
                    origin: [3029, 3217, 0],
                    destination: [2956, 3146, 0],
                    option: "Travel",
                    target: "Captain Tobias",
                    objectId: 14979,
                    label: "Musa Point",
                },
                {
                    origin: [2543, 3167, 0],
                    destination: undefined,
                    option: "Travel",
                    target: "Spirit tree",
                    objectId: 26261,
                    label: undefined,
                },
                {
                    origin: undefined,
                    destination: [2542, 3170, 0],
                    label: "1: Tree Gnome Village",
                },
            ],
        });
    });

    it("handles files with a different column order", () => {
        const tsv = ["# Destination\tOrigin\tDisplay info", "3213 3424 0\t\tVarrock Teleport"].join(
            "\n",
        );
        expect(parseTransportTsv("teleportation_spells.tsv", tsv).rows).toEqual([
            { origin: undefined, destination: [3213, 3424, 0], label: "Varrock Teleport" },
        ]);
    });
});
