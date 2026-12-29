import { expect, test } from '@playwright/test';

for (const type of ['STORE', 'PROMOTION', 'NONE', 'URL']) {
  test(`QR opens with store attribution and handles ${type} banner`, async ({ page }) => {
    const events: {
      type: string;
      qrToken?: string;
      storeId?: string;
      impressionReservationId?: string;
    }[] = [];
    await page.route('**/api/public/**', async (route) => {
      const path = new URL(route.request().url()).pathname;
      let json: unknown = [];
      if (path.endsWith('/events')) events.push(route.request().postDataJSON());
      if (path.endsWith('/shared-routes/testtoken'))
        json = {
          targetStore: { id: 'dest', name: 'Destination' },
          routePath: [],
          instructions: [],
        };
      if (path.includes('/ads/slots/'))
        json = {
          ad: {
            campaignId: 'campaign',
            impressionReservation:
              type === 'STORE'
                ? { id: 'reservation', expiresAt: new Date(Date.now() + 60_000).toISOString() }
                : undefined,
            creative: { id: 'creative', asset: {}, title: 'Banner' },
            target: {
              type,
              store: type === 'STORE' ? { id: 'shop', name: 'Shop' } : null,
              promotion: type === 'PROMOTION' ? { slug: 'offer', title: 'Offer' } : null,
              url: type === 'URL' ? 'about:blank' : null,
            },
          },
        };
      if (path.endsWith('/shop') || path.endsWith('/offer'))
        json = { name: 'Shop', title: 'Offer', description: 'Destination details' };
      await route.fulfill({ json });
    });
    await page.goto('/#/route/testtoken');
    await expect
      .poll(() => events.filter((e) => e.type === 'QR_SCANNED'))
      .toEqual([
        expect.objectContaining({ type: 'QR_SCANNED', qrToken: 'testtoken', storeId: 'dest' }),
      ]);
    const banner = page.getByText('Banner', { exact: true });
    await expect(banner).toBeVisible();
    if (type === 'STORE') {
      await expect
        .poll(() => events.filter((event) => event.type === 'AD_IMPRESSION'))
        .toEqual([expect.objectContaining({ impressionReservationId: 'reservation' })]);
    }
    if (type === 'URL') {
      const popup = page.waitForEvent('popup');
      await banner.click();
      await (await popup).close();
    } else {
      await banner.click();
      if (type !== 'NONE')
        await expect(page.getByRole('dialog')).toContainText('Destination details');
    }
    await expect
      .poll(() => events.filter((e) => e.type === 'AD_CLICK').length)
      .toBe(type === 'NONE' ? 0 : 1);
  });
}
