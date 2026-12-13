import { mat4 } from "gl-matrix";
import { DrawCall, App as PicoApp, PicoGL, Program, VertexArray, VertexBuffer } from "picogl";

import { CameraPathGeometry } from "../MapViewerRenderer";

// Vivid, high-contrast colours (overlay is drawn opaque, always-on-top).
const PATH_COLOR = new Float32Array([1.0, 0.82, 0.2, 1.0]); // amber
const DOT_COLOR = new Float32Array([1.0, 0.65, 0.1, 1.0]); // orange
const KEYFRAME_COLOR = new Float32Array([0.25, 0.85, 1.0, 1.0]); // cyan
const AIM_COLOR = new Float32Array([1.0, 0.3, 0.85, 1.0]); // pink

const DOT_POINT_SIZE = 7.0;
const KEYFRAME_POINT_SIZE = 20.0;
const AIM_TIP_SIZE = 9.0;

interface Pass {
    primitive: GLenum;
    color: Float32Array;
    pointSize: number;
}

interface Layer {
    buffer: VertexBuffer;
    array: VertexArray;
    drawCalls: DrawCall[];
}

/**
 * Draws the authored camera rail in world space, on top of the scene (it is
 * rendered after the frame with depth testing disabled). Owned by the WebGL
 * renderer and drawn each frame while visible (while playback is paused).
 *
 * Layers, in draw order:
 *  - the spatially sampled path as a 1px line strip,
 *  - a dot trail sampled at equal *time* intervals, so dot density shows the
 *    camera speed (slow zones bunch up, fast zones spread out),
 *  - a short aim segment per keyframe showing where the camera looks,
 *  - the keyframe markers.
 */
export class CameraTrackOverlay {
    private layers: Layer[] = [];
    private visible = true;

    constructor(
        private readonly app: PicoApp,
        private readonly program: Program,
    ) {}

    setVisible(visible: boolean): void {
        this.visible = visible;
    }

    setPath(geometry: CameraPathGeometry): void {
        this.dispose();
        this.addLayer(geometry.path, [
            { primitive: PicoGL.LINE_STRIP, color: PATH_COLOR, pointSize: 1 },
        ]);
        this.addLayer(geometry.dots, [
            { primitive: PicoGL.POINTS, color: DOT_COLOR, pointSize: DOT_POINT_SIZE },
        ]);
        // Aims are [keyframe, tip] vertex pairs: a segment per pair plus a dot on
        // each vertex (the keyframe marker drawn next covers the start dot).
        this.addLayer(geometry.aims, [
            { primitive: PicoGL.LINES, color: AIM_COLOR, pointSize: 1 },
            { primitive: PicoGL.POINTS, color: AIM_COLOR, pointSize: AIM_TIP_SIZE },
        ]);
        this.addLayer(geometry.keyframes, [
            { primitive: PicoGL.POINTS, color: KEYFRAME_COLOR, pointSize: KEYFRAME_POINT_SIZE },
        ]);
    }

    render(viewProjMatrix: mat4): void {
        if (!this.visible) {
            return;
        }
        for (const layer of this.layers) {
            for (const drawCall of layer.drawCalls) {
                drawCall.uniform("u_viewProjMatrix", viewProjMatrix as Float32Array).draw();
            }
        }
    }

    dispose(): void {
        for (const layer of this.layers) {
            layer.buffer.delete();
            layer.array.delete();
        }
        this.layers = [];
    }

    private addLayer(positions: Float32Array, passes: Pass[]): void {
        if (positions.length === 0) {
            return;
        }
        const buffer = this.app.createVertexBuffer(PicoGL.FLOAT, 3, positions);
        const array = this.app.createVertexArray().vertexAttributeBuffer(0, buffer);
        const drawCalls = passes.map((pass) =>
            this.app
                .createDrawCall(this.program, array)
                .primitive(pass.primitive)
                .uniform("u_color", pass.color)
                .uniform("u_pointSize", pass.pointSize),
        );
        this.layers.push({ buffer, array, drawCalls });
    }
}
