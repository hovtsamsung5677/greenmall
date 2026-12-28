import { fetchEvacuationStairs } from './evacuationStairs';
import { fetchPublicRouteEdges } from './routeEdges';
import { fetchPublicRouteNodes } from './routeNodes';
import type { ApiRouteEdge, ApiRouteNode } from './types';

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
