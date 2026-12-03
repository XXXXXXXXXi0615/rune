import { expect, test, type Page } from '@playwright/test';
import { collectErrors, prepareInteractiveApp, unlockWithDefaults } from './helpers/unlock';

const hotspots = [
  ['tidewatch-observatory', 'tidewatch', '/tidewatch', .20, .145],
  ['rune-stash-cottage', 'stash', '/stash', .62, .185],
  ['moonlex-library', 'moonlex', '/moonlex', .82, .365],
  ['chat-moon-gate', 'chat', '/chat', .18, .385],
  ['music-hall', 'music', '/music', .18, .69],
  ['calendar-tower', 'calendar', '/calendar', .84, .705],
] as const;

async function boot(page: Page, width: number, hour: number) {
  await page.setViewportSize({ width, height: width === 360 ? 800 : width === 390 ? 844 : width === 430 ? 932 : 900 });
  await unlockWithDefaults(page);
  await page.clock.install({ time: new Date(2026, 8, 8, hour, 30) });
  await page.goto('/');
  await prepareInteractiveApp(page);
}

for (const width of [360, 390, 430, 1440]) {
  for (const [hour, daypart] of [[11, 'day'], [22, 'night']] as const) {
    test(`${width}px ${daypart}: exact artwork and six canonical hotspots`, async ({ page }) => {
      const errors = collectErrors(page);
      const responses: Array<{ url: string; status: number; type: string }> = [];
      page.on('response', (response) => {
        if (response.url().includes('/assets/home/rune-world/')) responses.push({
          url: response.url(), status: response.status(), type: response.headers()['content-type'] ?? '',
        });
      });
      await boot(page, width, hour);
      const world = page.getByTestId('rune-pixel-world');
      await expect(world).toHaveCount(1);
      await expect(world).toHaveAttribute('data-art-state', 'available');
      await expect(world).toHaveAttribute('data-world-daypart', daypart);
      await expect(world.locator('.rune-pixel-world__resting-orbit')).toHaveCount(0);
      const images = world.locator('img.rune-pixel-world__map');
      await expect(images).toHaveCount(2);
      const imageInfo = await images.evaluateAll((nodes) => nodes.map((node) => {
        const image = node as HTMLImageElement;
        return { path: new URL(image.src).pathname, complete: image.complete, width: image.naturalWidth, height: image.naturalHeight, opacity: getComputedStyle(image).opacity };
      }));
      expect(imageInfo.map(({ path }) => path)).toEqual(['/assets/home/rune-world/day.png', '/assets/home/rune-world/night.png']);
      expect(imageInfo.every(({ complete, width: w, height }) => complete && w === 941 && height === 1672)).toBe(true);
      expect(Number(imageInfo[1].opacity)).toBe(daypart === 'day' ? 0 : 1);
      expect(responses.some(({ url, status, type }) => url.endsWith('/day.png') && status === 200 && type.startsWith('image/png'))).toBe(true);
      expect(responses.some(({ url, status, type }) => url.endsWith('/night.png') && status === 200 && type.startsWith('image/png'))).toBe(true);

      const geometry = await world.evaluate((node) => {
        const viewport = node.querySelector<HTMLElement>('.rune-pixel-world__viewport')!.getBoundingClientRect();
        const dock = document.querySelector<HTMLElement>('.mobile-tab-bar')?.getBoundingClientRect();
        return { ratio: viewport.height / viewport.width, viewportBottom: viewport.bottom, dockTop: dock?.top ?? null,
          overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
          spots: [...node.querySelectorAll<HTMLElement>('.rune-world-hotspot')].map((spot) => ({
            id: spot.dataset.hotspotId, module: spot.dataset.moduleId, route: spot.dataset.route,
            x: Number(spot.style.getPropertyValue('--hotspot-x')), y: Number(spot.style.getPropertyValue('--hotspot-y')),
            width: spot.getBoundingClientRect().width, height: spot.getBoundingClientRect().height,
          })) };
      });
      expect(geometry.ratio).toBeCloseTo(1672 / 941, 2);
      expect(geometry.overflow).toBe(0);
      expect(geometry.spots.map(({ id, module: moduleId, route, x, y }) => [id, moduleId, route, x, y])).toEqual(hotspots);
      expect(geometry.spots.every(({ width: w, height }) => w >= 44 && height >= 44)).toBe(true);
      expect(geometry.dockTop).not.toBeNull();
      await page.locator('.app-main').evaluate((node) => { node.scrollTop = node.scrollHeight; });
      const collision = await page.evaluate(() => {
        const viewport = document.querySelector('.rune-pixel-world__viewport')!.getBoundingClientRect();
        const dock = document.querySelector('.mobile-tab-bar')!.getBoundingClientRect();
        return {
          dock: Math.max(0, Math.min(viewport.bottom, dock.bottom) - Math.max(viewport.top, dock.top)),
          blockedHotspots: [...document.querySelectorAll<HTMLElement>('.rune-world-hotspot')].flatMap((spot) => {
            const box = spot.getBoundingClientRect();
            const x = box.left + box.width / 2;
            const y = box.top + box.height / 2;
            if (y < 0 || y >= innerHeight) return [];
            const target = document.elementFromPoint(x, y);
            return target?.closest('.rune-world-hotspot') === spot ? [] : [{ id: spot.dataset.hotspotId, target: target?.className ?? null }];
          }),
        };
      });
      expect(collision).toEqual({ dock: 0, blockedHotspots: [] });
      expect(errors.consoleErrors).toEqual([]);
      expect(errors.pageErrors).toEqual([]);
    });
  }
}

test('six hotspots remain keyboard reachable and navigate to canonical routes', async ({ page }) => {
  await boot(page, 390, 11);
  await expect(page.getByTestId('rune-pixel-world')).toHaveAttribute('data-art-state', 'available');
  for (const [id, , route] of hotspots) {
    const spot = page.locator(`[data-hotspot-id="${id}"]`);
    await spot.focus();
    await expect(spot).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(page).toHaveURL(new RegExp(`${route}$`));
    await page.goto('/');
    await prepareInteractiveApp(page);
    await expect(page.getByTestId('rune-pixel-world')).toHaveAttribute('data-art-state', 'available');
  }
});

test('failed artwork request keeps compact Home fallback without fake hotspots', async ({ page }) => {
  const errors = collectErrors(page);
  await page.route('**/assets/home/rune-world/night.png', (route) => route.fulfill({ status: 404, contentType: 'text/html', body: '<!doctype html>' }));
  await boot(page, 390, 11);
  const world = page.getByTestId('rune-pixel-world');
  await expect(world).toHaveAttribute('data-art-state', 'unavailable');
  await expect(world.locator('img')).toHaveCount(0);
  await expect(world.locator('.rune-world-hotspot')).toHaveCount(0);
  const box = await world.locator('.rune-pixel-world__viewport').boundingBox();
  expect(box!.height).toBeLessThanOrEqual(184);
  await expect(page.getByTestId('home-presence-pill')).toBeVisible();
  expect(errors.pageErrors).toEqual([]);
});
