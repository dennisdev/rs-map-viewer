import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Joystick } from "react-joystick-component";
import { useSearchParams } from "react-router-dom";

import { RendererCanvas } from "../components/renderer/RendererCanvas";
import { OsrsLoadingBar } from "../components/rs/loading/OsrsLoadingBar";
import { OsrsMenu, OsrsMenuProps } from "../components/rs/menu/OsrsMenu";
import { MinimapContainer } from "../components/rs/minimap/MinimapContainer";
import { MusicLibraryModal } from "../components/rs/music/MusicLibraryModal";
import { MusicPlayer } from "../components/rs/music/MusicPlayer";
import { TeleportModal } from "../components/rs/teleport/TeleportModal";
import { TransportChoicesModal } from "../components/rs/teleport/TransportChoicesModal";
import { WorldMapModal } from "../components/rs/worldmap/WorldMapModal";
import { WorldMapOverlay } from "../components/rs/worldmap/WorldMapOverlay";
import { RS_TO_DEGREES } from "../rs/MathConstants";
import { DownloadProgress } from "../rs/cache/CacheFiles";
import { formatBytes } from "../util/BytesUtil";
import { isTouchDevice } from "../util/DeviceUtil";
import { MapViewer } from "./MapViewer";
import "./MapViewerContainer.css";
import { MapViewerControls } from "./MapViewerControls";
import { MapViewerRenderer } from "./MapViewerRenderer";
import { Destination } from "./data/search/RecentTeleports";
import { Teleport, TransportEdge, TransportMapLinks } from "./data/transports/Transport";
import { MusicTrack } from "./music/MusicTrackIndex";
import { useWorldMusic } from "./music/useWorldMusic";

const NO_EDGES: TransportEdge[] = [];

interface MapViewerContainerProps {
    mapViewer: MapViewer;
}

