import {
  dehydrate,
  hydrate,
  type DehydratedState,
  type QueryClient,
  type QueryKey,
} from '@tanstack/react-query';

/** Версия схемы кеша: меняйте при изменении формата данных, чтобы сбросить старый кеш. */
const QUERY_CACHE_VERSION = 2;
export const QUERY_CACHE_STORAGE_KEY = `greenmall.queryCache.v${QUERY_CACHE_VERSION}`;
const LEGACY_CACHE_KEYS = ['greenmall.queryCache.v1'];
/** Сколько храним снимок между перезагрузками. Данные всё равно ревалидируются при старте. */
export const QUERY_CACHE_MAX_AGE = 24 * 60 * 60 * 1000;
const PERSIST_DEBOUNCE_MS = 250;

export type QueryCacheStorage = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;

interface PersistedQueryCache {
  version: number;
  savedAt: number;
  state: DehydratedState;
}

/**
 * В localStorage храним только публичные данные карты и каталога.
 * Админские списки, токены и результаты действий туда не попадают.
 */
const PERSISTED_QUERY_ROOTS = new Set([
  'floors',
  'floorScene',
  'floorGraph',
  'stores',
  'categories',
  'route-theme',
  'infrastructure-icons',
  'headerBanner',
  'panel',
]);

export function isPersistedQueryKey(queryKey: QueryKey): boolean {
  const root = queryKey[0];
  return typeof root === 'string' && PERSISTED_QUERY_ROOTS.has(root);
}

function getDefaultStorage(): QueryCacheStorage | null {
  try {
    return typeof window === 'undefined' ? null : window.localStorage;
  } catch {
    // Приватный режим или заблокированное хранилище — работаем без персиста.
    return null;
  }
}

function removeLegacySnapshots(storage: QueryCacheStorage): void {
  for (const key of LEGACY_CACHE_KEYS) {
    try {
      storage.removeItem(key);
    } catch {
      // Хранилище недоступно — игнорируем.
    }
  }
}

/**
 * Синхронно поднимает прошлый снимок до первого рендера.
 * Компоненты сразу получают данные и иконки, а свежесть обновляет React Query.
 */
export function hydrateQueryCache(
  queryClient: QueryClient,
  storage: QueryCacheStorage | null = getDefaultStorage(),
  now = Date.now(),
): boolean {
  if (!storage) return false;
  removeLegacySnapshots(storage);

  try {
    const raw = storage.getItem(QUERY_CACHE_STORAGE_KEY);
    if (!raw) return false;

    const parsed = JSON.parse(raw) as Partial<PersistedQueryCache>;
    const isValid =
      parsed.version === QUERY_CACHE_VERSION &&
      typeof parsed.savedAt === 'number' &&
      now - parsed.savedAt <= QUERY_CACHE_MAX_AGE &&
      parsed.state !== undefined &&
      Array.isArray(parsed.state.queries);

    if (!isValid) {
      storage.removeItem(QUERY_CACHE_STORAGE_KEY);
      return false;
    }

    hydrate(queryClient, parsed.state!);
    return true;
  } catch {
    try {
      storage.removeItem(QUERY_CACHE_STORAGE_KEY);
    } catch {
      // Хранилище недоступно — просто игнорируем.
    }
    return false;
  }
}

/**
 * Подписывается на изменения QueryClient и сохраняет публичные запросы
 * с небольшой задержкой, чтобы пачка обновлений писалась одним снимком.
 * Если данные не изменились (например, опрос вернул 304/те же данные),
 * повторной записи в localStorage нет — это бережёт главный поток киоска.
 */
export function startQueryCachePersistence(
  queryClient: QueryClient,
  storage: QueryCacheStorage | null = getDefaultStorage(),
): () => void {
  if (!storage) return () => undefined;

  let timer: ReturnType<typeof setTimeout> | null = null;
  let persistedData = new Map<string, unknown>();

  const flush = (force = false) => {
    timer = null;
    try {
      const queries = queryClient
        .getQueryCache()
        .getAll()
        .filter(
          (query) =>
            query.state.status === 'success' &&
            query.state.data !== undefined &&
            isPersistedQueryKey(query.queryKey),
        );
      if (!queries.length) return;

      let changed = force || queries.length !== persistedData.size;
      if (!changed) {
        for (const query of queries) {
          if (
            !persistedData.has(query.queryHash) ||
            persistedData.get(query.queryHash) !== query.state.data
          ) {
            changed = true;
            break;
          }
        }
      }
      if (!changed) return;

      const state = dehydrate(queryClient, {
        shouldDehydrateQuery: (query) =>
          query.state.status === 'success' &&
          query.state.data !== undefined &&
          isPersistedQueryKey(query.queryKey),
      });
      const payload: PersistedQueryCache = {
        version: QUERY_CACHE_VERSION,
        savedAt: Date.now(),
        state,
      };
      storage.setItem(QUERY_CACHE_STORAGE_KEY, JSON.stringify(payload));
      persistedData = new Map(queries.map((query) => [query.queryHash, query.state.data]));
    } catch {
      // Переполнение квоты или недоступное хранилище не должны ломать карту.
    }
  };

  const schedule = () => {
    if (timer !== null) return;
    timer = setTimeout(() => flush(false), PERSIST_DEBOUNCE_MS);
  };

  const unsubscribe = queryClient.getQueryCache().subscribe(schedule);

  const onPageHide = () => {
    if (timer !== null) {
      clearTimeout(timer);
      timer = null;
    }
    flush(true);
  };

  if (typeof window !== 'undefined') {
    window.addEventListener('pagehide', onPageHide);
  }

  return () => {
    unsubscribe();
    if (timer !== null) {
      clearTimeout(timer);
      timer = null;
    }
    if (typeof window !== 'undefined') {
      window.removeEventListener('pagehide', onPageHide);
    }
  };
}

/**
 * Помечает публичные данные карты устаревшими и запускает их обновление.
 * Вызывается после выхода из админки: правки сразу подхватываются картой,
 * а не ждут следующего 5-секундного опроса.
 */
export function invalidatePublicQueries(queryClient: QueryClient): Promise<void> {
  return queryClient.invalidateQueries({
    predicate: (query) => isPersistedQueryKey(query.queryKey),
    refetchType: 'all',
  });
}
