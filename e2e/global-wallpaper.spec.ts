import { expect, test, type Page } from '@playwright/test';
import path from 'node:path';

async function seed(page: Page) {
  await page.addInitScript(() => {
    sessionStorage.setItem('lunartide_session', 'true');
    sessionStorage.setItem('lunartide_auth_unlocked', 'true');
    localStorage.setItem('lunartide_update_seen_version_v1', '2026.06.15');
    localStorage.setItem('lunartide_data', JSON.stringify({ state: { auth: { authEnabled: false }, theme: 'light', profile: { displayName: 'Wallpaper QA' }, memoryEntries: [], activityLogs: [], subscriptions: [], agentTools: [], chatContacts: [], providers: [], conversations: [], messages: [], aiPrompting: { worldBookEntries: [] } }, version: 0 }));
  });
}

test('single wallpaper layer covers routes and keeps draft transactional', async ({ page }) => {
  test.setTimeout(90_000);
  const consoleErrors: string[] = []; const pageErrors: string[] = [];
  page.on('console', (message) => { if (message.type() === 'error') consoleErrors.push(message.text()); });
  page.on('pageerror', (error) => pageErrors.push(error.message));
  await seed(page);
  await page.goto('/settings/appearance/wallpaper');
  const wallpaper = page.getByTestId('global-wallpaper');
  await expect(wallpaper).toHaveCount(1);
  await page.getByRole('tab', { name: '背景' }).click();
  await page.locator('input[type=file]').setInputFiles(path.resolve('public/icons/icon-512.png'));
  await expect(page.getByTestId('global-wallpaper-layer')).toHaveCount(1);
  await expect(page.locator('html')).toHaveAttribute('data-wallpaper-image', 'true');
  const preview = page.locator('.skin-preview__device');
  await preview.scrollIntoViewIfNeeded();
  const previewBox = await preview.boundingBox();
  expect(previewBox).not.toBeNull();
  await preview.dispatchEvent('pointerdown', { pointerId: 7, clientX: previewBox!.x + previewBox!.width / 2, clientY: previewBox!.y + previewBox!.height / 2 });
  await preview.dispatchEvent('pointermove', { pointerId: 7, clientX: previewBox!.x + previewBox!.width * .7, clientY: previewBox!.y + previewBox!.height * .65 });
  await preview.dispatchEvent('pointerup', { pointerId: 7, clientX: previewBox!.x + previewBox!.width * .7, clientY: previewBox!.y + previewBox!.height * .65 });
  await expect(page.getByRole('slider', { name: '位置 X' })).not.toHaveValue('50');
  await preview.dblclick();
  await expect(page.getByRole('slider', { name: '位置 X' })).toHaveValue('50');
  await expect(page.getByRole('slider', { name: '位置 Y' })).toHaveValue('50');

  const appliedBefore = await page.evaluate(() => JSON.parse(localStorage.getItem('lunartide-wallpaper-settings-v1') || 'null'));
  await page.getByRole('slider', { name: '圖片亮度' }).fill('1.2');
  await expect(page.getByTestId('global-wallpaper')).toHaveCSS('--wallpaper-brightness', '1.2');
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem('lunartide-wallpaper-settings-v1') || 'null'))).toEqual(appliedBefore);
  await page.getByRole('button', { name: '取消', exact: true }).click();
  await expect(page.getByTestId('global-wallpaper-layer')).toHaveCount(0);

  await page.locator('input[type=file]').setInputFiles(path.resolve('public/icons/icon-512.png'));
  await page.getByRole('button', { name: '高可讀', exact: true }).click();
  await page.getByRole('button', { name: '套用', exact: true }).click();
  await page.reload();
  await expect(page.getByTestId('global-wallpaper-layer')).toHaveCount(1);
  await expect(page.locator('html')).toHaveAttribute('data-wallpaper-readability', 'high');

  for (const route of ['/', '/settings', '/journal', '/calendar', '/chat']) {
    await page.goto(route, { waitUntil: 'domcontentloaded' });
    await expect(page.getByTestId('global-wallpaper')).toHaveCount(1);
    await expect(page.locator('.app-main')).toHaveCSS('background-color', 'rgba(0, 0, 0, 0)');
    const metrics = await wallpaper.evaluate((element) => { const rect = element.getBoundingClientRect(); const style = getComputedStyle(element); return { rect: [rect.left, rect.top, rect.width, rect.height], viewport: [innerWidth, innerHeight], visualOffset: [visualViewport?.offsetLeft ?? 0, visualViewport?.offsetTop ?? 0], position: style.position, pointer: style.pointerEvents }; });
    expect(metrics.rect[0], route).toBeLessThanOrEqual(metrics.visualOffset[0]);
    expect(metrics.rect[1], route).toBeLessThanOrEqual(metrics.visualOffset[1]);
    expect(metrics.rect[0] + metrics.rect[2], route).toBeGreaterThanOrEqual(metrics.visualOffset[0] + metrics.viewport[0]);
    expect(metrics.rect[1] + metrics.rect[3], route).toBeGreaterThanOrEqual(metrics.visualOffset[1] + metrics.viewport[1]);
    expect(metrics.position).toBe('fixed'); expect(metrics.pointer).toBe('none');
  }

  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/settings/appearance/wallpaper');
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
  const layerBounds = await page.getByTestId('global-wallpaper-layer').evaluate((element) => { const rect = element.getBoundingClientRect(); return { left: rect.left, top: rect.top, right: rect.right, bottom: rect.bottom, width: innerWidth, height: innerHeight }; });
  expect(layerBounds.left).toBeLessThan(0); expect(layerBounds.top).toBeLessThan(0); expect(layerBounds.right).toBeGreaterThan(layerBounds.width); expect(layerBounds.bottom).toBeGreaterThan(layerBounds.height);
  expect(consoleErrors).toEqual([]); expect(pageErrors).toEqual([]);
});
