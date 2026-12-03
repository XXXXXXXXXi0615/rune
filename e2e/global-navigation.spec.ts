import { expect, test, type Page } from '@playwright/test';
import { collectErrors, expectClean, prepareInteractiveApp, unlockWithDefaults } from './helpers/unlock';

/* Canonical Dock contract: four routes + Chat orb + one presentation collapse action. */
async function open(page: Page, path = '/') { await unlockWithDefaults(page); await page.goto(path); await prepareInteractiveApp(page); }

test('mobile tab bar exposes four routes, the Chat orb and the collapse action', async ({ page }) => {
  const errors = collectErrors(page); await page.setViewportSize({ width: 390, height: 844 }); await open(page);
  await expect(page.locator('.mobile-tab-bar [data-tab-id]')).toHaveCount(5);
  await expect(page.locator('[data-tab-id="more"], .mobile-more-sheet')).toHaveCount(0);
  await page.getByRole('button', { name: '收合導覽列' }).click();
  await expect(page.getByRole('button', { name: '展開導覽列' })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);
  expectClean(errors.pageErrors, errors.consoleErrors);
});

test('retired More destinations remain canonical direct routes', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 }); await open(page);
  for (const route of ['/tidewatch', '/stash', '/moonlex', '/settings']) {
    const response = await page.request.get(route);
    expect(response.ok(), route).toBe(true);
  }
});
