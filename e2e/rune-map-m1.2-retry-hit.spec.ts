import { expect, test, type Browser, type Page } from '@playwright/test';
import { collectErrors, prepareInteractiveApp, unlockWithDefaults } from './helpers/unlock';
import { mapStyle, provider } from './helpers/rune-map';

/**
 * Rune Map M1.2 — layout hit-testing around the new map surfaces.
 *
 * The M1.2 integration added a shortcut row (and, when a referenced Place has
 * been deleted, a prune chip) under the search/filter block. These tests pin
 * the two defects found during Owner handoff:
 *   1. the status pill (and its retry action) must never sit under the
 *      shortcut / prune rows;
 *   2. the offline-install alert must never sit under the prune chip.
 * They also pin that the offline-coverage notice action stays reachable.
 */

const placesKey = 'rune.personalPlaces.v1';
const shortcutsKey = 'rune.mapShortcuts.v1';
const stamp = '2026-11-24T00:00:00.000Z';
const point = (longitude: number, latitude: number) => ({ type: 'Point' as const, coordinates: [longitude, latitude] });

const places = {
  version: 1,
  places: [
    { id: 'p-home', title: '示範住家', note: '合成測試位置', category: 'favorite', geometry: point(8.5417, 47.3769), createdAt: stamp, updatedAt: stamp, kind: 'pin' },
    { id: 'p-work', title: '示範學校', note: '合成測試位置', category: 'entrance', geometry: point(8.5458, 47.3785), createdAt: stamp, updatedAt: stamp, kind: 'pin' },
    { id: 'p-cafe', title: '示範咖啡街', note: '合成測試位置', category: 'frequent', geometry: point(8.536, 47.377), createdAt: stamp, updatedAt: stamp, kind: 'pin' },
    { id: 'p-far', title: '遠方地點', note: '離線範圍外', category: 'favorite', geometry: point(139.69, 35.68), createdAt: stamp, updatedAt: stamp, kind: 'pin' },
  ],
};

const fullShortcuts = { version: 1, homePlaceId: 'p-home', workOrSchoolPlaceId: 'p-work', frequentPlaceId: 'p-cafe' };
const danglingShortcuts = { version: 1, homePlaceId: 'deleted-place', workOrSchoolPlaceId: 'p-work', frequentPlaceId: 'p-cafe' };

async function seed(page: Page, shortcuts: unknown) {
  await unlockWithDefaults(page);
  await page.addInitScript(({ key, book, shortcutKey, shortcutValue }) => {
    if (!localStorage.getItem(key)) localStorage.setItem(key, JSON.stringify(book));
    if (!localStorage.getItem(shortcutKey)) localStorage.setItem(shortcutKey, JSON.stringify(shortcutValue));
    if (!localStorage.getItem('rune.mapOffline.v1')) localStorage.setItem('rune.mapOffline.v1', JSON.stringify({ version: 1, enabled: false, regionId: null }));
    Object.defineProperty(navigator.geolocation, 'getCurrentPosition', { value: () => { throw new Error('Rune Map M1.2 may not request geolocation'); } });
  }, { key: placesKey, book: places, shortcutKey: shortcutsKey, shortcutValue: shortcuts });
}

async function failedMap(browser: Browser, shortcuts: unknown, width = 390, height = 844) {
  const context = await browser.newContext({ viewport: { width, height }, reducedMotion: 'reduce' });
  const page = await context.newPage();
  const errors = collectErrors(page);
  await seed(page, shortcuts);
  await page.route(provider, route => route.abort());
  await page.goto('/map');
  await prepareInteractiveApp(page);
  const screen = page.getByRole('region', { name: 'Rune Map', exact: true });
  await expect(screen).toHaveAttribute('data-map-status', 'unavailable', { timeout: 30000 });
  await expect(page.getByRole('button', { name: '重試' })).toBeVisible();
  return { context, page, screen, errors };
}

interface LayoutProbe {
  retryHit: boolean;
  overlapWithTopControls: number;
  statusTop: number | null;
  pruneBottom: number | null;
  statusVsPrune: number;
}

