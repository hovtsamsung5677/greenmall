import type { ApiRouteDirection, ApiRouteNodeType } from '@api/types';

export const ROUTE_DIRECTION_LABELS: Record<ApiRouteDirection, string> = {
  UP: 'Вверх',
  DOWN: 'Вниз',
  BOTH: 'В обе стороны',
};

export function normalizeDirection(value: unknown): ApiRouteDirection {
  return value === 'UP' || value === 'DOWN' ? value : 'BOTH';
}

export function isDirectionalNodeType(type: ApiRouteNodeType): boolean {
  return type === 'STAIRS' || type === 'ESCALATOR';
}
