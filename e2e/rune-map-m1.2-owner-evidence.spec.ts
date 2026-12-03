import { expect, test, type Page } from '@playwright/test';
import { createServer, type Server } from 'node:http';
import { readFile } from 'node:fs/promises';
import { existsSync, statSync } from 'node:fs';
import { extname, join, resolve, sep } from 'node:path';
import { collectErrors, prepareInteractiveApp, unlockWithDefaults } from './helpers/unlock';

const out = resolve('docs/reports/evidence/rune-map-m1.2-final/screens');
const distRoot = resolve(process.env.RUNE_MAP_TEST_DIST ?? 'dist');
const placesKey = 'rune.personalPlaces.v1';
const shortcutsKey = 'rune.mapShortcuts.v1';
const stamp = '2026-11-24T00:00:00.000Z';
const point = (longitude: number, latitude: number) => ({ type: 'Point' as const, coordinates: [longitude, latitude] });

const seedPlaces = {
  version: 1,
  places: [
    { id: 'demo-home', title: '示範住家', note: '合成驗收地點', category: 'favorite', geometry: point(8.5417, 47.3769), createdAt: stamp, updatedAt: stamp, kind: 'pin' },
    { id: 'demo-work', title: '示範學校', note: '合成驗收地點', category: 'entrance', geometry: point(8.5458, 47.3785), createdAt: stamp, updatedAt: stamp, kind: 'pin' },
    { id: 'demo-cafe', title: '示範咖啡街', note: '合成驗收地點', category: 'frequent', geometry: point(8.536, 47.377), createdAt: stamp, updatedAt: stamp, kind: 'pin' },
    { id: 'demo-lake', title: '示範湖邊', note: '合成驗收地點', category: 'frequent', geometry: point(8.547, 47.371), createdAt: stamp, updatedAt: stamp, kind: 'pin' },
  ],
};
const assignedShortcuts = { version: 1, homePlaceId: 'demo-home', workOrSchoolPlaceId: 'demo-work', frequentPlaceId: 'demo-cafe' };

async function seed(page: Page, shortcuts: unknown = assignedShortcuts) {
  await unlockWithDefaults(page);
  await page.addInitScript(({ key, book, shortcutKey, shortcutsValue }) => {
    if (!localStorage.getItem(key)) localStorage.setItem(key, JSON.stringify(book));
    if (!localStorage.getItem(shortcutKey)) localStorage.setItem(shortcutKey, JSON.stringify(shortcutsValue));
    if (!localStorage.getItem('rune.mapOffline.v1')) localStorage.setItem('rune.mapOffline.v1', JSON.stringify({ version: 1, enabled: false, regionId: null }));
    Object.defineProperty(navigator.geolocation, 'getCurrentPosition', { value: () => { throw new Error('Rune Map M1.2 does not request geolocation'); } });
  }, { key: placesKey, book: seedPlaces, shortcutKey: shortcutsKey, shortcutsValue: shortcuts });
}

test.describe.configure({ mode: 'serial' });

test('owner evidence on the canonical dev runtime', async ({ browser }, info) => {
  const matrix = [
    { name: '390-light', width: 390, height: 844, theme: 'light' },
    { name: '390-dark', width: 390, height: 844, theme: 'dark' },
    { name: '430-light', width: 430, height: 932, theme: 'light' },
    { name: '1440-light', width: 1440, height: 900, theme: 'light' },
    { name: '360-light', width: 360, height: 640, theme: 'light' },
    { name: '320-light', width: 320, height: 640, theme: 'light' },
  ] as const;
  for (const cell of matrix) {
    const context = await browser.newContext({ viewport: { width: cell.width, height: cell.height } });
    try {
      const page = await context.newPage();
      await seed(page);
      await page.goto('/map');
      await prepareInteractiveApp(page);
      const screen = page.getByRole('region', { name: 'Rune Map', exact: true });
      await expect(screen).toHaveAttribute('data-map-status', 'ready', { timeout: 45000 });
      await page.evaluate(theme => document.documentElement.setAttribute('data-theme', theme), cell.theme);
      await page.waitForTimeout(1200);
      const metrics = await page.evaluate(() => ({
        status: document.querySelector('.rune-map-page')?.getAttribute('data-map-status'),
        source: document.querySelector('.rune-map-page')?.getAttribute('data-map-source'),
        overflow: document.documentElement.scrollWidth - innerWidth,
        shortcuts: [...document.querySelectorAll('.rune-map-shortcut')].map(element => ({
          role: element.getAttribute('data-shortcut-role'),
          pressed: element.getAttribute('aria-pressed'),
          text: (element.textContent ?? '').trim(),
          height: +element.getBoundingClientRect().height.toFixed(2),
        })),
      }));
      await page.screenshot({ path: join(out, `01-ready-${cell.name}.png`) });
      await info.attach(`metrics-ready-${cell.name}`, { body: Buffer.from(JSON.stringify(metrics, null, 2)), contentType: 'application/json' });
      expect(metrics.overflow).toBe(0);
    } finally {
      await context.close();
    }
  }
});

