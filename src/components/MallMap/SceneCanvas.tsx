import { mapPixelRatio } from './mapPerformance';
import { CAMERA_HEIGHT_DEFAULT, CAMERA_HEIGHT_GROUND } from './mapIconSize';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { OrbitControls } from '@react-three/drei';
import { MOUSE, TOUCH, Vector3 } from 'three';
import { STORE_LABELS_BY_FLOOR } from './storeLabelPlacements';
import { labelCenter } from './firstFloorStoreLabels';
import type { Group } from 'three';
import type { OrbitControls as OrbitControlsImpl } from 'three-stdlib';
import type { GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js';
import type { ApiEvacuationRoute, ApiRouteToStoreResponse, ApiRouteNode, ApiStore } from '@api/types';
import { FloorScene, type UpwardShaft } from './FloorScene';
import type { PlanMetrics } from './floorSceneUtils';
import FloorStackStage from './FloorStackStage';
import type { RouteCameraView } from './useRouteCamera';
import type { RouteAnimationStyle } from '@utils/routeAnimationStyle';
import { DEFAULT_MAP_ZOOM, MIN_MAP_ZOOM, MAX_MAP_ZOOM, type CameraConfig } from './mapCamera';

export { CAMERA_HEIGHT_DEFAULT, CAMERA_HEIGHT_GROUND } from './mapIconSize';

function CameraPointerInput({ manualInput }: { manualInput: React.RefObject<number> }) {
  const { gl } = useThree();

  useEffect(() => {
    const el = gl.domElement;
    const container = (el.parentElement as HTMLElement) ?? el;
    const pointers = new Map<number, [number, number]>();

    const setCursor = (value: string) => {
      if (value) container.style.setProperty('cursor', value, 'important');
      else container.style.removeProperty('cursor');
    };

    const onPointerDown = (e: PointerEvent) => {
      pointers.set(e.pointerId, [e.clientX, e.clientY]);
      if (e.button === 2) setCursor('crosshair');
      else if (e.button === 0) setCursor('grabbing');
      else if (e.button === 1) setCursor('ns-resize');
    };

    const onPointerMove = (e: PointerEvent) => {
      const start = pointers.get(e.pointerId);
      if (!start || Math.hypot(e.clientX - start[0], e.clientY - start[1]) < 3) return;
      pointers.set(e.pointerId, [e.clientX, e.clientY]);
      manualInput.current += 1;
    };

    const onWheel = (e: WheelEvent) => {
      if (e.deltaY) manualInput.current += 1;
    };

    const endPointer = (e: PointerEvent) => {
      pointers.delete(e.pointerId);
      if (pointers.size === 0) setCursor('');
    };

    const resetCursor = () => {
      pointers.clear();
      setCursor('');
    };

    el.addEventListener('pointerdown', onPointerDown);
    el.addEventListener('wheel', onWheel, { passive: true });
    window.addEventListener('pointermove', onPointerMove);
    window.addEventListener('pointerup', endPointer);
    window.addEventListener('pointercancel', endPointer);
    window.addEventListener('blur', resetCursor);

    return () => {
      el.removeEventListener('pointerdown', onPointerDown);
      el.removeEventListener('wheel', onWheel);
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', endPointer);
      window.removeEventListener('pointercancel', endPointer);
      window.removeEventListener('blur', resetCursor);
      resetCursor();
    };
  }, [gl, manualInput]);

  return null;
}

export function CameraController({
  activeFloor,
  controlsRef,
  justOpened,
  zoom,
  frozen = false,
  hasRoute = false,
}: {
  activeFloor: number;
  controlsRef: React.RefObject<OrbitControlsImpl | null>;
  justOpened?: boolean;
  zoom: number;
  frozen?: boolean;
  hasRoute?: boolean;
}) {
  const { camera } = useThree();

  // Зум колесом — к точке под курсором; +/- кнопки остаются зумом к центру (target).
  useEffect(() => {
    const apply = () => {
      const controls = controlsRef.current;
      if (!controls) return false;
      // three-stdlib supports zoomToCursor; keep it on so wheel zoom anchors to pointer.
      (controls as unknown as { zoomToCursor?: boolean }).zoomToCursor = true;
      return true;
    };
    if (apply()) return;
    const raf = requestAnimationFrame(() => {
      apply();
    });
    return () => cancelAnimationFrame(raf);
  }, [controlsRef, justOpened]);

  // 1) Первичный сброс камеры — только при justOpened.
  useEffect(() => {
    if (frozen || hasRoute || !justOpened) return;
    const controls = controlsRef.current;
    if (!controls) return;
    const y = activeFloor === 0 ? CAMERA_HEIGHT_GROUND : CAMERA_HEIGHT_DEFAULT;
    controls.target.set(0, 0, 0);
    camera.position.set(0, y * 2 / zoom, 0.001);
    camera.updateProjectionMatrix();
    controls.update();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [justOpened, activeFloor]);

  return null;
}

export interface SceneTransfer {
  gap: number;
  duration: number;
  direction: 'up' | 'down';
  onComplete: () => void;
}

function StoreFocusCamera({
  request, controlsRef, frozen, onZoomChange, activeFloor, route, manualInput,
}: {
  request: { x: number; z: number } | null;
  controlsRef: React.RefObject<OrbitControlsImpl | null>;
  frozen: boolean;
  activeFloor: number;
  onZoomChange?: (zoom: number) => void;
  route: ApiRouteToStoreResponse | null;
  manualInput: React.RefObject<number>;
}) {
  const baseHeight = activeFloor === 0 ? CAMERA_HEIGHT_GROUND : CAMERA_HEIGHT_DEFAULT;
  const invalidate = useThree(state => state.invalidate);
  const overviewDistance = baseHeight * 2 / DEFAULT_MAP_ZOOM;
  const motion = useRef<{
    elapsed: number; from: Vector3; to: Vector3; offset: Vector3; endOffset: Vector3; input: number;
  } | null>(null);
  const originalView = useRef<{ target: Vector3; offset: Vector3 } | null>(null);
  useEffect(() => {
    motion.current = null;
    originalView.current = null;
  }, [activeFloor, route]);
  useEffect(() => {
    const controls = controlsRef.current;
    if (!controls || frozen) {
      motion.current = null;
      if (frozen) originalView.current = null;
      return;
    }
    const from = controls.target.clone();
    const offset = controls.object.position.clone().sub(from);
    const input = manualInput.current;
    if (request) {
      originalView.current ??= route
        ? { target: new Vector3(), offset: new Vector3(0, overviewDistance, 0.001) }
        : { target: from.clone(), offset: offset.clone() };
      const to = originalView.current.target.clone().lerp(new Vector3(request.x, from.y, request.z), 0.38);
      const endOffset = offset.clone().setLength(overviewDistance * 0.65);
      motion.current = { elapsed: 0, from, to, offset, endOffset, input };
    } else if (originalView.current) {
      motion.current = {
        elapsed: 0, from, to: originalView.current.target,
        offset, endOffset: originalView.current.offset, input,
      };
      originalView.current = null;
    }
    if (motion.current) invalidate();
  }, [request, frozen, controlsRef, manualInput, overviewDistance, route, invalidate]);
  useFrame((_, delta) => {
    const animation = motion.current;
    const controls = controlsRef.current;
    if (!animation || !controls || frozen) return;
    if (animation.input !== manualInput.current) {
      motion.current = null;
      originalView.current = null;
      return;
    }
    // The first frame after a long idle can include the entire idle interval.
    animation.elapsed = Math.min(1, animation.elapsed + Math.min(delta, 0.05) / 0.6);
    if (animation.elapsed < 1) invalidate();
    const t = animation.elapsed;
    const eased = t * t * (3 - 2 * t);
    const offset = animation.offset.clone().lerp(animation.endOffset, eased);
    const distance = offset.length();
    controls.target.lerpVectors(animation.from, animation.to, eased);
    controls.object.position.copy(controls.target).add(offset);
    controls.update();
    if (t >= 1) {
      motion.current = null;
      onZoomChange?.(baseHeight * 2 / distance);
    }
  });
  return null;
}

// Count map frames without starting a separate animation loop or invalidating the scene.
function ResetCameraController({
  request,
  controlsRef,
  activeFloor,
  manualInput,
  frozen,
  onZoomChange,
}: {
  request: number;
  controlsRef: React.RefObject<OrbitControlsImpl | null>;
  activeFloor: number;
  manualInput: React.RefObject<number>;
  frozen: boolean;
  onZoomChange?: (zoom: number) => void;
}) {
  const invalidate = useThree(state => state.invalidate);
  const motion = useRef<{
    elapsed: number;
    fromPos: Vector3;
    toPos: Vector3;
    fromTarget: Vector3;
    toTarget: Vector3;
    input: number;
  } | null>(null);
  const processed = useRef(request);

  useEffect(() => {
    if (request === processed.current) return;
    processed.current = request;
    const controls = controlsRef.current;
    if (!controls || frozen) return;
    const baseHeight = activeFloor === 0 ? CAMERA_HEIGHT_GROUND : CAMERA_HEIGHT_DEFAULT;
    const fromPos = controls.object.position.clone();
    const fromTarget = controls.target.clone();
    const toPos = new Vector3(0, baseHeight * 2 / DEFAULT_MAP_ZOOM, 0.001);
    const toTarget = new Vector3(0, 0, 0);
    if (fromPos.distanceToSquared(toPos) < 0.01 && fromTarget.distanceToSquared(toTarget) < 0.01) {
      onZoomChange?.(DEFAULT_MAP_ZOOM);
      return;
    }
    motion.current = {
      elapsed: 0,
      fromPos,
      toPos,
      fromTarget,
      toTarget,
      input: manualInput.current,
    };
    invalidate();
  }, [request, frozen, activeFloor, controlsRef, manualInput, invalidate, onZoomChange]);

  useEffect(() => {
    motion.current = null;
  }, [activeFloor, frozen]);

  useFrame((_, delta) => {
    const animation = motion.current;
    const controls = controlsRef.current;
    if (!animation || !controls || frozen) return;
    if (animation.input !== manualInput.current) {
      motion.current = null;
      return;
    }
    animation.elapsed = Math.min(0.55, animation.elapsed + Math.min(delta, 0.05));
    const t = animation.elapsed / 0.55;
    const eased = t * t * (3 - 2 * t);
    controls.target.lerpVectors(animation.fromTarget, animation.toTarget, eased);
    controls.object.position.lerpVectors(animation.fromPos, animation.toPos, eased);
    controls.object.updateProjectionMatrix();
    controls.update();
    if (t < 1) invalidate();
    else {
      motion.current = null;
      onZoomChange?.(DEFAULT_MAP_ZOOM);
    }
  });

  return null;
}

function FrameMeter({ display }: { display: React.RefObject<HTMLSpanElement | null> }) {
  const frames = useRef(0);
  useFrame(() => { frames.current += 1; });
  useEffect(() => {
    let start = performance.now();
    frames.current = 0;
    const timer = window.setInterval(() => {
      const now = performance.now();
      const count = frames.current;
      const fps = count ? Math.round(count * 1000 / (now - start)) : '—';
      const label = `FPS ${fps}`;
      if (display.current && display.current.textContent !== label) {
        display.current.textContent = label;
      }
      frames.current = 0;
      start = now;
    }, 1000);
    return () => window.clearInterval(timer);
  }, [display]);
  return null;
}

export function SceneCanvas({
  gltf,
  nextGltf,
  metrics,
  nextMetrics,
  route,
  routeSegmentIndex = 0,
  activeFloor,
  nextFloorNumber = null,
  nextMarkersReady = true,
  transfer = null,
  shaft = null,
  onReachTransfer,
  onTransferComplete,
  stores,
  onStoreClick,
  selectedStoreId,
  evacuationStairs,
  panelMarkers = [],
  evacuationRoute = null,
  evacuationVisible = true,
  routeAnimationPaused = false,
  routeSegmentCompleted = false,
  onRouteSegmentComplete,
  routeAnimationStyle = 'classic',
  controlsRef,
  controlsEnabled,
  manualInput,
  cameraConfig,
  transferCameraPosition,
  transferCameraTarget,
  canvasStyle,
  canvasRef,
  justOpened,
  zoom,
  onZoomChange,
  resetViewRequest = 0,
  debug,
  onContextLost,
  textures,
  nextTextures,
}: {
  gltf: GLTF | null;
  nextGltf?: GLTF | null;
  metrics: PlanMetrics | null;
  nextMetrics?: PlanMetrics | null;
  route: ApiRouteToStoreResponse | null;
  routeSegmentIndex?: number;
  activeFloor: number;
  nextFloorNumber?: number | null;
  nextMarkersReady?: boolean;
  transfer?: SceneTransfer | null;
  shaft?: UpwardShaft | null;
  onReachTransfer?: (nextFloor: number) => void;
  onTransferComplete?: () => void;
  stores?: ApiStore[];
  onStoreClick?: (store: ApiStore) => void;
  selectedStoreId?: string;
  evacuationStairs?: ApiRouteNode[];
  panelMarkers?: ApiRouteNode[];
  evacuationRoute?: ApiEvacuationRoute | null;
  evacuationVisible?: boolean;
  routeAnimationPaused?: boolean;
  routeSegmentCompleted?: boolean;
  onRouteSegmentComplete?: (segmentIndex: number) => void;
  routeAnimationStyle?: RouteAnimationStyle | 'classic';
  controlsRef: React.RefObject<OrbitControlsImpl | null>;
  controlsEnabled: boolean;
  manualInput: React.RefObject<number>;
  cameraConfig: CameraConfig;
  transferCameraPosition?: [number, number, number];
  transferCameraTarget?: [number, number, number];
  canvasStyle: React.CSSProperties;
  canvasRef?: React.MutableRefObject<HTMLCanvasElement | null>;
  justOpened?: boolean;
  zoom: number;
  onZoomChange?: (zoom: number) => void;
  resetViewRequest?: number;
  debug?: boolean;
  onContextLost?: () => void;
  textures?: {
    id: string;
    floorId: string;
    targetMesh: string;
    materialSlot: string | null;
    opacity: number | null;
    blendMode: string | null;
    positionX: number | null;
    positionY: number | null;
    scaleX: number | null;
    scaleY: number | null;
    rotation: number | null;
    sortOrder: number;
    asset: {
      id: string;
      filename: string;
      url: string;
      mimeType: string | null;
      kind: string;
    } | null;
  }[];
  nextTextures?: {
    id: string;
    floorId: string;
    targetMesh: string;
    materialSlot: string | null;
    opacity: number | null;
    blendMode: string | null;
    positionX: number | null;
    positionY: number | null;
    scaleX: number | null;
    scaleY: number | null;
    rotation: number | null;
    sortOrder: number;
    asset: {
      id: string;
      filename: string;
      url: string;
      mimeType: string | null;
      kind: string;
    } | null;
  }[];
}) {
  const fpsDisplay = useRef<HTMLSpanElement>(null);
  const [pixelRatio, setPixelRatio] = useState(() =>
    mapPixelRatio(window.innerWidth, window.innerHeight, window.devicePixelRatio));
  useEffect(() => {
    const resize = () => setPixelRatio(mapPixelRatio(
      window.innerWidth, window.innerHeight, window.devicePixelRatio,
    ));
    window.addEventListener('resize', resize);
    return () => window.removeEventListener('resize', resize);
  }, []);
  const groupRef = useRef<Group | null>(null);
  const baseHeight = activeFloor === 0 ? CAMERA_HEIGHT_GROUND : CAMERA_HEIGHT_DEFAULT;
  const routeCamera = useMemo<RouteCameraView>(() => ({
    manualInput,
    focusDistance: activeFloor === 0 ? CAMERA_HEIGHT_GROUND * 0.2 : 440,
    overviewDistance: baseHeight * 2 / DEFAULT_MAP_ZOOM,
    read: () => {
      const controls = controlsRef.current;
      if (!controls) return null;
      const { x, z } = controls.target;
      return { x, z, distance: controls.getDistance() };
    },
    move: (x, z, distance) => {
      const controls = controlsRef.current;
      if (!controls) return;
      controls.target.set(x, 0, z);
      controls.object.position.set(x, distance, z + 0.001);
      controls.update();
      controls.object.updateMatrixWorld();
    },
    onDistanceChange: (distance) => onZoomChange?.(baseHeight * 2 / distance),
  }), [activeFloor, baseHeight, controlsRef, manualInput, onZoomChange]);
  const [storeFocus, setStoreFocus] = useState<{
    point: { x: number; z: number };
    storeId: string;
    floor: number;
    route: ApiRouteToStoreResponse | null;
  } | null>(null);
  const focusRequest = storeFocus && storeFocus.storeId === selectedStoreId
    && storeFocus.floor === activeFloor && storeFocus.route === route && !transfer
    ? storeFocus.point : null;

  useEffect(() => {
    setStoreFocus((previous) => previous?.route === route && previous.floor === activeFloor
      ? previous : null);
  }, [activeFloor, route]);
  const selectMapStore = (store: ApiStore) => {
    const placement = STORE_LABELS_BY_FLOOR[activeFloor]?.find(item => item.slug === store.slug);
    const center = store.mapX != null && store.mapY != null
      ? { x: store.mapX, y: store.mapY }
      : placement ? labelCenter(placement) : null;
    if (center && metrics && !transfer) {
      manualInput.current += 1;
      setStoreFocus({
        point: { x: center.x - metrics.width / 2, z: center.y - metrics.height / 2 },
        storeId: store.id,
        floor: activeFloor,
        route,
      });
    }
    onStoreClick?.(store);
  };

  // Для следующего этажа используем его собственные метрики (как после перехода),
  // чтобы не было скачка размера в момент завершения анимации.
  const frameMetrics = metrics;
  const nextFrameMetrics = nextMetrics ?? metrics;

  // Обе модели живут в неизменной структуре дерева (см. FloorStackStage),
  // иначе доигранная линия маршрута перезапустилась бы в момент перехода.
  const currentScene = gltf ? (
    <FloorScene
      gltf={gltf}
      groupRef={groupRef}
      metrics={frameMetrics}
      route={route}
      routeSegmentIndex={routeSegmentIndex}
      activeFloor={activeFloor}
      onReachTransfer={onReachTransfer}
      upwardShaft={shaft}
      debug={debug}
      stores={stores}
      showMarkers={Boolean(transfer) || !routeAnimationPaused}
      markersInteractive={!transfer}
      markersHidden={Boolean(transfer)}
      onStoreClick={selectMapStore}
      selectedStoreId={selectedStoreId}
      evacuationStairs={evacuationStairs}
      panelMarkers={panelMarkers}
      evacuationRoute={evacuationRoute}
      evacuationVisible={evacuationVisible}
      routeAnimationPaused={routeAnimationPaused}
      routeSegmentCompleted={routeSegmentCompleted}
      onRouteSegmentComplete={onRouteSegmentComplete}
      routeCamera={routeCamera}
      routeAnimationStyle={routeAnimationStyle}
      textures={textures}
    />
  ) : null;

  const nextScene = transfer && nextGltf ? (
    <FloorScene
      gltf={nextGltf}
      metrics={nextFrameMetrics}
      route={null}
      stores={stores}
      showMarkers
      markersInteractive={false}
      markersHidden={Boolean(transfer)}
      activeFloor={nextFloorNumber ?? activeFloor}
      upwardShaft={null}
      debug={debug}
      routeAnimationPaused={routeAnimationPaused}
      textures={nextTextures}
    />
  ) : null;

  return (
    <>
    <span ref={fpsDisplay} style={{
      position: 'fixed', left: 10, top: '50%', zIndex: 50, pointerEvents: 'none',
      background: 'rgba(15, 23, 18, .82)', color: 'white', borderRadius: 6,
      padding: '5px 8px', font: 'bold 14px/18px monospace', userSelect: 'none',
    }}>FPS —</span>
    <Canvas
      camera={cameraConfig}
      style={canvasStyle}
      data-floor-transition={transfer ? 'animating' : undefined}
      dpr={pixelRatio}
      frameloop={route || transfer ? 'always' : 'demand'}
      gl={{ powerPreference: 'high-performance', antialias: true }}
      onCreated={({ gl }) => {
        const canvas = gl.domElement;
        if (canvasRef) canvasRef.current = canvas;
        canvas.addEventListener(
          'webglcontextlost',
          () => {
            console.warn('[MallMap] WebGL context lost — remounting Canvas');
            onContextLost?.();
          },
          false,
        );
      }}
    >
      <FrameMeter display={fpsDisplay} />
      <ambientLight intensity={0.8} />
      <directionalLight position={[10, 20, 10]} intensity={1.2} />
      <FloorStackStage
        current={currentScene}
        next={nextScene}
        currentFloor={activeFloor}
        nextFloor={nextFloorNumber}
        nextReady={Boolean(nextScene) && nextMarkersReady}
        gap={transfer?.gap ?? 0}
        direction={transfer?.direction ?? 'up'}
        active={Boolean(transfer)}
        duration={transfer?.duration ?? 2.0}
        normalCameraPosition={transferCameraPosition ?? cameraConfig.position}
        normalCameraTarget={transferCameraTarget}
        onComplete={onTransferComplete}
        controlsRef={controlsRef}
      />
      <OrbitControls
        ref={controlsRef}
        makeDefault
        target={[0, 0, 0]}
        enabled={controlsEnabled}
        enableDamping
        dampingFactor={0.08}
        enableZoom
        minDistance={(activeFloor === 0 ? CAMERA_HEIGHT_GROUND : CAMERA_HEIGHT_DEFAULT) * 2 / MAX_MAP_ZOOM}
        maxDistance={(activeFloor === 0 ? CAMERA_HEIGHT_GROUND : CAMERA_HEIGHT_DEFAULT) * 2 / MIN_MAP_ZOOM}
        minPolarAngle={0}
        maxPolarAngle={Math.PI / 6}
        minAzimuthAngle={0}
        maxAzimuthAngle={0}
        enablePan
        onEnd={() => {
          if (!onZoomChange) return;
          const controls = controlsRef.current;
          if (!controls) return;
          const baseHeight = activeFloor === 0 ? CAMERA_HEIGHT_GROUND : CAMERA_HEIGHT_DEFAULT;
          const distance = controls.object.position.distanceTo(controls.target);
          if (distance <= 0) return;
          const nextZoom = Math.min(MAX_MAP_ZOOM, Math.max(MIN_MAP_ZOOM, baseHeight * 2 / distance));
          onZoomChange(+nextZoom.toFixed(2));
        }}
        mouseButtons={{
          LEFT: MOUSE.ROTATE,
          MIDDLE: MOUSE.DOLLY,
          RIGHT: MOUSE.PAN,
        }}
        touches={{
          ONE: TOUCH.PAN,
          TWO: TOUCH.DOLLY_PAN,
        }}
      />
      <CameraController
        activeFloor={activeFloor}
        controlsRef={controlsRef}
        justOpened={justOpened}
        zoom={zoom}
        hasRoute={route != null}
        frozen={Boolean(transfer)}
      />
      <CameraPointerInput manualInput={manualInput} />
      <StoreFocusCamera
        request={focusRequest}
        manualInput={manualInput}
        route={route}
        controlsRef={controlsRef}
        frozen={Boolean(transfer)}
        activeFloor={activeFloor}
        onZoomChange={onZoomChange}
      />
      <ResetCameraController
        request={resetViewRequest}
        controlsRef={controlsRef}
        activeFloor={activeFloor}
        manualInput={manualInput}
        frozen={Boolean(transfer)}
        onZoomChange={onZoomChange}
      />
    </Canvas>
    </>
  );
}
