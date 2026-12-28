import { describe, expect, it } from 'vitest';
import type { ApiRouteEdge, ApiRouteNode } from '@api/types';
import { MAP_REFETCH_INTERVAL } from '@api/queryKeys';
import {
  PANEL_MISSING_REFETCH_INTERVAL,
  findPanelNodeId,
  getPanelRefetchInterval,
} from './useMallMapData';

const node = (id: string, type: ApiRouteNode['type']): ApiRouteNode =>
  ({ id, type }) as ApiRouteNode;
const edge = (fromNodeId: string, toNodeId: string): ApiRouteEdge =>
  ({ fromNodeId, toNodeId }) as ApiRouteEdge;

describe('findPanelNodeId', () => {
  it('prefers a panel connected to the route graph', () => {
    expect(
      findPanelNodeId(
        [node('detached', 'PANEL'), node('connected', 'PANEL'), node('route', 'ROUTE_POINT')],
        [edge('connected', 'route')],
      ),
    ).toBe('connected');
  });

  it('falls back to a detached panel when the graph has no connected panel', () => {
    expect(findPanelNodeId([node('panel', 'PANEL')], [])).toBe('panel');
  });

  it('returns null when the floor has no panel', () => {
    expect(findPanelNodeId([node('route', 'ROUTE_POINT')], [])).toBeNull();
  });
});

describe('getPanelRefetchInterval', () => {
  it('polls panel data at the map interval once it is available', () => {
    expect(getPanelRefetchInterval('success')).toBe(MAP_REFETCH_INTERVAL);
    expect(getPanelRefetchInterval('pending')).toBe(MAP_REFETCH_INTERVAL);
  });

  it('slows down polling when the panel is missing', () => {
    expect(getPanelRefetchInterval('error')).toBe(PANEL_MISSING_REFETCH_INTERVAL);
  });
});