test('owner evidence: shortcut picker and degraded shortcut states', async ({ browser }, info) => {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 } });
  try {
    const page = await context.newPage();
    await seed(page);
    await page.goto('/map');
    await prepareInteractiveApp(page);
    await expect(page.getByRole('region', { name: 'Rune Map', exact: true })).toHaveAttribute('data-map-status', 'ready', { timeout: 45000 });
    await page.getByRole('button', { name: '住家快捷設定' }).click();
    await expect(page.getByRole('dialog', { name: '選擇住家地點' })).toBeVisible();
    await page.screenshot({ path: join(out, '02-shortcut-picker-390.png') });
    await page.keyboard.press('Escape');
    await expect(page.getByRole('dialog', { name: '選擇住家地點' })).toBeHidden();
    await page.waitForTimeout(120);
    const focusReturned = await page.evaluate(() => document.activeElement?.getAttribute('aria-label') ?? null);
    expect(focusReturned).toBe('住家快捷設定');
    await info.attach('shortcut-picker-focus-return', { body: Buffer.from(JSON.stringify({ focusReturned }, null, 2)), contentType: 'application/json' });
  } finally {
    await context.close();
  }
});

test('owner evidence: load error with retry (pre-fix regression guard)', async ({ browser }, info) => {
  for (const variant of [
    { name: 'no-prune', shortcuts: assignedShortcuts },
    { name: 'with-prune', shortcuts: { version: 1, homePlaceId: 'missing-place', workOrSchoolPlaceId: 'demo-work', frequentPlaceId: 'demo-cafe' } },
  ] as const) {
    const context = await browser.newContext({ viewport: { width: 390, height: 844 } });
    try {
      const page = await context.newPage();
      await seed(page, variant.shortcuts);
      const abortTiles = (route: import('@playwright/test').Route) => route.abort();
      await page.route('https://tiles.openfreemap.org/**', abortTiles);
      await page.goto('/map');
      await prepareInteractiveApp(page);
      const screen = page.getByRole('region', { name: 'Rune Map', exact: true });
      await expect(screen).toHaveAttribute('data-map-status', 'unavailable', { timeout: 30000 });
      const retry = page.getByRole('button', { name: '重試' });
      await expect(retry).toBeVisible();
      await page.waitForTimeout(400);
      const geometry = await page.evaluate(() => {
        const retryButton = [...document.querySelectorAll('.rune-map-status button')].find(button => button.textContent?.trim() === '重試') as HTMLElement | undefined;
        const status = document.querySelector('.rune-map-status') as HTMLElement | null;
        const prune = document.querySelector('.rune-map-shortcut-prune') as HTMLElement | null;
        const rect = (element: Element | null) => element ? element.getBoundingClientRect().toJSON() : null;
        const pruneRect = prune?.getBoundingClientRect();
        const statusRect = status?.getBoundingClientRect();
        const retryRect = retryButton?.getBoundingClientRect();
        const overlap = (a?: DOMRect, b?: DOMRect) => a && b ? Math.max(0, Math.min(a.right, b.right) - Math.max(a.left, b.left)) * Math.max(0, Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top)) : 0;
        const point = retryRect ? { x: retryRect.x + retryRect.width / 2, y: retryRect.y + retryRect.height / 2 } : null;
        const hit = point ? document.elementFromPoint(point.x, point.y) : null;
        return {
          status: rect(status), prune: rect(prune), retry: rect(retryButton ?? null),
          pruneStatusOverlap: Math.round(overlap(pruneRect, statusRect)),
          retryHit: Boolean(retryButton && hit && (hit === retryButton || retryButton.contains(hit))),
        };
      });
      expect(geometry.retryHit).toBe(true);
      if (variant.name === 'with-prune') expect(geometry.pruneStatusOverlap).toBe(0);
      await page.screenshot({ path: join(out, `03-load-error-${variant.name}-390.png`) });
      await info.attach(`metrics-load-error-${variant.name}`, { body: Buffer.from(JSON.stringify(geometry, null, 2)), contentType: 'application/json' });
      await page.route('https://tiles.openfreemap.org/**', route => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ version: 8, sources: {}, layers: [{ id: 'bg', type: 'background', paint: { 'background-color': '#e6e9ec' } }] }) }));
      await retry.click();
      await expect(screen).toHaveAttribute('data-map-status', 'ready', { timeout: 30000 });
    } finally {
      await context.close();
    }
  }
});

