import { loadLang, tr } from '@utils/lang';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Canvas, useThree, useFrame } from '@react-three/fiber';
import { Plane, Raycaster, Vector2, Vector3 } from 'three';
import type { Group } from 'three';
import { FloorScene } from '@components/MallMap/FloorScene';
import type { PlanMetrics } from '@components/MallMap/floorSceneUtils';
import type { RouteCameraView } from '@components/MallMap/useRouteCamera';
import { useCachedGLTF } from '@components/MallMap/gltfCache';
import { useFloorScene } from '@hooks/useFloorScene';
import { useQuery } from '@tanstack/react-query';
import { publicApiGet } from '@api/client';
import { resolveAssetUrl } from '@api/fileAssets';
import { CATEGORY_ICONS } from '@utils/categoryIcons';
import PublicAdBanner from '@components/PublicAdBanner';
import type {
  ApiFloorSegment,
  ApiRouteNode,
  ApiRouteToStoreResponse,
  ApiStore,
} from '@api/types';
import { fetchEvacuationStairs } from '@api/evacuationStairs';
import styles from '@styles/MallMap.module.css';

const FLOOR_PLACEHOLDER_COLOR: Record<number, string> = {
  1: '#9BA0AB',
  2: '#8B93A6',
  3: '#A3907C',
  4: '#7C97A3',
};

const INITIAL_HEIGHT = 1867;
const MIN_ZOOM = INITIAL_HEIGHT / 2600;
const MAX_ZOOM = INITIAL_HEIGHT / 180;

function clampZoom(zoom: number) {
  return Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, zoom));
}

function ModelError() {
  return (
    <div className={styles.modelPlaceholder} style={{ backgroundColor: '#ffcccc' }}>
      <span className={styles.modelPlaceholderLabel}>
        {tr(loadLang(), 'Ошибка загрузки 3D-модели', 'Failed to load 3D model', '3D-модельне йөкләп булмады')}
      </span>
    </div>
  );
}

