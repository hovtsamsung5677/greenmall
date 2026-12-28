import { afterEach, describe, expect, it, vi } from 'vitest';
import { QueryClient } from '@tanstack/react-query';
import {
  hydrateQueryCache,
  invalidatePublicQueries,
  isPersistedQueryKey,
  QUERY_CACHE_MAX_AGE,
  QUERY_CACHE_STORAGE_KEY,
  startQueryCachePersistence,
  type QueryCacheStorage,
} from './queryCache';

function makeStorage(): QueryCacheStorage & { data: Map<string, string> } {
  const data = new Map<string, string>();
  return {
    data,
    getItem: (key) => data.get(key) ?? null,
    setItem: (key, value) => { data.set(key, value); },
    removeItem: (key) => { data.delete(key); },
  };
}

function makeClient() {
  return new QueryClient({ defaultOptions: { queries: { retry: false } } });
}

describe('query cache persistence', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it('persists only public map queries and restores them on the next start', () => {
    vi.useFakeTimers();
    const storage = makeStorage();
    const client = makeClient();
    const stop = startQueryCachePersistence(client, storage);

    client.setQueryData(['categories'], [{ id: 'cat-1' }]);
    client.setQueryData(['stores', { limit: 200 }], [{ id: 'store-1' }]);
    client.setQueryData(['admin', 'stores'], [{ id: 'private-store' }]);
    vi.advanceTimersByTime(300);
    stop();

    const raw = storage.getItem(QUERY_CACHE_STORAGE_KEY);
    expect(raw).toBeTruthy();
    expect(raw).not.toContain('private-store');

    const restored = makeClient();
    expect(hydrateQueryCache(restored, storage)).toBe(true);
    expect(restored.getQueryData(['categories'])).toEqual([{ id: 'cat-1' }]);
    expect(restored.getQueryData(['stores', { limit: 200 }])).toEqual([{ id: 'store-1' }]);
    expect(restored.getQueryData(['admin', 'stores'])).toBeUndefined();
  });

  it('drops an expired snapshot', () => {
    vi.useFakeTimers();
    const storage = makeStorage();
    const client = makeClient();
    const stop = startQueryCachePersistence(client, storage);
    client.setQueryData(['floors'], [{ id: 'f1' }]);
    vi.advanceTimersByTime(300);
    stop();

    const restored = makeClient();
    expect(
      hydrateQueryCache(
        restored,
        storage,
        Date.now() + QUERY_CACHE_MAX_AGE + 1,
      ),
    ).toBe(false);
    expect(restored.getQueryData(['floors'])).toBeUndefined();
    expect(storage.getItem(QUERY_CACHE_STORAGE_KEY)).toBeNull();
  });

  it('ignores broken snapshots without throwing', () => {
    const storage = makeStorage();
    storage.setItem(QUERY_CACHE_STORAGE_KEY, '{not json');
    const client = makeClient();

    expect(hydrateQueryCache(client, storage)).toBe(false);
    expect(storage.getItem(QUERY_CACHE_STORAGE_KEY)).toBeNull();
  });

  it('invalidates public queries without touching admin data', async () => {
    const client = makeClient();
    const refetch = vi.fn().mockResolvedValue('fresh');
    const adminRefetch = vi.fn().mockResolvedValue('admin');
    client.setQueryData(['stores', { limit: 200 }], [{ id: 'old' }]);
    client.setQueryData(['admin', 'stores'], [{ id: 'admin-old' }]);
    const publicQuery = client.getQueryCache().find({ queryKey: ['stores', { limit: 200 }] })!;
    const adminQuery = client.getQueryCache().find({ queryKey: ['admin', 'stores'] })!;
    publicQuery.fetch = refetch;
    adminQuery.fetch = adminRefetch;

    await invalidatePublicQueries(client);

    expect(publicQuery.state.isInvalidated).toBe(true);
    expect(refetch).toHaveBeenCalled();
    expect(adminQuery.state.isInvalidated).toBe(false);
    expect(adminRefetch).not.toHaveBeenCalled();
  });

  it('knows which query roots may be persisted', () => {
    expect(isPersistedQueryKey(['floors'])).toBe(true);
    expect(isPersistedQueryKey(['stores', { limit: 200 }])).toBe(true);
    expect(isPersistedQueryKey(['admin', 'users'])).toBe(false);
    expect(isPersistedQueryKey(['sharedRoute', 'token'])).toBe(false);
  });
});
