import { expect, test, type Page } from '@playwright/test';
import { readFile, writeFile } from 'node:fs/promises';
import { prepareInteractiveApp } from './helpers/unlock';
import { bootMap, drawerToggle, expectMapReady, openMapDraft, openMapMore, placeRow } from './helpers/rune-map';

const key = 'rune.personalPlaces.v1';
const diagnostics = new WeakMap<Page, { console: { text: string; url: string }[]; pageErrors: string[]; failedRequests: { url: string; error: string | null }[] }>();

test.beforeEach(async ({ page }) => {
  const raw = { console: [] as { text: string; url: string }[], pageErrors: [] as string[], failedRequests: [] as { url: string; error: string | null }[] };
  diagnostics.set(page, raw);
  page.on('console', m => { if (m.type() === 'error') raw.console.push({ text: m.text(), url: m.location().url }); });
  page.on('pageerror', e => raw.pageErrors.push(e.stack ?? e.message));
  page.on('requestfailed', r => raw.failedRequests.push({ url: r.url(), error: r.failure()?.errorText ?? null }));
});

test.afterEach(async ({ page }, info) => {
  const raw = diagnostics.get(page)!;
  await writeFile(info.outputPath('raw-runtime.json'), JSON.stringify(raw, null, 2));
  expect(raw.pageErrors).toEqual([]);
  const unexpected = raw.console.filter(m => !/^https:\/\/fonts\.(googleapis|gstatic)\.com\//.test(m.url)
    && !/^Failed to preconnect to https:\/\/fonts\.(googleapis|gstatic)\.com\//.test(m.text));
  expect(unexpected).toEqual([]);
});

test('saved geographic circle remains usable after reload', async ({ page }, info) => {
  const errors: string[] = [];
  page.on('console', m => { if (m.type() === 'error') { errors.push(m.text()); console.log('RAW CONSOLE', m.text()); } });
  page.on('pageerror', e => { errors.push(e.stack ?? e.message); console.log('RAW PAGEERROR', e.stack ?? e.message); });
  page.on('requestfailed', r => { errors.push(`${r.url()} ${r.failure()?.errorText}`); console.log('RAW REQUESTFAILED', r.url(), r.failure()?.errorText); });
  await bootMap(page);
  await expectMapReady(page);
  await openMapDraft(page, 'circle');
  await page.getByLabel('地點名稱').fill('Synthetic acceptance area');
  await page.getByRole('button', { name: '保存地點', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Synthetic acceptance area' })).toBeVisible();
  await page.reload();
  await prepareInteractiveApp(page);
  await expectMapReady(page);
  await info.attach('raw-errors', { body: JSON.stringify(errors, null, 2), contentType: 'application/json' });
  await page.screenshot({ path: info.outputPath('diagnostic.png') });
  await expectMapReady(page);
});

for (const width of [360, 390, 430, 1440]) {
  test(`theme and geometry matrix ${width}`, async ({ page }, info) => {
    await page.setViewportSize({ width, height: width === 360 ? 640 : 900 });
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await bootMap(page);
    await expectMapReady(page);
    await openMapDraft(page);
    await page.getByText('更多欄位', { exact: true }).click();
    await page.getByLabel('地點名稱').fill('Synthetic visual acceptance');
    await page.getByLabel('認路備註').fill('Fixture background; synthetic data only');
    await page.getByRole('button', { name: '保存地點', exact: true }).click();
    await expect(page.getByRole('heading', { name: 'Synthetic visual acceptance' })).toBeVisible();
    for (const variant of ['light', 'dark', 'pearl']) {
      await page.evaluate(variant => {
        document.documentElement.setAttribute('data-theme', variant === 'dark' ? 'dark' : 'light');
        document.documentElement.setAttribute('data-wallpaper-image', String(variant === 'pearl'));
      }, variant);
      await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
      const geometry = await page.evaluate(() => {
        const rect = (s: string) => { const r = document.querySelector(s)!.getBoundingClientRect(); return { x: r.x, y: r.y, width: r.width, height: r.height, right: r.right, bottom: r.bottom }; };
        return { overflow: document.documentElement.scrollWidth - innerWidth, app: rect('#app'), panel: rect('.rune-map-surface'), dock: rect('.mobile-tab-bar'), map: rect('.rune-map-viewport'), hits: [...document.querySelectorAll('.rune-map-searchbar :is(button, a), .rune-map-chip, .rune-map-surface button')].filter(e => e.getClientRects().length).map(e => ({ width: e.getBoundingClientRect().width, height: e.getBoundingClientRect().height })), surface: getComputedStyle(document.querySelector('.rune-map-surface')!).backgroundColor };
      });
      await writeFile(info.outputPath(`${variant}-geometry.json`), JSON.stringify(geometry, null, 2));
      expect(geometry.overflow).toBe(0);
      expect(geometry.panel.x).toBeGreaterThanOrEqual(geometry.app.x);
      expect(geometry.panel.right).toBeLessThanOrEqual(geometry.app.right + 1);
      expect(geometry.panel.bottom).toBeLessThanOrEqual(geometry.dock.y);
      for (const hit of geometry.hits) { expect(hit.width).toBeGreaterThanOrEqual(43.99); expect(hit.height).toBeGreaterThanOrEqual(43.99); }
      const contrast = await page.locator('.rune-map-surface button').first().evaluate(e => {
        const css = getComputedStyle(e);
        const luminance = (value: string) => {
          const ctx = document.createElement('canvas').getContext('2d')!;
          ctx.fillStyle = value;
          ctx.fillRect(0, 0, 1, 1);
          const rgb = Array.from(ctx.getImageData(0, 0, 1, 1).data).slice(0, 3).map(c => {
            const x = c / 255;
            return x <= .04045 ? x / 12.92 : ((x + .055) / 1.055) ** 2.4;
          });
          return .2126 * rgb[0] + .7152 * rgb[1] + .0722 * rgb[2];
        };
        const fg = luminance(css.color), bg = luminance(css.backgroundColor);
        return { foreground: css.color, background: css.backgroundColor, ratio: (Math.max(fg, bg) + .05) / (Math.min(fg, bg) + .05) };
      });
      await writeFile(info.outputPath(`${variant}-control-contrast.json`), JSON.stringify(contrast, null, 2));
      expect(contrast.ratio).toBeGreaterThanOrEqual(4.5);
      await page.screenshot({ path: info.outputPath(`${width}-${variant}-fixture.png`) });
    }
    await page.getByRole('button', { name: '編輯', exact: true }).click();
    await page.getByLabel('地點名稱').press('Escape');
    await expect(page.getByRole('heading', { name: 'Synthetic visual acceptance' })).toBeFocused();
    await page.keyboard.press('Escape');
    await expect(page.locator('.rune-map-surface')).toHaveCount(0);
    await expect(drawerToggle(page)).toBeFocused();
  });
}

test('backup confirmation, export, cross-tab sync, quota retry and corrupt data preservation', async ({ page, context }, info) => {
  await bootMap(page);
  await expectMapReady(page);
  await openMapDraft(page);
  await page.getByLabel('地點名稱').fill('Synthetic original');
  await page.getByRole('button', { name: '保存地點', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Synthetic original' })).toBeVisible();
  const original = await page.evaluate(key => localStorage.getItem(key)!, key);
  await page.getByRole('button', { name: '收合地點預覽' }).click();
  await openMapMore(page);
  const download = page.waitForEvent('download');
  await page.getByRole('button', { name: '匯出 JSON 備份', exact: true }).click();
  const exported = await download;
  await exported.saveAs(info.outputPath('synthetic-backup.json'));
  expect(JSON.parse(await readFile(info.outputPath('synthetic-backup.json'), 'utf8'))).toEqual(JSON.parse(original));
  const data = JSON.parse(original);
  data.places[0].title = 'Must not replace existing same ID';
  data.places.push({ ...data.places[0], id: 'synthetic-imported', title: 'Synthetic imported' });
  await openMapMore(page);
  await page.getByLabel('讀取 JSON 備份').setInputFiles({ name: 'synthetic.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(data)) });
  expect(await page.evaluate(key => localStorage.getItem(key), key)).toBe(original);
  await page.getByRole('button', { name: '確認匯入', exact: true }).click();
  const imported = await page.evaluate(key => JSON.parse(localStorage.getItem(key)!), key);
  expect(imported.places.map((p: { title: string }) => p.title)).toEqual(['Synthetic original', 'Synthetic imported']);
  const other = await context.newPage();
  await other.goto('/map');
  await other.evaluate(key => { const data = JSON.parse(localStorage.getItem(key)!); data.places[0].title = 'Synthetic other-tab update'; data.places[0].updatedAt = '2026-11-20T12:00:00Z'; localStorage.setItem(key, JSON.stringify(data)); }, key);
  await expect(placeRow(page, 'Synthetic other-tab update')).toBeVisible();
  await other.close();
  await placeRow(page, 'Synthetic other-tab update').click();
  await page.getByRole('button', { name: '編輯', exact: true }).click();
  await page.getByLabel('地點名稱').fill('Synthetic quota retry');
  const beforeFailure = await page.evaluate(key => localStorage.getItem(key), key);
  await page.evaluate(key => {
    const real = Storage.prototype.setItem;
    (window as unknown as { restoreStorage: () => void }).restoreStorage = () => { Storage.prototype.setItem = real; };
    Storage.prototype.setItem = function (name, value) { if (name === key) throw new DOMException('Synthetic quota', 'QuotaExceededError'); return real.call(this, name, value); };
  }, key);
  await page.getByRole('button', { name: '保存地點', exact: true }).click();
  await expect(page.getByRole('alert')).toContainText('無法保存變更');
  await expect(page.getByLabel('地點名稱')).toHaveValue('Synthetic quota retry');
  expect(await page.evaluate(key => localStorage.getItem(key), key)).toBe(beforeFailure);
  await page.screenshot({ path: info.outputPath('quota-draft-retained.png') });
  await page.evaluate(() => (window as unknown as { restoreStorage: () => void }).restoreStorage());
  await page.getByRole('button', { name: '保存地點', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Synthetic quota retry' })).toBeVisible();
  const raw = '{"version":99,"places":[]}';
  await page.evaluate(({ key, raw }) => localStorage.setItem(key, raw), { key, raw });
  await page.reload();
  await prepareInteractiveApp(page);
  await expect(page.getByRole('alert')).toContainText('原始資料仍保留');
  expect(await page.evaluate(key => localStorage.getItem(key), key)).toBe(raw);
});

test('reduced transparency uses an opaque control surface', async ({ page, browserName }, info) => {
  test.skip(browserName !== 'chromium', 'Playwright WebKit cannot emulate prefers-reduced-transparency; physical Safari remains pending.');
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-transparency', value: 'reduce' }] });
  await bootMap(page);
  expect(await page.evaluate(() => matchMedia('(prefers-reduced-transparency: reduce)').matches)).toBe(true);
  const color = await page.locator('.rune-map-search').evaluate(e => getComputedStyle(e).backgroundColor);
  expect(color).not.toMatch(/rgba\(|\/\s*0\./);
  await page.screenshot({ path: info.outputPath('reduced-transparency-fixture.png') });
});

test('live provider renders real tiles and labels after Worker integration', async ({ page }, info) => {
  const responses: { url: string; status: number }[] = [];
  page.on('response', r => { if (r.url().includes('openfreemap.org')) responses.push({ url: r.url(), status: r.status() }); });
  try {
    await page.setViewportSize({ width: 430, height: 932 });
    await bootMap(page, true);
    await expectMapReady(page);
    expect(responses.some(r => /\.pbf|\/planet\//.test(r.url) && r.status === 200)).toBe(true);
    await expect(page.locator('.rune-map-viewport')).toHaveCSS('opacity', '1');
    await page.screenshot({ path: info.outputPath('live-provider.png') });
    const publicPlace = { version: 1, places: [{ id: 'synthetic-public-berlin', title: 'Public Berlin map sample', note: 'Synthetic acceptance point at a public location', category: 'favorite', kind: 'pin', geometry: { type: 'Point', coordinates: [13.388, 52.517] }, createdAt: '2026-11-20T00:00:00Z', updatedAt: '2026-11-20T00:00:00Z' }] };
    await openMapMore(page);
    await page.getByLabel('讀取 JSON 備份').setInputFiles({ name: 'public-location.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(publicPlace)) });
    await page.getByRole('button', { name: '確認匯入', exact: true }).click();
    await placeRow(page, 'Public Berlin map sample').click();
    await page.getByRole('button', { name: '收合地點預覽', exact: true }).click();
    // Liberty's current source caps vector tiles at z14 and overzooms at camera z15.
    await expect.poll(() => responses.filter(r => /\/planet\/[^/]+\/(14|15)\//.test(r.url) && r.status === 200).length, { timeout: 20000 }).toBeGreaterThan(0);
    await page.waitForTimeout(1500);
    await page.screenshot({ path: info.outputPath('live-public-streets.png') });
  } finally {
    await writeFile(info.outputPath('provider-responses.json'), JSON.stringify(responses, null, 2));
  }
});

test.describe('simulated touch input', () => {
  test.use({ hasTouch: true, isMobile: true, viewport: { width: 390, height: 844 } });
  test('touch controls save a synthetic place', async ({ page }, info) => {
    await bootMap(page);
    await expectMapReady(page);
    await page.getByRole('button', { name: '新增地點', exact: true }).tap();
    await page.getByRole('button', { name: '插旗保存' }).tap();
    await page.getByRole('button', { name: '使用這個位置' }).tap();
    await page.getByLabel('地點名稱').fill('Synthetic touch entry');
    await page.getByRole('button', { name: '保存地點', exact: true }).tap();
    await expect(page.getByRole('heading', { name: 'Synthetic touch entry' })).toBeVisible();
    expect((await page.evaluate(key => JSON.parse(localStorage.getItem(key)!), key)).places).toHaveLength(1);
    await page.screenshot({ path: info.outputPath('simulated-touch.png') });
  });
});
