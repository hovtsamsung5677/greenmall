import { Snowflake } from 'lucide-react';
import { type Lang, placeName, tr } from '@utils/lang';
// @refresh reset
import { useState, useEffect, useLayoutEffect, useMemo, useRef, useCallback } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import styles from '@styles/MallMap.module.css';
import '@styles/HolidayMap.css';

import MallWidget from '@components/mall-widget/MallWidget';
import { RouteBuilderWindow } from '@components/MallMap/RouteBuilderWindow';
import { MobileMapActions } from '@components/MallMap/MobileMapActions';
import { ShareQrModal } from '@components/MallMap/ShareQrModal';
import { ModelError, SceneErrorBoundary } from '@components/MallMap/SceneFallbacks';
import {
  FloorControls as MapFloorControls,
  MallMapHeader as MapHeader,
  ZoomControls as MapZoomControls,
} from '@components/MallMap/MallMapChrome';
import { buildEvacuationRoute, buildRoute, buildRouteToStore } from '@api/routes';
import { createSharedRoute } from '@api/sharedRoutes';
import { useFloorScene } from '@hooks/useFloorScene';
import { useMallMapData } from '@hooks/useMallMapData';
import { fetchFloorScene } from '@api/floors';
import { fetchInfrastructureIcons, infrastructureIconsKey } from '@api/infrastructureIcons';
import { fetchPublicRouteEdges } from '@api/routeEdges';
import { fetchPublicRouteNodes } from '@api/routeNodes';
import { fetchPanelByRouteNode } from '@api/panels';
import { globalMapPolling, MAP_REFETCH_INTERVAL, queryKeys } from '@api/queryKeys';
import { floorTransferTitle, resolveFloorModelUrl } from '@utils/floors';
import { preloadStoreIcons } from '@utils/mapPrefetch';
import { resolveStoreRouteEndpoints } from '@utils/storeRouteEndpoints';
import { findRouteStartNode } from '@utils/routeStartNode';
import { getCurrentRouteNodeId, getNextRouteFloor, getRouteSegment } from '@utils/routeProgress';
import { buildShareUrl } from '@utils/shareUrl';
import { loadLang, saveLang } from '@utils/lang';
import { formatRouteDistance, isRouteMetricsEnabled } from '@utils/routeDistance';
import {
  loadRouteAnimationStyle,
  type RouteAnimationStyle,
} from '@utils/routeAnimationStyle';
import {
  cacheRouteTheme,
  loadCachedRouteTheme,
  routeThemeQuery,
  type RouteTheme,
} from '@api/routeTheme';
import type {
  ApiEvacuationRoute,
  ApiRouteToStoreResponse,
  ApiFloorChange,
  ApiStore,
} from '@api/types';
import {
  trackPanelSessionStarted,
  trackPanelUsed,
  trackRouteBuilt,
} from '@api/tracking';

import { useCachedGLTF, clearGLTFCache } from '@components/MallMap/gltfCache';
import type { OrbitControls as OrbitControlsImpl } from 'three-stdlib';
import { SceneCanvas } from '@components/MallMap/SceneCanvas';
import { CAMERA_HEIGHT_DEFAULT, CAMERA_HEIGHT_GROUND } from '@components/MallMap/mapIconSize';
import { makeCameraConfig, DEFAULT_MAP_ZOOM, MIN_MAP_ZOOM, MAX_MAP_ZOOM, type CameraConfig } from '@components/MallMap/mapCamera';
import { makePlanToScene, type PlanMetrics } from '@components/MallMap/floorSceneUtils';
import type { UpwardShaft } from '@components/MallMap/FloorScene';

// === Реэкспорт для обратной совместимости (RouteSharePreview и др.) ===
export { FloorScene, AnimatedRouteLine } from '@components/MallMap/FloorScene';
export type { PlanMetrics } from '@components/MallMap/floorSceneUtils';

// ==================== Константы и утилиты ====================

// Расстояние между этажами при переходе, доля от габарита этажа. Задаёт и
// скорость «уезда» модели из кадра, и высоту вертикальной шахты лифта.
const FLOOR_GAP_RATIO = 0.7;

// Общая длительность перехода между этажами (с). Используется и для
// анимации камеры сверху→сбоке→сверху, и для таймаута страховки.
const TRANSFER_DURATION = 5.0;
// Простой переход по кнопкам этажей короче маршрутного: без анимации линии
// маршрута, но с тем же профилем движения камеры и этажей.
const MANUAL_TRANSFER_DURATION = 4.0;

const winterFlakes = [
  [0,46,5], [7,78,2.6], [9,63,5], [13,4,4], [15,38,5.5], [15,76,4],
  [20,56,5], [26,32,3], [27,88,4], [36,79,3], [38,93,5], [45,1,4],
  [45,79,4], [49,95,4], [56,3,4], [56,87,5], [58,99,4], [63,89,5],
  [67,28,4.5], [71,34,3], [72,85,4], [75,96,5], [81,46,3], [85,8,3.5],
  [85,83,4], [86,51,5.5], [87,72,5], [90,83,3], [91,62,2], [99,2,4],
  [100,25,5.5], [100,59,4],
];

const TRANSFER_TYPE_LABELS: Record<string, { ru: string; en: string; tt: string }> = {
  ELEVATOR: { ru: 'Лифт', en: 'Elevator', tt: 'Лифт' },
  ESCALATOR: { ru: 'Эскалатор', en: 'Escalator', tt: 'Эскалатор' },
  STAIRS: { ru: 'Лестница', en: 'Stairs', tt: 'Баскыч' },
};

// Включите для диагностики: покажет оси X/Y/Z в начале координат.
const DEBUG_3D = false;

// ==================== Мелкие UI-компоненты ====================

