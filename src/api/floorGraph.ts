import { fetchEvacuationStairs } from './evacuationStairs';
import { fetchPublicRouteEdges } from './routeEdges';
import { fetchPublicRouteNodes } from './routeNodes';
import type { ApiMapObject, ApiRouteEdge, ApiRouteNode } from './types';

export interface FloorGraphData {
  nodes: ApiRouteNode[];
  edges: ApiRouteEdge[];
  stairs: ApiRouteNode[];
}

/** Маршрутный граф этажа: точки, рёбра и пожарные лестницы. */
export async function fetchFloorGraph(
  floorId: string,
  signal?: AbortSignal,
): Promise<FloorGraphData> {
  const [nodes, edges, stairs] = await Promise.all([
    fetchPublicRouteNodes(floorId, signal),
    fetchPublicRouteEdges(floorId, signal),
    fetchEvacuationStairs(floorId, signal),
  ]);
  return { nodes, edges, stairs };
}

function isNavigationPanelMetadata(metadata: unknown): boolean {
  if (!metadata || typeof metadata !== 'object' || Array.isArray(metadata)) {
    return false;
  }
  return (metadata as Record<string, unknown>).sceneRole === 'navigation-panel';
}

/**
 * Ищет узел панели по градации:
 * 1) подключённая стойка (RouteNode PANEL);
 * 2) неподключённая стойка;
 * 3) узел, связанный с объектом «Панель навигации» (navigation-panel).
 */
export function findPanelNodeId(
  nodes: ApiRouteNode[],
  edges: ApiRouteEdge[],
  objects: ApiMapObject[] = [],
): string | null {
  const connectedIds = new Set<string>();
  for (const edge of edges) {
    connectedIds.add(edge.fromNodeId);
    connectedIds.add(edge.toNodeId);
  }

  const panelNode =
    nodes.find((node) => node.type === 'PANEL' && connectedIds.has(node.id)) ??
    nodes.find((node) => node.type === 'PANEL');
  if (panelNode) return panelNode.id;

  const navigationObjectIds = new Set(
    objects
      .filter((object) => isNavigationPanelMetadata(object.metadata))
      .map((object) => object.id),
  );
  const navigationNodes = nodes.filter(
    (node) =>
      (node.mapObjectId !== null && navigationObjectIds.has(node.mapObjectId)) ||
      isNavigationPanelMetadata(node.metadata),
  );
  const navigationNode =
    navigationNodes.find((node) => connectedIds.has(node.id)) ?? navigationNodes[0];
  return navigationNode?.id ?? null;
}
