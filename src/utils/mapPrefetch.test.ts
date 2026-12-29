import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { QueryClient } from '@tanstack/react-query';
import { queryKeys } from '@api/queryKeys';
import { infrastructureIconsKey } from '@api/infrastructureIcons';
import { routeThemeQuery } from '@api/routeTheme';
import { prefetchMapData, resetIconPreloadCache } from './mapPrefetch';

const api = vi.hoisted(() => ({
  fetchFloors: vi.fn(),
  fetchFloorScene: vi.fn(),
  fetchStores: vi.fn(),
  fetchCategories: vi.fn(),
  fetchInfrastructureIcons: vi.fn(),
}));

vi.mock('@api/floors', () => ({
  fetchFloors: api.fetchFloors,
  fetchFloorScene: api.fetchFloorScene,
}));
vi.mock('@api/categories', () => ({
  fetchStores: api.fetchStores,
  fetchCategories: api.fetchCategories,
  MAX_STORES: 200,
}));
vi.mock('@api/infrastructureIcons', () => ({
  fetchInfrastructureIcons: api.fetchInfrastructureIcons,
  infrastructureIconsKey: (floor: number) => ['infrastructure-icons', floor],
}));
vi.mock('@api/routeTheme', () => ({
  routeThemeQuery: {
    queryKey: ['route-theme'],
    queryFn: () => Promise.resolve('classic'),
    staleTime: 30_000,
  },
}));

const preloadedImages: string[] = [];

class FakeImage {
  decoding = '';
  set src(value: string) {
    preloadedImages.push(value);
  }
  decode() {
    return Promise.resolve();
  }
}

function makeClient() {
  return new QueryClient({ defaultOptions: { queries: { retry: false } } });
}

