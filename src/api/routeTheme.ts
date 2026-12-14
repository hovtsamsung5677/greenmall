import { apiPatch, publicApiGet } from './client';

export type RouteTheme = 'classic' | 'holiday';

interface RouteThemeResponse {
  theme: RouteTheme;
}

export const routeThemeQuery = {
  queryKey: ['route-theme'] as const,
  queryFn: async ({ signal }: { signal: AbortSignal }) =>
    (await publicApiGet<RouteThemeResponse>('/public/route-theme', signal)).theme,
  staleTime: 30_000,
};

export async function updateRouteTheme(theme: RouteTheme): Promise<RouteTheme> {
  const saved = await apiPatch<RouteThemeResponse>('/admin/route-theme', { theme });
  return saved.theme;
}
