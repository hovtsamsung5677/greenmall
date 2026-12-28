export const queryKeys = {
  floors: ['floors'] as const,
  floorScene: (floorId: string | null | undefined) => ['floorScene', floorId] as const,
  floorGraph: (floorId: string | null | undefined) => ['floorGraph', floorId] as const,
  stores: (limit: number) => ['stores', { limit }] as const,
  categories: ['categories'] as const,
  activeHeaderBanner: ['headerBanner', 'active'] as const,
  panelByNode: (nodeId: string | null | undefined) => ['panel', 'byNode', nodeId] as const,
  sharedRoute: (token: string) => ['sharedRoute', token] as const,
};

/** How often the public map polls the DB for changed data. */
export const MAP_REFETCH_INTERVAL = 5_000;
