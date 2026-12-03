import { expect, test, type Page } from '@playwright/test';
import { writeFile } from 'node:fs/promises';
import { drawerToggle, expectMapReady, mapScreen, mapStyle, openMapDraft, openPlaceDelete, placeRow, placesKey, prepareMapPage, provider } from './helpers/rune-map';
import { prepareInteractiveApp } from './helpers/unlock';
import type { Coordinate, PlaceBook } from '../src/features/personalPlaces/repository';

const point = (coordinates: Coordinate) => ({ type: 'Point' as const, coordinates });
const time = '2026-11-21T00:00:00Z';
const seed: PlaceBook = { version: 1, places: [
  { id: 'qa-station', title: '車站集合點', category: 'entrance', note: '從東側有屋頂的入口進去。',
    geometry: point([121.517, 25.047]), kind: 'pin', createdAt: time, updatedAt: time },
  { id: 'qa-coffee', title: '轉角咖啡店', category: 'favorite', note: '深綠色招牌，窗邊有一排座位。',
    geometry: point([121.5153, 25.0458]), kind: 'pin', createdAt: time, updatedAt: time },
  { id: 'qa-park', title: '午後散步區', category: 'frequent', note: '從公園北側進去。',
    geometry: point([121.5199, 25.0444]), kind: 'circle', radiusMeters: 130, createdAt: time, updatedAt: time },
] };

async function readBook(page: Page) {
  return page.evaluate(key => JSON.parse(localStorage.getItem(key)!) as PlaceBook, placesKey);
}

async function seedMap(page: Page) {
  await prepareMapPage(page);
  await page.addInitScript(({ key, book }) => {
    if (!localStorage.getItem(key)) localStorage.setItem(key, JSON.stringify(book));
    Object.defineProperty(navigator.geolocation, 'getCurrentPosition', {
      value: () => { throw new Error('M1.1 may not request geolocation'); },
    });
  }, { key: placesKey, book: seed });
}

