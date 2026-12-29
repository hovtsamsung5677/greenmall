import { expect, test } from '@playwright/test';

test.use({
  launchOptions: {
    args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'],
  },
});

test('starts moving before the first destination model is ready and finishes after it arrives', async ({
  page,
}) => {
  const floors = [
    { id: 'floor-1', number: 1, name: 'Этаж 1' },
    { id: 'floor-2', number: 2, name: 'Этаж 2', modelAssetId: 'custom-model' },
  ];
  let releaseScene!: () => void;
  const sceneGate = new Promise<void>((resolve) => {
    releaseScene = resolve;
  });
  const requestedModels: string[] = [];
  await page.route('**/*.glb', async (route) => {
    const path = new URL(route.request().url()).pathname;
    requestedModels.push(path);
    if (path === '/uploads/custom-floor.glb') {
      await route.fulfill({ contentType: 'model/gltf-binary', path: 'public/floors/2_floor.glb' });
    } else await route.continue();
  });
  await page.route('**/api/public/**', async (route) => {
    const path = new URL(route.request().url()).pathname;
    let json: unknown = [];
    if (path === '/api/public/floors') json = floors;
    if (path === '/api/public/stores') {
      json = [
        {
          id: 'store-2',
          name: 'Проверочный магазин',
          slug: 'test-floor-two-store',
          floor: floors[1],
          isActive: true,
          isVisible: true,
          mapX: 450,
          mapY: 300,
          category: { slug: 'cafe', icon: '/favicon.svg' },
        },
      ];
    }
    if (path.endsWith('/2/infrastructure-icons')) {
      json = [{ id: 'stairs', type: 'STAIRS', name: 'Лестница второго этажа', x: 470, y: 310 }];
    }
    if (path === '/api/public/route-theme') json = { theme: 'classic' };
    if (path === '/api/public/header-banners/active') json = null;
    if (path.endsWith('/floor-1/scene')) {
      json = { floor: floors[0], objects: [], stores: [], textures: [] };
    }
    if (path.endsWith('/floor-2/scene')) {
      await sceneGate;
      json = {
        floor: { ...floors[1], modelAsset: { url: '/uploads/custom-floor.glb' } },
        objects: [],
        stores: [],
        textures: [],
      };
    }
    await route.fulfill({ json });
  });

  await page.goto('/');
  await page.getByRole('button', { name: 'Открыть карту торгового центра' }).press('Enter');
  const first = page.getByRole('button', { name: '1', exact: true });
  const second = page.getByRole('button', { name: '2', exact: true });
  const animation = page.locator('[data-floor-transition="animating"]');

  try {
    await page.locator('canvas').waitFor();
    await second.press('Enter');
    await expect(animation).toBeVisible();
    await expect(page.getByText('Загрузка этажа…', { exact: true })).toBeVisible();
    // Hold the answer beyond the nominal four seconds: the target must not
    // replace the current floor while its model is still unavailable.
    await page.waitForTimeout(4_300);
    await expect(first).toHaveAttribute('aria-pressed', 'true');
    await expect(second).toHaveAttribute('aria-pressed', 'false');
    await expect(animation).toBeVisible();
    expect(requestedModels).not.toContain('/floors/2_floor.glb');
  } finally {
    releaseScene();
  }

  const marker = page.getByRole('button', { name: 'Проверочный магазин' });
  await expect(marker).toBeVisible();
  await expect(marker).toBeDisabled();
  await expect(page.getByRole('button', { name: 'Лестница второго этажа' })).toBeVisible();
  await expect(marker.locator('img')).toHaveJSProperty('complete', true);
  await expect(animation).toBeVisible();
  const markerBeforeSwap = await marker.elementHandle();

  await expect(second).toHaveAttribute('aria-pressed', 'true', { timeout: 10_000 });
  await expect(marker).toBeEnabled();
  expect(await marker.evaluate((element, previous) => element === previous, markerBeforeSwap)).toBe(
    true,
  );
  await expect(animation).toHaveCount(0);
  expect(requestedModels.filter((path) => path === '/uploads/custom-floor.glb')).toHaveLength(1);
  expect(requestedModels).not.toContain('/floors/2_floor.glb');

  await first.press('Enter');
  await expect(animation).toBeVisible();
  await expect(first).toHaveAttribute('aria-pressed', 'true', { timeout: 10_000 });
});
