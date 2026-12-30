import { expect, test } from '@playwright/test';

test.use({
  launchOptions: {
    args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'],
  },
});

test('selects the destination immediately, hides markers during movement and shows them after', async ({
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

  async function countModelPixels() {
    const png = await page.locator('canvas').screenshot();
    return page.evaluate(async (data) => {
      const bytes = Uint8Array.from(atob(data), (character) => character.charCodeAt(0));
      const bitmap = await createImageBitmap(new Blob([bytes], { type: 'image/png' }));
      const canvas = new OffscreenCanvas(bitmap.width, bitmap.height);
      const context = canvas.getContext('2d')!;
      context.drawImage(bitmap, 0, 0);
      const { data: pixels } = context.getImageData(0, 0, bitmap.width, bitmap.height);
      const background = Array.from(pixels.slice(0, 3));
      let occupied = 0;
      for (let y = (bitmap.height / 5) | 0; y < (bitmap.height * 4) / 5; y++) {
        for (let x = (bitmap.width / 5) | 0; x < (bitmap.width * 4) / 5; x++) {
          const index = (y * bitmap.width + x) * 4;
          const distance = background.reduce(
            (sum, channel, offset) => sum + Math.abs(channel - pixels[index + offset]),
            0,
          );
          if (distance > 35) occupied++;
        }
      }
      bitmap.close();
      return occupied;
    }, png.toString('base64'));
  }

  await page.locator('canvas').waitFor();
  await expect.poll(countModelPixels).toBeGreaterThan(10_000);
  const firstFloorArea = await countModelPixels();

  try {
    await second.press('Enter');
    await expect(animation).toBeVisible();
    await expect(page.getByText('Загрузка этажа…', { exact: true })).toBeVisible();
    // Hold the answer beyond the nominal four seconds: the target must not
    // replace the current floor while its model is still unavailable.
    await page.waitForTimeout(4_300);
    await expect(first).toHaveAttribute('aria-pressed', 'false');
    await expect(second).toHaveAttribute('aria-pressed', 'true');
    await expect(page).toHaveURL(/floor=1/);
    await expect(animation).toBeVisible();
    expect(requestedModels).not.toContain('/floors/2_floor.glb');
  } finally {
    releaseScene();
  }

  const hiddenMarker = page.locator('[data-store-marker]');
  const hiddenStairs = page.locator('button[aria-label="Лестница второго этажа"]');
  await expect(animation).toBeVisible();
  // Целевой слой смонтирован заранее, но на время движения иконки скрыты.
  await expect(hiddenMarker).toHaveCount(1);
  await expect(hiddenMarker).not.toBeVisible();
  await expect(hiddenMarker).toBeDisabled();
  await expect(hiddenStairs).toHaveCount(1);
  await expect(hiddenStairs).not.toBeVisible();
  await expect(hiddenMarker.locator('img')).toHaveJSProperty('complete', true);
  await expect(page).toHaveURL(/floor=1/);
  const markerBeforeSwap = await hiddenMarker.elementHandle();

  await expect(page).toHaveURL(/floor=2/, { timeout: 10_000 });
  await expect(animation).toHaveCount(0);
  const marker = page.getByRole('button', { name: 'Проверочный магазин' });
  await expect(marker).toBeVisible();
  await expect(marker).toBeEnabled();
  await expect(page.getByRole('button', { name: 'Лестница второго этажа' })).toBeVisible();
  expect(
    await marker.evaluate((element) => ({
      property: getComputedStyle(element).transitionProperty,
      duration: getComputedStyle(element).transitionDuration,
    })),
  ).toEqual(expect.objectContaining({ property: expect.stringContaining('opacity') }));
  expect(await marker.evaluate((element, previous) => element === previous, markerBeforeSwap)).toBe(
    true,
  );
  expect(requestedModels.filter((path) => path === '/uploads/custom-floor.glb')).toHaveLength(1);
  expect(requestedModels).not.toContain('/floors/2_floor.glb');

  await first.press('Enter');
  await expect(animation).toBeVisible();
  await expect(first).toHaveAttribute('aria-pressed', 'true');
  await expect(second).toHaveAttribute('aria-pressed', 'false');
  await expect(page).toHaveURL(/floor=1/, { timeout: 10_000 });
  await expect(animation).toHaveCount(0);
  await expect.poll(countModelPixels).toBeGreaterThan(firstFloorArea * 0.7);
  expect(await countModelPixels()).toBeLessThan(firstFloorArea * 1.3);
});
