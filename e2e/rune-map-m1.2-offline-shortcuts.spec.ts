import { expect, test, type Page } from '@playwright/test';
import { webkit } from 'playwright';
import { createServer, type Server } from 'node:http';
import { readFile } from 'node:fs/promises';
import { existsSync, statSync } from 'node:fs';
import { extname, join, resolve, sep } from 'node:path';
import { decodePng } from './helpers/png';
import { collectErrors, expectClean, prepareInteractiveApp, unlockWithDefaults } from './helpers/unlock';
import type { Place, PlaceBook } from '../src/features/personalPlaces/repository';
import type { ShortcutBook } from '../src/features/personalPlaces/shortcuts';

const distRoot = resolve(process.env.RUNE_MAP_TEST_DIST ?? 'dist');
let origin = 'http://127.0.0.1:8950';
const placesKey = 'rune.personalPlaces.v1';
const shortcutsKey = 'rune.mapShortcuts.v1';
const cacheName = 'lunartide-map-offline-v1';
const regionId = 'zurich-demo-20261123';
const stamp = '2026-11-24T00:00:00.000Z';
const point = (longitude: number, latitude: number): Place['geometry'] => ({ type: 'Point', coordinates: [longitude, latitude] });
const seedPlaces: PlaceBook = {
  version: 1,
  places: [
    { id: 'm12-home', title: '示範住家', note: 'M1.2 合成測試位置', category: 'favorite', geometry: point(8.5417, 47.3769), createdAt: stamp, updatedAt: stamp, kind: 'pin' },
    { id: 'm12-work', title: '示範學校', note: 'M1.2 合成測試位置', category: 'entrance', geometry: point(8.5458, 47.3785), createdAt: stamp, updatedAt: stamp, kind: 'pin' },
    { id: 'm12-cafe', title: '示範咖啡街', note: 'M1.2 常去測試', category: 'frequent', geometry: point(8.536, 47.377), createdAt: stamp, updatedAt: stamp, kind: 'pin' },
    { id: 'm12-lake', title: '示範湖邊', note: 'M1.2 常去測試', category: 'frequent', geometry: point(8.547, 47.371), createdAt: stamp, updatedAt: stamp, kind: 'pin' },
  ],
};
const emptyShortcuts: ShortcutBook = { version: 1, homePlaceId: null, workOrSchoolPlaceId: null, frequentPlaceId: null };

const mimeTypes: Record<string, string> = {
  '.css': 'text/css',
  '.html': 'text/html',
  '.js': 'text/javascript',
  '.json': 'application/json',
  '.pbf': 'application/x-protobuf',
  '.png': 'image/png',
  '.pmtiles': 'application/octet-stream',
  '.svg': 'image/svg+xml',
  '.woff2': 'font/woff2',
};

async function serveStatic(request: Parameters<Parameters<typeof createServer>[0]>[0], response: Parameters<Parameters<typeof createServer>[0]>[1]) {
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
}

test.describe.configure({ mode: 'serial' });

let server: Server;
test.beforeAll(async () => {
  expect(existsSync(join(distRoot, 'offline-map', 'registry.json')), 'Run npm run build before the M1.2 offline acceptance suite.').toBe(true);
  server = createServer((request, response) => void serveStatic(request, response));
  await new Promise<void>(resolveListen => server.listen(0, '127.0.0.1', resolveListen));
  const address = server.address();
  if (!address || typeof address === 'string') throw new Error('M1.2 test server failed to allocate a local port');
  origin = `http://127.0.0.1:${address.port}`;
});
test.afterAll(async () => {
  await new Promise<void>(resolveClose => server.close(() => resolveClose()));
});

