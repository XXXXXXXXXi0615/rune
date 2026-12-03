import { expect, test, type Page } from '@playwright/test';
import { decodePng } from './helpers/png';
import { prepareInteractiveApp, unlockWithDefaults } from './helpers/unlock';
import { mapStyle, provider } from './helpers/rune-map';

/**
 * Rune Map M1.2 — Owner visual correction round.
 *
 * Locks the four corrections accepted for review:
 *   1. the map opens on a city-level view and never destroys a valid saved view;
 *   2. the mobile map is full-bleed with a collapsible "我的地點" sheet above the dock;
 *       the desktop side panel is no longer oversized;
 *   3. online/offline source, offline package state and coverage are visible;
 *   4. dark theme readability is measured (no unverified dark basemap style).
 */

const placesKey = 'rune.personalPlaces.v1';
const shortcutsKey = 'rune.mapShortcuts.v1';
const viewKey = 'rune.mapView.v1';
const stamp = '2026-11-24T00:00:00.000Z';
const point = (longitude: number, latitude: number) => ({ type: 'Point' as const, coordinates: [longitude, latitude] });

const taipeiPlaces = {
  version: 1,
  places: [
    { id: 'tp-1', title: '台北車站', note: '合成驗收地點', category: 'entrance', geometry: point(121.517, 25.047), createdAt: stamp, updatedAt: stamp, kind: 'pin' },
    { id: 'tp-2', title: '轉角咖啡', note: '合成驗收地點', category: 'favorite', geometry: point(121.5153, 25.0458), createdAt: stamp, updatedAt: stamp, kind: 'pin' },
  ],
};

const screens = 'docs/reports/evidence/rune-map-m1.2-visual-correction/assertions';

async function boot(page: Page, options: { places?: unknown; view?: unknown; theme?: 'light' | 'dark'; width?: number } = {}) {
  await unlockWithDefaults(page);
  await page.addInitScript(({ placesKey, shortcutsKey, places, view }) => {
    if (places && !localStorage.getItem(placesKey)) localStorage.setItem(placesKey, JSON.stringify(places));
    if (!localStorage.getItem(shortcutsKey)) localStorage.setItem(shortcutsKey, JSON.stringify({ version: 1, homePlaceId: null, workOrSchoolPlaceId: null, frequentPlaceId: null }));
    if (!localStorage.getItem('rune.mapOffline.v1')) localStorage.setItem('rune.mapOffline.v1', JSON.stringify({ version: 1, enabled: false, regionId: null }));
    if (view && !localStorage.getItem('rune.mapView.v1')) localStorage.setItem('rune.mapView.v1', JSON.stringify(view));
    Object.defineProperty(navigator.geolocation, 'getCurrentPosition', { value: () => { throw new Error('Rune Map may not request geolocation'); } });
  }, { placesKey, shortcutsKey, places: options.places ?? null, view: options.view ?? null });
  // Keep screenshot waits deterministic: the product font loader is non-blocking,
  // but Playwright still waits for document.fonts.ready before capturing.
  await page.route('https://fonts.googleapis.com/**', route => route.abort());
  await page.route('https://fonts.gstatic.com/**', route => route.abort());
  await page.route(provider, route => route.fulfill({ json: {
    ...mapStyle,
    sources: { attribution: { type: 'geojson', data: { type: 'FeatureCollection', features: [] }, attribution: '© OpenStreetMap contributors' } },
    layers: [...mapStyle.layers, { id: 'fixture-attribution', type: 'circle', source: 'attribution' }],
  } }));
  await page.goto('/map');
  await prepareInteractiveApp(page);
  if (options.theme) await page.evaluate(theme => document.documentElement.setAttribute('data-theme', theme), options.theme);
  const screen = page.getByRole('region', { name: 'Rune Map', exact: true });
  await expect(screen).toHaveAttribute('data-map-status', 'ready', { timeout: 30000 });
  return screen;
}

function readView(page: Page) {
  return page.evaluate(key => {
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) as { version: number; online?: { center: [number, number]; zoom: number }; offline?: { center: [number, number]; zoom: number } } : null;
  }, viewKey);
}

test('first open without places uses a city-level view instead of the world', async ({ page }, info) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await boot(page);
  await expect.poll(async () => (await readView(page))?.online?.zoom ?? 0, { timeout: 10000 }).toBeGreaterThan(9);
  const view = await readView(page);
  expect(view?.version).toBe(1);
  expect(view!.online!.zoom).toBeGreaterThan(9);
  expect(view!.online!.zoom).toBeLessThanOrEqual(21);
  // City-level framing of the shipped demo city, not the old world view (zoom 1.5).
  expect(Math.abs(view!.online!.center[0] - 8.5417)).toBeLessThan(1);
  expect(Math.abs(view!.online!.center[1] - 47.3769)).toBeLessThan(1);
  await info.attach('first-open-view', { body: Buffer.from(JSON.stringify(view, null, 2)), contentType: 'application/json' });
});