async function measureStatusLayout(page: Page): Promise<LayoutProbe> {
  return page.evaluate(() => {
    const controls = [...document.querySelectorAll('.rune-map-searchbar > *, .rune-map-chips, .rune-map-chips button, .rune-map-shortcuts, .rune-map-shortcuts button, .rune-map-shortcut-prune')]
      .filter(element => element.getClientRects().length);
    const statusButton = [...document.querySelectorAll('.rune-map-status button')].find(button => button.textContent?.trim() === '重試') as HTMLElement | undefined;
    const retryRect = statusButton?.getBoundingClientRect();
    let overlap = 0;
    if (retryRect) {
      for (const control of controls) {
        const rect = control.getBoundingClientRect();
        overlap += Math.max(0, Math.min(retryRect.right, rect.right) - Math.max(retryRect.left, rect.left))
          * Math.max(0, Math.min(retryRect.bottom, rect.bottom) - Math.max(retryRect.top, rect.top));
      }
    }
    const center = retryRect ? { x: retryRect.x + retryRect.width / 2, y: retryRect.y + retryRect.height / 2 } : null;
    const hit = center ? document.elementFromPoint(center.x, center.y) : null;
    const status = document.querySelector('.rune-map-status')?.getBoundingClientRect() ?? null;
    const prune = document.querySelector('.rune-map-shortcut-prune')?.getBoundingClientRect() ?? null;
    return {
      retryHit: Boolean(statusButton && hit && (hit === statusButton || statusButton.contains(hit))),
      overlapWithTopControls: Math.round(overlap),
      statusTop: status ? +status.top.toFixed(1) : null,
      pruneBottom: prune ? +prune.bottom.toFixed(1) : null,
      statusVsPrune: status && prune
        ? Math.round(Math.max(0, Math.min(status.right, prune.right) - Math.max(status.left, prune.left)) * Math.max(0, Math.min(status.bottom, prune.bottom) - Math.max(status.top, prune.top)))
        : 0,
    };
  });
}

async function recover(page: Page) {
  await page.route(provider, route => route.fulfill({ json: mapStyle }));
  await page.getByRole('button', { name: '重試' }).click();
  await expect(page.getByRole('region', { name: 'Rune Map', exact: true })).toHaveAttribute('data-map-status', 'ready', { timeout: 30000 });
}

test.describe.configure({ mode: 'parallel' });

test('retry stays clickable under the shortcut row at every viewport', async ({ browser }) => {
  for (const [width, height] of [[320, 640], [360, 640], [390, 844], [430, 932], [1280, 800]] as const) {
    const { context, page, errors } = await failedMap(browser, fullShortcuts, width, height);
    try {
      const layout = await measureStatusLayout(page);
      expect(layout.retryHit, `${width}px retry hit target`).toBe(true);
      expect(layout.overlapWithTopControls, `${width}px retry overlap`).toBe(0);
      expect(layout.statusVsPrune).toBe(0);
      await recover(page);
      expect(errors.pageErrors).toEqual([]);
    } finally {
      await context.close();
    }
  }
});

test('dangling-shortcut prune chip clears the status pill and retry action', async ({ browser }) => {
  for (const [width, height] of [[320, 640], [390, 844], [430, 932], [1280, 800]] as const) {
    const { context, page, errors } = await failedMap(browser, danglingShortcuts, width, height);
    try {
      await expect(page.getByRole('button', { name: /清除 1 個失效快捷/ })).toBeVisible();
      const layout = await measureStatusLayout(page);
      expect(layout.retryHit, `${width}px retry hit target`).toBe(true);
      expect(layout.statusVsPrune, `${width}px status vs prune chip`).toBe(0);
      expect(layout.pruneBottom).not.toBeNull();
      expect(layout.statusTop).toBeGreaterThan(layout.pruneBottom!);
      await recover(page);
      expect(errors.pageErrors).toEqual([]);
    } finally {
      await context.close();
    }
  }
});

