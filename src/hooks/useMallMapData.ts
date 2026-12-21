import { useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import { fetchStores } from '@api/categories';
import { fetchEvacuationStairs } from '@api/evacuationStairs';
import { fetchActiveHeaderBanner } from '@api/headerBanners';
import { fetchPanelByRouteNode } from '@api/panels';
import { MAP_REFETCH_INTERVAL, queryKeys } from '@api/queryKeys';
import { fetchPublicRouteEdges } from '@api/routeEdges';
import { fetchPublicRouteNodes } from '@api/routeNodes';
import type {
  ApiFloor,
  ApiRouteEdge,
  ApiRouteNode,
  ApiSceneStore,
  ApiStore,
} from '@api/types';

const EMPTY_ROUTE_NODES: ApiRouteNode[] = [];
const EMPTY_ROUTE_EDGES: ApiRouteEdge[] = [];
const EMPTY_STORES: ApiStore[] = [];

export function findPanelNodeId(nodes: ApiRouteNode[], edges: ApiRouteEdge[]): string | null {
  const connectedIds = new Set<string>();
  for (const edge of edges) {
    connectedIds.add(edge.fromNodeId);
    connectedIds.add(edge.toNodeId);
  }
  const panelNode =
    nodes.find((node) => node.type === 'PANEL' && connectedIds.has(node.id)) ??
    nodes.find((node) => node.type === 'PANEL');
  return panelNode?.id ?? null;
}

export function useMallMapData(
  floors: ApiFloor[],
  activeFloor: number,
  sceneStores?: ApiSceneStore[],
) {
  const activeFloorData = useMemo(
    () => floors.find((floor) => floor.number === activeFloor) ?? null,
    [floors, activeFloor],
  );

  const floorGraphQuery = useQuery({
    queryKey: queryKeys.floorGraph(activeFloorData?.id),
    queryFn: async ({ signal }) => {
      const floorId = activeFloorData!.id;
      const [nodes, edges, stairs] = await Promise.all([
        fetchPublicRouteNodes(floorId, signal),
        fetchPublicRouteEdges(floorId, signal),
        fetchEvacuationStairs(floorId, signal),
      ]);
      return { nodes, edges, stairs };
    },
    enabled: !!activeFloorData,
    refetchInterval: MAP_REFETCH_INTERVAL,
  });
  const routeNodes = floorGraphQuery.data?.nodes ?? EMPTY_ROUTE_NODES;
  const routeEdges = floorGraphQuery.data?.edges ?? EMPTY_ROUTE_EDGES;

  const panelNodeId = useMemo(() => {
    if (!routeNodes.length) return null;
    return findPanelNodeId(routeNodes, routeEdges);
  }, [routeNodes, routeEdges]);

  const panelQuery = useQuery({
    queryKey: queryKeys.panelByNode(panelNodeId),
    queryFn: ({ signal }) => fetchPanelByRouteNode(panelNodeId!, signal),
    enabled: !!panelNodeId,
    retry: false,
    refetchInterval: MAP_REFETCH_INTERVAL,
  });

  const headerBannerQuery = useQuery({
    queryKey: queryKeys.activeHeaderBanner,
    queryFn: ({ signal }) => fetchActiveHeaderBanner(signal),
    retry: false,
    refetchInterval: MAP_REFETCH_INTERVAL,
  });

  const storesQuery = useQuery({
    queryKey: queryKeys.stores(200),
    queryFn: ({ signal }) => fetchStores(200, signal),
    refetchInterval: MAP_REFETCH_INTERVAL,
  });

  // Скрытые магазины (isVisible === false) не показываем на карте.
  const allStores = (storesQuery.data ?? (sceneStores as unknown as ApiStore[] | undefined) ?? EMPTY_STORES)
    .filter((store) => store.isVisible !== false);

  return {
    activeFloorData,
    routeNodes,
    routeEdges,
    evacuationStairs: floorGraphQuery.data?.stairs ?? EMPTY_ROUTE_NODES,
    panelId: panelQuery.data?.id ?? null,
    headerBanner: headerBannerQuery.data ?? null,
    allStores,
    graphError: floorGraphQuery.error,
  };
}
