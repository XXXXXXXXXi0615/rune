/**
 * TIDEWATCH Pre-Phase — Task / Calendar / Reminder ownership closure.
 * Contracts:
 *  - Calendar owns no Todo tab and no task-creation flow.
 *  - Rune Launcher exposes 觀測站 and no 每日緩存 action.
 */
import { expect, test, type Page } from '@playwright/test';
import { unlockWithDefaults, collectErrors } from './helpers/unlock';

async function openHome(page: Page) {
  await unlockWithDefaults(page);
  await page.goto('/');
  await expect(page.locator('html')).toHaveAttribute('data-shell-ready', 'true', { timeout: 15000 });
}

async function openCalendar(page: Page) {
  await unlockWithDefaults(page);
  await page.goto('/calendar', { waitUntil: 'commit' });
  await expect(page.locator('#calendar-view')).toBeVisible({ timeout: 10000 });
  await page.waitForTimeout(300);
}

test.describe('TIDEWATCH ownership closure', () => {
  test('Rune Apps: 觀測站 present; 每日緩存 gone', async ({ page }) => {
    const { consoleErrors, pageErrors } = collectErrors(page);
    await openHome(page);

    await page.getByTestId('route-status-island').click();
    const menu = page.getByRole('menu', { name: 'Rune 快捷工具' });
    await expect(menu.getByRole('menuitem', { name: '打開觀測站' })).toBeVisible();
    await expect(menu.getByText('每日緩存')).toHaveCount(0);
    await menu.getByRole('menuitem', { name: '打開觀測站' }).click();
    await expect.poll(() => new URL(page.url()).pathname).toBe('/tidewatch');
    await expect(page.locator('[data-testid="tidewatch-page-root"]')).toBeVisible();
    await expect(page.locator('[data-testid="tidewatch-page-root"]')).toContainText('TIDEWATCH');

    expect(consoleErrors).toEqual([]);
    expect(pageErrors).toEqual([]);
  });

  test('Calendar: 建立任務 modal no longer Calendar-owned; TIDEQUEST still creates', async ({ page }) => {
    const { consoleErrors, pageErrors } = collectErrors(page);
    await openCalendar(page);

    const now = new Date(); const today = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
    await page.getByRole('gridcell', { name: today, exact: true }).click({ button: 'right' });
    const dialog = page.getByRole('dialog', { name: '選擇日期操作' });
    await expect(dialog).toBeVisible();
    await expect(dialog.getByText('新建任務')).toHaveCount(0);

    await page.goto('/quests', { waitUntil: 'commit' });
    await expect(page.locator('[data-testid="quest-page-root"]')).toBeVisible({ timeout: 10000 });
    await page.getByRole('button', { name: '建立任務' }).click();
    await expect(page.getByRole('dialog', { name: '建立任務' })).toBeVisible({ timeout: 5000 });

    expect(consoleErrors).toEqual([]);
    expect(pageErrors).toEqual([]);
  });

  test('Viewport sweep: no horizontal overflow on Home / Calendar / TIDEWATCH shell', async ({ page }) => {
    const { consoleErrors, pageErrors } = collectErrors(page);
    for (const [width, height] of [[360, 800], [390, 844], [430, 932], [1440, 900]] as const) {
      await page.setViewportSize({ width, height });
      await unlockWithDefaults(page);
      for (const path of ['/', '/calendar', '/tidewatch']) {
        await page.goto(path, { waitUntil: 'commit' });
        await expect(page.locator('html')).toHaveAttribute('data-shell-ready', 'true', { timeout: 15000 });
        await expect(page.locator('#pre-splash')).toHaveCount(0, { timeout: 15000 });
        const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
        expect(overflow, `${path} @${width}x${height}`).toBe(0);
      }
    }
    expect(consoleErrors).toEqual([]);
    expect(pageErrors).toEqual([]);
  });

});
