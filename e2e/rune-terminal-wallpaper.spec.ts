import { expect, test, type Page } from '@playwright/test';
import { createHash } from 'node:crypto';
import { mkdir, writeFile } from 'node:fs/promises';
import { prepareInteractiveApp, unlockWithDefaults } from './helpers/unlock';

async function openTerminal(page: Page) {
  await unlockWithDefaults(page);
  await page.addInitScript(() => {
    const key = 'lunartide-wallpaper-settings-v1';
    if (!localStorage.getItem(key)) localStorage.setItem(key, JSON.stringify({
      state: { applied: { backgroundKind: 'builtin', builtinId: 'moon-tide' } }, version: 0,
    }));
  });
  await page.goto('/tidewatch?view=agent');
  await prepareInteractiveApp(page);
  await expect(page.getByTestId('tidewatch-page-root')).toBeVisible();
}

async function picture(page: Page, mimeType: string, width = 300, height = 180) {
  const data = await page.evaluate(({ mimeType, width, height }) => {
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const context = canvas.getContext('2d')!;
    context.fillStyle = '#3d90c2';
    context.fillRect(0, 0, width, height);
    context.fillStyle = '#8eb5cd';
    context.fillRect(0, 0, width / 2, height / 2);
    return canvas.toDataURL(mimeType).split(',')[1];
  }, { mimeType, width, height });
  return Buffer.from(data, 'base64');
}

test('terminal wallpaper previews, crops, persists original bytes and restores without clearing records', async ({ page }, info) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await openTerminal(page);
  const terminal = page.getByTestId('tidewatch-page-root');
  await page.getByRole('textbox', { name: '終端命令或備註' }).fill('壁紙回歸測試');
  await page.getByRole('button', { name: '記一筆' }).click();
  await expect(terminal.locator('.terminal-log')).toContainText('壁紙回歸測試');
  const globalBefore = await page.evaluate(() => localStorage.getItem('lunartide-wallpaper-settings-v1'));
  const settings = page.getByRole('link', { name: '終端設定' });
  await expect(settings).toHaveText('｡･ω･｡');
  await settings.click();
  await expect(page.getByRole('heading', { name: '終端壁紙' })).toBeVisible();
  await expect(page.getByRole('checkbox')).toHaveCount(0);
  await expect(page.getByRole('slider', { name: '頭圖壓暗' })).toHaveCount(0);
  await expect(page.getByText('事件保留天數', { exact: true })).toHaveCount(0);
  const png = await picture(page, 'image/png');
  await mkdir(info.outputDir, { recursive: true });
  const imagePath = info.outputPath('terminal.png');
  await writeFile(imagePath, png);
  const [chooser] = await Promise.all([
    page.waitForEvent('filechooser'),
    page.getByRole('button', { name: '上傳終端壁紙' }).click(),
  ]);
  await chooser.setFiles(imagePath);
  const preview = page.getByRole('img', { name: '終端壁紙裁切預覽' });
  await expect(preview).toBeVisible();
  await page.getByRole('slider', { name: '水平位置' }).press('Home');
  await page.getByRole('slider', { name: '垂直位置' }).press('End');
  await page.getByRole('slider', { name: '縮放比例' }).press('End');
  await expect(preview).toHaveCSS('object-position', '0% 100%');
  await expect(preview).toHaveCSS('scale', '3');
  await page.getByRole('button', { name: '套用終端壁紙' }).click();
  await expect(page.getByText('已保存終端壁紙。')).toBeVisible();
  await page.goBack();
  const background = terminal.locator('.terminal-wallpaper-image');
  await expect(background).toHaveCSS('object-position', '0% 100%');
  await expect(background).toHaveCSS('scale', '3');
  await page.reload();
  await prepareInteractiveApp(page);
  await expect(background).toBeVisible();
  const original = await background.evaluate(async image => Array.from(new Uint8Array(await (await fetch((image as HTMLImageElement).src)).arrayBuffer())));
  expect(createHash('sha256').update(Buffer.from(original)).digest('hex')).toBe(createHash('sha256').update(png).digest('hex'));
  await expect(background).toHaveCSS('pointer-events', 'none');
  // This spec opens the agent view; return to today so the metric cards are mounted
  // (the shelf survives the reload through the URL).
  await terminal.getByRole('button', { name: '今天', exact: true }).click();
  const cardColor = await terminal.locator('.terminal-metric').first().evaluate(card => getComputedStyle(card).backgroundColor);
  expect(cardColor).toMatch(/rgba\(.*0\.(35|39)\)/);
  await page.screenshot({ path: info.outputPath('custom-wallpaper.png'), animations: 'disabled' });

  await page.getByRole('link', { name: '終端設定' }).click();
  await expect(page.getByRole('slider', { name: '縮放比例' })).toHaveValue('3');
  await page.getByRole('button', { name: '恢復原本壁紙' }).click();
  await expect(page.getByText('已恢復原本壁紙。')).toBeVisible();
  await page.goBack();
  await expect(background).toHaveCount(0);
  await expect(terminal.locator('.terminal-profile-cover img')).toHaveAttribute('src', /moon-tide/);
  await terminal.getByRole('button', { name: '時間線', exact: true }).click();
  await expect(terminal.locator('.terminal-log')).toContainText('壁紙回歸測試');
  expect(await page.evaluate(() => localStorage.getItem('lunartide-wallpaper-settings-v1'))).toBe(globalBefore);
});

