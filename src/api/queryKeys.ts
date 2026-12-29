export const queryKeys = {
  floors: ['floors'] as const,
  floorScene: (floorId: string | null | undefined) => ['floorScene', floorId] as const,
  floorGraph: (floorId: string | null | undefined) => ['floorGraph', floorId] as const,
  stores: ['stores', 'all'] as const,
  categories: ['categories'] as const,
  activeHeaderBanner: ['headerBanner', 'active'] as const,
  panelByNode: (nodeId: string | null | undefined) => ['panel', 'byNode', nodeId] as const,
  sharedRoute: (token: string) => ['sharedRoute', token] as const,
};

/** Refresh interval for the active floor and other local map data. */
export const MAP_REFETCH_INTERVAL = 5_000;


// Keeps screens on separate devices up to date. Admin changes invalidate the
// local public cache immediately.
const GLOBAL_MAP_REFETCH_INTERVAL = 60_000;
export const globalMapPolling = {
  staleTime: GLOBAL_MAP_REFETCH_INTERVAL,
  refetchInterval: GLOBAL_MAP_REFETCH_INTERVAL,
};