async function seed(page: Page) {
  await unlockWithDefaults(page);
  await page.addInitScript(({ key, book, shortcutKey, shortcuts }) => {
    if (!localStorage.getItem(key)) localStorage.setItem(key, JSON.stringify(book));
    if (!localStorage.getItem(shortcutKey)) localStorage.setItem(shortcutKey, JSON.stringify(shortcuts));
    if (!localStorage.getItem('rune.mapOffline.v1')) localStorage.setItem('rune.mapOffline.v1', JSON.stringify({version:1,enabled:false,regionId:null}));
    Object.defineProperty(navigator.geolocation, 'getCurrentPosition', { value: () => { throw new Error('M1.2 may not request geolocation'); } });
  }, { key: placesKey, book: seedPlaces, shortcutKey: shortcutsKey, shortcuts: emptyShortcuts });
}

async function openMap(context: import('@playwright/test').BrowserContext, onRoutes?: (page: Page) => Promise<void>) {
  const page = await context.newPage();
  const errors = collectErrors(page);
  await seed(page);
  await page.route('https://tiles.openfreemap.org/**', route => route.abort());
  if (onRoutes) await onRoutes(page);
  await page.goto(`${origin}/map`);
  await prepareInteractiveApp(page);
  return { page, errors };
}

async function mapPixels(page: Page, file: string) {
  const buffer = await page.screenshot({ path: file, clip: { x: 0, y: 92, width: 360, height: 330 } });
  const image = decodePng(buffer);
  const colors = new Set<string>();
  for (let offset = 0; offset < image.data.length; offset += image.channels * 19) {
    colors.add(`${image.data[offset]},${image.data[offset + 1]},${image.data[offset + 2]}`);
  }
  return { colors: colors.size, bytes: buffer.length };
}

async function offlineCacheKeys(page: Page) {
  return page.evaluate(async name => {
    const cache = await caches.open(name);
    return (await cache.keys()).map(request => new URL(request.url).pathname);
  }, cacheName);
}

async function clearOfflineCache(page: Page) {
  await page.evaluate(async name => {
    const cache = await caches.open(name);
    await Promise.all((await cache.keys()).map(request => cache.delete(request)));
  }, cacheName);
}

async function openOfflinePanel(page: Page) {
  await page.getByRole('button', { name: '更多地圖選項', exact: true }).click();
  await expect(page.getByRole('group', { name: '離線地圖' })).toBeVisible();
}

async function installAndEnableOffline(page: Page) {
  await openOfflinePanel(page);
  await page.getByRole('button', { name: '安裝本機封包' }).click();
  const offline = page.getByRole('group', { name: '離線地圖' });
  await expect(offline.getByText('已安裝')).toBeVisible({ timeout: 60000 });
  await expect(offline.getByRole('button', { name: '使用離線地圖' })).toBeEnabled();
  await page.getByRole('button', { name: '使用離線地圖' }).click();
  await expect(page.getByRole('region', { name: 'Rune Map', exact: true })).toHaveAttribute('data-map-source', 'offline', { timeout: 45000 });
  await expect(page.getByRole('region', { name: 'Rune Map', exact: true })).toHaveAttribute('data-map-status', 'ready', { timeout: 45000 });
  await page.keyboard.press('Escape');
}

test('default online mode preserves the M1.1 unavailable fallback', async ({ browser, browserName }, info) => {
  const isolatedBrowser = browserName === 'webkit'
    ? await webkit.launch({ proxy: { server: 'http://127.0.0.1:1', bypass: '<loopback>, 127.0.0.1' } })
    : null;
  const context = await (isolatedBrowser ?? browser).newContext({ viewport: { width: 390, height: 844 }, reducedMotion: 'reduce' });
  try {
    const { page, errors } = await openMap(context);
    await expect(page.getByRole('region', { name: 'Rune Map', exact: true })).toHaveAttribute('data-map-status', 'unavailable', { timeout: 20000 });
    await expect(page.getByRole('region', { name: 'Rune Map', exact: true })).toHaveAttribute('data-map-source', 'online', { timeout: 20000 });
    await page.getByRole('button', { name: '開啟我的地點' }).click();
    await expect(page.getByRole('button', { name: '示範住家' }).first()).toBeVisible();
    await page.screenshot({ path: info.outputPath('default-online-fallback.png') });
    expectClean(errors.pageErrors, errors.consoleErrors);
  } finally {
    await context.close();
    await isolatedBrowser?.close();
  }
});

