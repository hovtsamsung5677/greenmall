import type { QueryClient } from '@tanstack/react-query';
import { fetchCategories, fetchStores, MAX_STORES } from '@api/categories';
import { resolveAssetUrl } from '@api/fileAssets';
import { fetchFloorGraph, findPanelNodeId, type FloorGraphData } from '@api/floorGraph';
import { fetchFloorScene, fetchFloors } from '@api/floors';
import { fetchActiveHeaderBanner, type HeaderBanner } from '@api/headerBanners';
import {
  fetchInfrastructureIcons,
  infrastructureIconsKey,
  type InfrastructureIcon,
} from '@api/infrastructureIcons';
import { fetchPanelByRouteNode, type PublicPanel } from '@api/panels';
import { queryKeys } from '@api/queryKeys';
import { routeThemeQuery, type RouteTheme } from '@api/routeTheme';
import type {
  ApiCategory,
  ApiFloor,
  ApiFloorScene,
  ApiStore,
} from '@api/types';
import { CATEGORY_ICONS } from '@utils/categoryIcons';
import { resolveModelUrl } from '@utils/floors';
import { isIconAssetFailed, normalizeIconAssetUrl, storeIconUrl } from '@utils/storeIcons';

const SECONDARY_PREFETCH_STALE_TIME = 30_000;
/** Не держим экран ожидания из-за медленной/недоступной 3D-модели. */
const MODEL_PREFETCH_TIMEOUT_MS = 4_000;
const EMPTY_FLOOR_GRAPH: FloorGraphData = { nodes: [], edges: [], stairs: [] };

const preloadedIconUrls = new Map<string, Promise<void>>();
const warmupByClient = new WeakMap<QueryClient, Promise<void>>();

interface CriticalMapData {
  floors: ApiFloor[];
  stores: ApiStore[];
  categories: ApiCategory[];
  firstFloor: ApiFloor | null;
  scene: ApiFloorScene | null;
  icons: InfrastructureIcon[];
  graph: FloorGraphData;
  panelId: string | null;
  panel: PublicPanel | null;
  banner: HeaderBanner | null;
  routeTheme: RouteTheme | null;
}

/** Только для тестов: сбрасывает in-memory карту уже прогретых картинок. */
export function resetIconPreloadCache(): void {
  preloadedIconUrls.clear();
}

function pickFirstFloor(floors: ApiFloor[]): ApiFloor | null {
  return floors.find((floor) => floor.number === 1) ?? floors[0] ?? null;
}

function collectStoreIconUrls(stores: ApiStore[], floorNumber: number): string[] {
  const urls: string[] = [];
  const seen = new Set<string>();
  const add = (value: string | null | undefined) => {
    if (!value || seen.has(value)) return;
    seen.add(value);
    urls.push(value);
  };

  for (const store of stores) {
    if (store.isVisible === false || store.floor?.number !== floorNumber) continue;
    add(storeIconUrl(store));
    // Если загруженная иконка категории не откроется, маркер откатится
    // на логотип магазина — его тоже стоит держать готовым.
    add(normalizeIconAssetUrl(store.logoAsset?.url));
    add(normalizeIconAssetUrl(store.category?.icon));
  }

  return urls;
}

