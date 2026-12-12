import { vec3 } from "gl-matrix";

import { clamp, easeInOut, lerp } from "../util/MathUtil";

/** Farther than this (tiles), the camera jumps instead of flying over the map in between. */
const MAX_FLIGHT_DISTANCE = 160;
/** Peak height (tiles) of the flight arc, as a fraction of the distance. */
const ARC_HEIGHT_RATIO = 0.15;
const MAX_ARC_HEIGHT = 16;
/** Time to settle onto the destination floor once its terrain is loaded. */
const SETTLE_MS = 500;
/** Give up settling if the destination terrain doesn't load in time. */
const SETTLE_TIMEOUT_MS = 8000;

/** Ground height at a tile (world units, negative is up), if its terrain is loaded. */
export type GroundHeight = (x: number, y: number, plane: number) => number | undefined;

/**
 * Animates the camera to a tile: a short eased flight with an arc for nearby
 * destinations, a jump for far ones. The camera then settles at the same
 * height above the destination floor as it was above the ground it left.
 */
export class CameraFlight {
    private readonly duration: number;
    private readonly arcHeight: number;
    private settleStart?: number;
    private settleFromY = 0;

    constructor(
        private readonly from: vec3,
        /** Destination tile (x, y) and floor. */
        private readonly to: { x: number; y: number; plane: number },
        /** Height above the ground to keep (world units, negative is up). */
        private readonly heightAboveGround: number,
        private readonly getGroundHeight: GroundHeight,
        private readonly startTime: number,
    ) {
        const distance = Math.hypot(to.x - from[0], to.y - from[2]);
        this.duration = distance > MAX_FLIGHT_DISTANCE ? 0 : clamp(300 + distance * 6, 400, 1200);
        this.arcHeight =
            this.duration > 0 ? Math.min(distance * ARC_HEIGHT_RATIO, MAX_ARC_HEIGHT) : 0;
    }

    /** Moves `position` for the frame at `now`; returns false once the flight is over. */
    update(now: number, position: vec3): boolean {
        const t = this.duration > 0 ? clamp((now - this.startTime) / this.duration, 0, 1) : 1;
        const eased = easeInOut(t);
        const ground = this.getGroundHeight(this.to.x, this.to.y, this.to.plane);
        const targetY = ground === undefined ? undefined : ground + this.heightAboveGround;

        position[0] = lerp(this.from[0], this.to.x + 0.5, eased);
        position[2] = lerp(this.from[2], this.to.y + 0.5, eased);
        if (t < 1) {
            const y = lerp(this.from[1], targetY ?? this.from[1], eased);
            position[1] = y - this.arcHeight * Math.sin(Math.PI * t);
            return true;
        }

        if (targetY === undefined) {
            // Keep the altitude until the destination terrain loads.
            return now - this.startTime < this.duration + SETTLE_TIMEOUT_MS;
        }
        if (this.settleStart === undefined) {
            this.settleStart = now;
            this.settleFromY = position[1];
        }
        const s = clamp((now - this.settleStart) / SETTLE_MS, 0, 1);
        position[1] = lerp(this.settleFromY, targetY, easeInOut(s));
        return s < 1;
    }
}
