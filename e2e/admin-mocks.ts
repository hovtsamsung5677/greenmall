import type { Page, Route } from '@playwright/test';

const NOW = '2026-12-19T12:00:00.000Z';

const user = {
  id: 'user-1',
  email: 'admin@greenmall.local',
  fullName: 'Super Admin',
  role: 'SUPER_ADMIN',
};

const categories = [
  {
    id: 'cat-1',
    name: 'Кафе',
    slug: 'cafe',
    description: null,
    icon: null,
    sortOrder: 0,
    isActive: true,
    createdAt: NOW,
    updatedAt: NOW,
  },
];

const floors = [
  {
    id: 'floor-1',
    number: 1,
    name: '1 этаж',
    mapImageUrl: null,
    width: 900,
    height: 600,
    depth: null,
    unit: null,
    mapAssetId: null,
    modelAssetId: null,
    metadata: null,
    description: null,
    sortOrder: 0,
    isActive: true,
    createdAt: NOW,
    updatedAt: NOW,
  },
];

const assets = [
  {
    id: 'asset-1',
    filename: 'banner.jpg',
    originalName: 'banner.jpg',
    url: '/uploads/banner.jpg',
    mimeType: 'image/jpeg',
    size: 1024,
    provider: 'local',
    kind: 'IMAGE',
    metadata: null,
    createdAt: NOW,
    updatedAt: NOW,
  },
];

const tenants = [
  {
    id: 'tenant-1',
    name: 'ООО Ромашка',
    slug: 'romashka',
    legalName: 'ООО Ромашка',
    description: null,
    phone: null,
    email: null,
    website: null,
    logoAsset: null,
    isActive: true,
    createdAt: NOW,
    updatedAt: NOW,
  },
];

const stores = [
  {
    id: 'store-1',
    name: 'Кофейня',
    slug: 'kofeynya',
    description: null,
    roomNumber: '1-01',
    phone: null,
    email: null,
    website: null,
    workingHours: null,
    searchKeywords: null,
    category: { id: 'cat-1', name: 'Кафе', slug: 'cafe', icon: null },
    floor: { id: 'floor-1', number: 1, name: '1 этаж' },
    floorId: 'floor-1',
    logoAsset: null,
    coverAsset: null,
    panoramaAsset: null,
    mapX: null,
    mapY: null,
    tenant: tenants[0],
    tenantId: 'tenant-1',
    isActive: true,
    isVisible: true,
    createdAt: NOW,
    updatedAt: NOW,
  },
];

const summary = {
  from: null,
  to: null,
  panelClicks: 0,
  panelClicksToday: 0,
  routesBuilt: 0,
  qrScans: 0,
  sessionsStarted: 0,
  mobileOpened: 0,
  uniqueSessions: 0,
};

const analyticsSeries = { from: NOW, to: NOW, items: [] };

export interface AdminApiMock {
  user: typeof user;
  posted: Array<{ method: string; pathname: string; body: unknown }>;
}

function json(route: Route, body: unknown, status = 200) {
  return route.fulfill({
    status,
    contentType: 'application/json',
    body: JSON.stringify(body),
  });
}

export async function mockAdminApi(
  page: Page,
  options: { authenticated?: boolean } = {},
): Promise<AdminApiMock> {
  const authenticated = options.authenticated ?? false;
  const posted: AdminApiMock['posted'] = [];
  const banners: Array<Record<string, unknown>> = [];
  const promotions: Array<Record<string, unknown>> = [];

  await page.route('**/api/**', async (route) => {
    const request = route.request();
    const method = request.method();
    const url = new URL(request.url());
    const pathname = url.pathname;
    const body = ['POST', 'PATCH', 'PUT'].includes(method)
      ? (request.postDataJSON() as Record<string, unknown> | null)
      : null;
    if (body !== null) {
      posted.push({ method, pathname, body });
    }

    if (pathname === '/api/auth/me') {
      return authenticated ? json(route, user) : json(route, { message: 'Unauthorized' }, 401);
    }

    if (pathname === '/api/auth/login' && method === 'POST') {
      if (body?.password === 'wrong-password') {
        return json(route, { message: 'Invalid email or password' }, 401);
      }
      return json(route, { accessToken: 'e2e-token', user });
    }

    if (pathname === '/api/admin/categories') {
      return json(route, method === 'GET' ? categories : { ...categories[0], ...body });
    }

    if (pathname === '/api/admin/floors') {
      return json(route, floors);
    }

    if (pathname === '/api/admin/tenants') {
      return json(route, tenants);
    }

    if (pathname === '/api/admin/file-assets') {
      return json(route, assets);
    }

    if (pathname === '/api/admin/stores') {
      if (method === 'GET') return json(route, stores);
      return json(route, { ...stores[0], ...body });
    }

    if (pathname === '/api/admin/promotions') {
      if (method === 'GET') return json(route, promotions);
      const created = {
        id: `promo-${promotions.length + 1}`,
        title: '',
        slug: '',
        description: null,
        terms: null,
        buttonText: null,
        buttonUrl: null,
        startsAt: null,
        endsAt: null,
        isActive: true,
        sortOrder: 0,
        metadata: null,
        store: stores[0],
        storeId: null,
        tenantId: 'tenant-1',
        imageAsset: null,
        imageAssetId: null,
        createdById: null,
        updatedById: null,
        createdAt: NOW,
        updatedAt: NOW,
        ...body,
      };
      promotions.unshift(created);
      return json(route, created, 201);
    }

    if (pathname === '/api/admin/header-banners') {
      if (method === 'GET') return json(route, { items: banners, total: banners.length });
      const created = {
        id: `banner-${banners.length + 1}`,
        title: '',
        subtitle: null,
        linkUrl: null,
        asset: null,
        targetStore: null,
        isActive: false,
        sortOrder: 0,
        placement: 'HOME_TOP',
        createdAt: NOW,
        updatedAt: NOW,
        ...body,
      };
      banners.unshift(created);
      return json(route, created, 201);
    }

    if (pathname === '/api/public/header-banners/active') {
      return json(route, { message: 'No active header banner' }, 404);
    }

    if (pathname.startsWith('/api/admin/analytics/navigation/')) {
      if (pathname.endsWith('/summary')) return json(route, summary);
      if (pathname.endsWith('/daily') || pathname.endsWith('/hourly')) {
        return json(route, analyticsSeries);
      }
      if (pathname.endsWith('/routes-by-store')) {
        return json(route, { from: null, to: null, items: [] });
      }
    }

    if (pathname === '/api/public/route-theme') {
      return json(route, { theme: 'classic' });
    }

    if (pathname === '/api/public/floors') {
      return json(route, floors);
    }

    if (/^\/api\/public\/floors\/[^/]+\/scene$/.test(pathname)) {
      return json(route, { floor: { ...floors[0], mapAsset: null, modelAsset: null } });
    }

    if (pathname.startsWith('/api/public/map-objects')) {
      return json(route, []);
    }

    if (
      pathname.startsWith('/api/admin/route-nodes') ||
      pathname.startsWith('/api/admin/route-edges')
    ) {
      return json(route, []);
    }

    if (/^\/api\/public\/floors\/[^/]+\/infrastructure-icons$/.test(pathname)) {
      return json(route, []);
    }

    return json(route, []);
  });

  return { user, posted };
}

export async function seedAdminSession(page: Page) {
  await page.addInitScript(() => {
    localStorage.setItem('greenmall_admin', JSON.stringify({ accessToken: 'e2e-token' }));
  });
}