const cases = [[360, 640], [390, 844], [430, 932], [1440, 960]] as const;
for (const [width, height] of cases) {
  test(`four screens, layout and gesture ownership at ${width} × ${height}`, async ({ page }, info) => {
    await page.setViewportSize({ width, height });
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await seedMap(page);
    await page.route(provider, route => route.fulfill({ json: {
      ...mapStyle,
      sources: { attribution: { type: 'geojson', data: { type: 'FeatureCollection', features: [] }, attribution: 'M1.1 fixture attribution' } },
      layers: [...mapStyle.layers, { id: 'fixture-attribution', type: 'circle', source: 'attribution' }],
    } }));
    await page.goto('/map');
    await prepareInteractiveApp(page);
    await expectMapReady(page);
    const map = mapScreen(page);
    const drawer = page.getByRole('region', { name: '我的地點清單' });
    const credit = page.locator('.maplibregl-ctrl-attrib');
    const handle = drawerToggle(page);
    const geometry = async () => page.evaluate(() => {
      const rect = (selector: string) => document.querySelector(selector)!.getBoundingClientRect().toJSON();
      const targets = '.rune-map-searchbar :is(button,a,input), .rune-map-chip, .rune-map-fabs > button, .rune-map-handle, .rune-map-surface button';
      return {
        overflow: document.documentElement.scrollWidth - innerWidth,
        shell: rect('.rune-map-page'), canvas: rect('.rune-map-viewport'), dock: rect('.mobile-tab-bar'),
        credit: rect('.maplibregl-ctrl-attrib'),
        hits: [...document.querySelectorAll(targets)].filter(element => element.getClientRects().length).map(element => element.getBoundingClientRect().toJSON()),
        panel: rect('.rune-map-drawer:not([hidden]), .rune-map-surface'),
      };
    });
    await expect(credit).toContainText('M1.1 fixture attribution');
    await expect(map).toHaveAttribute('data-snap', 'closed');
    await expect(page.getByLabel('地點名稱')).toBeHidden();
    await expect(page.getByRole('button', { name: /定位到我|保存目前位置/ })).toHaveCount(0);
    const browse = await geometry();
    expect(browse.canvas.width).toBe(browse.shell.width);
    expect(browse.overflow).toBe(0);
    for (const box of browse.hits) {
      expect(box.width).toBeGreaterThanOrEqual(43.99);
      expect(box.height).toBeGreaterThanOrEqual(43.99);
    }
    expect(browse.panel.bottom).toBeLessThan(browse.dock.top);
    expect(browse.panel.bottom).toBeLessThanOrEqual(browse.credit.top + 1);

    const grip = (await handle.boundingBox())!;
    await page.mouse.move(grip.x + 90, grip.y + 24);
    await page.mouse.down();
    await page.mouse.move(grip.x + 90, grip.y - 59, { steps: 9 });
    await page.mouse.up();
    await expect(drawer).toHaveAttribute('data-snap', 'half');
    await expect(placeRow(page, '車站集合點')).toBeVisible();
    const half = await geometry();
    await drawer.getByRole('button', { name: '查看全部' }).click();
    await expect(drawer).toHaveAttribute('data-snap', 'full');
    await expect(handle).toBeFocused();
    const full = await geometry();
    if (width === 1440) {
      // Owner decision 2026-11-25: desktop uses the same phone-sized map frame
      // and bottom sheet; the fixed right sidebar was retired.
      expect(full.canvas.width).toBeLessThanOrEqual(480);
      expect(full.panel.width).toBeGreaterThan(full.canvas.width * .9);
      expect(full.panel.bottom).toBeLessThanOrEqual(full.credit.top + 1);
    } else {
      expect(full.panel.width).toBeGreaterThan(full.canvas.width * .9);
      expect(full.panel.bottom).toBeLessThanOrEqual(full.credit.top + 1);
    }
    await expect(credit).toBeVisible();
    await drawer.getByRole('button', { name: '熟悉區域', exact: true }).click();
    await expect(drawer.locator('.rune-map-row')).toHaveCount(1);
    await placeRow(page, '午後散步區').click();
    const preview = page.getByRole('region', { name: '午後散步區', exact: true });
    await expect(preview).toContainText('半徑 130 公尺');
    await expect(preview).toContainText('從公園北側進去。');
    await expect(preview.getByRole('button', { name: '刪除', exact: true })).toBeHidden();
    const activeMarker = page.locator('.rune-map-marker[aria-label="午後散步區"]');
    await expect(activeMarker).toHaveAttribute('aria-pressed', 'true');
    const focused = await geometry();
    const marker = (await activeMarker.boundingBox())!;
    expect(marker.y).toBeLessThan(focused.panel.top);
    await preview.getByRole('button', { name: '收合地點預覽' }).click();
    await expect(drawer).toHaveAttribute('data-snap', 'full');
    await expect(drawer.getByRole('button', { name: '熟悉區域', exact: true })).toHaveAttribute('aria-pressed', 'true');
    await drawer.getByRole('searchbox', { name: '搜尋清單' }).fill('公園北側');
    await expect(placeRow(page, '午後散步區')).toBeVisible();
    await handle.press('Escape');

    await openMapDraft(page);
    await expect(page.getByRole('heading', { name: '快速保存地點' })).toBeVisible();
    await expect(page.getByLabel('認路備註')).toBeHidden();
    const coordinates = page.locator('.rune-map-coordinates');
    await expect(coordinates).toBeHidden();
    await page.getByText('更多欄位', { exact: true }).click();
    await expect(coordinates).toBeVisible();
    await expect(coordinates.locator('dd')).toHaveCount(2);
    await expect(coordinates.locator('dd').first()).toHaveText(/^-?\d+\.\d{6}$/);
    await page.getByText('更多欄位', { exact: true }).click();
    await expect(page.getByRole('radio', { name: '收藏' })).toBeChecked();
    await page.getByLabel('地點名稱').fill('尚未保存');
    if (width === 390) {
      const keyboardTop = 510;
      await page.evaluate(visibleHeight => {
        const viewport = window.visualViewport!;
        Object.defineProperty(viewport, 'height', { configurable: true, value: visibleHeight });
        viewport.dispatchEvent(new Event('resize'));
      }, keyboardTop);
      const action = (await page.getByRole('button', { name: '保存地點' }).boundingBox())!;
      const cancel = (await page.getByRole('button', { name: '取消', exact: true }).boundingBox())!;
      expect(action.y + action.height).toBeLessThanOrEqual(keyboardTop);
      expect(cancel.y + cancel.height).toBeLessThanOrEqual(keyboardTop);
      await page.evaluate(() => {
        const viewport = window.visualViewport!;
        Reflect.deleteProperty(viewport, 'height');
        viewport.dispatchEvent(new Event('resize'));
      });
    }
    const quick = await geometry();
    await page.getByRole('button', { name: '取消', exact: true }).click();
    expect(await readBook(page)).toEqual(seed);
    await expect(page.getByRole('button', { name: '新增地點', exact: true })).toBeFocused();
    await writeFile(info.outputPath('geometry.json'), JSON.stringify({ browse, half, full, focused, quick }, null, 2));
  });
}

