import { describe, expect, it } from 'vitest';
import type { ApiMapObject, ApiRouteEdge, ApiRouteNode } from '@api/types';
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

  it('falls back to a route node linked to a navigation-panel map object', () => {
    const navigationNode = {
      ...node('navigation', 'ROUTE_POINT'),
      mapObjectId: 'map-object',
    } as ApiRouteNode;
    const navigationObject = {
      id: 'map-object',
      metadata: { sceneRole: 'navigation-panel' },
    } as ApiMapObject;

    expect(
      findPanelNodeId(
        [node('route', 'ROUTE_POINT'), navigationNode],
        [edge('navigation', 'route')],
        [navigationObject],
      ),
    ).toBe('navigation');
  });

  it('prefers a connected navigation-panel node over a detached one', () => {
    const attached = (id: string) =>
      ({
        ...node(id, 'ROUTE_POINT'),
        mapObjectId: 'map-object',
      }) as ApiRouteNode;
    const navigationObject = {
      id: 'map-object',
      metadata: { sceneRole: 'navigation-panel' },
    } as ApiMapObject;

    expect(
      findPanelNodeId(
        [attached('detached'), attached('connected'), node('route', 'ROUTE_POINT')],
        [edge('connected', 'route')],
        [navigationObject],
      ),
    ).toBe('connected');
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
