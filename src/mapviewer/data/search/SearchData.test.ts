import { buildNpcSearch } from "./SearchData";

describe("buildNpcSearch", () => {
    const locations = [
        { name: "Lumbridge", x: 3222, y: 3218 },
        { name: "Goblin Village", x: 2956, y: 3505 },
    ];

    it("clusters spawns of an NPC into labelled places", () => {
        const npcs = buildNpcSearch(
            [
                { id: 3029, name: "Goblin", x: 2955, y: 3500, level: 0 },
                { id: 3029, name: "Goblin", x: 2960, y: 3510, level: 0 },
                { id: 3029, name: "Goblin", x: 3245, y: 3240, level: 0 },
                { id: 3106, name: "Hans", x: 3221, y: 3218, level: 0 },
                { id: 3106, name: "Hans", x: 3221, y: 3218, level: 1 },
                { id: 1, name: "null", x: 0, y: 0, level: 0 },
                { id: 2, x: 0, y: 0, level: 0 },
            ],
            locations,
        );
        expect(npcs.map((n) => n.name)).toEqual(["Goblin", "Hans"]);
        expect(npcs[0].places).toEqual([
            { label: "Goblin Village", x: 2955, y: 3500, plane: 0 },
            { label: "Lumbridge", x: 3245, y: 3240, plane: 0 },
        ]);
        // Same tile on another floor is another place.
        expect(npcs[1].places.map((p) => p.plane)).toEqual([0, 1]);
    });

    it("falls back to coordinates far from any location", () => {
        const [npc] = buildNpcSearch(
            [{ id: 1, name: "Hermit", x: 100, y: 100, level: 0 }],
            locations,
        );
        expect(npc.places[0].label).toBe("(100, 100)");
    });
});
