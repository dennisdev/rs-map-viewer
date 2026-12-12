import { mat4, vec3, vec4 } from "gl-matrix";

import { GroundHeight } from "./CameraFlight";

/** How far (tiles) along the view ray to look for the ground. */
const MAX_DISTANCE = 256;
const STEP = 0.25;

const inverse = mat4.create();
const near = vec4.create();
const far = vec4.create();

/**
 * The world tile under a screen point: the view ray is stepped until it goes
 * below the terrain of `plane` (world units, negative y is up). Returns
 * undefined over unloaded terrain or the sky.
 */
export function screenToTile(
    screenX: number,
    screenY: number,
    width: number,
    height: number,
    viewProjMatrix: mat4,
    plane: number,
    getGroundHeight: GroundHeight,
): { x: number; y: number } | undefined {
    if (width <= 0 || height <= 0 || !mat4.invert(inverse, viewProjMatrix)) {
        return undefined;
    }
    const ndcX = (screenX / width) * 2 - 1;
    const ndcY = 1 - (screenY / height) * 2;
    unproject(ndcX, ndcY, -1, near);
    unproject(ndcX, ndcY, 1, far);

    const origin = vec3.fromValues(near[0], near[1], near[2]);
    const direction = vec3.normalize(
        vec3.create(),
        vec3.fromValues(far[0] - near[0], far[1] - near[1], far[2] - near[2]),
    );
    const point = vec3.create();
    for (let distance = 0; distance < MAX_DISTANCE; distance += STEP) {
        vec3.scaleAndAdd(point, origin, direction, distance);
        const ground = getGroundHeight(point[0], point[2], plane);
        if (ground !== undefined && point[1] >= ground) {
            return { x: Math.floor(point[0]), y: Math.floor(point[2]) };
        }
    }
    return undefined;
}

function unproject(x: number, y: number, z: number, out: vec4): void {
    vec4.transformMat4(out, vec4.fromValues(x, y, z, 1), inverse);
    vec4.scale(out, out, 1 / out[3]);
}
