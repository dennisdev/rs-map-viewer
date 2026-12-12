import { readFileSync } from "node:fs";

import { TransportNetworkData, WorldDataFile } from "../WorldData";
import {
    TransportEdge,
    TransportIndex,
    buildTransportChoices,
    matchActionsToTransports,
    pickDestination,
} from "./Transport";

describe("TransportIndex", () => {
    it("finds concrete edges by object id within the clicked map square", () => {
        const index = new TransportIndex([
            {
                name: "Ships",
                threshold: 0,
                rows: [
                    {
                        origin: [3029, 3217, 0],
                        destination: [2956, 3146, 0],
                        option: "Travel",
                        target: "Captain Tobias",
                        objectId: 14979,
                        label: "Musa Point",
                    },
                ],
            },
        ]);

        // 3029 >> 6 = 47, 3217 >> 6 = 50.
        const edges = index.findEdgesFromObject(14979, 47, 50);
        expect(edges).toHaveLength(1);
        expect(edges[0]).toMatchObject({
            destination: [2956, 3146, 0],
            label: "Musa Point",
            network: "Ships",
        });
        expect(index.findEdgesFromObject(14979, 0, 0)).toEqual([]);
    });

    it("connects network origins to every destination but their own", () => {
        const index = new TransportIndex([
            {
                name: "Spirit Trees",
                threshold: 5,
                rows: [
                    { origin: [2543, 3167, 0], option: "Travel", objectId: 26261 },
                    { origin: [2460, 3444, 0], option: "Travel", objectId: 26260 },
                    { destination: [2542, 3170, 0], label: "1: Tree Gnome Village" },
                    { destination: [2461, 3444, 0], label: "2: Gnome Stronghold" },
                ],
            },
        ]);

        const label = (edges: TransportEdge[]) => edges.map((e) => e.label);
        expect(label(index.findEdgesFromObject(26261, 39, 49))).toEqual(["2: Gnome Stronghold"]);
        expect(label(index.findEdgesFromObject(26260, 38, 53))).toEqual(["1: Tree Gnome Village"]);
    });

    it("lists destinations without a fixed origin as teleports", () => {
        const index = new TransportIndex([
            {
                name: "Teleportation Spells",
                threshold: 0,
                rows: [
                    { destination: [3213, 3424, 0], label: "Varrock Teleport" },
                    { destination: [3213, 3424, 0], label: "Varrock Teleport" },
                    { destination: [2964, 3378, 0] },
                ],
            },
        ]);
        expect(index.getTeleports().map((t) => t.label)).toEqual([
            "(2964, 3378)",
            "Varrock Teleport",
        ]);
    });

    it("loads the generated transport data", () => {
        const file: WorldDataFile<TransportNetworkData> = JSON.parse(
            readFileSync("public/data/transports.json", "utf8"),
        );
        const index = new TransportIndex(file.data);

        // The Port Sarim -> Musa Point ship (Captain Tobias) is in map square (47, 50).
        const edges = index.findEdgesFromObject(14979, 47, 50);
        expect(edges.some((e) => e.label === "Musa Point")).toBe(true);

        const teleports = index.getTeleports();
        expect(teleports.length).toBeGreaterThan(50);
        expect(teleports.some((t) => t.label.includes("Varrock Teleport"))).toBe(true);
    });
});

describe("buildTransportChoices", () => {
    function edge(destination: [number, number, number], label?: string): TransportEdge {
        return { origin: [0, 0, 0], destination, label, target: "Cavern", network: "Test" };
    }

    it("clusters nearby landing tiles into one choice", () => {
        // A cave entrance with several origin tiles landing close to each other.
        const choices = buildTransportChoices([
            edge([3232, 10351, 0]),
            edge([3232, 10351, 0]),
            edge([3243, 10351, 0]),
            edge([3233, 10332, 0]),
        ]);
        expect(choices).toHaveLength(1);
        expect(choices[0].label).toBe("Cavern");
        expect(choices[0].destinations).toHaveLength(3);
        expect(choices[0].destinations).toContainEqual(pickDestination(choices[0]));
    });

    it("keeps distant places apart and disambiguates shared labels", () => {
        const choices = buildTransportChoices([edge([1000, 1000, 0]), edge([2000, 2000, 0])]);
        expect(choices.map((c) => c.label)).toEqual(["Cavern (1000, 1000)", "Cavern (2000, 2000)"]);
    });

    it("does not cluster across planes", () => {
        const choices = buildTransportChoices([
            edge([3200, 3200, 0], "Ground floor"),
            edge([3200, 3200, 1], "First floor"),
        ]);
        expect(choices.map((c) => c.label)).toEqual(["First floor", "Ground floor"]);
    });
});

describe("matchActionsToTransports", () => {
    const edge = (option: string, target: string): TransportEdge => ({
        origin: [0, 0, 0],
        destination: [10, 10, 0],
        option,
        target,
        network: "Test",
    });

    it("matches multi-word options to the longest action", () => {
        const swing = edge("Swing", "across Monkeybars");
        const climbUp = edge("Climb-up", "Ladder");
        const { byAction, unmatched } = matchActionsToTransports(
            ["Climb", "Climb-up", "Swing-across", null],
            [swing, climbUp],
        );
        expect(byAction.get(1)).toEqual([climbUp]);
        expect(byAction.get(2)).toEqual([swing]);
        expect(byAction.has(0)).toBe(false);
        expect(unmatched.size).toBe(0);
    });

    it("keeps options that aren't actions", () => {
        const ship = edge("Port Sarim", "Captain Tobias");
        const { byAction, unmatched } = matchActionsToTransports(["Talk-to"], [ship]);
        expect(byAction.size).toBe(0);
        expect(unmatched.get("Port Sarim")).toEqual([ship]);
    });
});

describe("TransportIndex stations and map links", () => {
    const index = new TransportIndex([
        {
            name: "Fairy Rings",
            threshold: 0,
            rows: [
                {
                    origin: [2996, 3114, 0],
                    option: "Configure",
                    target: "Fairy ring",
                    objectId: 29495,
                },
                {
                    origin: [2412, 4434, 0],
                    option: "Configure",
                    target: "Fairy ring",
                    objectId: 29560,
                },
                { destination: [2996, 3114, 0], label: "AIQ" },
                { destination: [2412, 4434, 0], label: "Zanaris" },
            ],
        },
        {
            name: "Transports",
            threshold: 0,
            rows: [
                { origin: [3097, 3107, 0], destination: [3098, 3107, 0], objectId: 9398 },
                { origin: [3029, 3217, 0], destination: [2956, 3146, 0], objectId: 14979 },
                { origin: [3237, 3458, 0], destination: [3237, 9858, 0], objectId: 881 },
            ],
        },
    ]);

    it("finds network stations next to a tile", () => {
        const edges = index.findStationEdgesNear(2995, 3113, 0, 1);
        expect(edges.map((e) => e.label)).toEqual(["Zanaris"]);
        expect(index.findStationEdgesNear(2993, 3114, 0, 1)).toEqual([]);
        expect(index.findStationEdgesNear(2996, 3114, 1, 1)).toEqual([]);
    });

    it("draws long links and network stops, not doors or links underground", () => {
        expect(index.getMapLinks()).toEqual({
            lines: [[3029, 3217, 2956, 3146]],
            stops: [
                { x: 2996, y: 3114, label: "AIQ" },
                { x: 2412, y: 4434, label: "Zanaris" },
            ],
        });
    });
});