function TopDownControls({ zoomRef, target, manualInput, zoomInput }: {
  zoomRef: React.RefObject<number>;
  target: React.RefObject<Vector3>;
  manualInput: React.RefObject<number>;
  zoomInput: React.RefObject<number>;
}) {
  const { camera, gl } = useThree();

  useEffect(() => {
    const canvas = gl.domElement;
    const pointers = new Map<number, Vector2>();
    const raycaster = new Raycaster();
    const ground = new Plane(new Vector3(0, 1, 0), 0);
    const before = new Vector3();
    const after = new Vector3();

    function moveView(from: Vector2, to: Vector2, zoomFactor?: number) {
      const rect = canvas.getBoundingClientRect();
      if (!rect.width || !rect.height) return;
      const nextZoom = clampZoom(zoomRef.current * (zoomFactor ?? 1));
      if (nextZoom === zoomRef.current && from.distanceToSquared(to) < 1) return;

      function project(point: Vector2, out: Vector3) {
        raycaster.setFromCamera(
          new Vector2(
            ((point.x - rect.left) / rect.width) * 2 - 1,
            1 - ((point.y - rect.top) / rect.height) * 2,
          ),
          camera,
        );
        return raycaster.ray.intersectPlane(ground, out);
      }

      syncCamera();
      if (!project(from, before)) return;
      if (zoomFactor == null) {
        manualInput.current += 1;
      } else {
        zoomInput.current += 1;
      }
      zoomRef.current = nextZoom;
      syncCamera();
      if (project(to, after)) {
        target.current.add(before.sub(after));
        syncCamera();
      }
    }

    function syncCamera() {
      camera.position.set(target.current.x, INITIAL_HEIGHT / zoomRef.current, target.current.z);
      camera.up.set(0, 0, -1);
      camera.lookAt(target.current);
      camera.updateMatrixWorld();
    }

    function onWheel(event: WheelEvent) {
      event.preventDefault();
      const point = new Vector2(event.clientX, event.clientY);
      const step = event.ctrlKey ? 1.05 : 1.12;
      if (event.deltaY) moveView(point, point, event.deltaY < 0 ? step : 1 / step);
    }

    function onPointerDown(event: PointerEvent) {
      if (event.button !== 0 || pointers.size >= 2) return;
      pointers.set(event.pointerId, new Vector2(event.clientX, event.clientY));
      canvas.setPointerCapture(event.pointerId);
      canvas.style.cursor = 'grabbing';
    }

    function onPointerMove(event: PointerEvent) {
      const previous = pointers.get(event.pointerId);
      if (!previous) return;
      const next = new Vector2(event.clientX, event.clientY);
      const other = [...pointers.entries()].find(([id]) => id !== event.pointerId)?.[1];
      if (other) {
        const previousDistance = previous.distanceTo(other);
        const nextDistance = next.distanceTo(other);
        if (previousDistance > 0 && nextDistance > 0 && !previous.equals(next)) {
          moveView(
            previous.clone().lerp(other, 0.5),
            next.clone().lerp(other, 0.5),
            nextDistance / previousDistance,
          );
        }
      } else {
        moveView(previous, next);
      }
      pointers.set(event.pointerId, next);
    }

    function endPointer(event: PointerEvent) {
      pointers.delete(event.pointerId);
      if (pointers.size === 0) canvas.style.cursor = '';
    }

    canvas.addEventListener('wheel', onWheel, { passive: false });
    canvas.addEventListener('pointerdown', onPointerDown);
    canvas.addEventListener('pointermove', onPointerMove);
    canvas.addEventListener('pointerup', endPointer);
    canvas.addEventListener('lostpointercapture', endPointer);
    canvas.addEventListener('pointercancel', endPointer);

    return () => {
      canvas.removeEventListener('wheel', onWheel);
      canvas.removeEventListener('pointerdown', onPointerDown);
      canvas.removeEventListener('pointermove', onPointerMove);
      canvas.removeEventListener('pointerup', endPointer);
      canvas.removeEventListener('lostpointercapture', endPointer);
      canvas.removeEventListener('pointercancel', endPointer);
      canvas.style.cursor = '';
    };
  }, [camera, gl, manualInput, target, zoomInput, zoomRef]);

  useFrame(() => {
    camera.position.set(target.current.x, INITIAL_HEIGHT / zoomRef.current, target.current.z);
    camera.up.set(0, 0, -1);
    camera.lookAt(target.current);
    camera.updateMatrixWorld();
  });

  return null;
}

function withFloorSegments(route: ApiRouteToStoreResponse | null): ApiRouteToStoreResponse | null {
  if (!route || route.segments?.some((segment) => segment.points.length)) return route;

  const segments: ApiFloorSegment[] = [];
  for (const point of route.routePath ?? []) {
    const current = segments.at(-1);
    if (current?.floorNumber === point.floorNumber) {
      current.points.push(point);
    } else {
      segments.push({ floorNumber: point.floorNumber, floorId: point.floorId, points: [point] });
    }
  }
  return { ...route, segments };
}

export interface SharedRouteSceneProps {
  route: ApiRouteToStoreResponse | null;
  phoneFrame?: boolean;
  headerContent?: React.ReactNode;
  footerContent?: React.ReactNode;
  routeStatusContent?: React.ReactNode;
  initialFloor?: number;
}

