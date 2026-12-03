import { expect, test, type Page } from '@playwright/test';
import { mkdir } from 'node:fs/promises';
import { resolve } from 'node:path';
import { collectErrors, expectClean, prepareInteractiveApp, unlockWithDefaults } from './helpers/unlock';

const OUT = resolve('artifacts/tidebound-status-island');
const intersects = (a: { x:number;y:number;width:number;height:number }, b: { x:number;y:number;width:number;height:number }) =>
  a.x < b.x + b.width && a.x + a.width > b.x && a.y < b.y + b.height && a.y + a.height > b.y;

async function open(page: Page, path = '/', width = 390, height = 844) {
  await page.setViewportSize({ width, height });
  await unlockWithDefaults(page);
  await page.goto(path);
  await prepareInteractiveApp(page);
  await page.evaluate(() => {
    localStorage.removeItem('focus-session');
    localStorage.removeItem('focus_settlement');
    localStorage.removeItem('focus_settlement_marker');
  });
  await page.reload();
  await prepareInteractiveApp(page);
}

async function startCanonicalSession(page: Page) {
  await page.evaluate(() => window.dispatchEvent(new CustomEvent('tidebound:open-quick', { detail: { task: 'Status Island 驗收' } })));
  const panel = page.getByTestId('tidebound-quick-panel');
  await expect(panel).toBeVisible();
  await panel.getByRole('button', { name: '開始這一輪' }).click();
  await panel.getByRole('button', { name: '關閉 TIDEBOUND 快捷面板' }).click();
}

test.beforeAll(async () => mkdir(OUT, { recursive: true }));

test('idle routes have one Rune identity anchor and no retired floating focus geometry', async ({ page }) => {
  const errors = collectErrors(page);
  await open(page);
  for (const path of ['/', '/chat', '/calendar']) {
    await page.goto(path);
    await prepareInteractiveApp(page);
    // Phase D.1: idle identity is the avatar-only anchor (accessible name Rune).
    await expect(page.getByTestId('route-status-island')).toHaveAttribute('aria-label', '開啟 Rune 功能選單');
    await expect(page.locator('.route-status-group')).toHaveAttribute('data-mode', 'idle');
    await expect(page.getByTestId('tidebound-orb')).toHaveCount(0);
    await expect(page.locator('.mfl-button')).toHaveCount(0);
    const retiredRects = await page.locator('[data-testid="tidebound-host"]').evaluateAll((nodes) => nodes.reduce((count, node) => count + node.getClientRects().length, 0));
    expect(retiredRects).toBe(0);
  }
  expectClean(errors.pageErrors, errors.consoleErrors);
});

test('canonical session drives the same island across routes and opens one existing panel', async ({ page }) => {
  const errors = collectErrors(page);
  await open(page);
  const dockBefore = await page.getByTestId('mobile-dock-host').boundingBox();
  await startCanonicalSession(page);
  const status = page.getByTestId('route-focus-status');
  await expect(page.locator('.route-status-group')).toHaveAttribute('data-mode', 'focus-active');
  const first = await status.textContent();
  await expect.poll(() => status.textContent(), { timeout: 3500 }).not.toBe(first);

  for (const path of ['/chat', '/calendar']) {
    await page.goto(path);
    await prepareInteractiveApp(page);
    await expect(page.locator('.route-status-group')).toHaveAttribute('data-mode', 'focus-active');
    await expect(page.getByTestId('tidebound-orb')).toHaveCount(0);
  }

  await page.getByTestId('route-focus-status').click();
  await expect(page.getByTestId('tidebound-quick-panel')).toHaveCount(1);
  await expect(page.getByTestId('tidebound-quick-panel')).toContainText('專注中');
  await page.getByRole('button', { name: '關閉 TIDEBOUND 快捷面板' }).click();
  await expect(page.getByTestId('tidebound-quick-panel')).toHaveCount(0);
  await expect(page.locator('.route-status-group')).toHaveAttribute('data-mode', 'focus-active');
  await expect(page.getByTestId('route-focus-status')).toBeFocused();

  await page.getByTestId('route-focus-status').click();
  await page.getByTestId('tidebound-quick-panel').getByRole('button', { name: '暫停' }).click();
  await page.getByRole('button', { name: '關閉 TIDEBOUND 快捷面板' }).click();
  await expect(page.locator('.route-status-group')).toHaveAttribute('data-mode', 'focus-paused');
  await expect(page.getByTestId('route-focus-status')).toContainText('Ⅱ');

  await page.evaluate(() => {
    const persisted = JSON.parse(localStorage.getItem('focus-session') || '{}');
    persisted.state.status = 'running';
    persisted.state.phase = 'break';
    persisted.state.remainingSeconds = 52;
    persisted.state.endAt = Date.now() + 52_000;
    localStorage.setItem('focus-session', JSON.stringify(persisted));
  });
  await page.reload();
  await prepareInteractiveApp(page);
  await expect(page.locator('.route-status-group')).toHaveAttribute('data-mode', 'focus-break');
  await expect(page.getByTestId('route-focus-status')).toHaveText(/休息 00:52/);

  await page.getByTestId('route-focus-status').click();
  await page.getByTestId('tidebound-quick-panel').getByRole('button', { name: '跳過休息' }).click();
  await expect(page.locator('.route-status-group')).toHaveAttribute('data-mode', 'focus-completed');
  await expect(page.getByTestId('route-focus-status')).toHaveText('完成');
  await expect(page.getByTestId('route-focus-status')).toHaveCount(0, { timeout: 3500 });
  await expect(page.getByTestId('tidebound-orb')).toHaveCount(0);
  const dockAfter = await page.getByTestId('mobile-dock-host').boundingBox();
  expect(dockAfter).toEqual(dockBefore);
  expectClean(errors.pageErrors, errors.consoleErrors);
});

test('four viewport sizes keep status, pet and Dock inside the mobile shell', async ({ page }) => {
  const errors = collectErrors(page);
  for (const [width, height] of [[360, 800], [390, 844], [430, 932], [1440, 900]] as const) {
    await open(page, '/', width, height);
    await startCanonicalSession(page);
    const shell = await page.locator('#app').boundingBox();
    const island = await page.getByTestId('route-status-island').boundingBox();
    const utility = await page.locator('.stb-right').boundingBox();
    const dock = await page.locator('.mobile-tab-bar').boundingBox();
    expect(shell && island && utility && dock).toBeTruthy();
    expect(island!.x).toBeGreaterThanOrEqual(shell!.x);
    expect(island!.x + island!.width).toBeLessThanOrEqual(shell!.x + shell!.width);
    expect(dock!.x).toBeGreaterThanOrEqual(shell!.x);
    expect(dock!.x + dock!.width).toBeLessThanOrEqual(shell!.x + shell!.width);
    expect(intersects(island!, utility!)).toBe(false);
    const pet = await page.locator('.companion-pet').boundingBox();
    if (pet) expect(intersects(island!, pet)).toBe(false);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);
    await page.screenshot({ path: resolve(OUT, `active-${width}x${height}.png`), fullPage: true });
  }
  expectClean(errors.pageErrors, errors.consoleErrors);
});
