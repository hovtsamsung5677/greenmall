import { expect, test } from '@playwright/test';

test('shows the localized kiosk entry screen', async ({ page }) => {
  await page.goto('/');

  await expect(page.locator('#root')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Открыть карту торгового центра' })).toBeVisible();
  await expect(page.getByText('Коснитесь')).toBeVisible();
});

test('respects the saved English locale', async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem('greenmall_lang', 'en');
  });
  await page.goto('/');

  await expect(page.getByRole('button', { name: 'Open the mall map' })).toBeVisible();
  await expect(page.getByText('Tap to continue')).toBeVisible();
});

test('opens the map from the keyboard', async ({ page }) => {
  await page.route('**/api/public/floors', async (route) => route.fulfill({ json: [] }));
  await page.goto('/');

  const entry = page.getByRole('button', { name: 'Открыть карту торгового центра' });
  await entry.focus();
  await page.keyboard.press('Enter');
  await expect(entry).toBeHidden();
  await expect(page.locator('#root')).toBeVisible();
});

test('opens the admin login without a stored session', async ({ page }) => {
  await page.route('**/api/auth/me', async (route) =>
    route.fulfill({ status: 401, contentType: 'application/json', body: '{}' }),
  );
  await page.goto('/admin');

  await expect(page).toHaveURL(/\/admin\/login$/);
  await expect(page.getByRole('button', { name: 'Войти' })).toBeVisible();
});

for (const mode of ['kiosk', 'mobile']) {
  test(`idle reset respects ${mode} mode and keeps installation parameters`, async ({ page }) => {
    if (mode === 'mobile')
      await page.addInitScript(() => {
        Object.defineProperty(navigator, 'userAgentData', { value: { mobile: true } });
      });
    await page.clock.install();
    await page.route('**/api/public/**', (route) => route.fulfill({ json: [] }));
    await page.goto(mode === 'kiosk' ? '/?mode=kiosk&panelNodeId=two' : '/');
    const entry = page.getByRole('button', { name: 'Открыть карту торгового центра' });
    await entry.press('Enter');
    await expect(entry).toBeHidden();
    await page.clock.fastForward(181_000);
    if (mode === 'kiosk') {
      await expect(entry).toBeVisible();
      await expect(page).toHaveURL(/panelNodeId=two/);
    } else await expect(entry).toBeHidden();
  });
}

test('opens the panorama directly by store id beyond the original catalogue limit', async ({
  page,
}) => {
  await page.route('**/api/public/stores/204', (route) =>
    route.fulfill({
      json: { id: '204', name: 'Bookshop', panoramaAsset: { url: '/favicon.svg' } },
    }),
  );
  await page.goto('/?panorama=204');
  await expect(page.getByRole('dialog', { name: /Bookshop/ })).toBeVisible();
  await expect(page.getByRole('img', { name: /Bookshop/ })).toBeVisible();
});
