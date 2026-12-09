import React, { useEffect, useRef } from 'react';
import { Canvas, useThree } from '@react-three/fiber';
import { OrbitControls } from '@react-three/drei';
import { MOUSE, TOUCH } from 'three';
import type { Group } from 'three';
import type { OrbitControls as OrbitControlsImpl } from 'three-stdlib';
import type { GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js';
import type { ApiRouteToStoreResponse, ApiRouteNode, ApiStore } from '@api/types';
import { FloorScene, type PlanMetrics, type UpwardShaft } from './FloorScene';
import FloorStackStage from './FloorStackStage';

export const CAMERA_HEIGHT_DEFAULT = 900;
export const CAMERA_HEIGHT_GROUND = 120000;

export interface CameraConfig {
  position: [number, number, number];
  fov: number;
  near: number;
  far: number;
}

export function makeCameraConfig(activeFloor: number): CameraConfig {
  const y = activeFloor === 0 ? CAMERA_HEIGHT_GROUND : CAMERA_HEIGHT_DEFAULT;
  return {
    position: [0, y, 0.001],
    fov: 50,
    near: 1,
    far: 200000,
  };
}

function CursorStyleManager() {
  const { gl } = useThree();

  useEffect(() => {
    const el = gl.domElement;
    const container = (el.parentElement as HTMLElement) ?? el;
    let dragging = false;

    const setCursor = (value: string) => {
      if (value) container.style.setProperty('cursor', value, 'important');
      else container.style.removeProperty('cursor');
    };

    const onPointerDown = (e: PointerEvent) => {
      dragging = true;
      if (e.button === 2) setCursor('crosshair');
      else if (e.button === 0) setCursor('grabbing');
      else if (e.button === 1) setCursor('ns-resize');
    };

    const resetCursor = () => {
      dragging = false;
      setCursor('');
    };

    const onPointerLeave = () => {
      if (!dragging) resetCursor();
    };

    el.addEventListener('pointerdown', onPointerDown);
    window.addEventListener('pointerup', resetCursor);
    window.addEventListener('blur', resetCursor);
    el.addEventListener('pointerleave', onPointerLeave);
    el.addEventListener('pointercancel', resetCursor);

    return () => {
      el.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('pointerup', resetCursor);
      window.removeEventListener('blur', resetCursor);
      el.removeEventListener('pointerleave', onPointerLeave);
      el.removeEventListener('pointercancel', resetCursor);
      resetCursor();
    };
  }, [gl]);

  return null;
}

export function CameraController({
  activeFloor,
  controlsRef,
  justOpened,
  zoom,
  frozen = false,
}: {
  activeFloor: number;
  controlsRef: React.RefObject<OrbitControlsImpl | null>;
  justOpened?: boolean;
  zoom: number;
  frozen?: boolean;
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
    if (frozen) return;
    if (!justOpened) return;
    const controls = controlsRef.current;
    if (!controls) return;
    const y = activeFloor === 0 ? CAMERA_HEIGHT_GROUND : CAMERA_HEIGHT_DEFAULT;
    controls.target.set(0, 0, 0);
    camera.position.set(0, y, 0.001);
    camera.updateProjectionMatrix();
    controls.update();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [justOpened, activeFloor]);

  // 2) Зум — двигаем камеру вдоль луча target→camera.
  useEffect(() => {
    if (frozen) return;
    const controls = controlsRef.current;
    if (!controls) return;
    const cam = controls.object ?? camera;
    if (!cam) return;

    const baseY = activeFloor === 0 ? CAMERA_HEIGHT_GROUND : CAMERA_HEIGHT_DEFAULT;
    const desiredDistance = baseY * (2 / Math.max(0.01, zoom));

    const dir = cam.position.clone().sub(controls.target);
    const len = dir.length();
    if (len < 1e-3) {
      cam.position.set(0, desiredDistance, 0.001);
    } else {
      dir.normalize();
      cam.position.copy(controls.target).addScaledVector(dir, desiredDistance);
    }
    cam.updateProjectionMatrix();
    controls.update();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [zoom]);

  return null;
}

export interface SceneTransfer {
  gap: number;
  duration: number;
  direction: 'up' | 'down';
  onComplete: () => void;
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
  transfer = null,
  shaft = null,
  onReachTransfer,
  onTransferComplete,
  stores,
  onStoreClick,
  selectedStoreId,
  evacuationStairs,
  panelMarkers = [],
  onEvacuationRouteStart,
  routeAnimationPaused = false,
  routeSegmentCompleted = false,
  onRouteSegmentComplete,
  controlsRef,
  controlsEnabled,
  cameraConfig,
  transferCameraPosition,
  canvasStyle,
  canvasRef,
  justOpened,
  zoom,
  onZoomChange,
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
  transfer?: SceneTransfer | null;
  shaft?: UpwardShaft | null;
  onReachTransfer?: (nextFloor: number) => void;
  onTransferComplete?: () => void;
  stores?: ApiStore[];
  onStoreClick?: (store: ApiStore) => void;
  selectedStoreId?: string;
  evacuationStairs?: ApiRouteNode[];
  panelMarkers?: ApiRouteNode[];
  onEvacuationRouteStart?: () => void;
  routeAnimationPaused?: boolean;
  routeSegmentCompleted?: boolean;
  onRouteSegmentComplete?: (segmentIndex: number) => void;
  controlsRef: React.RefObject<OrbitControlsImpl | null>;
  controlsEnabled: boolean;
  cameraConfig: CameraConfig;
  transferCameraPosition?: [number, number, number];
  canvasStyle: React.CSSProperties;
  canvasRef?: React.MutableRefObject<HTMLCanvasElement | null>;
  justOpened?: boolean;
  zoom: number;
  onZoomChange?: (zoom: number) => void;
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
  const groupRef = useRef<Group | null>(null);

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
      stores={transfer ? [] : stores}
      onStoreClick={onStoreClick}
      selectedStoreId={selectedStoreId}
      evacuationStairs={evacuationStairs}
      panelMarkers={panelMarkers}
      onEvacuationRouteStart={onEvacuationRouteStart}
      routeAnimationPaused={routeAnimationPaused}
      routeSegmentCompleted={routeSegmentCompleted}
      onRouteSegmentComplete={onRouteSegmentComplete}
      textures={textures}
    />
  ) : null;

  const nextScene = transfer && nextGltf ? (
    <FloorScene
      gltf={nextGltf}
      metrics={nextFrameMetrics}
      route={null}
      activeFloor={nextFloorNumber ?? activeFloor}
      upwardShaft={null}
      debug={debug}
      routeAnimationPaused={routeAnimationPaused}
      textures={nextTextures}
    />
  ) : null;

  return (
    <Canvas
      camera={cameraConfig}
      style={canvasStyle}
      dpr={[1, 1.5]}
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
      <ambientLight intensity={0.8} />
      <directionalLight position={[10, 20, 10]} intensity={1.2} />
      <FloorStackStage
        current={currentScene}
        next={nextScene}
        gap={transfer?.gap ?? 0}
        direction={transfer?.direction ?? 'up'}
        active={Boolean(transfer)}
        duration={transfer?.duration ?? 2.0}
        normalCameraPosition={transferCameraPosition ?? cameraConfig.position}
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
        minDistance={(activeFloor === 0 ? CAMERA_HEIGHT_GROUND : CAMERA_HEIGHT_DEFAULT) * 0.1}
        maxDistance={(activeFloor === 0 ? CAMERA_HEIGHT_GROUND : CAMERA_HEIGHT_DEFAULT) * 5}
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
          const nextZoom = Math.min(15, Math.max(0.4, baseHeight * 2 / distance));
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
        frozen={Boolean(transfer)}
      />
      <CursorStyleManager />
    </Canvas>
  );
}
