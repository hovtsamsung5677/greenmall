import { useEffect, useState } from 'react';

export type AdminTab =
  | 'stores'
  | 'categories'
  | 'tenants'
  | 'banners'
  | 'promotions'
  | 'routes'
  | 'icons'
  | 'mobile'
  | 'statistics'
  | 'settings';

export const ADMIN_TAB_PATHS: Record<AdminTab, string> = {
  stores: '/admin/shop',
  categories: '/admin/categories',
  tenants: '/admin/tenants',
  banners: '/admin/banners',
  promotions: '/admin/promotions',
  routes: '/admin/routes',
  icons: '/admin/icons',
  mobile: '/admin/mobile',
  statistics: '/admin/statistics',
  settings: '/admin/settings',
};

const PATH_TO_TAB: Record<string, AdminTab> = Object.entries(
  ADMIN_TAB_PATHS,
).reduce<Record<string, AdminTab>>((acc, [tab, path]) => {
  acc[path] = tab as AdminTab;
  return acc;
}, {});

export const ADMIN_LOGIN_PATH = '/admin/login';
const ADMIN_ROOT_PATH = '/admin';

function normalize(pathname: string): string {
  if (pathname.length > 1 && pathname.endsWith('/')) {
    return pathname.slice(0, -1);
  }
  return pathname;
}

export function tabFromPath(pathname: string): AdminTab {
  return PATH_TO_TAB[normalize(pathname)] ?? 'stores';
}

export function pathFromTab(tab: AdminTab): string {
  return ADMIN_TAB_PATHS[tab];
}

export function isAdminPath(pathname: string): boolean {
  const path = normalize(pathname);
  return path === ADMIN_ROOT_PATH || path.startsWith('/admin/');
}

export function isAdminLoginPath(pathname: string): boolean {
  return normalize(pathname) === ADMIN_LOGIN_PATH;
}

export function useAdminPath(): [string, (path: string, replace?: boolean) => void] {
  const [path, setPath] = useState(() => window.location.pathname);

  useEffect(() => {
    const onPopState = () => setPath(window.location.pathname);
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  function navigate(nextPath: string, replace = false) {
    if (nextPath !== window.location.pathname) {
      window.history[replace ? 'replaceState' : 'pushState']({}, '', nextPath);
    }
    setPath(nextPath);
  }

  return [path, navigate];
}