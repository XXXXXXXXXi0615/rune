import { expect, test } from '@playwright/test';
import { prepareInteractiveApp } from './helpers/unlock';
import { expectMapReady, openMapDraft, openMapMore, openPlaceDelete, placeRow, prepareMapPage } from './helpers/rune-map';

for (const width of [360, 390, 430, 1440]) {
  test(`saved places round trip at ${width}px with a deterministic map style`, async ({ page }, info) => {
    await page.setViewportSize({ width, height: 850 });
    await page.emulateMedia({ reducedMotion: 'reduce', colorScheme: width === 390 ? 'dark' : 'light' });
    await prepareMapPage(page);
    await page.route('https://tiles.openfreemap.org/**', route => route.fulfill({
      json: { version: 8, sources: {}, layers: [{ id: 'fixture', type: 'background', paint: { 'background-color': '#e6edf4' } }] },
    }));
    await page.goto('/');
    await prepareInteractiveApp(page);
    await page.getByTestId('route-status-island').click();
    const nav = page.getByRole('navigation', { name: 'Rune 快捷工具' });
    const labels = await nav.getByRole('button').allTextContents();
    expect(labels.indexOf('Rune Map')).toBe(labels.indexOf('Calendar') + 1);
    await nav.getByRole('button', { name: '打開Rune Map' }).click();
    await expect(page).toHaveURL(/\/map$/);
    await expect(page.getByTestId('mobile-dock-host')).toHaveCount(1);
    const slot = page.locator('[data-tab-id="slot-0"]');
    if ((await slot.getAttribute('class'))?.includes('is-empty')) await slot.click();
    else await slot.press('Shift+F10');
    await page.getByRole('option', { name: 'Rune Map', exact: true }).click();
    await page.getByRole('button', { name: '完成', exact: true }).click();
    await page.getByRole('link', { name: '返回首頁' }).click();
    await expect(page).toHaveURL(/\/$/);
    await slot.click();
    await expect(page).toHaveURL(/\/map$/);

    await expectMapReady(page);
    await openMapMore(page);
    await page.getByRole('button', { name: '放大' }).click();
    await page.keyboard.press('Escape');
    const canvas = page.locator('.maplibregl-canvas');
    const box = (await canvas.boundingBox())!;
    await page.mouse.move(box.x + 70, box.y + 200);
    await page.mouse.down();
    await page.mouse.move(box.x + 120, box.y + 210, { steps: 10 });
    await page.mouse.up();
    // MapLibre applies pointer camera updates on animation frames; allow the
    // actual WebKit drag/inertia to settle before reading the center via Pin.
    await page.waitForTimeout(350);
    await openMapDraft(page);
    await page.getByText('更多欄位', { exact: true }).click();
    await page.getByLabel('地點名稱').fill('公開測試入口');
    await page.getByLabel('認路備註').fill('藍色招牌');
    await page.getByRole('radio', { name: '重要入口', exact: true }).check();
    await page.getByRole('button', { name: '保存地點' }).click();
    await expect(page.getByRole('heading', { name: '公開測試入口' })).toBeVisible();
    await page.getByRole('button', { name: '編輯', exact: true }).click();
    await page.getByRole('radio', { name: '常去', exact: true }).check();
    await page.getByRole('button', { name: '保存地點' }).click();
    await page.getByRole('button', { name: '收合地點預覽' }).click();
    await canvas.click({ position: { x: 90, y: 185 }, delay: 620 });
    await expect(page.getByRole('heading', { name: '快速保存地點' })).toBeVisible();
    await page.getByRole('button', { name: '取消', exact: true }).click();
    await openMapDraft(page, 'circle');
    await page.getByText('更多欄位 · 半徑', { exact: true }).click();
    await page.getByLabel('地點名稱').fill('熟悉區域');
    await page.getByLabel('半徑（公尺）').clear();
    await page.getByText('更多欄位 · 半徑', { exact: true }).click();
    await page.getByRole('button', { name: '保存地點' }).click();
    await expect(page.getByLabel('半徑（公尺）')).toBeVisible();
    await page.getByLabel('半徑（公尺）').fill('250');
    await page.getByRole('button', { name: '保存地點' }).click();
    await expect(page.getByRole('heading', { name: '熟悉區域' })).toBeVisible();
    const read = () => page.evaluate(() => JSON.parse(localStorage.getItem('rune.personalPlaces.v1')!));
    const saved = await read();
    expect(saved.places[1]).toMatchObject({ kind: 'circle', radiusMeters: 250, geometry: { type: 'Point' } });
    expect(saved.places[0].geometry.coordinates).not.toEqual([0, 20]);
    await page.reload();
    await prepareInteractiveApp(page);
    await expectMapReady(page);
    await page.getByRole('searchbox', { name: '搜尋我的地點' }).fill('藍色');
    await placeRow(page, '公開測試入口').click();
    await expect(page.getByRole('heading', { name: '公開測試入口' })).toBeVisible();
    expect(await read()).toEqual(saved);
    await page.screenshot({ path: info.outputPath('map-fixture.png') });

    await page.unroute('https://tiles.openfreemap.org/**');
    await page.route('https://tiles.openfreemap.org/**', route => route.abort());
    await page.reload();
    await prepareInteractiveApp(page);
    await expect(page.getByText('底圖暫時不可用。仍可搜尋和查看已存地點。')).toBeVisible();
    await page.getByRole('searchbox', { name: '搜尋我的地點' }).fill('公開');
    await placeRow(page, '公開測試入口').click();
    await page.screenshot({ path: info.outputPath('map-unavailable.png') });
    await openPlaceDelete(page);
    await page.getByRole('button', { name: '確認刪除' }).click();
    expect((await read()).places).toEqual([saved.places[1]]);
  });
}

test('real provider style loads without interception', async ({ page }, info) => {
  await page.setViewportSize({ width: 390, height: 850 });
  await prepareMapPage(page);
  await page.goto('/map');
  await prepareInteractiveApp(page);
  await expectMapReady(page);
  await expect(page.locator('.rune-map-viewport')).toHaveCSS('opacity', '1');
  await page.screenshot({ path: info.outputPath('map-live.png') });
});
