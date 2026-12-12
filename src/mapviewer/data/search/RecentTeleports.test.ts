import { addRecentTeleport, loadRecentTeleports } from "./RecentTeleports";

describe("recent teleports", () => {
    beforeEach(() => localStorage.clear());

    it("keeps the latest first, without duplicates", () => {
        const varrock = { label: "Varrock", x: 3213, y: 3424, plane: 0 };
        const falador = { label: "Falador", x: 2964, y: 3378, plane: 0 };
        addRecentTeleport(varrock);
        addRecentTeleport(falador);
        expect(addRecentTeleport(varrock)).toEqual([varrock, falador]);
        expect(loadRecentTeleports()).toEqual([varrock, falador]);
    });

    it("keeps at most eight", () => {
        for (let i = 0; i < 10; i++) {
            addRecentTeleport({ label: `Place ${i}`, x: i, y: i, plane: 0 });
        }
        expect(loadRecentTeleports()).toHaveLength(8);
        expect(loadRecentTeleports()[0].label).toBe("Place 9");
    });
});
