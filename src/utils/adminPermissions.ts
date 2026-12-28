export type AdminTabName =
  | 'categories'
  | 'stores'
  | 'tenants'
  | 'banners'
  | 'promotions'
  | 'routes'
  | 'icons'
  | 'statistics'
  | 'settings';

export type SettingsSubTabName = 'users' | 'theme' | 'escalators' | 'backup' | 'audit';

export const CATALOG_ROLES = ['SUPER_ADMIN', 'MALL_ADMIN', 'CONTENT_MANAGER'] as const;

export const ADMIN_TAB_ROLES: Record<AdminTabName, readonly string[]> = {
  categories: CATALOG_ROLES,
  stores: CATALOG_ROLES,
  tenants: CATALOG_ROLES,
  routes: CATALOG_ROLES,
  icons: CATALOG_ROLES,
  banners: ['SUPER_ADMIN', 'MALL_ADMIN', 'ADS_MANAGER'],
  promotions: [
    'SUPER_ADMIN',
    'MALL_ADMIN',
    'CONTENT_MANAGER',
    'ADS_MANAGER',
    'ANALYTICS_VIEWER',
  ],
  statistics: ['SUPER_ADMIN', 'MALL_ADMIN', 'ADS_MANAGER', 'ANALYTICS_VIEWER'],
  settings: ['SUPER_ADMIN', 'MALL_ADMIN'],
};

export const SETTINGS_SUBTAB_ROLES: Record<SettingsSubTabName, readonly string[]> = {
  users: ['SUPER_ADMIN'],
  theme: ['SUPER_ADMIN', 'MALL_ADMIN'],
  escalators: ['SUPER_ADMIN', 'MALL_ADMIN'],
  backup: ['SUPER_ADMIN'],
  audit: ['SUPER_ADMIN', 'MALL_ADMIN'],
};

export const FILE_ASSETS_ROLES = [
  'SUPER_ADMIN',
  'MALL_ADMIN',
  'CONTENT_MANAGER',
  'ADS_MANAGER',
] as const;

export function hasAdminRole(role: string | null | undefined, allowed: readonly string[]): boolean {
  return Boolean(role && allowed.includes(role));
}

export function canAccessAdminTab(role: string | null | undefined, tab: string): boolean {
  const allowed = ADMIN_TAB_ROLES[tab as AdminTabName];
  return hasAdminRole(role, allowed ?? []);
}

export function canAccessSettingsSubTab(
  role: string | null | undefined,
  tab: SettingsSubTabName,
): boolean {
  return hasAdminRole(role, SETTINGS_SUBTAB_ROLES[tab]);
}
