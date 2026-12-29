import { useQuery } from '@tanstack/react-query';
import { apiDelete, apiPatch, apiPost, publicApiGet } from './client';
import { MAP_REFETCH_INTERVAL } from './queryKeys';
import type { ApiRouteDirection } from './types';

export const INFRASTRUCTURE_ICON_LABELS = {
  ELEVATOR: 'Лифт',
  STAIRS: 'Лестница',
  ESCALATOR: 'Эскалатор',
  TOILET: 'Туалет',
  TOILET_MEN: 'Мужской туалет',
  TOILET_WOMEN: 'Женский туалет',
  TOILET_FAMILY: 'Мать и ребёнок',
  TOILET_ACCESSIBLE: 'Туалет для инвалидов',
  ADMINISTRATOR: 'Администратор',
  SECURITY: 'Охрана',
} as const;

export type InfrastructureIconType = keyof typeof INFRASTRUCTURE_ICON_LABELS;

export interface InfrastructureIcon {
  id: string;
  type: InfrastructureIconType;
  name: string;
  direction: ApiRouteDirection;
  x: number;
  y: number;
  storeId: string | null;
}

type IconInput = Omit<InfrastructureIcon, 'id'>;

export function infrastructureIconsKey(floor: number) {
  return ['infrastructure-icons', floor] as const;
}

export function fetchInfrastructureIcons(
  floor: number,
  signal?: AbortSignal,
): Promise<InfrastructureIcon[]> {
  return publicApiGet<InfrastructureIcon[]>(
    `/public/floors/${floor}/infrastructure-icons`,
    signal,
  );
}

export function useInfrastructureIcons(
  floor: number,
  options?: { enabled?: boolean },
) {
  return useQuery({
    queryKey: infrastructureIconsKey(floor),
    queryFn: ({ signal }) => fetchInfrastructureIcons(floor, signal),
    enabled: options?.enabled ?? true,
    staleTime: MAP_REFETCH_INTERVAL,
    refetchInterval: MAP_REFETCH_INTERVAL,
  });
}

function adminPath(floorId: string, id?: string) {
  const base = `/admin/floors/${encodeURIComponent(floorId)}/infrastructure-icons`;
  return id ? `${base}/${encodeURIComponent(id)}` : base;
}

export function saveInfrastructureIcon(floorId: string, input: IconInput, id?: string) {
  return id
    ? apiPatch<InfrastructureIcon>(adminPath(floorId, id), input)
    : apiPost<InfrastructureIcon>(adminPath(floorId), input);
}

export function deleteInfrastructureIcon(floorId: string, id: string) {
  return apiDelete<{ id: string }>(adminPath(floorId, id));
}