export function MapViewerContainer({ mapViewer }: MapViewerContainerProps): JSX.Element {
    const [searchParams, setSearchParams] = useSearchParams();

    const [renderer, setRenderer] = useState<MapViewerRenderer>(mapViewer.renderer);

    const [downloadProgress, setDownloadProgress] = useState<DownloadProgress>();

    const [hideUi, setHideUi] = useState(false);
    const [fps, setFps] = useState(0);
    const [cameraYaw, setCameraYaw] = useState(mapViewer.camera.getYaw());
    const [isWorldMapOpen, setWorldMapOpen] = useState<boolean>(false);
    const [isMusicLibraryOpen, setMusicLibraryOpen] = useState(false);
    const [cameraPathPlaying, setCameraPathPlaying] = useState(false);
    const [isTeleportOpen, setTeleportOpen] = useState(false);
    const [teleports, setTeleports] = useState<Teleport[]>([]);
    const [transportLinks, setTransportLinks] = useState<TransportMapLinks>();
    const [transportChoices, setTransportChoices] = useState(mapViewer.transportChoices);

    const [menuProps, setMenuProps] = useState<OsrsMenuProps | undefined>(undefined);

    const requestRef = useRef<number | undefined>(undefined);

    const animate = (time: DOMHighResTimeStamp) => {
        // Wait for 200ms before updating search params
        if (
            mapViewer.needsSearchParamUpdate &&
            performance.now() - mapViewer.lastTimeSearchParamsUpdated > 200
        ) {
            setSearchParams(mapViewer.getSearchParams(), { replace: true });
            mapViewer.needsSearchParamUpdate = false;
            console.log("Updated search params");
        }

        if (!hideUi) {
            setFps(Math.round(renderer.stats.frameTimeFps));
            setCameraYaw(mapViewer.camera.getYaw());
        }

        if (mapViewer.menuEntries.length > 0 && mapViewer.menuX !== -1 && mapViewer.menuY !== -1) {
            setMenuProps({
                x: mapViewer.menuX,
                y: mapViewer.menuY,
                tooltip: !mapViewer.menuOpen,
                entries: mapViewer.menuEntries,
                debugId: mapViewer.debugId,
            });
        } else {
            setMenuProps(undefined);
        }

        setCameraPathPlaying(mapViewer.cameraPathPlaying);
        // Set by transport menu options (outside React) to show a destination picker.
        setTransportChoices(mapViewer.transportChoices);

        requestRef.current = requestAnimationFrame(animate);
    };

    useEffect(() => {
        requestRef.current = requestAnimationFrame(animate);
        return () => cancelAnimationFrame(requestRef.current!);
    }, [searchParams, hideUi]);

    const resetCameraYaw = useCallback(() => {
        mapViewer.camera.setYaw(0);
    }, [mapViewer]);

    const openWorldMap = useCallback(() => {
        setWorldMapOpen(true);
    }, []);

    const closeWorldMap = useCallback(() => {
        setWorldMapOpen(false);
        renderer.canvas.focus();
    }, [renderer]);

    const onMapClicked = useCallback(
        (x: number, y: number) => {
            mapViewer.teleportTo(Math.floor(x), Math.floor(y));
            closeWorldMap();
        },
        [mapViewer, closeWorldMap],
    );

    const getMapPosition = useCallback(() => {
        const x = mapViewer.camera.getPosX();
        const y = mapViewer.camera.getPosZ();

        return {
            x,
            y,
        };
    }, [mapViewer]);

    const music = useWorldMusic(getMapPosition);

    const worldMapOverlays = useMemo(
        () => [
            createMusicAreaOverlay(music.tracks),
            ...(transportLinks ? [createTransportOverlay(transportLinks)] : []),
        ],
        [music.tracks, transportLinks],
    );
    useEffect(() => {
        mapViewer
            .loadTransportIndex()
            .then((index) => {
                setTeleports(index.getTeleports());
                setTransportLinks(index.getMapLinks());
            })
            .catch(() => {});
    }, [mapViewer]);

    const openTeleport = useCallback(() => setTeleportOpen(true), []);

    const closeTeleport = useCallback(() => {
        setTeleportOpen(false);
        renderer.canvas.focus();
    }, [renderer]);

    const onTeleport = useCallback(
        ({ x, y, plane }: Destination) => {
            mapViewer.teleportTo(x, y, plane);
            closeTeleport();
        },
        [mapViewer, closeTeleport],
    );

    // T opens the teleport panel (unless typing somewhere).
    useEffect(() => {
        const onKeyDown = (e: KeyboardEvent) => {
            const target = e.target as HTMLElement | null;
            const typing =
                target?.tagName === "INPUT" ||
                target?.tagName === "TEXTAREA" ||
                target?.isContentEditable;
            if (e.code === "KeyT" && !typing && !e.ctrlKey && !e.metaKey && !e.altKey) {
                e.preventDefault();
                setTeleportOpen(true);
            }
        };
        document.addEventListener("keydown", onKeyDown);
        return () => document.removeEventListener("keydown", onKeyDown);
    }, []);

    const closeTransportChoices = useCallback(() => {
        mapViewer.transportChoices = undefined;
        renderer.canvas.focus();
    }, [mapViewer, renderer]);

    const openMusicLibrary = useCallback(() => setMusicLibraryOpen(true), []);

    const closeMusicLibrary = useCallback(() => {
        setMusicLibraryOpen(false);
        renderer.canvas.focus();
    }, [renderer]);

    const loadMapImageUrl = useCallback(
        (mapX: number, mapY: number) => {
            return mapViewer.getMapImageUrl(mapX, mapY, false);
        },
        [mapViewer],
    );

    const loadMinimapImageUrl = useCallback(
        (mapX: number, mapY: number) => {
            return mapViewer.getMapImageUrl(mapX, mapY, true);
        },
        [mapViewer],
    );

    let loadingBarOverlay: JSX.Element | undefined = undefined;
    if (downloadProgress) {
        const formattedCacheSize = formatBytes(downloadProgress.total);
        const progress = ((downloadProgress.current / downloadProgress.total) * 100) | 0;
        loadingBarOverlay = (
            <div className="overlay-container max-height">
                <OsrsLoadingBar
                    text={`Downloading cache (${formattedCacheSize})`}
                    progress={progress}
                />
            </div>
        );
    }

    return (
        <div className="max-height">
            {loadingBarOverlay}

            {menuProps && <OsrsMenu {...menuProps} />}

            <MapViewerControls
                renderer={renderer}
                hideUi={hideUi}
                setRenderer={setRenderer}
                setHideUi={setHideUi}
                setDownloadProgress={setDownloadProgress}
            />

            {!hideUi && (
                <span>
                    <div className="hud left-top">
                        <MinimapContainer
                            yawDegrees={(2047 - cameraYaw) * RS_TO_DEGREES}
                            onCompassClick={resetCameraYaw}
                            onWorldMapClick={openWorldMap}
                            getPosition={getMapPosition}
                            loadMapImageUrl={loadMinimapImageUrl}
                        />

                        <div className="fps-counter content-text">{fps}</div>
                        <div className="fps-counter content-text">{mapViewer.debugText}</div>
                        <button
                            className="teleport-button rs-border rs-background content-text"
                            onClick={openTeleport}
                            title="Teleport (T)"
                        >
                            Teleport
                        </button>
                    </div>
                    <WorldMapModal
                        isOpen={isWorldMapOpen}
                        onRequestClose={closeWorldMap}
                        onDoubleClick={onMapClicked}
                        getPosition={getMapPosition}
                        loadMapImageUrl={loadMapImageUrl}
                        overlays={worldMapOverlays}
                    />
                    {!cameraPathPlaying && (
                        <MusicPlayer music={music} onOpenLibrary={openMusicLibrary} />
                    )}
                    <TeleportModal
                        isOpen={isTeleportOpen}
                        teleports={teleports}
                        npcSpawns={mapViewer.npcSpawns}
                        onTeleport={onTeleport}
                        onRequestClose={closeTeleport}
                    />
                    <TransportChoicesModal
                        edges={transportChoices?.edges ?? NO_EDGES}
                        title={transportChoices?.title ?? ""}
                        onTeleport={onTeleport}
                        onRequestClose={closeTransportChoices}
                    />
                    <MusicLibraryModal
                        isOpen={isMusicLibraryOpen}
                        tracks={music.tracks}
                        currentTrack={music.state.track}
                        onRequestClose={closeMusicLibrary}
                        onSelect={music.playTrack}
                    />
                </span>
            )}

            {!hideUi && isTouchDevice && (
                <div className="joystick-container left">
                    <Joystick
                        size={75}
                        baseColor="#181C20"
                        stickColor="#007BFF"
                        stickSize={40}
                        move={mapViewer.inputManager.onPositionJoystickMove}
                        stop={mapViewer.inputManager.onPositionJoystickStop}
                    ></Joystick>
                </div>
            )}
            {!hideUi && isTouchDevice && (
                <div className="joystick-container right">
                    <Joystick
                        size={75}
                        baseColor="#181C20"
                        stickColor="#007BFF"
                        stickSize={40}
                        move={mapViewer.inputManager.onCameraJoystickMove}
                        stop={mapViewer.inputManager.onCameraJoystickStop}
                    ></Joystick>
                </div>
            )}

            <RendererCanvas renderer={renderer} />
        </div>
    );
}

