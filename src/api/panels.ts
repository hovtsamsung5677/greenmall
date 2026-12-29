import { publicApiGet } from './client';

export interface PublicPanel {
  id: string | null;
  code: string;
  name: string;
  floorId: string | null;
  source?: 'PANEL' | 'ROUTE_NODE' | 'NAVIGATION_PANEL';
}

export function fetchPanelByRouteNode(nodeId: string, signal?: AbortSignal): Promise<PublicPanel> {
  return publicApiGet<PublicPanel>(`/public/panels/by-node/${nodeId}`, signal);
}