test('M1.2 offline install, real kill-server restart and private places survive', async ({ browser, browserName }, info) => {
  test.skip(browserName === 'webkit', 'WebKit Playwright persistent contexts are verified separately; production restart coverage stays Chromium + page-level WebKit.');
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, reducedMotion: 'reduce' });
  const external: string[] = [];
  try {
    const { page, errors } = await openMap(context);
    page.on('request', request => {
      if (!request.url().startsWith(origin) && !request.url().startsWith('data:') && !request.url().startsWith('blob:')
        && !request.url().includes('fonts.g')) external.push(request.url());
    });
    await installAndEnableOffline(page);
    external.length = 0;
    await expect(page.locator('.maplibregl-ctrl-attrib')).toContainText('OpenStreetMap');
    const beforeOffline = await mapPixels(page, info.outputPath('offline-installed.png'));
    expect(beforeOffline.colors).toBeGreaterThan(12);
    expect(await offlineCacheKeys(page)).toEqual(expect.arrayContaining([
      `/offline-map/${regionId}/style.json`,
      `/offline-map/${regionId}/region.pmtiles`,
    ]));
    await page.getByRole('button', { name: '開啟我的地點' }).click();
    await page.getByRole('region', { name: '我的地點清單' }).getByRole('button', { name: /示範咖啡街/ }).click();
    await page.getByRole('button', { name: '查看地圖' }).click();
    const placesBefore = await page.evaluate(key => JSON.parse(localStorage.getItem(key)!), placesKey);

    await context.setOffline(true);
    await page.reload();
    await prepareInteractiveApp(page);
    await expect(page.getByRole('region', { name: 'Rune Map', exact: true })).toHaveAttribute('data-map-source', 'offline', { timeout: 30000 });
    await expect(page.getByRole('region', { name: 'Rune Map', exact: true })).toHaveAttribute('data-map-status', 'ready', { timeout: 30000 });
    const offline = await mapPixels(page, info.outputPath('offline-reload.png'));
    expect(offline.colors).toBeGreaterThan(12);

    await new Promise<void>(resolveClose => server.close(() => resolveClose()));
    await page.reload();
    await prepareInteractiveApp(page);
    await expect(page.getByRole('region', { name: 'Rune Map', exact: true })).toHaveAttribute('data-map-status', 'ready', { timeout: 30000 });
    const restart = await mapPixels(page, info.outputPath('server-killed-restart.png'));
    expect(restart.colors).toBeGreaterThan(12);
    expect(await page.evaluate(key => JSON.parse(localStorage.getItem(key)!), placesKey)).toEqual(placesBefore);
    expect(external).toEqual([]);
    expectClean(errors.pageErrors, errors.consoleErrors);
    server = createServer((request, response) => void serveStatic(request, response));
    await new Promise<void>(resolveListen => server.listen(0, '127.0.0.1', resolveListen));
  const address = server.address();
  if (!address || typeof address === 'string') throw new Error('M1.2 test server failed to allocate a local port');
  origin = `http://127.0.0.1:${address.port}`;
  } finally {
    await context.close();
  }
});