function isVideoAsset(asset: { mimeType?: string | null; url: string }): boolean {
  return Boolean(
    asset.mimeType?.startsWith('video/') ||
      /\.(mp4|webm|m4v)(?:[?#]|$)/i.test(asset.url),
  );
}

/**
 * Заранее загружает и декодирует картинки, чтобы маркеры магазинов
 * появлялись сразу с иконками, а не дорисовывались после открытия карты.
 * Повторные вызовы ждут тот же запрос и не создают дубликаты.
 */
export function preloadIconUrls(urls: Array<string | null | undefined>): Promise<void> {
  if (typeof Image === 'undefined') return Promise.resolve();

  const pending: Promise<void>[] = [];

  for (const raw of urls) {
    const url = raw?.trim();
    if (!url || isIconAssetFailed(url)) continue;

    let promise = preloadedIconUrls.get(url);
    if (!promise) {
      promise = new Promise<void>((resolve) => {
        const image = new Image();
        image.decoding = 'async';
        let settled = false;
        const finish = (ok: boolean) => {
          if (settled) return;
          settled = true;
          if (!ok) preloadedIconUrls.delete(url);
          resolve();
        };

        if (typeof image.decode === 'function') {
          image.src = url;
          image.decode().then(() => finish(true), () => finish(false));
        } else {
          image.onload = () => finish(true);
          image.onerror = () => finish(false);
          image.src = url;
        }
      });
      preloadedIconUrls.set(url, promise);
    }
    pending.push(promise);
  }

  return Promise.all(pending).then(() => undefined);
}

export function preloadStoreIcons(stores: ApiStore[], floorNumber: number): Promise<void> {
  return preloadIconUrls(collectStoreIconUrls(stores, floorNumber));
}

function preloadCriticalIcons(data: CriticalMapData): Promise<void> {
  const urls: Array<string | null | undefined> = [
    ...Object.values(CATEGORY_ICONS),
  ];
  for (const category of data.categories) {
    urls.push(normalizeIconAssetUrl(category.icon));
  }
  const bannerAsset = data.banner?.asset;
  if (bannerAsset && !isVideoAsset(bannerAsset)) {
    urls.push(resolveAssetUrl(bannerAsset.url));
  }
  if (data.firstFloor) {
    urls.push(...collectStoreIconUrls(data.stores, data.firstFloor.number));
  }
  return preloadIconUrls(urls);
}

function readCachedCritical(queryClient: QueryClient): CriticalMapData | null {
  const floors = queryClient.getQueryData<ApiFloor[]>(queryKeys.floors);
  const stores = queryClient.getQueryData<ApiStore[]>(queryKeys.stores(MAX_STORES));
  const categories = queryClient.getQueryData<ApiCategory[]>(queryKeys.categories);
  const firstFloor = floors ? pickFirstFloor(floors) : null;

  if (!floors?.length || stores === undefined || categories === undefined || !firstFloor) {
    return null;
  }

  const scene = queryClient.getQueryData<ApiFloorScene>(
    queryKeys.floorScene(firstFloor.id),
  );
  const graph = queryClient.getQueryData<FloorGraphData>(
    queryKeys.floorGraph(firstFloor.id),
  );
  const icons =
    firstFloor.number > 0
      ? queryClient.getQueryData<InfrastructureIcon[]>(
          infrastructureIconsKey(firstFloor.number),
        )
      : [];
  if (scene === undefined || graph === undefined || icons === undefined) return null;

  const panelId = findPanelNodeId(graph.nodes, graph.edges);
  const panel = panelId
    ? queryClient.getQueryData<PublicPanel>(queryKeys.panelByNode(panelId))
    : null;
  if (panelId && panel === undefined) return null;

  const banner = queryClient.getQueryData<HeaderBanner | null>(
    queryKeys.activeHeaderBanner,
  );
  const routeTheme = queryClient.getQueryData<RouteTheme | null>(
    routeThemeQuery.queryKey,
  );
  if (banner === undefined || routeTheme === undefined) return null;

  return {
    floors,
    stores,
    categories,
    firstFloor,
    scene,
    icons,
    graph,
    panelId,
    panel: panel ?? null,
    banner,
    routeTheme,
  };
}

/**
 * Запрашивает свежие критические данные; при сетевой ошибке оставляет
 * предыдущий снимок, чтобы карта всё равно открылась.
 */
async function fetchCritical(queryClient: QueryClient): Promise<CriticalMapData> {
  const floorsKey = queryKeys.floors;
  const storesKey = queryKeys.stores(MAX_STORES);
  const categoriesKey = queryKeys.categories;
  const bannerKey = queryKeys.activeHeaderBanner;

  const [floors, stores, categories, banner, routeTheme] = await Promise.all([
    queryClient
      .fetchQuery<ApiFloor[]>({
        queryKey: floorsKey,
        queryFn: ({ signal }) => fetchFloors(signal),
        staleTime: 0,
        retry: false,
      })
      .catch(() => queryClient.getQueryData<ApiFloor[]>(floorsKey) ?? []),
    queryClient
      .fetchQuery<ApiStore[]>({
        queryKey: storesKey,
        queryFn: ({ signal }) => fetchStores(MAX_STORES, signal),
        staleTime: 0,
        retry: false,
      })
      .catch(() => queryClient.getQueryData<ApiStore[]>(storesKey) ?? []),
    queryClient
      .fetchQuery<ApiCategory[]>({
        queryKey: categoriesKey,
        queryFn: ({ signal }) => fetchCategories(signal),
        staleTime: 0,
        retry: false,
      })
      .catch(() => queryClient.getQueryData<ApiCategory[]>(categoriesKey) ?? []),
    queryClient
      .fetchQuery<HeaderBanner | null>({
        queryKey: bannerKey,
        queryFn: ({ signal }) => fetchActiveHeaderBanner(signal),
        staleTime: 0,
        retry: false,
      })
      .catch(() => queryClient.getQueryData<HeaderBanner | null>(bannerKey) ?? null),
    queryClient
      .fetchQuery<RouteTheme>({
        ...routeThemeQuery,
        staleTime: 0,
        retry: false,
      })
      .catch(
        () =>
          queryClient.getQueryData<RouteTheme>(routeThemeQuery.queryKey) ?? null,
      ),
  ]);

  const firstFloor = pickFirstFloor(floors);
  let scene: ApiFloorScene | null = null;
  let icons: InfrastructureIcon[] = [];
  let graph: FloorGraphData = EMPTY_FLOOR_GRAPH;
  let panelId: string | null = null;
  let panel: PublicPanel | null = null;

  if (firstFloor) {
    const sceneKey = queryKeys.floorScene(firstFloor.id);
    const iconsKey = infrastructureIconsKey(firstFloor.number);
    const graphKey = queryKeys.floorGraph(firstFloor.id);

    const [sceneResult, iconsResult, graphResult] = await Promise.all([
      queryClient
        .fetchQuery<ApiFloorScene>({
          queryKey: sceneKey,
          queryFn: ({ signal }) => fetchFloorScene(firstFloor.id, signal),
          staleTime: 0,
          retry: false,
        })
        .catch(() => queryClient.getQueryData<ApiFloorScene>(sceneKey) ?? null),
      firstFloor.number > 0
        ? queryClient
            .fetchQuery<InfrastructureIcon[]>({
              queryKey: iconsKey,
              queryFn: ({ signal }) =>
                fetchInfrastructureIcons(firstFloor.number, signal),
              staleTime: 0,
              retry: false,
            })
            .catch(
              () =>
                queryClient.getQueryData<InfrastructureIcon[]>(iconsKey) ?? [],
            )
        : Promise.resolve([]),
      queryClient
        .fetchQuery<FloorGraphData>({
          queryKey: graphKey,
          queryFn: ({ signal }) => fetchFloorGraph(firstFloor.id, signal),
          staleTime: 0,
          retry: false,
        })
        .catch(
          () => queryClient.getQueryData<FloorGraphData>(graphKey) ?? EMPTY_FLOOR_GRAPH,
        ),
    ]);
    scene = sceneResult;
    icons = iconsResult;
    graph = graphResult;
    panelId = findPanelNodeId(graph.nodes, graph.edges);

    if (panelId) {
      const panelKey = queryKeys.panelByNode(panelId);
      panel = await queryClient
        .fetchQuery<PublicPanel>({
          queryKey: panelKey,
          queryFn: ({ signal }) => fetchPanelByRouteNode(panelId!, signal),
          staleTime: 0,
          retry: false,
        })
        .catch(() => queryClient.getQueryData<PublicPanel>(panelKey) ?? null);
    }
  }

  return {
    floors,
    stores,
    categories,
    firstFloor,
    scene,
    icons,
    graph,
    panelId,
    panel,
    banner,
    routeTheme,
  };
}

async function prefetchFloorModel(
  floor: ApiFloor | null,
  scene: ApiFloorScene | null,
): Promise<void> {
  // В тестовых/неполных сценах без описания этажа модель не прогреваем.
  if (!floor || !scene?.floor) return;

  const modelUrl = resolveModelUrl(
    floor.number,
    scene.floor.modelAsset?.url ?? null,
  );
  if (!modelUrl) return;

  try {
    // gltfCache тянет three.js, поэтому импортируем его только в фоне.
    const { loadGLTFCached } = await import('@components/MallMap/gltfCache');
    await new Promise<void>((resolve) => {
      const timer = setTimeout(resolve, MODEL_PREFETCH_TIMEOUT_MS);
      const done = () => {
        clearTimeout(timer);
        resolve();
      };
      loadGLTFCached(modelUrl).then(done, done);
    });
  } catch {
    // Ошибку модели покажет сама карта; экран ожидания из-за неё не блокируем.
  }
}

function prefetchOtherFloorIcons(queryClient: QueryClient, floors: ApiFloor[]): void {
  for (const floor of floors) {
    if (floor.number <= 0) continue;
    // Первый этаж уже загружен критически; остальные — заранее, чтобы
    // переключение этажа не ждало появления иконок инфраструктуры.
    void queryClient
      .prefetchQuery({
        queryKey: infrastructureIconsKey(floor.number),
        queryFn: ({ signal }) => fetchInfrastructureIcons(floor.number, signal),
        staleTime: SECONDARY_PREFETCH_STALE_TIME,
      })
      .catch(() => undefined);
  }
}

function scheduleBackgroundRefresh(queryClient: QueryClient, network: Promise<CriticalMapData>): void {
  void network
    .then((fresh) => {
      void preloadCriticalIcons(fresh);
      void prefetchFloorModel(fresh.firstFloor, fresh.scene);
      prefetchOtherFloorIcons(queryClient, fresh.floors);
    })
    .catch(() => undefined);
}

async function runPrefetch(queryClient: QueryClient): Promise<void> {
  const cached = readCachedCritical(queryClient);
  const network = fetchCritical(queryClient);

  if (cached) {
    // Stale-while-revalidate: показываем снимок сразу, а свежие данные
    // подтягиваются фоном. Если они изменились, карта обновится сама.
    scheduleBackgroundRefresh(queryClient, network);
    prefetchOtherFloorIcons(queryClient, cached.floors);
    await Promise.all([
      preloadCriticalIcons(cached),
      prefetchFloorModel(cached.firstFloor, cached.scene),
    ]);
    return;
  }

  const fresh = await network;
  await Promise.all([
    preloadCriticalIcons(fresh),
    prefetchFloorModel(fresh.firstFloor, fresh.scene),
  ]);
  prefetchOtherFloorIcons(queryClient, fresh.floors);
}

/**
 * Прогревает кеш данных карты, пока пользователь видит экран ожидания:
 * этажи, категории, магазины, сцена, маршрутный граф и иконки инфраструктуры
 * первого этажа, тема маршрутов, шапка, модель этажа и картинки иконок.
 *
 * При наличии сохранённого снимка сразу использует его и обновляет в фоне,
 * поэтому после перезагрузки карта открывается без ожидания сети.
 */
export function prefetchMapData(queryClient: QueryClient): Promise<void> {
  const existing = warmupByClient.get(queryClient);
  if (existing) return existing;

  const promise = runPrefetch(queryClient).finally(() => {
    if (warmupByClient.get(queryClient) === promise) {
      warmupByClient.delete(queryClient);
    }
  });
  warmupByClient.set(queryClient, promise);
  return promise;
}