const mimeTypes: Record<string, string> = {
  '.css': 'text/css', '.html': 'text/html', '.js': 'text/javascript', '.json': 'application/json',
  '.pbf': 'application/x-protobuf', '.png': 'image/png', '.pmtiles': 'application/octet-stream',
  '.svg': 'image/svg+xml', '.woff2': 'font/woff2',
};

test('owner evidence: offline installed and active (production build)', async ({ browser }) => {
  expect(existsSync(join(distRoot, 'offline-map', 'registry.json')), 'Run npx vite build first').toBe(true);
  let origin = 'http://127.0.0.1:8951';
  const server: Server = createServer(async (request, response) => {
    const pathname = decodeURIComponent(new URL(request.url ?? '/', origin).pathname);
    const candidates = extname(pathname) ? [join(distRoot, pathname)] : [join(distRoot, pathname), join(distRoot, `${pathname}.html`), join(distRoot, 'index.html')];
    for (const candidate of candidates) {
      const safe = candidate === distRoot || candidate.startsWith(distRoot + sep);
      if (safe && existsSync(candidate) && statSync(candidate).isFile()) {
        response.writeHead(200, { 'Content-Type': mimeTypes[extname(candidate)] ?? 'application/octet-stream', 'Cache-Control': 'no-store' });
        response.end(await readFile(candidate));
        return;
      }
    }
    response.writeHead(404).end('missing');
  });
  await new Promise<void>(ready => server.listen(0, '127.0.0.1', ready));
  const address = server.address();
  if (!address || typeof address === 'string') throw new Error('evidence server failed');
  origin = `http://127.0.0.1:${address.port}`;

  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, reducedMotion: 'reduce' });
  try {
    const page = await context.newPage();
    const errors = collectErrors(page);
    await seed(page);
    await page.goto(`${origin}/map`);
    await prepareInteractiveApp(page);
    const screen = page.getByRole('region', { name: 'Rune Map', exact: true });
    await expect(screen).toHaveAttribute('data-map-status', 'ready', { timeout: 45000 });
    await page.getByRole('button', { name: '更多地圖選項', exact: true }).click();
    await page.screenshot({ path: join(out, '04-offline-panel-before-install-390.png') });
    await page.getByRole('button', { name: '安裝本機封包' }).click();
    await expect(page.getByRole('group', { name: '離線地圖' }).getByText('已安裝')).toBeVisible({ timeout: 90000 });
    await page.screenshot({ path: join(out, '05-offline-installed-390.png') });
    await page.getByRole('button', { name: '使用離線地圖' }).click();
    await expect(screen).toHaveAttribute('data-map-source', 'offline', { timeout: 60000 });
    await expect(screen).toHaveAttribute('data-map-status', 'ready', { timeout: 60000 });
    await page.keyboard.press('Escape');
    await page.waitForTimeout(1500);
    await page.screenshot({ path: join(out, '06-offline-active-390.png') });

    expect(errors.pageErrors).toEqual([]);
  } finally {
    await context.close();
    await new Promise<void>(close => server.close(() => close()));
  }
});