// ==================== MallMap ====================

function getFloorFromUrl(): number | null {
  const params = new URLSearchParams(window.location.search);
  const raw = params.get('floor');
  if (!raw) return null;
  const n = Number(raw);
  return Number.isFinite(n) ? n : null;
}

export default function MallMap({
  onOpenAdmin,
  widgetRefreshKey,
  justOpened,
}: {
  onOpenAdmin?: () => void;
  widgetRefreshKey?: number;
  justOpened?: boolean;
} = {}) {
  const queryClient = useQueryClient();
  const showRouteMetrics = isRouteMetricsEnabled();
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const timer = setInterval(() => setNow(new Date()), 1000 * 15);
    return () => clearInterval(timer);
  }, []);

  const [lang, setLang] = useState<Lang>(() => loadLang());
  useEffect(() => { document.documentElement.lang = lang; }, [lang]);
  const changeLang = useCallback((next: Lang) => {
    setLang(next);
    saveLang(next);
  }, []);
  const [activeFloor, setActiveFloor] = useState<number>(() => getFloorFromUrl() ?? 1);
  const [zoom, setZoom] = useState<number>(DEFAULT_MAP_ZOOM);
  const [resetViewRequest, setResetViewRequest] = useState(0);
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [mobileRouteBuilderOpen, setMobileRouteBuilderOpen] = useState(false);
  const [storeCardRequest, setStoreCardRequest] = useState<{ store: ApiStore } | null>(null);
  const [searchResetToken, setSearchResetToken] = useState(0);
  const [modelError, setModelError] = useState(false);
  const [canvasError, setCanvasError] = useState(false);
  const [panoramaOpen, setPanoramaOpen] = useState(false);
  const [showMapHint, setShowMapHint] = useState(false);
  const { data: routeTheme } = useQuery({
    ...routeThemeQuery,
    ...globalMapPolling,
  });
  // До ответа API используем последнюю известную тему, а если её ещё нет —
  // классическую, чтобы после F5 не мелькало новогоднее оформление.
  const [cachedRouteTheme, setCachedRouteTheme] = useState<RouteTheme | null>(() =>
    loadCachedRouteTheme(),
  );
  useEffect(() => {
    if (!routeTheme) return;
    cacheRouteTheme(routeTheme);
    setCachedRouteTheme(routeTheme);
  }, [routeTheme]);
  const holidayTheme = (routeTheme ?? cachedRouteTheme) === 'holiday';
  const [routeAnimationStyle] = useState<RouteAnimationStyle>(
    () => loadRouteAnimationStyle(),
  );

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

  const controlsRef = useRef<OrbitControlsImpl | null>(null);
  const manualInput = useRef(0);
  const [controlsEnabled, setControlsEnabled] = useState(false);
  const viewportRef = useRef<HTMLDivElement | null>(null);

  // Флаг: Canvas уже был успешно показан хотя бы раз — больше не размонтируем.
  const [canvasReady, setCanvasReady] = useState(false);

  // Ключ Canvas. Инкрементируется при потере WebGL-контекста (например, после AFK),
  // чтобы React полностью пересоздал Canvas с новым контекстом. Модель мгновенно
  // отрисуется из gltfPromiseCache.
  const [canvasKey, setCanvasKey] = useState(0);

  const cameraConfig: CameraConfig = useMemo(() => makeCameraConfig(activeFloor), [activeFloor]);
  const canvasStyle = useMemo(() => ({ background: 'transparent' }), []);
  const floorNumbers = useMemo(() => [...floors].sort((a, b) => a.number - b.number).map((f) => f.number), [floors]);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  // Клик по пустому месту карты (не по иконке магазина и не по виджету)
  // сворачивает виджет и сбрасывает выбор магазина. Панорамирование (drag)
  // не считается кликом — проверяем смещение указателя.
  useEffect(() => {
    if (!filtersOpen) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    let down: { x: number; y: number } | null = null;
    const onDown = (e: PointerEvent) => { down = { x: e.clientX, y: e.clientY }; };
    const onClick = (e: MouseEvent) => {
      if (down && Math.hypot(e.clientX - down.x, e.clientY - down.y) > 5) return;
      setStoreCardRequest(null);
      setFiltersOpen(false);
      setSearchResetToken((t) => t + 1);
    };
    canvas.addEventListener('pointerdown', onDown, true);
    canvas.addEventListener('click', onClick, true);
    return () => {
      canvas.removeEventListener('pointerdown', onDown, true);
      canvas.removeEventListener('click', onClick, true);
    };
  }, [filtersOpen]);

  useEffect(() => {
    if (!floors.length) return;
    if (!floors.some((f) => f.number === activeFloor)) {
      setActiveFloor(floors[0].number);
    }
  }, [floors, activeFloor]);

  const [activeRoute, setActiveRoute] = useState<ApiRouteToStoreResponse | null>(null);
  const [routeSegmentIndex, setRouteSegmentIndex] = useState(0);
  const completedRouteSegmentsRef = useRef<Set<number>>(new Set());
  const [routeError, setRouteError] = useState<string | null>(null);
  const [routeLoading, setRouteLoading] = useState(false);
  // Идентификатор панели, определенный по её стартовой точке маршрутного
  // графа. Нужен для атрибуции аналитических событий этой стойки.
  const sessionStartedRef = useRef(false);
  // Эвакуационный маршрут строится по кнопке от текущей точки посетителя.
  // Один раз построенный маршрут для узла кэшируется и повторно не запрашивается.
  const [evacuationRoute, setEvacuationRoute] = useState<ApiEvacuationRoute | null>(null);
  const [evacuationVisible, setEvacuationVisible] = useState(false);
  const [evacuationLoading, setEvacuationLoading] = useState(false);
  const [evacuationError, setEvacuationError] = useState<string | null>(null);
  const evacuationCacheRef = useRef<Map<string, ApiEvacuationRoute>>(new Map());

  const [shareToken, setShareToken] = useState<string | null>(null);
  const [shareLoading, setShareLoading] = useState(false);
  const [shareError, setShareError] = useState<string | null>(null);
  const [showRouteToast, setShowRouteToast] = useState(false);

  const [routeBetweenFromStoreId, setRouteBetweenFromStoreId] = useState<string | null>(null);
  const [routeBetweenToStoreId, setRouteBetweenToStoreId] = useState<string | null>(null);
  const [routeBetweenError, setRouteBetweenError] = useState<string | null>(null);

  // Этаж, на который идёт посетитель прямо сейчас. null — перехода нет.
  const [transferTarget, setTransferTarget] = useState<number | null>(null);
  // Этаж, выбранный кнопкой этажа: переход без маршрута и без шахты лифта.
  const [manualTransferTarget, setManualTransferTarget] = useState<number | null>(null);
  const transitionTarget = transferTarget ?? manualTransferTarget;

  // ---------- загрузка данных ----------

  useEffect(() => {
    setModelError(false);
    setCanvasError(false);
  }, [activeFloor]);

  const {
    routeNodes,
    routeEdges,
    evacuationStairs,
    installedNodeId,
    installedFloorId,
    panelId,
    headerBanner,
    allStores,
  } = useMallMapData(floors, activeFloor, scene?.stores, scene?.objects);

  // Стойки/инфо-стойки этажа — показываем map-pin маркером на карте.
  const displayStores = useMemo(() => lang === 'tt'
    ? allStores.map(store => ({ ...store, name: placeName(store.name, lang) }))
    : allStores, [allStores, lang]);
  const panelMarkers = useMemo(
    () => routeNodes.filter((n) => n.type === 'PANEL' || n.type === 'INFO_DESK'),
    [routeNodes],
  );

  // Prepare the destination markers alongside the model. Cap the extra wait
  // so an unavailable image cannot block the floor transition.
  const [preparedMarkerFloor, setPreparedMarkerFloor] = useState<number | null>(null);
  useEffect(() => {
    if (transitionTarget == null) return;
    let active = true;
    const finish = () => {
      if (active) setPreparedMarkerFloor(transitionTarget);
    };
    const timeout = setTimeout(finish, 1_500);
    void Promise.all([
      preloadStoreIcons(allStores, transitionTarget),
      queryClient.prefetchQuery({
        queryKey: infrastructureIconsKey(transitionTarget),
        queryFn: ({ signal }) => fetchInfrastructureIcons(transitionTarget, signal),
        staleTime: MAP_REFETCH_INTERVAL,
        retry: false,
      }),
    ]).then(finish, finish);
    return () => {
      active = false;
      clearTimeout(timeout);
    };
  }, [transitionTarget, allStores, queryClient]);

  // Начало сессии на панели — один раз за загрузку страницы.
  useEffect(() => {
    if (!panelId || sessionStartedRef.current) return;
    sessionStartedRef.current = true;
    trackPanelSessionStarted(panelId);
  }, [panelId]);

  // ---------- межэтажный переход ----------

  // Этаж, на который маршрут уйдёт дальше с текущего. По нему модель
  // следующего этажа начинает грузиться заранее — задолго до того, как
  // посетитель дойдёт до лифта, иначе в момент перехода был бы кадр-заглушка.
  const routeNextFloorNumber = useMemo(() => {
    return getNextRouteFloor(activeRoute, routeSegmentIndex);
  }, [activeRoute, routeSegmentIndex]);
  const nextFloorNumber = transitionTarget ?? routeNextFloorNumber;

  const nextFloor = floors.find((floor) => floor.number === nextFloorNumber);
  const nextFloorId = nextFloor?.id;

  const nextSceneQuery = useQuery({
    queryKey: queryKeys.floorScene(nextFloorId),
    queryFn: ({ signal }) => fetchFloorScene(nextFloorId!, signal),
    enabled: !!nextFloorId,
    staleTime: MAP_REFETCH_INTERVAL,
  });

  const nextModelUrl = nextFloor ? resolveFloorModelUrl(nextFloor, nextSceneQuery.data) : null;

  const { gltf: nextGltf, loading: nextGltfLoading } = useCachedGLTF(nextModelUrl);

  const { gltf, loading: gltfLoading, error: gltfError } = useCachedGLTF(modelUrl);

  const canRenderTransfer = !floorsError && !sceneError && !gltfError &&
    !modelError && !canvasError && !panoramaOpen;
  const nextFloorLoading = (nextSceneQuery.isPending && !!nextFloorId) || nextGltfLoading;

  // Геометрия перехода: вертикальная шахта от конца линии текущего этажа
  // к началу линии следующего.
  const transferPlan = useMemo(() => {
    if (transitionTarget == null) return null;
    const direction = transitionTarget > activeFloor ? 'up' : 'down';
    const isRouteTransfer = transferTarget != null;

    const fromFloorData = floors.find((f) => f.number === activeFloor);
    const toFloorData = floors.find((f) => f.number === transitionTarget);
    if (!fromFloorData || !toFloorData) return null;

    const fromMetrics: PlanMetrics = {
      width: fromFloorData.width ?? 900,
      height: fromFloorData.height ?? 600,
    };
    const toMetrics: PlanMetrics = {
      width: toFloorData.width ?? 900,
      height: toFloorData.height ?? 600,
    };

    const gap =
      Math.max(
        fromMetrics.width,
        fromMetrics.height,
        toMetrics.width,
        toMetrics.height,
      ) * FLOOR_GAP_RATIO;

    // Шахта (вертикальная линия лифта) опциональна: если точек сегментов нет,
    // всё равно проигрываем сам переход камеры/этажей.
    let shaft: UpwardShaft | null = null;
    const duration = isRouteTransfer ? TRANSFER_DURATION : MANUAL_TRANSFER_DURATION;
    if (isRouteTransfer) {
      const fromSegment = getRouteSegment(activeRoute, routeSegmentIndex);
      const toSegment = getRouteSegment(activeRoute, routeSegmentIndex + 1);
      const fromPoint = fromSegment?.points[fromSegment.points.length - 1];
      const toPoint = toSegment?.points[0];
      if (fromPoint && toPoint) {
        shaft = {
          fromPoint: makePlanToScene(fromMetrics)(fromPoint),
          toPoint: makePlanToScene(toMetrics)(toPoint),
          gap,
          direction,
          duration: duration * 0.6,
          delay: duration * 0.2,
        };
      }
    }

    const frameMetrics: PlanMetrics = {
      width: Math.max(fromMetrics.width, toMetrics.width),
      height: Math.max(fromMetrics.height, toMetrics.height),
    };

    return { gap, nextMetrics: toMetrics, frameMetrics, shaft, direction, duration };
  }, [transitionTarget, transferTarget, activeFloor, floors, activeRoute, routeSegmentIndex]);

  // Ручной переход начинает поворот камеры сразу. Вертикальный проезд
  // ждёт модель целевого этажа. Маршрут использует заранее загруженную модель.
  const transfer = useMemo(() => {
    if (!transferPlan || !canRenderTransfer || (!nextGltf && manualTransferTarget == null)) return null;
    return {
      gap: transferPlan.gap,
      duration: transferPlan.duration,
      direction: transferPlan.direction as 'up' | 'down',
      onComplete: handleTransferComplete,
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [transferPlan, nextGltf, transitionTarget, canRenderTransfer, manualTransferTarget]);

  function handleRouteSegmentComplete(segmentIndex: number) {
    completedRouteSegmentsRef.current.add(segmentIndex);
  }

  function handleReachTransfer(nextFloor: number) {
    // Стопаем анимацию маршрута (сегмент уже дорисован) и запускаем
    // анимацию перехода: камера уходит в боковой вид, этажи «уезжают» по
    // вертикали, затем камера возвращается в вид сверху на целевом этаже.
    // Продолжение маршрута произойдёт в handleTransferComplete.
    completedRouteSegmentsRef.current.add(routeSegmentIndex);
    if (transferTarget != null) return;
    if (nextFloor === activeFloor) {
      setRouteSegmentIndex((index) => index + 1);
      return;
    }
    setPreparedMarkerFloor(null);
    setTransferTarget(nextFloor);
  }

  function handleTransferComplete() {
    const routeTarget = transferTarget;
    const manualTarget = manualTransferTarget;
    setTransferTarget(null);
    setManualTransferTarget(null);
    const target = routeTarget ?? manualTarget;
    if (target == null) return;
    setActiveFloor(target);
    if (routeTarget != null) {
      setRouteSegmentIndex((index) => index + 1);
    }
  }

  function handleFloorChange(floor: number) {
    if (floor === activeFloor || transfer) return;
    const target = floors.find((candidate) => candidate.number === floor);
    if (!target) return;

    setStoreCardRequest(null);
    setFiltersOpen(false);
    setSearchResetToken((token) => token + 1);
    setTransferTarget(null);

    setPreparedMarkerFloor(null);
    setManualTransferTarget(floor);
  }

  function startRoute(route: ApiRouteToStoreResponse) {
    completedRouteSegmentsRef.current.clear();
    setTransferTarget(null);
    setManualTransferTarget(null);
    setRouteSegmentIndex(0);
    setEvacuationRoute(null);
    setEvacuationVisible(false);
    setEvacuationError(null);
    setActiveFloor(route.segments?.[0]?.floorNumber ?? route.routePath[0]?.floorNumber ?? activeFloor);
    setActiveRoute(route);
  }

  async function handleStartEvacuation() {
    if (!activeRoute || evacuationLoading) return;
    const segmentCompleted = completedRouteSegmentsRef.current.has(routeSegmentIndex);
    const fromNodeId = getCurrentRouteNodeId(activeRoute, routeSegmentIndex, segmentCompleted);
    if (!fromNodeId) {
      setEvacuationError(tr(lang, 'Не удалось определить текущую точку', 'Unable to determine current position', 'Хәзерге ноктаны билгеләп булмады'));
      return;
    }

    const cached = evacuationCacheRef.current.get(fromNodeId);
    if (cached) {
      setEvacuationError(null);
      setEvacuationRoute(cached);
      setEvacuationVisible(true);
      const firstFloor = cached.route?.segments?.[0]?.floorNumber;
      if (firstFloor != null) setActiveFloor(firstFloor);
      return;
    }

    setEvacuationLoading(true);
    setEvacuationError(null);
    try {
      const evacuation = await buildEvacuationRoute(fromNodeId);
      evacuationCacheRef.current.set(fromNodeId, evacuation);
      setEvacuationRoute(evacuation);
      setEvacuationVisible(true);
      const firstFloor = evacuation.route?.segments?.[0]?.floorNumber;
      if (firstFloor != null) setActiveFloor(firstFloor);
    } catch (err) {
      setEvacuationError(
        lang !== 'tt' && err instanceof Error
          ? err.message
          : tr(lang, 'Не удалось построить маршрут к пожарной лестнице', 'Failed to build evacuation route', 'Янгын баскычына маршрут төзеп булмады'),
      );
    } finally {
      setEvacuationLoading(false);
    }
  }

  function handleCancelEvacuation() {
    // Маршрут не удаляем: он остаётся построенным и при повторном открытии
    // показывается сразу, без повторного запроса и перезапуска анимации.
    setEvacuationVisible(false);
    setEvacuationError(null);
  }

  useEffect(() => {
    const url = new URL(window.location.href);
    url.searchParams.set('floor', String(activeFloor));
    window.history.replaceState({}, '', `${url.pathname}?${url.searchParams.toString()}`);
  }, [activeFloor]);

  // При ошибке модели или истечении времени ожидания показываем выбранный
  // этаж со штатным состоянием загрузки/ошибки.
  useEffect(() => {
    if (transitionTarget == null || (transfer && nextGltf)) return;

    const timeoutMs = nextFloorLoading ? 30_000 : 1_500;
    const timer = setTimeout(() => {
      const routeTarget = transferTarget;
      const manualTarget = manualTransferTarget;
      setTransferTarget(null);
      setManualTransferTarget(null);
      const target = routeTarget ?? manualTarget;
      if (target != null) {
        setActiveFloor(target);
        if (routeTarget != null) {
          setRouteSegmentIndex((index) => index + 1);
        }
      }
    }, timeoutMs);
    return () => clearTimeout(timer);
  }, [
    transitionTarget,
    transferTarget,
    manualTransferTarget,
    transfer,
    nextGltf,
    nextFloorLoading,
  ]);

  // ---------- построение маршрута ----------

  async function handleBuildRouteToStore(storeSlug: string) {
    console.log('[MallMap] handleBuildRouteToStore', {
      activeFloor,
      floorsCount: floors.length,
      routeNodesCount: routeNodes.length,
      routeEdgesCount: routeEdges.length,
      storeSlug,
    });
    if (!floors.length) return;
    const startFloor = installedNodeId
      ? floors.find((floor) => floor.id === installedFloorId)
      : floors.find((floor) => floor.number === 1);
    if (!startFloor) {
      setRouteError(tr(lang, 'Этаж стартовой панели не найден', 'Starting panel floor not found', 'Беренче кат табылмады'));
      return;
    }

    setRouteLoading(true);
    setRouteError(null);
    setActiveRoute(null);
    setEvacuationRoute(null);
    setEvacuationVisible(false);
    setEvacuationError(null);
    setTransferTarget(null);
    setManualTransferTarget(null);
    setRouteSegmentIndex(0);
    setActiveFloor(startFloor.number);
    try {
      const [startFloorNodes, startFloorEdges] = await Promise.all([
        fetchPublicRouteNodes(startFloor.id),
        fetchPublicRouteEdges(startFloor.id),
      ]);
      const startNode = findRouteStartNode(startFloorNodes, startFloorEdges, installedNodeId);
      if (!startNode) {
        throw new Error(
          tr(lang, 'Не найдена стартовая панель на этаже', 'Start panel not found on the floor', 'Беренче каттагы башлангыч терминал табылмады'),
        );
      }

      console.log('[MallMap] first-floor startNode', {
        startNodeId: startNode.id,
        startNodeType: startNode.type,
      });

      const route = await buildRouteToStore({
        fromNodeId: startNode.id,
        storeSlug,
      });
      console.log('[MallMap] buildRouteToStore resolved', {
        routePathLength: route.routePath.length,
        segmentsCount: route.segments?.length,
        floorChangesCount: route.floorChanges?.length,
        instructionsCount: route.instructions.length,
      });
      startRoute(route);
      const routePanel = await fetchPanelByRouteNode(startNode.id).catch(() => null);
      const resolvedPanelId = routePanel?.id ?? panelId ?? null;
      const resolvedStoreId =
        route.targetStore?.id ??
        allStores.find((store) => store.slug === storeSlug)?.id ??
        null;
      if (resolvedPanelId) {
        trackPanelUsed(resolvedPanelId);
      }
      trackRouteBuilt(resolvedPanelId, resolvedStoreId, {
        fromNodeId: startNode.id,
        storeSlug,
        totalDistance: route.totalDistance,
        instructionsCount: route.instructions.length,
      });
    } catch (err) {
      console.log('[MallMap] buildRouteToStore failed', err);
      setActiveRoute(null);
      setEvacuationRoute(null);
      setEvacuationVisible(false);
      setRouteError(lang !== 'tt' && err instanceof Error ? err.message : (tr(lang, 'Не удалось построить маршрут', 'Failed to build route', 'Маршрут төзеп булмады')));
    } finally {
      setRouteLoading(false);
     }
   }

  // ---------- маршрут магазин → магазин ----------

  async function handleBuildRouteBetween() {
    const fromStoreId = routeBetweenFromStoreId;
    const toStoreId = routeBetweenToStoreId;
    if (!fromStoreId || !toStoreId || fromStoreId === toStoreId) {
      setRouteBetweenError(tr(lang, 'Выберите оба магазина', 'Select both stores', 'Ике кибетне дә сайлагыз'));
      return;
    }
    setRouteBetweenError(null);

    setRouteLoading(true);
    try {
      const endpoints = await resolveStoreRouteEndpoints(
        allStores,
        fromStoreId,
        toStoreId,
        fetchFloorScene,
      );
      if (!endpoints) {
        setRouteBetweenError(
          tr(lang, 'Маршрутные точки магазинов не найдены', 'Store route points not found', 'Кибетләрнең маршрут нокталары табылмады'),
        );
        return;
      }
      const route = await buildRoute({
        fromNodeId: endpoints.fromNodeId,
        toNodeId: endpoints.toNodeId,
      });
      const toStore = allStores.find((store) => store.id === toStoreId) ?? null;
      startRoute({
        ...route,
        targetStore: toStore
          ? {
              id: toStore.id,
              name: toStore.name,
              slug: toStore.slug,
              roomNumber: toStore.roomNumber,
              primaryRouteNodeId: null,
            }
          : null,
        evacuation: null,
      });
      const resolvedPanelId = panelId ?? null;
      if (resolvedPanelId) {
        trackPanelUsed(resolvedPanelId);
      }
      trackRouteBuilt(resolvedPanelId, toStoreId, {
        fromStoreId,
        toStoreId,
        mode: 'store-to-store',
        totalDistance: route.totalDistance,
        instructionsCount: route.instructions.length,
      });

      setRouteBetweenFromStoreId(null);
      setRouteBetweenToStoreId(null);
      setMobileRouteBuilderOpen(false);
    } catch (err) {
      setRouteBetweenError(lang !== 'tt' && err instanceof Error ? err.message : (tr(lang, 'Не удалось построить маршрут', 'Failed to build route', 'Маршрут төзеп булмады')));
      setActiveRoute(null);
      setEvacuationRoute(null);
      setEvacuationVisible(false);
    } finally {
      setRouteLoading(false);
    }
  }

  // ---------- зум ----------

  const handleResetView = () => {
    if (transitionTarget != null) return;
    // Отменяем активные анимации фокуса/маршрута, чтобы они не спорили с возвратом вида.
    manualInput.current += 1;
    setResetViewRequest((request) => request + 1);
  };

  const handleZoom = (delta: number) => {
    const controls = controlsRef.current;
    if (!controls || transitionTarget != null) return;

    const baseHeight = activeFloor === 0 ? CAMERA_HEIGHT_GROUND : CAMERA_HEIGHT_DEFAULT;
    const offset = controls.object.position.clone().sub(controls.target);
    const currentDistance = offset.length();
    if (currentDistance <= 0) return;

    const nextZoom = Math.min(MAX_MAP_ZOOM, Math.max(MIN_MAP_ZOOM, baseHeight * 2 / currentDistance + delta));
    const distance = baseHeight * 2 / nextZoom;
    if (Math.abs(currentDistance - distance) < 0.001) return;

    manualInput.current += 1;
    controls.object.position.copy(controls.target).add(offset.setLength(distance));
    controls.update();
    setZoom(nextZoom);
  };

  // ---------- шаринг ----------

  async function handleShareRoute() {
    if (!activeRoute) {
      setShareError(tr(lang, 'Сначала постройте маршрут', 'Build a route first', 'Башта маршрут төзегез'));
      return;
    }
    setShareLoading(true);
    setShareError(null);
    try {
      const { token } = await createSharedRoute(activeRoute);
      setShareToken(token);
    } catch (err) {
      setShareError(lang !== 'tt' && err instanceof Error ? err.message : tr(lang, 'Не удалось создать QR-код', 'Failed to generate QR code', 'QR-код төзеп булмады'));
      setShareToken(null);
    } finally {
      setShareLoading(false);
    }
  }

  const shareUrl = useMemo(
    () => (shareToken ? buildShareUrl(shareToken).replace('/#/', lang === 'tt' ? '/?lang=tt#/' : '/#/') : ''),
    [shareToken, lang],
  );

  // ---------- включение контролов после открытия ----------

  useLayoutEffect(() => {
    if (!justOpened) return;
    setControlsEnabled(false);
    const t = setTimeout(() => setControlsEnabled(true), 500);
    return () => clearTimeout(t);
  }, [justOpened]);

  // Подсказка по управлению 3D-картой — показываем один раз при открытии.
  useEffect(() => {
    setShowMapHint(true);
    const t = setTimeout(() => setShowMapHint(false), 4500);
    return () => clearTimeout(t);
  }, []);

  // ---------- модель ----------

  useEffect(() => {
    if (gltf && !canvasReady) setCanvasReady(true);
  }, [gltf, canvasReady]);

  const planMetrics: PlanMetrics | null = useMemo(() => {
    const floor = floors.find((f) => f.number === activeFloor);
    if (!floor) return null;
    return {
      width: floor.width ?? 900,
      height: floor.height ?? 600,
    };
  }, [floors, activeFloor]);

  const arrivalFloor = transitionTarget ?? activeFloor;
  const arrivalMetrics = transferPlan?.nextMetrics ?? planMetrics;
  const arrivalPoint = transferTarget != null
    ? getRouteSegment(activeRoute, routeSegmentIndex + 1)?.points[0]
    : undefined;
  const [arrivalX, , arrivalZ] = arrivalPoint && arrivalMetrics
    ? makePlanToScene(arrivalMetrics)(arrivalPoint)
    : [0, 0, 0];
  const arrivalHeight = arrivalFloor === 0 ? CAMERA_HEIGHT_GROUND : CAMERA_HEIGHT_DEFAULT;
  const transferCameraTarget: [number, number, number] = [arrivalX, 0, arrivalZ];
  const transferCameraPosition: [number, number, number] = [
    arrivalX, arrivalHeight * (2 / Math.max(0.01, zoom)), arrivalZ + 0.001,
  ];

  useEffect(() => setShowRouteToast(true), []);
  useEffect(() => {
    if (activeRoute) setShowRouteToast(false);
  }, [activeRoute]);

  const retryModel = () => {
    setModelError(false);
    setCanvasError(false);
    if (modelUrl) clearGLTFCache(modelUrl);
  };

  const retryFloors = () => {
    retry();
  };

  const retryScene = () => {
    retry();
  };

  // ---------- рендер вьюпорта ----------

  const floorContentLoading = !floorsError && !sceneError && !gltfError &&
    !modelError && !canvasError && (loading || gltfLoading);

  let viewport: React.ReactNode;
  if (panoramaOpen) {
    viewport = null;
  } else if (!modelUrl && !transfer && (!canvasReady || !loading)) {
    viewport = (
      <div
        className={styles.modelPlaceholder}
      >
        <span className={styles.modelPlaceholderLabel}>
          {loading ? tr(lang, 'Загрузка...', 'Loading…', 'Йөкләнә…') : lang === 'tt' ? `3D-модель · ${activeFloor} кат` : `3D-модель · этаж ${activeFloor}`}
        </span>
      </div>
    );
  } else if (gltfError || modelError || canvasError) {
    viewport = <ModelError onRetry={retryModel} />;
  } else if (!canvasReady && !gltf && !transfer) {
    viewport = (
      <div
        className={styles.modelPlaceholder}
      >
        <span className={styles.modelPlaceholderLabel}>
          {gltfLoading ? tr(lang, 'Загрузка модели…', 'Loading model…', 'Модель йөкләнә…') : lang === 'tt' ? `3D-модель · ${activeFloor} кат` : `3D-модель · этаж ${activeFloor}`}
        </span>
      </div>
    );
  } else {
    viewport = (
      <SceneErrorBoundary onError={() => setCanvasError(true)}>
        <SceneCanvas
          stores={displayStores}
          selectedStoreId={storeCardRequest?.store.id}
          onStoreClick={store => {
            setStoreCardRequest({ store });
            setFiltersOpen(true);
          }}
          key={canvasKey}
          gltf={gltf}
          nextGltf={nextGltf}
          metrics={planMetrics}
          nextMetrics={transferPlan?.nextMetrics ?? planMetrics}
          route={activeRoute}
          routeSegmentIndex={routeSegmentIndex}
          activeFloor={activeFloor}
          nextFloorNumber={transitionTarget}
          nextMarkersReady={preparedMarkerFloor === transitionTarget}
          transfer={transfer}
          shaft={null}
          routeAnimationPaused={transitionTarget != null || isSceneLoading}
          routeSegmentCompleted={completedRouteSegmentsRef.current.has(routeSegmentIndex)}
          onRouteSegmentComplete={handleRouteSegmentComplete}
          routeAnimationStyle={holidayTheme ? routeAnimationStyle : 'classic'}
          onReachTransfer={handleReachTransfer}
          onTransferComplete={handleTransferComplete}
          evacuationStairs={evacuationStairs}
          evacuationRoute={evacuationRoute}
          evacuationVisible={evacuationVisible}
          panelMarkers={panelMarkers}
          controlsRef={controlsRef}
          controlsEnabled={controlsEnabled}
          manualInput={manualInput}
          cameraConfig={cameraConfig}
          transferCameraPosition={transferCameraPosition}
          transferCameraTarget={transferCameraTarget}
          canvasRef={canvasRef}
          canvasStyle={canvasStyle}
          justOpened={justOpened}
          zoom={zoom}
          onZoomChange={setZoom}
          resetViewRequest={resetViewRequest}
          debug={DEBUG_3D}
          onContextLost={() => {
            setCanvasKey((k) => k + 1);
          }}
          textures={scene?.textures}
          nextTextures={nextSceneQuery.data?.textures}
        />
      </SceneErrorBoundary>
    );
  }

  return (
    <div className={styles.page} data-holiday-map={holidayTheme ? 'true' : undefined}>
      {holidayTheme ? (
        <div className="holiday-map-frame" aria-hidden="true">
          {winterFlakes.map(([x, y, size], i) => (
            <Snowflake key={i} strokeWidth={1} style={{
              left: x + '%', top: y + '%', width: size + 'vw', height: size + 'vw',
              opacity: .12 + (i % 4) * .045, transform: `translate(-50%, -50%) rotate(${i * 17}deg)`,
            }} />
          ))}
        </div>
      ) : null}
      <MapHeader
        holidayTheme={holidayTheme}
        lang={lang}
        onLangChange={changeLang}
        onOpenAdmin={onOpenAdmin}
        onOpenSearch={() => {
          setFiltersOpen(true);
          setMobileRouteBuilderOpen(false);
        }}
        now={now}
        banner={headerBanner}
      />

      <div className={styles.mapArea}>
        <div className={`${styles.widgetShell} ${filtersOpen ? styles.widgetShellOpen : ''}`}>
          <MallWidget
            storeCardRequest={storeCardRequest}
            key={widgetRefreshKey}
            open={filtersOpen}
            lang={lang}
            refreshKey={widgetRefreshKey}
            resetToken={searchResetToken}
            activeFloor={activeFloor}
            panelId={panelId}
            onExpand={() => setFiltersOpen(true)}
            onCollapse={() => setFiltersOpen(false)}
            onPanoramaOpenChange={setPanoramaOpen}
            onPickStore={(store) => {
              if (store?.slug) void handleBuildRouteToStore(store.slug);
            }}
          />
        </div>

        <div ref={viewportRef} className={styles.modelViewport} aria-busy={floorContentLoading || transitionTarget != null}>
          {canvasReady && floorContentLoading && (
            <div className={styles.floorLoadingOverlay} role="status">
              <span className={styles.modelPlaceholderLabel}>
                {tr(lang, 'Загрузка этажа…', 'Loading floor…', 'Кат йөкләнә…')}
              </span>
            </div>
          )}
          {floorsError ? (
            <div className={styles.errorOverlay}>
              <p>{lang === 'tt' ? 'Катларны йөкләп булмады' : floorsError}</p>
              <button type="button" className={styles.retryBtn} onClick={retryFloors}>{tr(lang, 'Повторить', 'Retry', 'Кабатлау')}</button>
            </div>
          ) : sceneError ? (
            <div className={styles.errorOverlay}>
              <p>{lang === 'tt' ? 'Картаны йөкләп булмады' : sceneError}</p>
              <button type="button" className={styles.retryBtn} onClick={retryScene}>{tr(lang, 'Повторить', 'Retry', 'Кабатлау')}</button>
            </div>
          ) : (
            viewport
          )}
        </div>

        <div className={styles.routeNotices} aria-live="polite">
          {(routeLoading || routeError || (activeRoute && !evacuationVisible)) ? (
            <div className={styles.routeStatus} data-snow-cap="status">
              {routeLoading ? (
                <span>{tr(lang, 'Построение маршрута…', 'Building route…', 'Маршрут төзелә…')}</span>
              ) : routeError ? (
                <span className={styles.routeError}>{routeError}</span>
              ) : activeRoute ? (
                <>
                  <span>
                    {lang === 'tt'
                      ? `«${placeName(activeRoute.targetStore?.name ?? 'Кибет', lang)}» — маршрут`
                      : lang === 'en'
                        ? `Route to “${activeRoute.targetStore?.name ?? 'store'}”`
                        : `Маршрут до «${activeRoute.targetStore?.name ?? 'магазина'}»`}
                    {showRouteMetrics ? (
                      <>
                        {': '}
                        {formatRouteDistance(activeRoute.totalDistance, lang)} ·{' '}
                        {activeRoute.instructions.length}{' '}
                        {tr(lang, 'шагов', 'steps', 'адым')}
                      </>
                    ) : null}
                  </span>
                  <button
                    type="button"
                    className={styles.routeStatusBtn}
                    onClick={() => void handleStartEvacuation()}
                    disabled={evacuationLoading || transitionTarget != null}
                  >
                    {evacuationLoading ? '…' : tr(lang, 'Эвакуация', 'Evacuation', 'Эвакуация')}
                  </button>
                </>
              ) : null}
            </div>
          ) : null}

          {evacuationVisible && evacuationRoute?.route ? (
            <div className={styles.evacuationStatus} data-snow-cap="status">
              <span>
                {tr(lang, 'Эвакуация: ', 'Evacuation: ', 'Эвакуация: ')}
                {placeName(evacuationRoute.stair.name ?? (tr(lang, 'пожарная лестница', 'fire staircase', 'янгын баскычы')), lang)}
              </span>
              <button
                type="button"
                className={styles.routeStatusBtn}
                onClick={handleCancelEvacuation}
              >
                {tr(lang, 'Обычный маршрут', 'Regular route', 'Гадәти маршрут')}
              </button>
            </div>
          ) : null}

          {evacuationError ? (
            <div className={styles.evacuationStatus} role="alert">
              {evacuationError}
            </div>
          ) : null}

          {transitionTarget != null ? (
            <div className={styles.transferOverlay} role="status">
              <span className={styles.transferOverlayTitle}>
                {floorTransferTitle(activeFloor, transitionTarget, lang)}
              </span>
              <span className={styles.transferOverlayHint}>
                {(() => {
                  if (!nextGltf && nextFloorLoading) {
                    return tr(lang, 'Загрузка этажа…', 'Loading floor…', 'Кат йөкләнә…');
                  }
                  const type = transferTarget != null
                    ? activeRoute?.floorChanges?.find(
                      (c) => c.fromFloor === activeFloor && c.toFloor === transitionTarget,
                    )?.type
                    : null;
                  const labels = type ? TRANSFER_TYPE_LABELS[type] : null;
                  return labels
                    ? labels[lang]
                    : tr(lang, 'Смена этажа', 'Changing floors', 'Башка катка күчү');
                })()}
              </span>
            </div>
          ) : null}
        </div>

        <MapFloorControls floors={floorNumbers} activeFloor={transitionTarget ?? activeFloor} onFloorChange={handleFloorChange} />


        {showMapHint && !activeRoute ? (
          <div className={styles.mapHint} role="status">
            {tr(lang, 'Перетаскивайте — вращение · Жест или +/− — масштаб', 'Drag to rotate · Pinch or use +/− to zoom', 'Сөйрәп борыгыз · Масштаб +/−')}
          </div>
        ) : null}

        <MapZoomControls
          lang={lang}
          onZoomIn={() => handleZoom(0.2)}
          onZoomOut={() => handleZoom(-0.2)}
          onResetView={handleResetView}
          resetDisabled={transitionTarget != null}
          onShare={() => void handleShareRoute()}
          shareLoading={shareLoading}
          hasRoute={!!activeRoute}
        />

        {!filtersOpen && !mobileRouteBuilderOpen ? (
          <MobileMapActions
            lang={lang}
            onOpenRouteBuilder={() => {
              setFiltersOpen(false);
              setMobileRouteBuilderOpen(true);
            }}
            onShare={() => {
              void handleShareRoute();
            }}
            canShare={!!activeRoute}
            shareLoading={shareLoading}
          />
        ) : null}
      </div>

      <RouteBuilderWindow
        stores={displayStores}
        fromStoreId={routeBetweenFromStoreId}
        toStoreId={routeBetweenToStoreId}
        error={routeBetweenError}
        loading={routeLoading}
        onFromChange={setRouteBetweenFromStoreId}
        onToChange={setRouteBetweenToStoreId}
        onBuild={handleBuildRouteBetween}
        mobileOpen={mobileRouteBuilderOpen}
        onMobileClose={() => setMobileRouteBuilderOpen(false)}
        lang={lang}
      />

      <ShareQrModal
        lang={lang}
        shareToken={shareToken}
        shareLoading={shareLoading}
        shareError={shareError}
        shareUrl={shareUrl}
        onClose={() => setShareToken(null)}
      />
    </div>
  );
}
