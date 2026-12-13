import { vec3 } from "gl-matrix";

import { EasingMode, LoopMode } from "./CameraTrack";
import {
    createDefaultRecordingConfig,
    deserializeRecordingConfig,
    serializeRecordingConfig,
} from "./RecordingConfig";

describe("RecordingConfig URL codec", () => {
    it("does not serialize a default config", () => {
        expect(serializeRecordingConfig(createDefaultRecordingConfig())).toBeUndefined();
    });

    it("round-trips keyframes and non-default settings", () => {
        const config = {
            ...createDefaultRecordingConfig(),
            easing: EasingMode.LINEAR,
            loopMode: LoopMode.PINGPONG,
            speed: 1.5,
            segmentDurations: [2, 3.25],
            keyframes: [
                {
                    position: vec3.fromValues(3200.25, -12, 3400),
                    pitch: -245,
                    yaw: 1862,
                    fov: 90,
                    orthoZoom: 15,
                },
            ],
        };
        const decoded = deserializeRecordingConfig(serializeRecordingConfig(config)!);
        expect(decoded).toMatchObject({
            easing: EasingMode.LINEAR,
            loopMode: LoopMode.PINGPONG,
            speed: 1.5,
            segmentDurations: [2, 3.25],
        });
        const [x, y, z] = decoded!.keyframes[0].position;
        expect(x).toBeCloseTo(3200.3, 3);
        expect([y, z]).toEqual([-12, 3400]);
        expect(decoded!.keyframes[0].yaw).toBe(1862);
    });

    it("ignores malformed input", () => {
        expect(deserializeRecordingConfig("{not json")).toBeUndefined();
        expect(deserializeRecordingConfig(null)).toBeUndefined();
    });
});
