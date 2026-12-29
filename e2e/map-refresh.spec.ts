import { expect, test } from '@playwright/test';
import { mockAdminApi, seedAdminSession } from './admin-mocks';

const globalPaths = [
  '/api/public/floors',
  '/api/public/stores',
  '/api/public/categories',
  '/api/public/header-banners/active',
  '/api/public/route-theme',
] as const;

test('one minute of idle map, floor transitions, and immediate refresh after admin change', async ({
  page,
}) => {
  await page.clock.install();
  await seedAdminSession(page);
  await mockAdminApi(page, { authenticated: true });

  const floors = [1, 2].map((number) => ({
    id: `floor-${number}`,
    number,
    name: `Этаж ${number}`,
  }));
  const counts = new Map<string, number>();
  let theme = 'classic';
  await page.route('**/api/admin/route-theme', async (route) => {
    theme = route.request().postDataJSON().theme;
    await route.fulfill({ json: { theme } });
  });
  await page.route('**/api/public/**', async (route) => {
    const path = new URL(route.request().url()).pathname;
    counts.set(path, (counts.get(path) ?? 0) + 1);
    let json: unknown = [];
    if (path === '/api/public/floors') json = floors;
    if (path === '/api/public/route-theme') json = { theme };
    if (path === '/api/public/header-banners/active') json = null;
    if (path.endsWith('/scene')) {
      json = {
        floor: floors.find((floor) => path.includes(floor.id)),
        objects: [],
        stores: [],
        textures: [],
      };
    }
    await route.fulfill({ json });
  });
  await page.route('**/*.glb', (route) => route.abort());
  await page.goto('/');
  await page.getByRole('button', { name: 'Открыть карту торгового центра' }).press('Enter');
  const first = page.getByRole('button', { name: '1', exact: true });
  const second = page.getByRole('button', { name: '2', exact: true });
  await expect(first).toHaveAttribute('aria-pressed', 'true');
  await expect.poll(() => globalPaths.every((path) => counts.has(path))).toBe(true);

  const snapshot = () => globalPaths.map((path) => counts.get(path) ?? 0);
  const started = snapshot();
  for (let second = 0; second < 60; second += 5) {
    // Let intercepted requests settle between timer ticks.
    await page.clock.runFor(5_000);
    await page.evaluate(() => document.readyState);
  }
  const afterIdle = snapshot();
  const duringIdle = afterIdle.map((value, i) => value - started[i]);
  console.log('60-second idle request counts', JSON.stringify(duringIdle));
  expect(duringIdle).toEqual(globalPaths.map(() => 1));

  for (const [target, floor] of [
    [second, 2],
    [first, 1],
  ] as const) {
    await target.press('Enter');
    await expect(target).toHaveAttribute('aria-pressed', 'true');
    await expect(page).toHaveURL(new RegExp(`floor=${floor}`));
  }
  expect(snapshot()).toEqual(afterIdle);

  // Enter admin in the same SPA, keeping the public query cache intact.
  await page.evaluate(() => {
    history.pushState({}, '', '/admin/settings');
    window.dispatchEvent(new PopStateEvent('popstate'));
  });
  await page.getByRole('tab', { name: 'Тема маршрутов' }).click();
  await page.getByRole('radio', { name: /Новогодняя/ }).click();
  await expect(page.getByText('Стилистика сохранена: Новогодняя')).toBeVisible();
  const themeRequestsBeforeReturn = counts.get('/api/public/route-theme') ?? 0;
  await page.getByRole('button', { name: 'GreenMall — перейти на главную' }).click();
  await expect(page.locator('.holiday-logo-hat')).toBeVisible();
  await expect
    .poll(() => counts.get('/api/public/route-theme') ?? 0)
    .toBeGreaterThan(themeRequestsBeforeReturn);
});