export default function SharedRouteScene({
  route: sharedRoute,
  phoneFrame = false,
  headerContent,
  footerContent,
  routeStatusContent,
  initialFloor = 1,
}: SharedRouteSceneProps) {
  const route = useMemo(() => withFloorSegments(sharedRoute), [sharedRoute]);
  const modelGroupRef = useRef<Group | null>(null);
  const zoomRef = useRef(1);
  const target = useRef(new Vector3());
  const manualInput = useRef(0);
  const zoomInput = useRef(0);
  const routeCamera = useMemo<RouteCameraView>(() => ({
    manualInput,
    zoomInput,
    get focusDistance() {
      return zoomInput.current ? INITIAL_HEIGHT / zoomRef.current : 440;
    },
    overviewDistance: INITIAL_HEIGHT,
    read: () => ({
      x: target.current.x,
      z: target.current.z,
      distance: INITIAL_HEIGHT / zoomRef.current,
    }),
    move: (x, z, distance) => {
      target.current.set(x, 0, z);
      zoomRef.current = clampZoom(INITIAL_HEIGHT / distance);
    },
  }), []);
  const [routeSegmentIndex, setRouteSegmentIndex] = useState(0);
  const targetStore = route?.targetStore;
  const { data: store } = useQuery({
    queryKey: ['shared-route-store', targetStore?.id],
    enabled: Boolean(targetStore?.id),
    queryFn: ({ signal }) => publicApiGet<ApiStore>(
      `/public/stores/${encodeURIComponent(targetStore!.id)}`,
      signal,
    ),
  });
  const category = store?.category;
  const categoryKey = category?.slug ?? targetStore?.category?.slug;
  const destinationStore = targetStore ? {
    name: targetStore.name,
    logoUrl: resolveAssetUrl(store?.logoAsset?.url),
    categoryIconUrl: category?.icon && /^(https?:|data:|\/)/.test(category.icon)
      ? resolveAssetUrl(category.icon)
      : categoryKey ? CATEGORY_ICONS[categoryKey] : undefined,
  } : undefined;

  const activeFloorFromRoute = route?.segments?.[0]?.floorNumber ?? route?.routePath?.[0]?.floorNumber;

  const [activeFloor, setActiveFloor] = useState<number>(() => activeFloorFromRoute ?? initialFloor);

  const {
    floors,
    floorsError,
    scene,
    sceneError,
    loading,
    modelUrl,
    isSceneLoading,
    retry,
  } = useFloorScene(activeFloor);

  const floorNumbers = useMemo(
    () => [...floors].sort((a, b) => a.number - b.number).map((f) => f.number),
    [floors],
  );

  useEffect(() => {
    if (!floors.length) return;
    if (!floors.some((f) => f.number === activeFloor)) {
      setActiveFloor(floors[0].number);
    }
  }, [floors, activeFloor]);

  useEffect(() => {
    setRouteSegmentIndex(0);
    if (activeFloorFromRoute != null) setActiveFloor(activeFloorFromRoute);
  }, [route, activeFloorFromRoute]);

  const { gltf, loading: gltfLoading, error: gltfError } = useCachedGLTF(modelUrl);

  const planMetrics = useMemo<PlanMetrics | null>(() => {
    const floor = floors.find((f) => f.number === activeFloor);
    if (!floor) return null;
    return {
      width: floor.width ?? 900,
      height: floor.height ?? 600,
    };
  }, [floors, activeFloor]);

  // Пожарные лестницы этажа: маркеры на карте и цветная линия эвакуации
  // после прибытия в магазин.
  const [evacuationStairs, setEvacuationStairs] = useState<ApiRouteNode[]>([]);

  useEffect(() => {
    const floor = floors.find((f) => f.number === activeFloor);
    if (!floor) return;
    let cancelled = false;
    fetchEvacuationStairs(floor.id)
      .then((stairs) => {
        if (cancelled) return;
        setEvacuationStairs(stairs);
      })
      .catch(() => {
        if (cancelled) return;
        setEvacuationStairs([]);
      });
    return () => {
      cancelled = true;
    };
  }, [activeFloor, floors]);

  function handleZoom(factor: number) {
    const nextZoom = clampZoom(zoomRef.current * factor);
    if (nextZoom === zoomRef.current) return;
    zoomInput.current += 1;
    zoomRef.current = nextZoom;
  }

  function handleFloorChange(floor: number) {
    const segmentIndex = route?.segments?.findIndex((segment) => segment.floorNumber === floor);
    if (segmentIndex != null && segmentIndex >= 0) setRouteSegmentIndex(segmentIndex);
    setActiveFloor(floor);
  }

  const viewport = (
    <>
      {floorsError ? (
        <div className={styles.errorOverlay}>
          <p>{floorsError}</p>
          <button type="button" className={styles.retryBtn} onClick={() => retry()}>{tr(loadLang(), 'Повторить', 'Retry', 'Кабатлау')}</button>
        </div>
      ) : sceneError ? (
        <div className={styles.errorOverlay}>
          <p>{sceneError}</p>
          <button type="button" className={styles.retryBtn} onClick={() => retry()}>{tr(loadLang(), 'Повторить', 'Retry', 'Кабатлау')}</button>
        </div>
      ) : !modelUrl ? (
        <div
          className={styles.modelPlaceholder}
          style={{ backgroundColor: FLOOR_PLACEHOLDER_COLOR[activeFloor] }}
        >
          <span className={styles.modelPlaceholderLabel}>
            {loading ? tr(loadLang(), 'Загрузка...', 'Loading…', 'Йөкләнә…') : loadLang() === 'tt' ? `3D-модель · ${activeFloor} кат` : `3D-модель · этаж ${activeFloor}`}
          </span>
        </div>
      ) : gltfLoading || isSceneLoading || !gltf ? (
        <div
          className={styles.modelPlaceholder}
          style={{ backgroundColor: FLOOR_PLACEHOLDER_COLOR[activeFloor] }}
        >
          <span className={styles.modelPlaceholderLabel}>
            {tr(loadLang(), 'Загрузка 3D-модели...', 'Loading 3D model…', '3D-модель йөкләнә…')}
          </span>
        </div>
      ) : gltfError ? (
        <ModelError />
      ) : (
        <Canvas
          camera={{ position: [0, INITIAL_HEIGHT, 0], fov: 50, near: 0.1, far: 100000000 }}
          style={{ background: 'transparent', touchAction: 'none' }}
        >
          <ambientLight intensity={0.8} />
          <directionalLight position={[10, 20, 10]} intensity={1.2} />
          <FloorScene
            key={modelUrl}
            gltf={gltf}
            groupRef={modelGroupRef}
            metrics={planMetrics}
            route={route}
            routeSegmentIndex={routeSegmentIndex}
            routeCamera={routeCamera}
            destinationStore={destinationStore}
            activeFloor={activeFloor}
            evacuationStairs={evacuationStairs}
            onReachTransfer={(nextFloor) => {
              setRouteSegmentIndex(routeSegmentIndex + 1);
              setActiveFloor(nextFloor);
            }}
          />
          <TopDownControls zoomRef={zoomRef} target={target} manualInput={manualInput} zoomInput={zoomInput} />
        </Canvas>
      )}
    </>
  );

  const inner = (
    <div className={styles.page}>
      {headerContent}
      <PublicAdBanner slotCode="mobile-home-banner" />
      <div className={styles.mapArea}>
        {routeStatusContent}
        <div className={styles.modelViewport} style={{ touchAction: 'none' }}>
          {viewport}
        </div>
        <div className={styles.floorControls}>
          {floorNumbers.map((floor) => (
            <button
              key={floor}
              type="button"
              className={`${styles.floorBtn} ${activeFloor === floor ? styles.floorBtnActive : ''}`}
              onClick={() => handleFloorChange(floor)}
              aria-pressed={activeFloor === floor}
            >
              {floor}
            </button>
          ))}
        </div>
        <div className={styles.zoomControls}>
          <button type="button" className={styles.zoomBtn} aria-label={tr(loadLang(), 'Уменьшить', 'Zoom out', 'Кечерәйтү')} onClick={() => handleZoom(1 / 1.2)}>
            <svg viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg">
              <path d="M5 12h14" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" />
            </svg>
          </button>
          <button type="button" className={styles.zoomBtn} aria-label={tr(loadLang(), 'Увеличить', 'Zoom in', 'Зурайту')} onClick={() => handleZoom(1.2)}>
            <svg viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg">
              <path d="M5 12h14M12 5v14" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          </button>
        </div>
      </div>
      {footerContent}
    </div>
  );

  if (phoneFrame) {
    return (
      <div className={styles.phoneFrame}>
        <div className={styles.phoneDevice}>
          <div className={styles.phoneNotch} />
          <div className={styles.phoneScreen}>
            {inner}
          </div>
        </div>
      </div>
    );
  }

  return inner;
}
