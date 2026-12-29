import { useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import { fetchStores } from '@api/categories';
import { fetchActiveHeaderBanner } from '@api/headerBanners';
import { fetchFloorGraph as fetchFloorGraphData, findPanelNodeId } from '@api/floorGraph';
import { fetchPanelByRouteNode } from '@api/panels';
import { MAP_REFETCH_INTERVAL, queryKeys } from '@api/queryKeys';
import type { ApiFloor, ApiMapObject, ApiRouteEdge, ApiRouteNode, ApiSceneStore, ApiStore } from '@api/types';

export { findPanelNodeId } from '@api/floorGraph';

/** После 404 по панели не долбим API каждые 5 секунд, но всё ещё подхватим её появление. */
export const PANEL_MISSING_REFETCH_INTERVAL = 60_000;

export function getPanelRefetchInterval(status: 'error' | 'pending' | 'success'): number {
  return status === 'error' ? PANEL_MISSING_REFETCH_INTERVAL : MAP_REFETCH_INTERVAL;
}

const EMPTY_ROUTE_NODES: ApiRouteNode[] = [];
const EMPTY_ROUTE_EDGES: ApiRouteEdge[] = [];
const EMPTY_STORES: ApiStore[] = [];

export function useMallMapData(
  floors: ApiFloor[],
  activeFloor: number,
  sceneStores?: ApiSceneStore[],
  sceneObjects?: ApiMapObject[],
) {
  const activeFloorData = useMemo(
    () => floors.find((floor) => floor.number === activeFloor) ?? null,
    [floors, activeFloor],
  );

  const floorGraphQuery = useQuery({
    queryKey: queryKeys.floorGraph(activeFloorData?.id),
    queryFn: ({ signal }) => fetchFloorGraphData(activeFloorData!.id, signal),
    enabled: !!activeFloorData,
    staleTime: MAP_REFETCH_INTERVAL,
    refetchInterval: MAP_REFETCH_INTERVAL,
  });
  const routeNodes = floorGraphQuery.data?.nodes ?? EMPTY_ROUTE_NODES;
  const routeEdges = floorGraphQuery.data?.edges ?? EMPTY_ROUTE_EDGES;

  const installedNodeId = new URLSearchParams(window.location.search).get('panelNodeId');
  const panelNodeId = useMemo(() => {
    if (installedNodeId) return installedNodeId;
    if (!routeNodes.length) return null;
    return findPanelNodeId(routeNodes, routeEdges, sceneObjects);
  }, [installedNodeId, routeNodes, routeEdges, sceneObjects]);

  const panelQuery = useQuery({
    queryKey: queryKeys.panelByNode(panelNodeId),
    queryFn: ({ signal }) => fetchPanelByRouteNode(panelNodeId!, signal),
    enabled: !!panelNodeId,
    staleTime: MAP_REFETCH_INTERVAL,
    retry: false,
    refetchInterval: (query) => getPanelRefetchInterval(query.state.status),
  });

  const headerBannerQuery = useQuery({
    queryKey: queryKeys.activeHeaderBanner,
    queryFn: ({ signal }) => fetchActiveHeaderBanner(signal),
    staleTime: MAP_REFETCH_INTERVAL,
    retry: false,
    refetchInterval: MAP_REFETCH_INTERVAL,
  });

  const storesQuery = useQuery({
    queryKey: queryKeys.stores,
    queryFn: ({ signal }) => fetchStores(signal),
    staleTime: MAP_REFETCH_INTERVAL,
    refetchInterval: MAP_REFETCH_INTERVAL,
  });

  // Скрытые магазины (isVisible === false) не показываем на карте.
  const allStores = (
    storesQuery.data ??
    (sceneStores as unknown as ApiStore[] | undefined) ??
    EMPTY_STORES
  ).filter((store) => store.isVisible !== false);

  return {
    activeFloorData,
    routeNodes,
    routeEdges,
    evacuationStairs: floorGraphQuery.data?.stairs ?? EMPTY_ROUTE_NODES,
    installedNodeId,
    installedFloorId: panelQuery.data?.floorId,
    panelId: panelQuery.data?.id ?? null,
    headerBanner: headerBannerQuery.data ?? null,
    allStores,
    graphError: floorGraphQuery.error,
  };
}
