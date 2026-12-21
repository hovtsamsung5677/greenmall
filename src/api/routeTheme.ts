import { apiPatch, publicApiGet } from './client';

export type RouteTheme = 'classic' | 'holiday';

const ROUTE_THEME_STORAGE_KEY = 'greenmall.routeTheme';

/** Last known theme so the map does not flash the wrong theme on reload. */
export function loadCachedRouteTheme(): RouteTheme | null {
  try {
    const value = window.localStorage.getItem(ROUTE_THEME_STORAGE_KEY);
    return value === 'classic' || value === 'holiday' ? value : null;
  } catch {
    return null;
  }
}

export function cacheRouteTheme(theme: RouteTheme): void {
  try {
    window.localStorage.setItem(ROUTE_THEME_STORAGE_KEY, theme);
  } catch {
    // Ignore storage errors (private mode, quota, etc.).
  }
}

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
