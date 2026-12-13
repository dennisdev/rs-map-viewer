import { vec3 } from "gl-matrix";

import { CameraView } from "./Camera";
import { DurationMode, EasingMode, LoopMode } from "./CameraTrack";

/** Authoring state for the camera recorder, persisted across sessions via URL. */
export interface RecordingConfig {
    durationMode: DurationMode;
    /** Total duration (seconds) for the TOTAL_* modes. */
    duration: number;
    /** Per-segment durations (seconds) for the PER_SEGMENT mode. */
    segmentDurations: number[];
    smoothing: number;
    easing: EasingMode;
    loopMode: LoopMode;
    speed: number;
    keyframes: CameraView[];
}

const DEFAULT_DURATION_MODE = DurationMode.TOTAL_EVEN;
const DEFAULT_DURATION = 10;
const DEFAULT_SMOOTHING = 1;
const DEFAULT_EASING = EasingMode.EASE_IN_OUT;
const DEFAULT_LOOP_MODE = LoopMode.ONCE;
const DEFAULT_SPEED = 1;

export function createDefaultRecordingConfig(): RecordingConfig {
    return {
        durationMode: DEFAULT_DURATION_MODE,
        duration: DEFAULT_DURATION,
        segmentDurations: [],
        smoothing: DEFAULT_SMOOTHING,
        easing: DEFAULT_EASING,
        loopMode: DEFAULT_LOOP_MODE,
        speed: DEFAULT_SPEED,
        keyframes: [],
    };
}

/**
 * Compact URL codec: the recording is packed into a single `r` query param as
 * JSON, emitting only non-default fields to keep URLs short. Returns undefined
 * when everything is default (nothing worth persisting).
 */
export function serializeRecordingConfig(config: RecordingConfig): string | undefined {
    const round = (value: number, digits: number) => +value.toFixed(digits);
    const data: Record<string, unknown> = {};
    if (config.durationMode !== DEFAULT_DURATION_MODE) data.m = config.durationMode;
    if (config.duration !== DEFAULT_DURATION) data.d = config.duration;
    if (config.segmentDurations.length > 0) {
        data.sd = config.segmentDurations.map((x) => round(x, 3));
    }
    if (config.smoothing !== DEFAULT_SMOOTHING) data.sm = round(config.smoothing, 3);
    if (config.easing !== DEFAULT_EASING) data.e = config.easing;
    if (config.loopMode !== DEFAULT_LOOP_MODE) data.l = config.loopMode;
    if (config.speed !== DEFAULT_SPEED) data.sp = round(config.speed, 3);
    if (config.keyframes.length > 0) {
        data.k = config.keyframes.map((kf) => [
            round(kf.position[0], 1),
            round(kf.position[1], 1),
            round(kf.position[2], 1),
            kf.pitch | 0,
            kf.yaw | 0,
            round(kf.fov, 1),
            round(kf.orthoZoom, 1),
        ]);
    }
    return Object.keys(data).length > 0 ? JSON.stringify(data) : undefined;
}

export function deserializeRecordingConfig(encoded: string | null): RecordingConfig | undefined {
    if (!encoded) {
        return undefined;
    }
    try {
        const data = JSON.parse(encoded);
        const keyframes: CameraView[] = Array.isArray(data.k)
            ? data.k.map((kf: number[]) => ({
                  position: vec3.fromValues(+(kf[0] ?? 0), +(kf[1] ?? 0), +(kf[2] ?? 0)),
                  pitch: kf[3] | 0,
                  yaw: kf[4] | 0,
                  fov: +(kf[5] ?? 90),
                  orthoZoom: +(kf[6] ?? 15),
              }))
            : [];
        return {
            durationMode: data.m ?? DEFAULT_DURATION_MODE,
            duration: data.d ?? DEFAULT_DURATION,
            segmentDurations: Array.isArray(data.sd) ? data.sd.map(Number) : [],
            smoothing: data.sm ?? DEFAULT_SMOOTHING,
            easing: data.e ?? DEFAULT_EASING,
            loopMode: data.l ?? DEFAULT_LOOP_MODE,
            speed: data.sp ?? DEFAULT_SPEED,
            keyframes,
        };
    } catch {
        return undefined;
    }
}
