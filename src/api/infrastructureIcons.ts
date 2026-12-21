import { useQuery } from '@tanstack/react-query';
import { apiDelete, apiPatch, apiPost, publicApiGet } from './client';
import { MAP_REFETCH_INTERVAL } from './queryKeys';

export const INFRASTRUCTURE_ICON_LABELS = {
  ELEVATOR: 'Лифт',
  STAIRS: 'Лестница',
  ESCALATOR: 'Эскалатор',
  TOILET: 'Туалет',
} as const;

export const INFRASTRUCTURE_ICON_COLORS: Record<InfrastructureIconType, string> = {
  ELEVATOR: '#557135',
  STAIRS: '#b45309',
  ESCALATOR: '#1d4ed8',
  TOILET: '#be185d',
} as const;

export type InfrastructureIconType = keyof typeof INFRASTRUCTURE_ICON_LABELS;

export interface InfrastructureIcon {
  id: string;
  type: InfrastructureIconType;
  name: string;
  x: number;
  y: number;
  storeId: string | null;
}

type IconInput = Omit<InfrastructureIcon, 'id'>;

export function infrastructureIconsKey(floor: number) {
  return ['infrastructure-icons', floor] as const;
}

export function useInfrastructureIcons(floor: number) {
  return useQuery({
    queryKey: infrastructureIconsKey(floor),
    queryFn: ({ signal }) =>
      publicApiGet<InfrastructureIcon[]>(`/public/floors/${floor}/infrastructure-icons`, signal),
    staleTime: 30_000,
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