test('a valid saved view survives boot, places bounds and reload', async ({ page }, info) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const saved = { version: 1, online: { center: [120.2, 23.0], zoom: 14 } };
  await boot(page, { places: taipeiPlaces, view: saved });
  await expect.poll(async () => (await readView(page))?.online?.zoom ?? 0, { timeout: 10000 }).toBeGreaterThan(13);
  const afterBoot = await readView(page);
  expect(afterBoot!.online!.center[0]).toBeCloseTo(120.2, 2);
  expect(afterBoot!.online!.center[1]).toBeCloseTo(23.0, 2);
  expect(afterBoot!.online!.zoom).toBeCloseTo(14, 1);

  await page.reload();
  await prepareInteractiveApp(page);
  await expect(page.getByRole('region', { name: 'Rune Map', exact: true })).toHaveAttribute('data-map-status', 'ready', { timeout: 30000 });
  const afterReload = await readView(page);
  expect(afterReload!.online).toEqual(afterBoot!.online);
  await info.attach('saved-view', { body: Buffer.from(JSON.stringify({ afterBoot, afterReload }, null, 2)), contentType: 'application/json' });
});

test('mobile layout is full-bleed with the sheet above the dock and attribution', async ({ browser }) => {
  for (const [width, height] of [[320, 640], [360, 640], [390, 844], [430, 932]] as const) {
    const context = await browser.newContext({ viewport: { width, height } });
    const page = await context.newPage();
    try {
      await boot(page, { places: taipeiPlaces });
      const layout = await page.evaluate(() => {
        const rect = (selector: string) => {
          const element = document.querySelector(selector);
          if (!element) return null;
          const r = element.getBoundingClientRect();
          return { x: +r.x.toFixed(1), y: +r.y.toFixed(1), w: +r.width.toFixed(1), h: +r.height.toFixed(1), bottom: +r.bottom.toFixed(1), right: +r.right.toFixed(1), top: +r.top.toFixed(1) };
        };
        return {
          viewport: { w: innerWidth, h: innerHeight },
          overflow: document.documentElement.scrollWidth - innerWidth,
          page: rect('.rune-map-page'),
          canvas: rect('.rune-map-viewport'),
          sheet: rect('.rune-map-drawer'),
          chip: rect('.rune-map-source-chip'),
          dock: rect('.mobile-tab-bar'),
          credit: rect('.maplibregl-ctrl-attrib'),
          hits: [...document.querySelectorAll('.rune-map-searchbar :is(button,a,input), .rune-map-chip, .rune-map-fabs > button, .rune-map-handle')]
            .filter(element => element.getClientRects().length).map(element => element.getBoundingClientRect().toJSON()),
        };
      });
      expect(layout.overflow).toBe(0);
      expect(layout.page!.bottom).toBeGreaterThanOrEqual(layout.viewport.h - 1);
      expect(layout.canvas!.w).toBe(layout.page!.w);
      expect(layout.canvas!.bottom).toBe(layout.page!.bottom);
      expect(layout.sheet!.bottom).toBeLessThan(layout.dock!.top - 8);
      expect(layout.chip!.right).toBeLessThanOrEqual(layout.viewport.w - 8);
      expect(layout.sheet!.bottom).toBeLessThanOrEqual(layout.credit!.top + 1);
      for (const box of layout.hits) expect(box.height).toBeGreaterThanOrEqual(43.99);
    } finally {
      await context.close();
    }
  }
});