test('offline coverage notice action stays reachable outside the region', async ({ browser }) => {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, reducedMotion: 'reduce' });
  const page = await context.newPage();
  try {
    await seed(page, fullShortcuts);
    await page.goto('/map');
    await prepareInteractiveApp(page);
    const screen = page.getByRole('region', { name: 'Rune Map', exact: true });
    await expect(screen).toHaveAttribute('data-map-status', 'ready', { timeout: 45000 });
    await page.getByRole('button', { name: '更多地圖選項', exact: true }).click();
    await page.getByRole('button', { name: '安裝本機封包' }).click();
    await expect(page.getByRole('group', { name: '離線地圖' }).getByText('已安裝')).toBeVisible({ timeout: 120000 });
    await page.getByRole('button', { name: '使用離線地圖' }).click();
    await expect(screen).toHaveAttribute('data-map-source', 'offline', { timeout: 60000 });
    await expect(screen).toHaveAttribute('data-map-status', 'ready', { timeout: 60000 });
    await page.keyboard.press('Escape');
    await page.getByRole('button', { name: '開啟我的地點' }).click();
    await page.getByRole('region', { name: '我的地點清單' }).getByRole('button', { name: /遠方地點/ }).click();
    await page.getByRole('button', { name: '查看地圖' }).click();
    const notice = page.locator('.rune-map-offline-range');
    await expect(notice).toBeVisible({ timeout: 30000 });
    const hit = await page.evaluate(() => {
      const button = document.querySelector('.rune-map-offline-range button') as HTMLElement | null;
      const element = button?.getBoundingClientRect();
      const point = element ? { x: element.x + element.width / 2, y: element.y + element.height / 2 } : null;
      const target = point ? document.elementFromPoint(point.x, point.y) : null;
      const notice = document.querySelector('.rune-map-offline-range')?.getBoundingClientRect() ?? null;
      const shortcuts = document.querySelector('.rune-map-shortcuts')?.getBoundingClientRect() ?? null;
      return {
        reachable: Boolean(button && target && (target === button || button.contains(target))),
        noticeVsShortcuts: notice && shortcuts
          ? Math.round(Math.max(0, Math.min(notice.right, shortcuts.right) - Math.max(notice.left, shortcuts.left)) * Math.max(0, Math.min(notice.bottom, shortcuts.bottom) - Math.max(notice.top, shortcuts.top)))
          : 0,
      };
    });
    expect(hit.reachable).toBe(true);
    expect(hit.noticeVsShortcuts).toBe(0);
  } finally {
    await context.close();
  }
});

test('offline install failure alert clears the prune chip', async ({ browser }) => {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, reducedMotion: 'reduce' });
  const page = await context.newPage();
  try {
    await seed(page, danglingShortcuts);
    await page.route('**/offline-map/zurich-demo-20261123/region.pmtiles', async route => {
      const response = await route.fetch();
      const corrupted = Buffer.from(await response.body());
      corrupted.fill(0, 0, 4096);
      await route.fulfill({ status: 200, body: corrupted, contentType: 'application/octet-stream' });
    });
    await page.goto('/map');
    await prepareInteractiveApp(page);
    await page.getByRole('region', { name: 'Rune Map', exact: true }).and(page.locator('section')).waitFor();
    await page.getByRole('button', { name: '更多地圖選項', exact: true }).click();
    await page.getByRole('button', { name: '安裝本機封包' }).click();
    await expect(page.getByRole('group', { name: '離線地圖' }).getByText('安裝或校驗失敗')).toBeVisible({ timeout: 120000 });
    await page.keyboard.press('Escape');
    const alert = page.locator('.rune-map-global-error');
    await expect(alert).toBeVisible();
    const overlap = await page.evaluate(() => {
      const banner = document.querySelector('.rune-map-global-error')?.getBoundingClientRect();
      const prune = document.querySelector('.rune-map-shortcut-prune')?.getBoundingClientRect();
      if (!banner || !prune) return -1;
      return Math.round(Math.max(0, Math.min(banner.right, prune.right) - Math.max(banner.left, prune.left))
        * Math.max(0, Math.min(banner.bottom, prune.bottom) - Math.max(banner.top, prune.top)));
    });
    expect(overlap).toBe(0);
  } finally {
    await context.close();
  }
});
