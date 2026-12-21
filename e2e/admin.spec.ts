import { expect, test } from '@playwright/test';
import { mockAdminApi, seedAdminSession } from './admin-mocks';

test.describe('admin panel', () => {
  test('validates login form and signs in with valid credentials', async ({ page }) => {
    await mockAdminApi(page, { authenticated: false });
    await page.goto('/admin');

    await expect(page).toHaveURL(/\/admin\/login$/);
    await expect(page.getByRole('heading', { name: 'Вход', level: 2 })).toBeVisible();

    const submit = page.getByRole('button', { name: 'Войти' });
    await submit.click();
    await expect(page.getByRole('alert')).toHaveText('Введите email');

    await page.getByLabel('Email').fill('not-an-email');
    await submit.click();
    await expect(page.getByRole('alert')).toHaveText('Введите корректный email');

    await page.getByLabel('Email').fill('admin@greenmall.local');
    await submit.click();
    await expect(page.getByRole('alert')).toHaveText('Введите пароль');

    const passwordInput = page.locator('input[autocomplete="current-password"]');
    await passwordInput.fill('short');
    await submit.click();
    await expect(page.getByRole('alert')).toHaveText('Пароль должен содержать не менее 8 символов');

    await passwordInput.fill('wrong-password');
    await submit.click();
    await expect(page.getByRole('alert')).toHaveText('Неверный email или пароль');

    await passwordInput.fill('correct-password');
    await submit.click();
    await expect(page).toHaveURL(/\/admin\/shop$/);
    await expect(page.getByRole('heading', { level: 1, name: 'Магазины' })).toBeVisible();
    await expect(page.getByText('Super Admin')).toBeVisible();
  });

  test('navigates every admin section and keeps the active tab highlighted', async ({ page }) => {
    await seedAdminSession(page);
    await mockAdminApi(page, { authenticated: true });
    await page.goto('/admin/shop');

    const navigation = page.getByRole('navigation', { name: 'Разделы управления' });
    await expect(page.getByRole('heading', { level: 1, name: 'Магазины' })).toBeVisible();

    const sections: Array<[string, string]> = [
      ['Категории', '/admin/categories'],
      ['Арендаторы', '/admin/tenants'],
      ['Баннеры', '/admin/banners'],
      ['Акции', '/admin/promotions'],
      ['Маршруты', '/admin/routes'],
      ['Иконки на карте', '/admin/icons'],
      ['Аналитика', '/admin/statistics'],
      ['Магазины', '/admin/shop'],
    ];

    for (const [title, path] of sections) {
      const tab = navigation.getByRole('button', { name: title, exact: true });
      await tab.click();
      await expect(page).toHaveURL(new RegExp(`${path}$`));
      await expect(page.getByRole('heading', { level: 1, name: title })).toBeVisible();
      await expect(tab).toHaveAttribute('aria-current', 'page');
    }
  });

  test('store form validates required super-admin fields, guards unsaved changes and stays compact on mobile', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await seedAdminSession(page);
    await mockAdminApi(page, { authenticated: true });
    await page.goto('/admin/shop');

    await page.getByRole('button', { name: 'Создать магазин' }).click();
    const dialog = page.getByRole('dialog', { name: 'Новый магазин' });
    await expect(dialog).toBeVisible();

    await dialog.locator('input[name="name"]').fill('Тестовый Магазин');
    await expect(dialog.locator('input[name="slug"]')).toHaveValue('testovyy-magazin');

    await dialog.getByRole('button', { name: 'Создать', exact: true }).click();
    await expect(dialog.locator('#store-category-error')).toHaveText('Выберите категорию');
    await expect(dialog.locator('#store-floor-error')).toHaveText('Выберите этаж');
    await expect(dialog.locator('#store-tenant-error')).toHaveText('Выберите арендатора');
    await expect(dialog.locator('select[name="categoryId"]')).toBeFocused();

    await dialog.getByRole('button', { name: 'Закрыть' }).click();
    const confirm = page.getByRole('dialog', { name: 'Закрыть без сохранения?' });
    await expect(confirm).toBeVisible();

    const box = await confirm.boundingBox();
    expect(box).not.toBeNull();
    expect(box!.width).toBeLessThanOrEqual(390 - 24);
    expect(box!.height).toBeLessThan(844 - 32);

    await confirm.getByRole('button', { name: 'Продолжить редактирование' }).click();
    await expect(confirm).toBeHidden();
    await expect(dialog).toBeVisible();

    await dialog.getByRole('button', { name: 'Закрыть' }).click();
    await confirm.getByRole('button', { name: 'Закрыть без сохранения' }).click();
    await expect(dialog).toBeHidden();
  });

  test('banner form requires media for an active banner and creates an inactive draft', async ({
    page,
  }) => {
    await seedAdminSession(page);
    const api = await mockAdminApi(page, { authenticated: true });
    await page.goto('/admin/banners');

    await page.getByRole('button', { name: 'Создать баннер' }).click();
    const dialog = page.getByRole('dialog', { name: 'Новый баннер' });
    await expect(dialog).toBeVisible();

    await dialog.getByRole('button', { name: 'Создать', exact: true }).click();
    await expect(dialog.getByText('Введите заголовок баннера')).toBeVisible();
    await expect(
      dialog.getByText('Для активного баннера загрузите изображение или видео'),
    ).toBeVisible();
    await expect(dialog.locator('input[name="title"]')).toBeFocused();

    await dialog.locator('input[name="title"]').fill('Летняя распродажа');
    await dialog.locator('input[name="isActive"]').uncheck();
    await expect(
      dialog.getByText('Для активного баннера загрузите изображение или видео'),
    ).toHaveCount(0);

    await dialog.getByRole('button', { name: 'Создать', exact: true }).click();
    await expect(page.getByRole('status')).toHaveText('Баннер создан.');
    expect(api.posted).toContainEqual({
      method: 'POST',
      pathname: '/api/admin/header-banners',
      body: expect.objectContaining({
        title: 'Летняя распродажа',
        isActive: false,
        assetId: null,
      }),
    });
  });

  test('promotion form derives slug from title and validates active promotion requirements', async ({
    page,
  }) => {
    await seedAdminSession(page);
    const api = await mockAdminApi(page, { authenticated: true });
    await page.goto('/admin/promotions');

    await page.getByRole('button', { name: 'Создать акцию' }).click();
    const dialog = page.getByRole('dialog', { name: 'Новая акция' });
    await expect(dialog).toBeVisible();

    await dialog.locator('input[name="title"]').fill('Скидка 50%');
    await expect(dialog.locator('input[name="slug"]')).toHaveValue('skidka-50');

    await dialog.getByRole('button', { name: 'Создать', exact: true }).click();
    await expect(dialog.getByText('Для активной акции выберите магазин')).toBeVisible();
    await expect(dialog.getByText('Укажите дату начала акции')).toBeVisible();
    await expect(dialog.getByText('Укажите дату окончания акции')).toBeVisible();
    await expect(dialog.locator('input[name="startsAt"]')).toBeFocused();

    await dialog.locator('select[name="storeId"]').selectOption('store-1');
    await expect(dialog.getByText('ООО Ромашка (romashka)')).toBeVisible();

    await dialog.locator('input[name="startsAt"]').fill('2026-12-20T10:00');
    await dialog.locator('input[name="endsAt"]').fill('2026-12-25T22:00');
    await dialog.getByRole('button', { name: 'Создать', exact: true }).click();

    await expect(page.getByRole('status')).toHaveText('Акция создана.');
    await expect(dialog).toBeHidden();
    expect(api.posted).toContainEqual({
      method: 'POST',
      pathname: '/api/admin/promotions',
      body: expect.objectContaining({
        title: 'Скидка 50%',
        slug: 'skidka-50',
        storeId: 'store-1',
        tenantId: null,
        isActive: true,
      }),
    });
  });
});