test('loading, empty, save, toast, delete confirmation and recovery states', async ({ page }, info) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await prepareMapPage(page);
  let releaseStyle!: () => void;
  const heldStyle = new Promise<void>(resolve => { releaseStyle = resolve; });
  const slowProvider = async (route: import('@playwright/test').Route) => {
    await heldStyle;
    await route.fulfill({ json: mapStyle });
  };
  await page.route(provider, slowProvider);
  await page.goto('/map');
  await prepareInteractiveApp(page);
  await expect(page.getByText('正在載入地圖…')).toBeVisible();
  await page.screenshot({ path: info.outputPath('08-map-loading.png') });
  releaseStyle();
  await expectMapReady(page);
  await drawerToggle(page).click();
  await expect(page.getByText('還沒有收藏地點，先把家、常去的地方，或容易迷路的地方記下來。')).toBeVisible();
  await page.screenshot({ path: info.outputPath('09-empty.png') });
  await drawerToggle(page).click();
  await openMapDraft(page);
  await page.getByLabel('地點名稱').fill('測試認路點');
  await page.locator('.rune-map-form').evaluate(form => {
    form.addEventListener('submit', () => {
      const frame = window.requestAnimationFrame.bind(window);
      window.requestAnimationFrame = callback => {
        window.requestAnimationFrame = frame;
        (window as Window & { releaseMapSave?: () => void }).releaseMapSave = () => { frame(callback); };
        return 0;
      };
    }, { capture: true, once: true });
  });
  await page.getByRole('button', { name: '保存地點' }).click();
  await expect(page.getByRole('button', { name: '保存中…' })).toBeDisabled();
  await page.screenshot({ path: info.outputPath('10-saving.png') });
  await page.evaluate(() => (window as Window & { releaseMapSave?: () => void }).releaseMapSave?.());
  await expect(page.getByRole('heading', { name: '測試認路點' })).toBeVisible();
  await expect(page.getByText('地點已保存', { exact: true })).toBeVisible();
  await page.screenshot({ path: info.outputPath('11-save-success.png') });
  await expect(page.getByText('地點已保存', { exact: true })).toHaveCount(0);

  await page.getByRole('button', { name: '收合地點預覽' }).click();
  await page.evaluate(() => {
    const schedule = window.setTimeout.bind(window);
    window.setTimeout = (handler, delay, ...args) => {
      if (delay !== 180) return schedule(handler, delay, ...args);
      window.setTimeout = schedule;
      (window as Window & { releaseMapSearch?: () => void }).releaseMapSearch = () => { schedule(handler, 0, ...args); };
      return 0;
    };
  });
  await page.getByRole('searchbox', { name: '搜尋我的地點' }).fill('認路');
  await expect(page.getByText('搜尋中…', { exact: true })).toBeVisible();
  await page.screenshot({ path: info.outputPath('12-search-loading.png') });
  await page.evaluate(() => (window as Window & { releaseMapSearch?: () => void }).releaseMapSearch?.());
  await placeRow(page, '測試認路點').click();
  await openPlaceDelete(page);
  await expect(page.getByRole('group', { name: '刪除確認' })).toContainText('測試認路點');
  await page.screenshot({ path: info.outputPath('13-delete-confirm.png') });
  await page.getByRole('button', { name: '取消', exact: true }).click();
  expect((await readBook(page)).places).toHaveLength(1);

  await page.unroute(provider, slowProvider);
  const unavailable = (route: import('@playwright/test').Route) => route.abort();
  await page.route(provider, unavailable);
  await page.reload();
  await prepareInteractiveApp(page);
  await expect(mapScreen(page)).toHaveAttribute('data-map-status', 'unavailable');
  await expect(page.getByRole('button', { name: '新增地點', exact: true })).toBeDisabled();
  await page.screenshot({ path: info.outputPath('14-fallback.png') });
  await page.getByRole('searchbox', { name: '搜尋我的地點' }).fill('認路');
  await placeRow(page, '測試認路點').click();
  await expect(page.getByRole('heading', { name: '測試認路點' })).toBeVisible();
  await page.screenshot({ path: info.outputPath('15-fallback-preview.png') });
  await openPlaceDelete(page);
  await page.getByRole('button', { name: '確認刪除', exact: true }).click();
  expect((await readBook(page)).places).toHaveLength(0);

  await page.unroute(provider, unavailable);
  await page.route(provider, route => route.fulfill({ json: mapStyle }));
  await page.getByRole('button', { name: '重試' }).click();
  await expectMapReady(page);
});

