import { memo } from "react";

/** A toggleable layer of shapes drawn over the world map, in world tile coordinates. */
export interface WorldMapOverlay {
    name: string;
    color: string;
    /** Polygons as flat [x0, y0, x1, y1, ...]. */
    polygons?: number[][];
    /** Segments as [x0, y0, x1, y1]. */
    lines?: number[][];
    /** Labels drawn when zoomed in. */
    labels?: { text: string; x: number; y: number }[];
}

/** Tile size (pixels) from which labels are drawn. */
const LABEL_MIN_TILE_SIZE = 3;

interface WorldMapOverlaysProps {
    overlays: WorldMapOverlay[];
    width: number;
    height: number;
    /** World tile at the center of the map. */
    centerX: number;
    centerY: number;
    tileSize: number;
}

/**
 * Draws overlays with an SVG transform from world tiles to screen pixels (the
 * world map's y axis points up), so panning and zooming only update the
 * transform; the shapes themselves are memoized.
 */
export function WorldMapOverlays({
    overlays,
    width,
    height,
    centerX,
    centerY,
    tileSize,
}: WorldMapOverlaysProps): JSX.Element {
    const halfTile = tileSize / 2;
    const left = width / 2 - centerX * tileSize - halfTile;
    const bottom = height - height / 2 + centerY * tileSize + halfTile;
    const toScreenX = (x: number) => left + x * tileSize;
    const toScreenY = (y: number) => bottom - y * tileSize;

    return (
        <svg className="worldmap-overlay" width={width} height={height}>
            <g transform={`translate(${left} ${bottom}) scale(${tileSize} ${-tileSize})`}>
                {overlays.map((overlay) => (
                    <OverlayShapes key={overlay.name} overlay={overlay} />
                ))}
            </g>
            {tileSize >= LABEL_MIN_TILE_SIZE &&
                overlays.flatMap((overlay) =>
                    (overlay.labels ?? [])
                        .map((label) => ({
                            ...label,
                            sx: toScreenX(label.x),
                            sy: toScreenY(label.y),
                        }))
                        .filter((l) => l.sx >= 0 && l.sx <= width && l.sy >= 0 && l.sy <= height)
                        .map((label, i) => (
                            <text
                                key={`${overlay.name}-${i}`}
                                className="worldmap-overlay-label"
                                x={label.sx}
                                y={label.sy}
                                fill={overlay.color}
                            >
                                {label.text}
                            </text>
                        )),
                )}
        </svg>
    );
}

const OverlayShapes = memo(function OverlayShapes({ overlay }: { overlay: WorldMapOverlay }) {
    return (
        <g stroke={overlay.color} fill={overlay.color}>
            {overlay.polygons?.map((points, i) => (
                <polygon
                    key={i}
                    points={points.join(" ")}
                    fillOpacity={0.15}
                    strokeWidth={1.5}
                    vectorEffect="non-scaling-stroke"
                />
            ))}
            {overlay.lines?.map(([x0, y0, x1, y1], i) => (
                <line
                    key={i}
                    x1={x0}
                    y1={y0}
                    x2={x1}
                    y2={y1}
                    strokeOpacity={0.45}
                    strokeWidth={1.5}
                    vectorEffect="non-scaling-stroke"
                />
            ))}
        </g>
    );
});