test('terminal wallpaper rejects unsupported, invalid, oversized files and accepts JPG and WebP with a generic file type', async ({ page }) => {
  await openTerminal(page);
  await page.getByRole('link', { name: '終端設定' }).click();
  const input = page.getByLabel('上傳終端壁紙');
  const preview = page.getByRole('img', { name: '終端壁紙裁切預覽' });
  const error = page.getByRole('alert');
  await input.setInputFiles({ name: 'unsupported.gif', mimeType: 'image/gif', buffer: Buffer.from('GIF89a') });
  await expect(error).toContainText('請選擇 PNG');
  await input.setInputFiles({ name: 'broken.png', mimeType: 'image/png', buffer: Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]) });
  await expect(error).toContainText('可能已損毀');
  await input.setInputFiles({ name: 'oversized.png', mimeType: 'image/png', buffer: Buffer.alloc(20 * 1024 * 1024 + 1) });
  await expect(error).toContainText('20 MB');
  await input.setInputFiles({ name: 'wide.png', mimeType: 'image/png', buffer: await picture(page, 'image/png', 8193, 1) });
  await expect(error).toContainText('8192 像素');
  await expect(preview).toHaveCount(0);

  await input.setInputFiles({ name: 'terminal.jpg', mimeType: 'image/jpeg', buffer: await picture(page, 'image/jpeg') });
  await expect(preview).toBeVisible();
  await expect(error).toHaveCount(0);
  const response = await page.request.get('/assets/players/lunanis/spritesheet.webp');
  expect(response.ok()).toBe(true);
  const oldUrl = await preview.getAttribute('src');
  await input.setInputFiles({ name: 'terminal.webp', mimeType: 'application/octet-stream', buffer: await response.body() });
  await expect(preview).not.toHaveAttribute('src', oldUrl!);
  await expect(preview).toHaveJSProperty('complete', true);
  await expect(preview).not.toHaveJSProperty('naturalWidth', 0);
});

test('desktop keeps the centered Terminal frame and live two-column controls', async ({ page }, info) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await openTerminal(page);
  const terminal = page.getByTestId('tidewatch-page-root');
  const frame = (await page.locator('#app').boundingBox())!;
  expect(Math.abs(frame.x + frame.width / 2 - 720)).toBeLessThan(2);
  await expect(terminal.locator('.terminal-metrics')).toHaveCSS('grid-template-columns', /^\S+ \S+$/);
  await expect(terminal.getByRole('tab', { name: 'Rune' })).toHaveAttribute('aria-selected', 'true');
  await expect(terminal.locator('.terminal-profile-badges')).toContainText('未連線');
  await expect(terminal.locator('.terminal-command')).toBeVisible();
  await page.screenshot({ path: info.outputPath('desktop.png'), animations: 'disabled' });
});

test('old display preferences cannot hide Terminal sections', async ({ page }) => {
  await openTerminal(page);
  await page.evaluate(() => new Promise<void>((resolve, reject) => {
    const request = indexedDB.open('rune-terminal', 1);
    request.onerror = () => reject(request.error);
    request.onsuccess = () => {
      const db = request.result;
      const tx = db.transaction('preferences', 'readwrite');
      tx.objectStore('preferences').put({
        retentionDays: 180, dimBackground: false, coverScrim: 0,
        timeline: false, week: false, hourly: false, modules: false, writingTrend: false,
        agentStats: false, activityEstimate: false,
      }, 'terminal');
      tx.oncomplete = () => { db.close(); resolve(); };
      tx.onabort = () => { db.close(); reject(tx.error); };
    };
  }));
  await page.reload();
  await prepareInteractiveApp(page);
  const terminal = page.getByTestId('tidewatch-page-root');
  await expect(terminal.getByText('今天回覆', { exact: true })).toBeVisible();
  expect(await terminal.locator('.terminal-profile-cover').evaluate(element => getComputedStyle(element, '::after').opacity)).toBe('1');
  await terminal.getByRole('button', { name: '時間線', exact: true }).click();
  await expect(terminal.getByRole('heading', { name: '時間線', exact: true })).toBeVisible();
  await terminal.getByRole('tab', { name: '你', exact: true }).click();
  await terminal.getByRole('button', { name: '趨勢', exact: true }).click();
  for (const name of ['近 7 天', '時段分布', '功能使用', '文字輸入趨勢']) {
    await expect(terminal.getByRole('heading', { name, exact: true })).toBeVisible();
  }
  await terminal.getByRole('button', { name: '作息', exact: true }).click();
  await expect(terminal.getByRole('heading', { name: '作息估算', exact: true })).toBeVisible();
});

test.describe('touch navigation', () => {
  test.use({ hasTouch: true, viewport: { width: 390, height: 844 } });

  test('silver decoration leaves avatar and shelf touch targets operable', async ({ page }) => {
    await openTerminal(page);
    const terminal = page.getByTestId('tidewatch-page-root');
    await terminal.getByRole('tab', { name: '你', exact: true }).tap();
    await expect(terminal.getByRole('tab', { name: '你', exact: true })).toHaveAttribute('aria-selected', 'true');
    await terminal.getByRole('button', { name: '時間線', exact: true }).tap();
    await expect(terminal.getByRole('heading', { name: '時間線' })).toBeVisible();
    await terminal.getByRole('link', { name: '返回首頁' }).tap();
    await expect(page).toHaveURL(/\/$/);
    await expect(terminal).toHaveCount(0);
  });
});
