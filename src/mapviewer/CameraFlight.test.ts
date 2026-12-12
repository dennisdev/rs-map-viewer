import { vec3 } from "gl-matrix";

import { CameraFlight } from "./CameraFlight";

describe("CameraFlight", () => {
    const run = (flight: CameraFlight, position: vec3, until: number) => {
        let now = 0;
        while (flight.update(now, position) && now < until) {
            now += 16;
        }
        return now;
    };

    it("flies to a nearby tile and keeps the height above its ground", () => {
        const position = vec3.fromValues(100.5, -12, 100.5);
        const ground = (x: number) => (x > 110 ? -5 : 0);
        const flight = new CameraFlight(position, { x: 120, y: 100, plane: 0 }, -12, ground, 0);

        flight.update(300, position);
        // Mid-flight: between both ends, above the straight line (arc).
        expect(position[0]).toBeGreaterThan(100.5);
        expect(position[0]).toBeLessThan(120.5);

        run(flight, position, 5000);
        expect(Array.from(position)).toEqual([120.5, -17, 100.5]);
    });

    it("jumps to far tiles, then settles once the terrain is loaded", () => {
        const position = vec3.fromValues(100.5, -12, 100.5);
        let loaded = false;
        const flight = new CameraFlight(
            position,
            { x: 3000, y: 3000, plane: 1 },
            -10,
            (_x, _y, plane) => (loaded ? -3 * plane : undefined),
            0,
        );

        flight.update(0, position);
        expect([position[0], position[1], position[2]]).toEqual([3000.5, -12, 3000.5]);

        loaded = true;
        run(flight, position, 5000);
        expect(position[1]).toBe(-13);
    });
});
