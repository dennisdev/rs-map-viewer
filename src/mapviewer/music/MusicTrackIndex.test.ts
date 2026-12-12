import { MusicTrack, MusicTrackIndex, matchesTrack, pointInPolygon } from "./MusicTrackIndex";
import { pickRandomTrack } from "./useWorldMusic";

const square = (x: number, y: number, size: number) => [
    x,
    y,
    x + size,
    y,
    x + size,
    y + size,
    x,
    y + size,
];

function track(name: string, area?: number[], extra: Partial<MusicTrack> = {}): MusicTrack {
    return { name, file: `${name}.ogg`, areas: area && [area], ...extra };
}

describe("pointInPolygon", () => {
    it("handles convex and concave polygons", () => {
        expect(pointInPolygon(5, 5, square(0, 0, 10))).toBe(true);
        expect(pointInPolygon(11, 5, square(0, 0, 10))).toBe(false);

        const lShape = [0, 0, 10, 0, 10, 4, 4, 4, 4, 10, 0, 10];
        expect(pointInPolygon(8, 2, lShape)).toBe(true);
        expect(pointInPolygon(2, 8, lShape)).toBe(true);
        expect(pointInPolygon(8, 8, lShape)).toBe(false);
    });
});

describe("MusicTrackIndex", () => {
    const lightness = track("Lightness", square(0, 0, 10));
    const scapeSoft = track("Scape Soft", square(0, 0, 10));
    const iceberg = track("Have an Ice Day", square(100, 100, 10));
    const noArea = track("Sea Shanty 2");
    const index = new MusicTrackIndex([lightness, scapeSoft, iceberg, noArea]);

    it("returns every track of overlapping areas", () => {
        expect(index.findTracksAt(5, 5)).toEqual([lightness, scapeSoft]);
        expect(index.findTracksAt(105, 105)).toEqual([iceberg]);
        expect(index.findTracksAt(50, 50)).toEqual([]);
    });

    it("matches any of a track's areas", () => {
        const harmony = track("Harmony", undefined, {
            areas: [square(0, 0, 10), square(500, 500, 10)],
        });
        const multi = new MusicTrackIndex([harmony]);
        expect(multi.findTracksAt(505, 505)).toEqual([harmony]);
        expect(multi.findNearestTracks(490, 490, 1)).toEqual([harmony]);
    });

    it("finds the nearest areas", () => {
        expect(index.findNearestTracks(95, 95, 1)).toEqual([iceberg]);
        expect(index.findNearestTracks(95, 95, 10)).toHaveLength(3);
    });
});

describe("matchesTrack", () => {
    const scapeMain = track("Scape Main", undefined, {
        aliases: ["Scape Theme"],
        composer: "Ian Taylor",
        location: "Login screen",
    });

    it("matches name, aliases, composer and location case-insensitively", () => {
        expect(matchesTrack(scapeMain, "scape")).toBe(true);
        expect(matchesTrack(scapeMain, "THEME")).toBe(true);
        expect(matchesTrack(scapeMain, "ian")).toBe(true);
        expect(matchesTrack(scapeMain, "login")).toBe(true);
        expect(matchesTrack(scapeMain, "harmony")).toBe(false);
    });
});

describe("pickRandomTrack", () => {
    const a = track("A");
    const b = track("B");

    it("avoids the previous track when there is a choice", () => {
        for (let i = 0; i < 20; i++) {
            expect(pickRandomTrack([a, b], a)).toBe(b);
        }
    });

    it("repeats a lone track", () => {
        expect(pickRandomTrack([a], a)).toBe(a);
    });
});