/** Long transport links and network stops (fairy rings, spirit trees, ...). */
function createTransportOverlay({ lines, stops }: TransportMapLinks): WorldMapOverlay {
    const square = (x: number, y: number) => [
        x - 1,
        y - 1,
        x + 2,
        y - 1,
        x + 2,
        y + 2,
        x - 1,
        y + 2,
    ];
    return {
        name: "Transports",
        color: "#4fc3f7",
        lines,
        polygons: stops.map((stop) => square(stop.x, stop.y)),
        labels: stops.map((stop) => ({ text: stop.label, x: stop.x + 0.5, y: stop.y + 2.5 })),
    };
}

/** Music areas for the world map; areas shared by several tracks are drawn once. */
function createMusicAreaOverlay(tracks: MusicTrack[]): WorldMapOverlay {
    const tracksByArea = new Map<string, { area: number[]; names: string[] }>();
    for (const track of tracks) {
        for (const area of track.areas ?? []) {
            const key = area.join(",");
            const entry = tracksByArea.get(key) ?? { area, names: [] };
            entry.names.push(track.name);
            tracksByArea.set(key, entry);
        }
    }
    const areas = [...tracksByArea.values()];
    return {
        name: "Music areas",
        color: "#ff981f",
        polygons: areas.map((a) => a.area),
        labels: areas.map(({ area, names }) => ({ text: names.join(", "), ...centroid(area) })),
    };
}

function centroid(points: number[]): { x: number; y: number } {
    let x = 0;
    let y = 0;
    for (let i = 0; i < points.length; i += 2) {
        x += points[i];
        y += points[i + 1];
    }
    const count = points.length / 2;
    return { x: x / count, y: y / count };
}