describe('prefetchMapData', () => {
  beforeEach(() => {
    preloadedImages.length = 0;
    resetIconPreloadCache();
    vi.stubGlobal('Image', FakeImage);
    api.fetchFloors.mockResolvedValue([
      { id: 'f1', number: 1, name: '1 этаж' },
      { id: 'f2', number: 2, name: '2 этаж' },
    ]);
    api.fetchStores.mockResolvedValue([
      {
        id: 's1',
        name: 'Store 1',
        floorId: 'f1',
        floor: { id: 'f1', number: 1, name: '1 этаж' },
        isVisible: true,
        category: null,
        logoAsset: { url: '/uploads/logo.png' },
      },
      {
        id: 's2',
        name: 'Store 2',
        floorId: 'f2',
        floor: { id: 'f2', number: 2, name: '2 этаж' },
        isVisible: true,
        category: null,
        logoAsset: { url: '/uploads/logo2.png' },
      },
    ]);
    api.fetchCategories.mockResolvedValue([
      { id: 'c1', name: 'Bank', slug: 'bank', icon: '/uploads/bank.svg' },
    ]);
    api.fetchFloorScene.mockResolvedValue({ stores: [] });
    api.fetchInfrastructureIcons.mockResolvedValue([]);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.clearAllMocks();
  });

  it('prefetches infrastructure icons for zero and negative floors', async () => {
    api.fetchFloors.mockResolvedValue([
      { id: 'f0', number: 0, name: '0 этаж' },
      { id: 'fm1', number: -1, name: '-1 этаж' },
    ]);
    api.fetchStores.mockResolvedValue([]);
    api.fetchFloorScene.mockResolvedValue({
      floor: { id: 'f0', number: 0, name: '0 этаж' },
      stores: [],
    });
    const client = makeClient();

    await prefetchMapData(client);

    expect(api.fetchInfrastructureIcons).toHaveBeenCalledWith(0, expect.anything());
    expect(api.fetchInfrastructureIcons).toHaveBeenCalledWith(-1, expect.anything());
    await vi.waitFor(() => {
      expect(client.getQueryData(infrastructureIconsKey(0))).toEqual([]);
      expect(client.getQueryData(infrastructureIconsKey(-1))).toEqual([]);
    });
  });

  it('warms queries, the first floor scene, floor icons and store icons', async () => {
    const client = makeClient();
    await prefetchMapData(client);

    expect(client.getQueryData(queryKeys.floors)).toHaveLength(2);
    expect(client.getQueryData(queryKeys.stores(200))).toHaveLength(2);
    expect(client.getQueryData(queryKeys.categories)).toHaveLength(1);
    expect(api.fetchFloorScene).toHaveBeenCalledWith('f1', expect.anything());
    expect(preloadedImages).toContain('/uploads/logo.png');
    expect(preloadedImages).toContain('/uploads/bank.svg');
    expect(preloadedImages).not.toContain('/uploads/logo2.png');

    await vi.waitFor(() => {
      expect(api.fetchInfrastructureIcons).toHaveBeenCalledTimes(2);
    });
    expect(api.fetchInfrastructureIcons).toHaveBeenCalledWith(1, expect.anything());
    expect(api.fetchInfrastructureIcons).toHaveBeenCalledWith(2, expect.anything());
    await vi.waitFor(() => {
      expect(client.getQueryData(infrastructureIconsKey(1))).toEqual([]);
    });
  });

  it('uses a cached snapshot immediately and revalidates it in the background', async () => {
    const client = makeClient();
    client.setQueryData(queryKeys.floors, [{ id: 'f1', number: 1, name: '1 этаж' }]);
    client.setQueryData(queryKeys.stores(200), [
      {
        id: 's1',
        name: 'Store 1',
        floorId: 'f1',
        floor: { id: 'f1', number: 1, name: '1 этаж' },
        isVisible: true,
        category: null,
        logoAsset: { url: '/uploads/cached-logo.png' },
      },
    ]);
    client.setQueryData(queryKeys.categories, []);
    client.setQueryData(queryKeys.floorScene('f1'), { stores: [] });
    client.setQueryData(infrastructureIconsKey(1), []);
    client.setQueryData(queryKeys.activeHeaderBanner, null);
    client.setQueryData(routeThemeQuery.queryKey, 'classic');
    client.setQueryData(queryKeys.floorGraph('f1'), { nodes: [], edges: [], stairs: [] });

    let resolveFloors!: (value: unknown) => void;
    api.fetchFloors.mockImplementation(
      () =>
        new Promise((resolve) => {
          resolveFloors = resolve;
        }),
    );
    api.fetchStores.mockResolvedValue([]);
    api.fetchCategories.mockResolvedValue([]);
    api.fetchFloorScene.mockResolvedValue({ stores: [] });
    api.fetchInfrastructureIcons.mockResolvedValue([]);

    await prefetchMapData(client);

    expect(preloadedImages).toContain('/uploads/cached-logo.png');
    expect(api.fetchFloors).toHaveBeenCalled();

    resolveFloors([{ id: 'f1', number: 1, name: '1 этаж' }]);
    await vi.waitFor(() => {
      expect(client.getQueryData(queryKeys.stores(200))).toEqual([]);
    });
    // Дожидаемся завершения фоновой ревалидации, чтобы она не влияла на следующий тест.
    await vi.waitFor(() => {
      expect(api.fetchFloorScene).toHaveBeenCalledTimes(1);
      expect(api.fetchInfrastructureIcons).toHaveBeenCalledWith(1, expect.anything());
    });
    await new Promise((resolve) => setTimeout(resolve, 0));
  });

  it('does not throw when the public API is unavailable', async () => {
    api.fetchFloors.mockRejectedValue(new Error('offline'));
    api.fetchStores.mockRejectedValue(new Error('offline'));
    api.fetchCategories.mockRejectedValue(new Error('offline'));
    const client = makeClient();

    await expect(prefetchMapData(client)).resolves.toBeUndefined();
    expect(api.fetchFloorScene).not.toHaveBeenCalled();
    expect(preloadedImages).not.toContain('/uploads/logo.png');
  });
});