test('desktop is a centred phone frame with an explicit full-screen toggle', async ({ page }, info) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await boot(page, { places: taipeiPlaces });
  const measure = () => page.evaluate(() => {
    const rect = (selector: string) => {
      const element = document.querySelector(selector);
      if (!element) return null;
      const r = element.getBoundingClientRect();
      return { x: +r.x.toFixed(1), y: +r.y.toFixed(1), w: +r.width.toFixed(1), h: +r.height.toFixed(1), left: +r.left.toFixed(1), right: +r.right.toFixed(1), top: +r.top.toFixed(1), bottom: +r.bottom.toFixed(1) };
    };
    return {
      viewport: { w: innerWidth, h: innerHeight },
      overflow: document.documentElement.scrollWidth - innerWidth,
      wallpaper: Boolean(document.querySelector('#bg-layer')),
      app: rect('#app'),
      page: rect('.rune-map-page'),
      canvas: rect('.rune-map-viewport'),
      panel: rect('.rune-map-drawer'),
      dock: rect('.mobile-tab-bar'),
      credit: rect('.maplibregl-ctrl-attrib'),
    };
  });

  const frame = await measure();
  expect(frame.wallpaper).toBe(true);
  expect(frame.app!.w).toBeGreaterThanOrEqual(420);
  expect(frame.app!.w).toBeLessThanOrEqual(480);
  expect(frame.app!.left).toBeGreaterThan(100);
  expect(frame.viewport.w - frame.app!.right).toBeGreaterThan(100);
  expect(Math.abs(frame.app!.left - (frame.viewport.w - frame.app!.right))).toBeLessThan(2);
  expect(Math.abs(frame.canvas!.w - (frame.app!.w - 2))).toBeLessThanOrEqual(1);
  expect(frame.panel!.w).toBeGreaterThan(frame.canvas!.w * 0.9);
  expect(frame.panel!.bottom).toBeLessThan(frame.dock!.top);
  expect(frame.overflow).toBe(0);

  await page.getByRole('button', { name: '全螢幕地圖' }).click();
  await page.waitForTimeout(300);
  const full = await measure();
  expect(full.app!.w).toBeGreaterThan(1200);
  expect(full.page!.w).toBeGreaterThan(1200);
  expect(full.panel!.w).toBeLessThanOrEqual(480);
  expect(full.overflow).toBe(0);
  await page.screenshot({ path: `${screens}/desktop-fullscreen-1440.png` });

  await page.getByRole('button', { name: '結束全螢幕地圖' }).click();
  await page.waitForTimeout(300);
  const restored = await measure();
  expect(restored.app!.w).toBeLessThanOrEqual(480);
  await page.screenshot({ path: `${screens}/desktop-frame-1440.png` });
  await info.attach('desktop-frame', { body: Buffer.from(JSON.stringify({ frame, full, restored }, null, 2)), contentType: 'application/json' });
});

test('source, package state and coverage are visible in the sheet', async ({ page }, info) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await boot(page, { places: taipeiPlaces });
  await expect(page.locator('.rune-map-source-chip')).toHaveText(/線上/);
  await page.getByRole('button', { name: /^我的地點/ }).click();
  await page.getByRole('button', { name: '查看全部' }).click();
  await page.waitForTimeout(300);
  const network = page.getByRole('group', { name: '地圖來源與離線封包' });
  await expect(network).toBeVisible();
  await expect(network).toContainText('線上地圖');
  await expect(network).toContainText('即時網路');
  await expect(network).toContainText('離線封包：');
  await expect(network).toContainText('18.2 MB');
  await expect(network).toContainText('示範地區');
  const advanced = network.locator('details');
  await expect(advanced).not.toHaveAttribute('open', '');
  await expect(network.getByText('涵蓋範圍', { exact: false })).toBeHidden();
  await advanced.locator('summary').click();
  await expect(network.getByText('涵蓋範圍', { exact: false })).toBeVisible();
  await expect(network).toContainText('座標系：WGS84');
  await expect(network).toContainText('8.3426–8.7408°E · 47.2422–47.5117°N');
  const detail = await network.evaluate(element => element.textContent ?? '');
  await info.attach('network-summary-online', { body: Buffer.from(detail, 'utf8'), contentType: 'text/plain' });
  await network.getByRole('button', { name: '管理離線地圖' }).click();
  await expect(page.getByRole('group', { name: '離線地圖' })).toBeVisible();
  expect((await page.locator('.rune-map-page').getAttribute('data-snap'))).toBe('closed');
  await page.keyboard.press('Escape');
});

test('offline activation flips the chip and package state', async ({ page }, info) => {
  test.setTimeout(180000);
  await page.setViewportSize({ width: 390, height: 844 });
  await boot(page, { places: taipeiPlaces });
  await page.getByRole('button', { name: '更多地圖選項', exact: true }).click();
  await page.getByRole('button', { name: '安裝本機封包' }).click();
  await expect(page.getByRole('group', { name: '離線地圖' }).getByText('已安裝')).toBeVisible({ timeout: 120000 });
  await page.getByRole('button', { name: '使用離線地圖' }).click();
  const screen = page.getByRole('region', { name: 'Rune Map', exact: true });
  await expect(screen).toHaveAttribute('data-map-source', 'offline', { timeout: 60000 });
  await expect(screen).toHaveAttribute('data-map-status', 'ready', { timeout: 60000 });
  await page.keyboard.press('Escape');
  await expect(page.locator('.rune-map-source-chip')).toHaveText(/離線/);
  await page.getByRole('button', { name: /^我的地點/ }).click();
  await page.getByRole('button', { name: '查看全部' }).click();
  await page.waitForTimeout(300);
  const network = page.getByRole('group', { name: '地圖來源與離線封包' });
  await expect(network).toContainText('離線地圖 · 蘇黎世示範區');
  await expect(network).toContainText('已安裝');
  await expect(network).toContainText('8.3426–8.7408°E');
  await page.screenshot({ path: `${screens}/offline-network-390.png` });
  await info.attach('network-summary-offline', { body: Buffer.from(await network.evaluate(element => element.textContent ?? ''), 'utf8'), contentType: 'text/plain' });
});

