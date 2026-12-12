import { Camera } from "./Camera";
import { screenToTile } from "./ScreenToTile";

describe("screenToTile", () => {
    const flatGround = () => 0;

    it("finds the tile the camera looks at in the middle of the screen", () => {
        for (const [pitch, yaw] of [
            [-245, 0],
            [-400, 512],
            [-300, 1700],
        ]) {
            const camera = new Camera(100.5, -10, 200.5, pitch, yaw);
            camera.update(800, 600);

            // Where the look direction meets the ground (y = 0).
            const dir = Camera.getDirection(pitch, yaw);
            const t = (0 - camera.pos[1]) / dir[1];
            const expected = {
                x: Math.floor(camera.pos[0] + dir[0] * t),
                y: Math.floor(camera.pos[2] + dir[2] * t),
            };

            const tile = screenToTile(400, 300, 800, 600, camera.viewProjMatrix, 0, flatGround);
            expect(tile).toEqual(expected);
        }
    });

    it("returns undefined over unloaded terrain", () => {
        const camera = new Camera(100.5, -10, 200.5, -245, 0);
        camera.update(800, 600);
        expect(
            screenToTile(400, 300, 800, 600, camera.viewProjMatrix, 0, () => undefined),
        ).toBeUndefined();
    });
});
