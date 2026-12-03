import { expect, test, type Page } from '@playwright/test';
import { collectErrors, expectClean, prepareInteractiveApp, unlockWithDefaults } from './helpers/unlock';

/* Retired D contract: the removed .dt-widget and two-tab DailyTide shell.
 * Retained C contract: the canonical Daily Cache action opens one persistent,
 * scrollable, error-free window on desktop and mobile. Hydration behavior now
 * belongs to home-hydration-phase15a.spec.ts and is not inferred through this UI.
 */
async function openHome(page: Page, width: number, height: number) { await page.setViewportSize({ width, height }); await unlockWithDefaults(page); await page.goto('/'); await prepareInteractiveApp(page); }

test('desktop Sidebar action opens one bounded Daily Cache window', async ({ page }) => {
  await openHome(page, 1280, 800); await page.locator('.desktop-sidebar').getByRole('button', { name: '每日緩存' }).click();
  const window = page.getByTestId('daily-cache-window'); await expect(window).toHaveCount(1); await expect(window.locator('.dc-scroll-body')).toBeVisible();
  const rect = await window.boundingBox(); expect(rect).not.toBeNull(); expect(rect!.width).toBeGreaterThanOrEqual(340); expect(rect!.x + rect!.width).toBeLessThanOrEqual(1280);
});

test('Daily Cache frame survives close and reopen', async ({ page }) => {
  await openHome(page, 1280, 800); const action = page.locator('.desktop-sidebar').getByRole('button', { name: '每日緩存' }); await action.click();
  const window = page.getByTestId('daily-cache-window'); const before = await window.boundingBox(); await window.getByRole('button', { name: '關閉' }).last().click(); await action.click();
  const after = await window.boundingBox(); expect(after).toEqual(before);
});

test('390px Mobile More system action is overflow-free', async ({ page }) => {
  await openHome(page, 390, 844); await page.locator('[data-tab-id="more"]').click(); await page.getByRole('dialog', { name: '更多' }).getByRole('button', { name: '每日緩存' }).click();
  await expect(page.getByTestId('daily-cache-window')).toHaveClass(/dc-window--mobile/);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);
});

test('Daily Cache runtime has no console, page or rejection errors', async ({ page }) => {
  const errors = collectErrors(page); await openHome(page, 1280, 800); await page.locator('.desktop-sidebar').getByRole('button', { name: '每日緩存' }).click(); await expect(page.getByTestId('daily-cache-window')).toBeVisible();
  expectClean(errors.pageErrors, errors.consoleErrors);
});