test('M1.2 corrupt asset is fail-closed and places remain intact', async ({ browser }, info) => {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, reducedMotion: 'reduce', serviceWorkers: 'block' });
  try {
    const archivePath = `/offline-map/${regionId}/region.pmtiles`;
    const corruptArchive = async (route: import('@playwright/test').Route) => {
      const original = await readFile(join(distRoot, archivePath));
      const corrupted = Buffer.from(original);
      corrupted.fill(0, 0, 4096);
      await route.fulfill({ status: 200, body: corrupted, contentType: 'application/octet-stream' });
    };
    await context.route(`${origin}${archivePath}`, corruptArchive);
    const { page, errors } = await openMap(context, page => page.route(`${origin}${archivePath}`, corruptArchive));
    await clearOfflineCache(page);
    await openOfflinePanel(page);
    await page.getByRole('button', { name: '安裝本機封包' }).click();
    await expect(page.getByRole('group', { name: '離線地圖' }).getByText('安裝或校驗失敗')).toBeVisible({ timeout: 30000 });
    await page.screenshot({ path: info.outputPath('corrupt-offline-asset.png') });
    await expect(page.getByRole('button', { name: '使用離線地圖' })).toBeDisabled();
    const blockArchive = (route: import('@playwright/test').Route) => route.abort();
    await context.route(`${origin}${archivePath}`, blockArchive);
    await page.route(`${origin}${archivePath}`, blockArchive);
    expect(await page.evaluate(key => JSON.parse(localStorage.getItem(key)!).places.length, placesKey)).toBe(seedPlaces.places.length);
    expectClean(errors.pageErrors, errors.consoleErrors);
  } finally {
    await context.close();
  }
});

test('three shortcuts assign, replace, unassign, degrade and reload offline', async ({ browser }, info) => {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, reducedMotion: 'reduce' });
  try {
    const { page, errors } = await openMap(context);
    const home = page.locator('.rune-map-shortcut[data-shortcut-role="homePlaceId"]');
    const work = page.locator('.rune-map-shortcut[data-shortcut-role="workOrSchoolPlaceId"]');
    const frequent = page.locator('.rune-map-shortcut[data-shortcut-role="frequentPlaceId"]');
    await page.getByRole('button', { name: '住家快捷設定' }).click();
    const picker = page.getByRole('dialog', { name: '選擇住家地點' });
    await expect(picker).toBeVisible();
    await picker.getByRole('button', { name: /示範住家/ }).click();
    await expect(home).toHaveAttribute('aria-pressed', 'true');
    await page.getByRole('button', { name: '工作／學校快捷設定' }).click();
    const workPicker = page.getByRole('dialog', { name: '選擇工作／學校地點' });
    await expect(workPicker).toBeVisible();
    await workPicker.getByRole('button', { name: /示範學校/ }).click();
    await expect(work).toHaveAttribute('aria-pressed', 'true');
    await frequent.click();
    const frequentPicker = page.getByRole('dialog', { name: '選擇常去地點' });
    await expect(frequentPicker).toBeVisible();
    await frequentPicker.getByRole('button', { name: /示範咖啡街/ }).click();
    await expect(frequent).toHaveAttribute('aria-pressed', 'true');
    const raw = await page.evaluate(key => JSON.parse(localStorage.getItem(key)!), shortcutsKey);
    expect(raw).toEqual({ version: 1, homePlaceId: 'm12-home', workOrSchoolPlaceId: 'm12-work', frequentPlaceId: 'm12-cafe' });
    expect(JSON.stringify(raw)).not.toMatch(/coordinates|latitude|longitude|lat|lon/i);
    await page.screenshot({ path: info.outputPath('three-shortcuts-assigned.png') });

    await page.getByRole('button', { name: '工作／學校快捷設定' }).click();
    await page.getByRole('dialog', { name: '選擇工作／學校地點' }).getByRole('button', { name: /示範湖邊/ }).click();
    await expect(page.getByRole('dialog', { name: '選擇工作／學校地點' })).toBeHidden();
    await frequent.click();
    await page.getByRole('dialog', { name: '選擇常去地點' }).getByRole('button', { name: '解除指定' }).click();
    await expect(frequent).toHaveAttribute('aria-pressed', 'false');

    await page.getByRole('button', { name: '開啟我的地點' }).click();
    await page.getByRole('region', { name: '我的地點清單' }).getByRole('button', { name: /示範住家/ }).click();
    await page.getByTestId('place-shortcut-actions').getByRole('button', { name: '設為住家' }).click();
    await page.getByRole('button', { name: '更多地點操作' }).click();
    await page.getByRole('button', { name: '刪除', exact: true }).click();
    await page.getByRole('button', { name: '確認刪除' }).click();
    await expect(page.getByText('清除 1 個失效快捷')).toBeVisible();
    await home.click();
    await expect(home).toHaveAttribute('aria-pressed', 'false');
    await page.getByRole('button', { name: '清除 1 個失效快捷' }).click();
    expect(await page.evaluate(key => JSON.parse(localStorage.getItem(key)!).homePlaceId, shortcutsKey)).toBeNull();
    await frequent.click();
    await page.getByRole('dialog', { name: '選擇常去地點' }).getByRole('button', { name: /示範咖啡街/ }).click();
    expect(await page.evaluate(key => JSON.parse(localStorage.getItem(key)!).frequentPlaceId, shortcutsKey)).toBe('m12-cafe');

    await page.reload();
    await prepareInteractiveApp(page);
    await expect(frequent).toHaveAttribute('aria-pressed', 'true');
    expectClean(errors.pageErrors, errors.consoleErrors);
  } finally {
    await context.close();
  }
});

