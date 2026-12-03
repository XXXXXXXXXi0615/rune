import { test, expect, type Page } from '@playwright/test';
import { unlockWithDefaults, collectErrors } from './helpers/unlock';

async function captureUnhandledRejections(page: Page) {
  await page.addInitScript(() => {
    (window as unknown as { __unhandled?: string[] }).__unhandled = [];
    window.addEventListener('unhandledrejection', (event: PromiseRejectionEvent) => {
      (window as unknown as { __unhandled: string[] }).__unhandled.push(String(event.reason));
    });
  });
}

async function gotoHome(page: Page, width = 1280, height = 800) {
  await page.setViewportSize({ width, height });
  await unlockWithDefaults(page);
  await captureUnhandledRejections(page);
  await page.goto('/', { waitUntil: 'domcontentloaded', timeout: 90_000 });
  await page.waitForSelector('#pre-splash', { state: 'detached', timeout: 30_000 }).catch(() => {});
  await expect(page.locator('.home-heatmap-section')).toBeVisible({ timeout: 15_000 });
}

test.describe('Activity Heatmap — fixed activity view', () => {
  test.setTimeout(120_000);

  test('removes both gray mode icons while preserving heatmap controls', async ({ page }) => {
    const { consoleErrors, pageErrors } = collectErrors(page);
    await gotoHome(page);

    await expect(page.locator('.activity-view-switch')).toHaveCount(0);
    await expect(page.locator('.activity-view-segment')).toHaveCount(0);
    await expect(page.getByRole('button', { name: '查看活動紀錄' })).toHaveCount(0);
    await expect(page.getByRole('button', { name: '查看每日打卡' })).toHaveCount(0);
    await expect(page.locator('.activity-heatmap-cell')).toHaveCount(56);

    await page.locator('.heatmap-year-link').click();
    await expect(page.locator('.quick-sheet')).toBeVisible({ timeout: 5_000 });
    await page.locator('.quick-sheet-close').click();

    const legend = page.locator('.activity-intensity-legend');
    await expect(legend.locator('.legend-dot')).toHaveCount(5);
    expect(pageErrors).toEqual([]);
    expect(consoleErrors.filter((error) => !error.startsWith('Failed to load resource'))).toEqual([]);
  });

  test('keeps the fixed activity heatmap usable at 390px without overflow', async ({ page }) => {
    const { consoleErrors, pageErrors } = collectErrors(page);
    await gotoHome(page, 390, 844);

    await expect(page.locator('.activity-view-switch')).toHaveCount(0);
    await expect(page.locator('.activity-heatmap-cell').first()).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth)).toBe(false);
    expect(await page.evaluate(() => (window as unknown as { __unhandled?: string[] }).__unhandled ?? [])).toEqual([]);
    expect(pageErrors).toEqual([]);
    expect(consoleErrors.filter((error) => !error.startsWith('Failed to load resource'))).toEqual([]);
  });
});