test('one failed startup tile keeps an otherwise usable map available', async ({ page }) => {
  await prepareMapPage(page);
  let failedTile = false;
  const transparentPng = Buffer.from(
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=',
    'base64',
  );
  await page.route(provider, async route => {
    const url = route.request().url();
    if (url.endsWith('/styles/liberty')) {
      await route.fulfill({ json: {
        version: 8,
        sources: { startup: { type: 'raster', tiles: ['https://tiles.openfreemap.org/m11-startup/{z}/{x}/{y}.png'], tileSize: 256, maxzoom: 2 } },
        layers: [
          { id: 'background', type: 'background', paint: { 'background-color': '#e6e9ec' } },
          { id: 'startup', type: 'raster', source: 'startup' },
        ],
      } });
      return;
    }
    if (url.includes('/m11-startup/') && !failedTile) {
      failedTile = true;
      await route.abort('failed');
      return;
    }
    await route.fulfill({ status: 200, contentType: 'image/png', body: transparentPng });
  });
  await page.goto('/map');
  await prepareInteractiveApp(page);
  await expectMapReady(page);
  expect(failedTile).toBe(true);
  await expect(page.locator('.rune-map-viewport')).toHaveCSS('opacity', '1');
});



test.describe('Owner recordings on the real base map', () => {
  for (const [width, height] of [[390, 844], [1440, 960]]) {
    test(`record four screens and actions at ${width}px`, async ({ page }, info) => {
      await page.setViewportSize({ width, height });
      const errors: string[] = [];
      const tiles: number[] = [];
      page.on('pageerror', error => errors.push(error.message));
      page.on('response', response => {
        if (/tiles\.openfreemap\.org\/planet\/[^/]+\/(14|15)\//.test(response.url())) tiles.push(response.status());
      });
      await seedMap(page);
      await page.goto('/');
      await prepareInteractiveApp(page);
      if (width === 390) {
        await expect(page.getByTestId('home-widget-stack')).toBeVisible();
        await page.screenshot({ path: info.outputPath('00-home.png'), animations: 'disabled' });
      }
      await page.getByTestId('route-status-island').click();
      await page.getByRole('button', { name: '打開Rune Map' }).click();
      await expectMapReady(page);
      await page.evaluate(() => document.documentElement.setAttribute('data-theme', 'light'));
      await expect(page.locator('.rune-map-viewport')).toHaveCSS('opacity', '1');
      await expect(mapScreen(page)).toHaveAttribute('data-snap', 'closed');
      await expect(page.locator('.rune-map-marker')).toHaveCount(3);
      await expect(page.locator('.rune-map-marker[aria-label="車站集合點"]')).toBeInViewport();
      await expect(page.getByLabel('地點名稱')).toBeHidden();
      await page.screenshot({ path: info.outputPath('01-default-browse.png'), animations: 'disabled' });
      await page.getByRole('button', { name: '新增地點', exact: true }).click();
      await expect(page.getByRole('button', { name: '插旗保存' })).toBeVisible();
      await expect(page.getByRole('button', { name: '圈選區域' })).toBeVisible();
      await page.screenshot({ path: info.outputPath('02-add-flag-circle.png'), animations: 'disabled' });
      await page.keyboard.press('Escape');
      await expect(page.getByRole('button', { name: '圈選區域' })).toBeHidden();
      await page.getByRole('button', { name: '開啟我的地點' }).click();
      await placeRow(page, '車站集合點').click();
      await page.getByRole('button', { name: '查看地圖' }).click();
      await expect.poll(() => tiles.filter(code => code === 200).length, { timeout: 20000 }).toBeGreaterThan(0);
      await expect(page.locator('.rune-map-viewport')).toHaveCSS('opacity', '1');
      const credit = page.locator('.maplibregl-ctrl-attrib');
      await expect(credit).toContainText('OpenFreeMap');
      await expect(credit).toBeVisible();
      const take = async (name: string) => {
        if (!name.startsWith('04')) {
          const mapBounds = (await page.locator('.rune-map-viewport').boundingBox())!;
          const clip = { x: mapBounds.x + (mapBounds.width - 300) / 2, y: mapBounds.y + 122, width: 300, height: 180 };
          // A tile response can arrive before the camera's street layer is painted.
          await expect.poll(async () => (await page.screenshot({ clip })).length,
            { timeout: 18000 }).toBeGreaterThan(12000);
        }
        const creditRect = (await credit.boundingBox())!;
        const panel = page.locator('.rune-map-drawer:not([hidden]), .rune-map-surface');
        const panelRect = (await panel.boundingBox())!;
        expect(panelRect.y + panelRect.height <= creditRect.y + 2 || panelRect.x >= creditRect.x + creditRect.width - 2).toBe(true);
        await page.screenshot({ path: info.outputPath(name + '.png'), animations: 'disabled' });
      };
      await take('01-browse');
      const marker = page.locator('.rune-map-marker[aria-label="車站集合點"]');
      // Tile painting can complete before the camera finishes its last ease.
      await expect.poll(async () => {
        const start = (await marker.boundingBox())!;
        await page.waitForTimeout(90);
        const end = (await marker.boundingBox())!;
        return Math.hypot(end.x - start.x, end.y - start.y);
      }).toBeLessThan(.1);
      const markerBounds = (await marker.boundingBox())!;
      await page.mouse.move(markerBounds.x + markerBounds.width / 2, markerBounds.y + markerBounds.height / 2);
      await page.mouse.down();
      const pressedBounds = (await marker.boundingBox())!;
      await page.mouse.up();
      expect(pressedBounds.x).toBeCloseTo(markerBounds.x, 0);
      expect(pressedBounds.y).toBeCloseTo(markerBounds.y, 0);
      await expect(page.getByRole('heading', { name: '車站集合點' })).toBeVisible();
      await expect(page.locator('.rune-map-surface')).toHaveCSS('opacity', '1');
      await take('02-place-preview');
      await page.getByRole('button', { name: '編輯', exact: true }).click();
      await expect(page.getByRole('heading', { name: '編輯地點' })).toBeVisible();
      await page.screenshot({ path: info.outputPath('04-place-edit.png'), animations: 'disabled' });
      await page.getByRole('button', { name: '關閉快速保存' }).click();
      await expect(page.getByRole('heading', { name: '車站集合點' })).toBeVisible();
      await page.getByRole('button', { name: '查看地圖' }).click();
      await openMapDraft(page);
      await page.getByLabel('地點名稱').fill('地圖選點測試');
      await take('03-quick-save');
      if (width === 390) {
        await page.getByText('更多欄位', { exact: true }).click();
        await expect(page.locator('.rune-map-coordinates')).toBeVisible();
        await page.screenshot({ path: info.outputPath('03a-advanced.png'), animations: 'disabled' });
        await page.getByRole('button', { name: '取消', exact: true }).click();
        await expect(mapScreen(page)).toHaveAttribute('data-snap', 'closed');
        expect(await readBook(page)).toEqual(seed);
        await expect(page.getByLabel('地點名稱')).toBeHidden();
        await openMapDraft(page);
        await expect(page.getByLabel('地點名稱')).toHaveValue('');
        await page.getByLabel('地點名稱').fill('地圖選點測試');
      }
      await page.getByRole('button', { name: '保存地點' }).click();
      await expect(page.getByText('地點已保存', { exact: true })).toBeVisible();
      await openPlaceDelete(page);
      await page.getByRole('button', { name: '取消', exact: true }).click();
      await page.getByRole('button', { name: '收合地點預覽' }).click();
      const handle = (await drawerToggle(page).boundingBox())!;
      const x = handle.x + 70;
      const y = handle.y + 25;
      await page.mouse.move(x, y);
      await page.mouse.down();
      await page.mouse.move(x, y - 72, { steps: 10 });
      await page.mouse.up();
      await expect(mapScreen(page)).toHaveAttribute('data-snap', 'half');
      await page.getByRole('button', { name: '查看全部' }).click();
      await expect(mapScreen(page)).toHaveAttribute('data-snap', 'full');
      await expect(page.getByText('地點已保存', { exact: true })).toHaveCount(0);
      await expect(page.getByRole('searchbox', { name: '搜尋清單' })).toBeVisible();
      await expect(page.getByRole('region', { name: '我的地點清單' }).locator('.rune-map-row')).toHaveCount(4);
      await take('04-my-places');
      if (width === 390) {
        await page.getByRole('searchbox', { name: '搜尋清單' }).fill('深綠色');
        await expect(placeRow(page, '轉角咖啡店')).toBeVisible();
        await placeRow(page, '轉角咖啡店').click();
        await expect(page.getByRole('heading', { name: '轉角咖啡店' })).toBeVisible();
        await page.getByRole('button', { name: '查看地圖' }).click();
        await expect(mapScreen(page)).toHaveAttribute('data-snap', 'closed');
        await expect(page.locator('.rune-map-surface')).toHaveCount(0);
        await take('05-returned-browse');
        const bounds = await page.evaluate(() => {
          const rect = (selector: string) => document.querySelector(selector)!.getBoundingClientRect().toJSON();
          const info = document.querySelector('.maplibregl-ctrl-attrib-button')!;
          return {
            viewport: { width: innerWidth, height: innerHeight },
            theme: document.documentElement.dataset.theme,
            map: rect('.rune-map-viewport'), drawer: rect('.rune-map-drawer'), credit: rect('.maplibregl-ctrl-attrib'),
            dock: rect('.mobile-tab-bar'), add: rect('.rune-map-fabs .rune-map-primary'),
            infoCount: document.querySelectorAll('.maplibregl-ctrl-attrib-button').length,
            infoBackgroundRepeat: getComputedStyle(info).backgroundRepeat,
          };
        });
        expect(bounds.theme).toBe('light');
        expect(bounds.infoCount).toBe(1);
        expect(bounds.infoBackgroundRepeat).toBe('no-repeat');
        expect(bounds.add.bottom).toBeLessThan(bounds.drawer.top);
        expect(bounds.drawer.bottom).toBeLessThanOrEqual(bounds.credit.top + 1);
        expect(bounds.credit.bottom).toBeLessThan(bounds.dock.top);
        await expect(page.getByTestId('mobile-dock-host')).toHaveCount(1);
        await writeFile(info.outputPath('06-dock-credit.json'), JSON.stringify(bounds, null, 2));
        await page.screenshot({ path: info.outputPath('06-dock-credit.png'), animations: 'disabled',
          clip: { x: 0, y: Math.floor(bounds.add.top - 30), width, height: height - Math.floor(bounds.add.top - 30) } });
      }
      expect(errors).toEqual([]);
    });
  }
});

test('Chromium touch pan, pinch and drawer drag have separate targets', async ({ browser, browserName, baseURL }) => {
  test.skip(browserName !== 'chromium', 'Multi-touch dispatch uses Chromium CDP.');
  const context = await browser.newContext({ baseURL, viewport: { width: 390, height: 844 },
    isMobile: true, hasTouch: true, reducedMotion: 'reduce', serviceWorkers: 'block' });
  try {
    const page = await context.newPage();
    await seedMap(page);
    await page.route(provider, route => route.fulfill({ json: mapStyle }));
    await page.goto('/map');
    await prepareInteractiveApp(page);
    await expectMapReady(page);
    await page.getByRole('button', { name: '開啟我的地點' }).tap();
    await placeRow(page, '車站集合點').tap();
    await page.getByRole('button', { name: '查看地圖' }).tap();
    const marker = page.locator('.rune-map-marker[aria-label="車站集合點"]');
    const coffee = page.locator('.rune-map-marker[aria-label="轉角咖啡店"]');
    const horizontalDistance = async () => Math.abs((await marker.boundingBox())!.x - (await coffee.boundingBox())!.x);
    const cdp = await context.newCDPSession(page);
    const send = (type: 'touchStart' | 'touchMove' | 'touchEnd', touchPoints: { x: number; y: number; id: number }[]) =>
      cdp.send('Input.dispatchTouchEvent', { type, touchPoints });
    const beforePan = (await marker.boundingBox())!.x;
    await send('touchStart', [{ x: 85, y: 250, id: 0 }]);
    for (let x = 95; x <= 145; x += 10) await send('touchMove', [{ x, y: 250, id: 0 }]);
    await send('touchEnd', []);
    await expect.poll(async () => (await marker.boundingBox())!.x - beforePan).toBeGreaterThan(20);
    await expect(mapScreen(page)).toHaveAttribute('data-snap', 'closed');
    const gap = await horizontalDistance();
    await send('touchStart', [{ x: 110, y: 315, id: 0 }, { x: 230, y: 315, id: 1 }]);
    for (let delta = 10; delta <= 40; delta += 10) {
      await send('touchMove', [{ x: 110 - delta, y: 315, id: 0 }, { x: 230 + delta, y: 315, id: 1 }]);
    }
    await send('touchEnd', []);
    await expect.poll(horizontalDistance).toBeGreaterThan(gap * 1.2);
    const handle = (await drawerToggle(page).boundingBox())!;
    const x = Math.round(handle.x + 65);
    const y = Math.round(handle.y + 24);
    const placeBeforeDrawer = (await marker.boundingBox())!.x;
    await send('touchStart', [{ x, y, id: 0 }]);
    for (let delta = 10; delta <= 80; delta += 10) await send('touchMove', [{ x, y: y - delta, id: 0 }]);
    await send('touchEnd', []);
    await expect(mapScreen(page)).toHaveAttribute('data-snap', 'half');
    expect((await marker.boundingBox())!.x).toBeCloseTo(placeBeforeDrawer, 0);
    await expect(page.getByLabel('地點名稱')).toBeHidden();
  } finally {
    await context.close();
  }
});
