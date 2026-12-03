import { expect, test, type Page } from '@playwright/test';
import { collectErrors, prepareInteractiveApp, unlockWithDefaults } from './helpers/unlock';

const TRANSPARENT_PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M/wHwAEAQH/2p8zWQAAAABJRU5ErkJggg==',
  'base64',
);

type AssetMode = 'day-missing' | 'night-missing' | 'both-missing' | 'available';

async function routeArtwork(page: Page, mode: AssetMode) {
  await page.route('**/assets/home/rune-world/*.png', async (route) => {
    const isDay = route.request().url().endsWith('/day.png');
    const missing = mode === 'both-missing'
      || (mode === 'day-missing' && isDay)
      || (mode === 'night-missing' && !isDay);
    if (missing) await route.fulfill({ status: 200, contentType: 'text/html', body: '<!doctype html>' });
    else await route.fulfill({ status: 200, contentType: 'image/png', body: TRANSPARENT_PNG });
  });
}

for (const mode of ['day-missing', 'night-missing', 'both-missing', 'available'] as const) {
  for (const viewport of [{ width: 390, height: 844 }, { width: 1440, height: 900 }]) {
    test(`${mode} ${viewport.width}px keeps Home stable`, async ({ page }, testInfo) => {
      const errors = collectErrors(page);
      const unhandled: string[] = [];
      page.on('pageerror', (error) => unhandled.push(error.message));
      await page.addInitScript(() => {
        (window as Window & { __runeWorldUnhandled?: string[] }).__runeWorldUnhandled = [];
        window.addEventListener('unhandledrejection', (event) => {
          (window as Window & { __runeWorldUnhandled?: string[] }).__runeWorldUnhandled!.push(String(event.reason));
        });
      });
      await page.setViewportSize(viewport);
      await routeArtwork(page, mode);
      await unlockWithDefaults(page);
      await page.goto('/');
      await prepareInteractiveApp(page);

      const world = page.getByTestId('rune-pixel-world');
      const expectedState = mode === 'available' ? 'available' : 'unavailable';
      await expect(world).toHaveAttribute('data-art-state', expectedState);
      await expect(page.locator('.mobile-tab-bar')).toBeVisible();
      await expect(page.locator('.mobile-tab-bar__chat-orb')).toBeVisible();
      await expect(page.getByTestId('home-presence-pill')).toBeVisible();
      expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBe(0);

      if (mode === 'available') {
        await expect(world.locator('img.rune-pixel-world__map')).toHaveCount(2);
        await expect(world.locator('.rune-world-hotspot')).toHaveCount(6);
        const artBox = (await world.locator('.rune-pixel-world__viewport').boundingBox())!;
        expect(artBox.height / artBox.width).toBeCloseTo(1672 / 941, 2);
      } else {
        await expect(world.locator('img')).toHaveCount(0);
        await expect(world.locator('.rune-world-hotspot')).toHaveCount(0);
        const viewportNode = world.locator('.rune-pixel-world__viewport');
        const before = await viewportNode.boundingBox();
        await page.waitForTimeout(300);
        const after = await viewportNode.boundingBox();
        expect(before!.height).toBeLessThanOrEqual(184);
        expect(Math.abs(after!.height - before!.height)).toBeLessThan(0.01);
        expect(Math.abs(after!.y - before!.y)).toBeLessThan(0.01);
      }

      await page.screenshot({
        path: `e2e/screenshots/rune-world-missing-asset-${mode}-${viewport.width}-${testInfo.project.name}.png`,
        fullPage: true,
      });
      expect(errors.consoleErrors).toEqual([]);
      expect(errors.pageErrors).toEqual([]);
      expect(unhandled).toEqual([]);
      expect(await page.evaluate(() => (window as Window & { __runeWorldUnhandled?: string[] }).__runeWorldUnhandled ?? [])).toEqual([]);
    });
  }
}
