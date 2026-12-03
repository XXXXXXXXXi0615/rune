import { expect, test, type Page } from '@playwright/test';
import { mkdir } from 'node:fs/promises';
import { resolve } from 'node:path';
import { collectErrors, expectClean, prepareInteractiveApp, unlockWithDefaults } from './helpers/unlock';

const OUT = resolve('artifacts/mobile-dock-edge-controls');

async function open(page: Page, width = 390, height = 844) {
  await page.setViewportSize({ width, height });
  await unlockWithDefaults(page);
  await page.goto('/');
  await prepareInteractiveApp(page);
  await page.evaluate(() => localStorage.removeItem('lunartide-dock-preferences'));
  await page.reload();
  await prepareInteractiveApp(page);
}

async function setPreference(page: Page, scale: 'small'|'medium'|'large', collapsed = false) {
  await page.evaluate(({ scale, collapsed }) => localStorage.setItem('lunartide-dock-preferences', JSON.stringify({ state: { manuallyCollapsed: collapsed, dockScale: scale }, version: 0 })), { scale, collapsed });
  await page.reload();
  await prepareInteractiveApp(page);
}

test.beforeAll(async () => mkdir(OUT, { recursive: true }));

test('collapse/expand persists state and preserves the active route', async ({ page }) => {
  const errors = collectErrors(page);
  await open(page);
  const dock = page.getByRole('navigation', { name: '主要導航' });
  await expect(dock).toBeVisible();
  await expect(dock).toHaveAttribute('data-dock-scale', 'large');
  const expandedInset = await page.locator('.app-main').evaluate((el) => parseFloat(getComputedStyle(el).marginBottom) + parseFloat(getComputedStyle(el).paddingBottom));
  await expect(page.getByRole('button', { name: '收合導覽列' }).locator('svg')).toHaveCount(1);
  await page.locator('[data-tab-id="calendar"]').click();
  await expect(page.locator('[data-tab-id="calendar"]')).toHaveAttribute('aria-current', 'page');
  await page.getByRole('button', { name: '收合導覽列' }).click();
  await expect(dock).toHaveCount(0);
  const reveal = page.getByRole('button', { name: '展開導覽列' });
  await expect(reveal).toBeVisible();
  const collapsedInset = await page.locator('.app-main').evaluate((el) => parseFloat(getComputedStyle(el).marginBottom) + parseFloat(getComputedStyle(el).paddingBottom));
  expect(collapsedInset).toBeLessThan(expandedInset);
  await page.reload(); await prepareInteractiveApp(page);
  await expect(reveal).toBeVisible();
  await reveal.click();
  await expect(page.locator('[data-tab-id="calendar"]')).toHaveAttribute('aria-current', 'page');
  expectClean(errors.pageErrors, errors.consoleErrors);
});

test('Appearance settings no longer exposes a dock scale preference', async ({ page }) => {
  const errors = collectErrors(page);
  await open(page);
  await page.goto('/settings/appearance/wallpaper'); await prepareInteractiveApp(page);
  await expect(page.getByRole('radiogroup', { name: '底部導覽列大小' })).toHaveCount(0);
  await expect(page.getByText('底部導覽列大小', { exact: true })).toHaveCount(0);
  await expect(page.locator('.mobile-tab-bar')).toHaveAttribute('data-dock-scale', 'large');
  expectClean(errors.pageErrors, errors.consoleErrors);
});

test('legacy dock scale preferences are ignored; canonical large dock keeps 44px targets', async ({ page }) => {
  const errors = collectErrors(page);
  await open(page, 360, 800);
  for (const scale of ['small','medium','large'] as const) {
    await setPreference(page, scale);
    const dock = page.locator('.mobile-tab-bar');
    await expect(dock).toHaveAttribute('data-dock-scale', 'large');
    for (const box of await dock.locator('.mobile-tab-bar__item').evaluateAll((items) => items.map((el) => { const r=el.getBoundingClientRect(); return {width:r.width,height:r.height}; }))) {
      expect(box.width).toBeGreaterThanOrEqual(44); expect(box.height).toBeGreaterThanOrEqual(44);
    }
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);
    expect(await page.evaluate(() => JSON.parse(localStorage.getItem('lunartide-dock-preferences')!).state.dockScale)).toBe(scale);
  }
  await page.reload(); await prepareInteractiveApp(page);
  await expect(page.locator('.mobile-tab-bar')).toHaveAttribute('data-dock-scale', 'large');
  expectClean(errors.pageErrors, errors.consoleErrors);
});

test('every global control stays inside the mobile shell at all viewports', async ({ page }) => {
  const errors = collectErrors(page);
  for (const [width,height] of [[360,800],[390,844],[430,932],[1440,900]] as const) {
    await open(page,width,height);
    const shell = (await page.locator('#app').boundingBox())!;
    const controls = page.locator('.route-status-island,.stb-right,.usage-ctrl-panel,.mfl-button,.mobile-tab-bar,.mobile-dock-reveal');
    for (const box of await controls.evaluateAll((items) => items.map((el) => { const r=el.getBoundingClientRect(); return {x:r.x,y:r.y,width:r.width,height:r.height,className:el.className}; }))) {
      expect(box.x, String(box.className)).toBeGreaterThanOrEqual(shell.x - 1);
      expect(box.x + box.width, String(box.className)).toBeLessThanOrEqual(shell.x + shell.width + 1);
      expect(box.y, String(box.className)).toBeGreaterThanOrEqual(shell.y - 1);
      expect(box.y + box.height, String(box.className)).toBeLessThanOrEqual(shell.y + shell.height + 1);
    }
    await page.screenshot({path:resolve(OUT,`shell-${width}x${height}.png`),fullPage:true});
  }
  expectClean(errors.pageErrors, errors.consoleErrors);
});