test('owner evidence: disconnected reload keeps the covered region visible (Chromium)', async ({ browser, browserName }, info) => {
  test.skip(browserName === 'webkit', 'WebKit refuses an offline page.reload(); the full offline restart path is Chromium-only, as the M1.2 production suite already records.');
  expect(existsSync(join(distRoot, 'offline-map', 'registry.json')), 'Run npx vite build first').toBe(true);
  let origin = 'http://127.0.0.1:8952';
  const server: Server = createServer(async (request, response) => {
    const pathname = decodeURIComponent(new URL(request.url ?? '/', origin).pathname);
    const candidates = extname(pathname) ? [join(distRoot, pathname)] : [join(distRoot, pathname), join(distRoot, `${pathname}.html`), join(distRoot, 'index.html')];
    for (const candidate of candidates) {
      const safe = candidate === distRoot || candidate.startsWith(distRoot + sep);
      if (safe && existsSync(candidate) && statSync(candidate).isFile()) {
        response.writeHead(200, { 'Content-Type': mimeTypes[extname(candidate)] ?? 'application/octet-stream', 'Cache-Control': 'no-store' });
        response.end(await readFile(candidate));
        return;
      }
    }
    response.writeHead(404).end('missing');
  });
  await new Promise<void>(ready => server.listen(0, '127.0.0.1', ready));
  const address = server.address();
  if (!address || typeof address === 'string') throw new Error('evidence server failed');
  origin = `http://127.0.0.1:${address.port}`;
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, reducedMotion: 'reduce' });
  try {
    const page = await context.newPage();
    await seed(page);
    await page.goto(`${origin}/map`);
    await prepareInteractiveApp(page);
    const screen = page.getByRole('region', { name: 'Rune Map', exact: true });
    await expect(screen).toHaveAttribute('data-map-status', 'ready', { timeout: 45000 });
    await page.getByRole('button', { name: '更多地圖選項', exact: true }).click();
    await page.getByRole('button', { name: '安裝本機封包' }).click();
    await expect(page.getByRole('group', { name: '離線地圖' }).getByText('已安裝')).toBeVisible({ timeout: 90000 });
    await page.getByRole('button', { name: '使用離線地圖' }).click();
    await expect(screen).toHaveAttribute('data-map-source', 'offline', { timeout: 60000 });
    await expect(screen).toHaveAttribute('data-map-status', 'ready', { timeout: 60000 });
    await page.keyboard.press('Escape');
    await context.setOffline(true);
    await page.reload();
    await prepareInteractiveApp(page);
    await expect(screen).toHaveAttribute('data-map-source', 'offline', { timeout: 45000 });
    await expect(screen).toHaveAttribute('data-map-status', 'ready', { timeout: 45000 });
    await page.waitForTimeout(1500);
    const metrics = await page.evaluate(() => ({
      status: document.querySelector('.rune-map-page')?.getAttribute('data-map-status'),
      source: document.querySelector('.rune-map-page')?.getAttribute('data-map-source'),
      attribution: document.querySelector('.maplibregl-ctrl-attrib')?.textContent?.trim() ?? null,
      overflow: document.documentElement.scrollWidth - innerWidth,
      cacheKeys: null,
    }));
    await page.screenshot({ path: join(out, '07-offline-disconnected-reload-390.png') });
    await info.attach('metrics-offline-disconnected', { body: Buffer.from(JSON.stringify(metrics, null, 2)), contentType: 'application/json' });
    expect(metrics.source).toBe('offline');
    expect(metrics.status).toBe('ready');
    expect(metrics.overflow).toBe(0);
  } finally {
    await context.close();
    await new Promise<void>(close => server.close(() => close()));
  }
});