test('shortcut backup, viewport and theme matrix keep controls reachable', async ({ browser }, info) => {
  for (const [width, height] of [[320, 640], [360, 640], [390, 844], [430, 932]] as const) {
    for (const theme of ['light', 'dark'] as const) {
      const context = await browser.newContext({ viewport: { width, height }, reducedMotion: 'reduce' });
      try {
        const { page, errors } = await openMap(context);
        await page.evaluate(name => document.documentElement.setAttribute('data-theme', name), theme);
        await page.locator('.rune-map-shortcut[data-shortcut-role="homePlaceId"]').click();
        await page.getByRole('dialog', { name: '選擇住家地點' }).getByRole('button', { name: /示範住家/ }).click();
        await openOfflinePanel(page);
        const downloadPromise = page.waitForEvent('download');
        await page.getByRole('button', { name: '匯出快捷設定' }).click();
        const download = await downloadPromise;
        expect(download.suggestedFilename()).toBe('rune-map-shortcuts-v1.json');
        const downloadPath = await download.path();
        const exported = downloadPath ? await readFile(downloadPath, 'utf8') : '';
        expect(exported).toContain('m12-home');
        await page.locator('input[aria-label="讀取快捷設定"]').setInputFiles({
          name: 'shortcuts.json', mimeType: 'application/json',
          buffer: Buffer.from(JSON.stringify({ version: 1, homePlaceId: null, workOrSchoolPlaceId: 'm12-work', frequentPlaceId: 'm12-cafe' })),
        });
        await expect(page.getByTestId('pending-map-shortcuts')).toBeVisible();
        await page.getByRole('button', { name: '確認匯入快捷' }).click();
        await expect(page.locator('.rune-map-shortcut[data-shortcut-role="homePlaceId"]')).toHaveAttribute('aria-pressed', 'false');
        await expect(page.locator('.rune-map-shortcut[data-shortcut-role="workOrSchoolPlaceId"]')).toHaveAttribute('aria-pressed', 'true');
        const geometry = await page.evaluate(() => {
          const rect = (selector: string) => document.querySelector(selector)?.getBoundingClientRect().toJSON();
          const hits = [...document.querySelectorAll('.rune-map-shortcuts button, .rune-map-fabs > button, .rune-map-handle')]
            .filter(element => element.getClientRects().length).map(element => element.getBoundingClientRect().toJSON());
          return { overflow: document.documentElement.scrollWidth - innerWidth, hits, credit: rect('.maplibregl-ctrl-attrib') };
        });
        expect(geometry.overflow).toBe(0);
        for (const box of geometry.hits) {
          expect(box.height).toBeGreaterThanOrEqual(43.99);
        }
        await page.screenshot({ path: info.outputPath(`shortcuts-${width}-${theme}.png`) });
        expectClean(errors.pageErrors, errors.consoleErrors);
      } finally {
        await context.close();
      }
    }
  }
});