test('dark theme keeps chrome readable without an unverified dark basemap', async ({ page }, info) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await boot(page, { places: taipeiPlaces, theme: 'dark' });
  await page.getByRole('button', { name: /^我的地點/ }).click();
  await page.getByRole('button', { name: '查看全部' }).click();
  await page.waitForTimeout(400);
  const audit = await page.evaluate(() => {
    const parse = (value: string) => {
      const match = value.match(/rgba?\(([^)]+)\)/);
      if (!match) return null;
      const parts = match[1].split(',').map(Number);
      return { r: parts[0], g: parts[1], b: parts[2], a: parts[3] ?? 1 };
    };
    const luminance = (color: { r: number; g: number; b: number }) => {
      const channel = (value: number) => {
        const v = value / 255;
        return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
      };
      return 0.2126 * channel(color.r) + 0.7152 * channel(color.g) + 0.0722 * channel(color.b);
    };
    const ratio = (a: { r: number; g: number; b: number }, b: { r: number; g: number; b: number }) => {
      const l1 = luminance(a); const l2 = luminance(b);
      return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
    };
    const measure = (selector: string) => {
      const element = document.querySelector(selector) as HTMLElement | null;
      if (!element) return null;
      const style = getComputedStyle(element);
      const fg = parse(style.color);
      if (!fg) return null;
      let node: Element | null = element;
      let bg = null as { r: number; g: number; b: number } | null;
      while (node) {
        const parsed = parse(getComputedStyle(node).backgroundColor);
        if (parsed) { bg = parsed; break; }
        node = node.parentElement;
      }
      if (!bg) return null;
      return { selector, fg: style.color, bg: `rgb(${bg.r}, ${bg.g}, ${bg.b})`, contrast: +ratio(fg, bg).toFixed(2) };
    };
    const mapCanvas = document.querySelector('.maplibregl-canvas') as HTMLCanvasElement | null;
    return {
      theme: document.documentElement.getAttribute('data-theme'),
      checks: [
        measure('.rune-map-network-meta'),
        measure('.rune-map-network-title strong'),
        measure('.rune-map-source-chip'),
        measure('.rune-map-drawer-more'),
      ].filter(Boolean),
      hasStyleMarker: Boolean(document.querySelector('[data-map-style]')),
      canvas: mapCanvas ? { width: mapCanvas.width, height: mapCanvas.height } : null,
    };
  });
  expect(audit.theme).toBe('dark');
  for (const check of audit.checks as Array<{ selector: string; contrast: number }>) {
    expect(check.contrast, `${check.selector} contrast`).toBeGreaterThanOrEqual(4.5);
  }
  await page.screenshot({ path: `${screens}/dark-sheet-390.png` });
  await info.attach('dark-readability', { body: Buffer.from(JSON.stringify(audit, null, 2)), contentType: 'application/json' });
});

test('dark theme does not swap the basemap style', async ({ browser }, info) => {
  const shots: Record<string, Buffer> = {};
  for (const theme of ['light', 'dark'] as const) {
    const context = await browser.newContext({ viewport: { width: 390, height: 844 } });
    const page = await context.newPage();
    try {
      await boot(page, { places: taipeiPlaces, theme });
      await page.waitForTimeout(250);
      // Map-only band: below the top cluster, left of the floating actions,
      // above the sheet. Any dark basemap swap would change this area.
      shots[theme] = await page.screenshot({ clip: { x: 12, y: 240, width: 290, height: 250 } });
    } finally {
      await context.close();
    }
  }
  const mean = (buffer: Buffer) => {
    const image = decodePng(buffer);
    let total = 0;
    let count = 0;
    for (let offset = 0; offset < image.data.length; offset += image.channels) {
      total += image.data[offset] + image.data[offset + 1] + image.data[offset + 2];
      count += 3;
    }
    return total / count;
  };
  const light = mean(shots.light);
  const dark = mean(shots.dark);
  expect(Math.abs(light - dark), 'basemap pixels stay identical across themes').toBeLessThan(8);
  console.log('BASEMAP_INVARIANCE ' + JSON.stringify({ light: +light.toFixed(2), dark: +dark.toFixed(2), delta: +Math.abs(light - dark).toFixed(2) }));
  await info.attach('basemap-invariance', {
    body: Buffer.from(JSON.stringify({ lightMean: +light.toFixed(2), darkMean: +dark.toFixed(2), delta: +Math.abs(light - dark).toFixed(2) }, null, 2)),
    contentType: 'application/json',
  });
});
