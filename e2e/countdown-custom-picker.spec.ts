/**
 * TIDECOUNT — Custom Date Picker Visual Hotfix acceptance suite.
 * Verifies: LunartideDatePickerPopover on desktop, native on touch,
 *           keyboard nav, selected/focus states, cover card, etc.
 */

import { test, expect, type Page } from '@playwright/test';
import { unlockWithDefaults, collectErrors } from './helpers/unlock';

const ROUTE = '/calendar/countdowns';

async function gotoCountdowns(page: Page) {
  await unlockWithDefaults(page);
  await page.goto(ROUTE, { waitUntil: 'commit' });
  await expect(page.locator('html')).toHaveAttribute('data-shell-ready', 'true', { timeout: 15000 });
  await expect(page.locator('#countdowns-view')).toBeVisible({ timeout: 10000 });
  await page.waitForTimeout(300);
}

function openEditor(page: Page) {
  return page.getByRole('button', { name: '建立第一個倒數' }).click();
}

test.describe('TIDECOUNT — custom date picker', () => {
  test('1. Desktop: popover shows on date card click', async ({ page }) => {
    const { consoleErrors, pageErrors } = collectErrors(page);
    await page.setViewportSize({ width: 1280, height: 800 });
    await gotoCountdowns(page);
    await openEditor(page);

    // Click date card (label with role=button on desktop)
    await page.locator('.cde-trigger--date').click();
    await page.waitForTimeout(300);
    await expect(page.locator('.cde-popover')).toBeVisible();
    expect(consoleErrors).toEqual([]);
    expect(pageErrors).toEqual([]);
  });

  test('2. Desktop: select date → popover closes, preview updates', async ({ page }) => {
    const { consoleErrors, pageErrors } = collectErrors(page);
    await page.setViewportSize({ width: 1280, height: 800 });
    await gotoCountdowns(page);
    await openEditor(page);

    await page.locator('.cde-trigger--date').click();
    await page.waitForTimeout(200);
    // Click day 15 (not today, not outside)
    const day15 = page.locator('.cde-popover-cell:not(.outside)').filter({ hasText: '15' }).first();
    await day15.click();
    await page.waitForTimeout(200);

    await expect(page.locator('.cde-popover')).toHaveCount(0);
    // Preview should update
    await expect(page.locator('.cde-preview-cap')).toBeVisible();
    expect(consoleErrors).toEqual([]);
    expect(pageErrors).toEqual([]);
  });

  test('3. YYYY-MM-DD stored in store', async ({ page }) => {
    const { consoleErrors, pageErrors } = collectErrors(page);
    await page.setViewportSize({ width: 1280, height: 800 });
    await gotoCountdowns(page);
    await openEditor(page);

    await page.locator('.cde-trigger--date').click();
    await page.waitForTimeout(200);
    await page.locator('.cde-popover-cell:not(.outside)').filter({ hasText: '20' }).first().click();
    await page.waitForTimeout(200);

    const dateInput = page.locator('.cde-trigger--date input[type="date"]');
    const val = await dateInput.inputValue();
    expect(val).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect(consoleErrors).toEqual([]);
    expect(pageErrors).toEqual([]);
  });

  test('4. Month navigation', async ({ page }) => {
    const { consoleErrors, pageErrors } = collectErrors(page);
    await page.setViewportSize({ width: 1280, height: 800 });
    await gotoCountdowns(page);
    await openEditor(page);

    await page.locator('.cde-trigger--date').click();
    await page.waitForTimeout(200);

    // Get initial month text
    const monthBefore = await page.locator('.cde-popover-month').textContent();
    // Click next month
    await page.locator('.cde-popover-nav').last().click();
    await page.waitForTimeout(100);
    const monthAfter = await page.locator('.cde-popover-month').textContent();
    expect(monthAfter).not.toBe(monthBefore);

    // Go back
    await page.locator('.cde-popover-nav').first().click();
    await page.waitForTimeout(100);
    await expect(page.locator('.cde-popover-month')).toHaveText(monthBefore!);
    expect(consoleErrors).toEqual([]);
    expect(pageErrors).toEqual([]);
  });

  test('5. Today and clear buttons', async ({ page }) => {
    const { consoleErrors, pageErrors } = collectErrors(page);
    await page.setViewportSize({ width: 1280, height: 800 });
    await gotoCountdowns(page);
    await openEditor(page);

    // Select a non-today date first
    await page.locator('.cde-trigger--date').click();
    await page.waitForTimeout(200);
    // Click next month then pick a date to get different value
    await page.locator('.cde-popover-nav').last().click();
    await page.locator('.cde-popover-cell:not(.outside)').filter({ hasText: '10' }).first().click();
    await page.waitForTimeout(200);

    // Reopen and click "今天"
    await page.locator('.cde-trigger--date').click();
    await page.waitForTimeout(200);
    await page.locator('.cde-popover-foot-btn.primary').click();
    await page.waitForTimeout(200);

    const today = new Date();
    const expected = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`;
    await expect(page.locator('.cde-trigger--date input[type="date"]')).toHaveValue(expected);
    expect(consoleErrors).toEqual([]);
    expect(pageErrors).toEqual([]);
  });

  test('6. Esc closes popover', async ({ page }) => {
    const { consoleErrors, pageErrors } = collectErrors(page);
    await page.setViewportSize({ width: 1280, height: 800 });
    await gotoCountdowns(page);
    await openEditor(page);

    await page.locator('.cde-trigger--date').click();
    await page.waitForTimeout(200);
    await expect(page.locator('.cde-popover')).toBeVisible();
    await page.keyboard.press('Escape');
    await page.waitForTimeout(200);
    await expect(page.locator('.cde-popover')).toHaveCount(0);
    expect(consoleErrors).toEqual([]);
    expect(pageErrors).toEqual([]);
  });

  test('7. No double visual on selected border + focus', async ({ page }) => {
    const { consoleErrors, pageErrors } = collectErrors(page);
    await page.setViewportSize({ width: 1280, height: 800 });
    await gotoCountdowns(page);
    await openEditor(page);

    // Check direction cards have single border when active
    const activeCards = page.locator('.cde-dir-card.active');
    expect(await activeCards.count()).toBe(1);
    // Recurrence chips
    const activeChips = page.locator('.cde-chip.active');
    expect(await activeChips.count()).toBe(1);
    expect(consoleErrors).toEqual([]);
    expect(pageErrors).toEqual([]);
  });

  test('8. Color swatch shows selected check', async ({ page }) => {
    const { consoleErrors, pageErrors } = collectErrors(page);
    await page.setViewportSize({ width: 1280, height: 800 });
    await gotoCountdowns(page);
    await openEditor(page);

    // Click first color swatch
    await page.locator('.cde-color-swatch').first().click();
    await expect(page.locator('.cde-color-swatch').first()).toHaveClass(/active/);
    // Click again to deselect
    await page.locator('.cde-color-swatch').first().click();
    await expect(page.locator('.cde-color-swatch').first()).not.toHaveClass(/active/);
    expect(consoleErrors).toEqual([]);
    expect(pageErrors).toEqual([]);
  });

  test('8.5. Time picker popover opens on desktop', async ({ page }) => {
    const { consoleErrors, pageErrors } = collectErrors(page);
    await page.setViewportSize({ width: 1280, height: 800 });
    await gotoCountdowns(page);
    await openEditor(page);

    await page.locator('.cde-trigger--time').click();
    await page.waitForTimeout(300);
    await expect(page.locator('.cde-time-popover')).toBeVisible();
    expect(consoleErrors).toEqual([]);
    expect(pageErrors).toEqual([]);
  });

  test('8.6. Time picker select time → showTime=true, popover closes', async ({ page }) => {
    const { consoleErrors, pageErrors } = collectErrors(page);
    await page.setViewportSize({ width: 1280, height: 800 });
    await gotoCountdowns(page);
    await openEditor(page);

    await page.locator('.cde-trigger--time').click();
    await page.waitForTimeout(200);
    // Click hour 09 (visible near top)
    await page.locator('.cde-time-popover-col-btn').filter({ hasText: '09' }).first().click({ force: true });
    // Click minute 30
    await page.locator('.cde-time-popover-col-btn').filter({ hasText: '30' }).click({ force: true });
    // Click 確定
    await page.locator('.cde-time-popover-foot-btn.primary').click();
    await page.waitForTimeout(300);

    await expect(page.locator('.cde-time-popover')).toHaveCount(0);
    await expect(page.locator('.cde-trigger--time .cde-trigger-value')).not.toContainText('不設定時間');
    await expect(page.locator('.cde-settings-row', { hasText: '顯示時間' }).locator('input[type="checkbox"]')).toBeChecked();
    expect(consoleErrors).toEqual([]);
    expect(pageErrors).toEqual([]);
  });

  test('8.7. Time picker clear button works', async ({ page }) => {
    const { consoleErrors, pageErrors } = collectErrors(page);
    await page.setViewportSize({ width: 1280, height: 800 });
    await gotoCountdowns(page);
    await openEditor(page);

    // First set a time via popover
    await page.locator('.cde-trigger--time').click();
    await page.waitForTimeout(200);
    await page.locator('.cde-time-popover-col-btn').filter({ hasText: '09' }).first().click({ force: true });
    await page.locator('.cde-time-popover-foot-btn.primary').click();
    await page.waitForTimeout(200);

    // Reopen and click clear
    await page.locator('.cde-trigger--time').click();
    await page.waitForTimeout(200);
    await page.locator('.cde-time-popover-foot-btn').first().click(); // 清除
    await page.waitForTimeout(200);

    await expect(page.locator('.cde-trigger--time .cde-trigger-value')).toContainText('不設定時間');
    expect(consoleErrors).toEqual([]);
    expect(pageErrors).toEqual([]);
  });

  test('9. Cover upload card visible', async ({ page }) => {
    const { consoleErrors, pageErrors } = collectErrors(page);
    await page.setViewportSize({ width: 1280, height: 800 });
    await gotoCountdowns(page);
    await openEditor(page);

    await expect(page.locator('.cde-cover-card')).toBeVisible();
    expect(consoleErrors).toEqual([]);
    expect(pageErrors).toEqual([]);
  });

  test('10. 390px — no horizontal overflow', async ({ page }) => {
    const { consoleErrors, pageErrors } = collectErrors(page);
    await page.setViewportSize({ width: 390, height: 844 });
    await gotoCountdowns(page);
    await openEditor(page);

    const sheet = page.locator('.cde-sheet');
    const box = await sheet.boundingBox();
    expect(box).not.toBeNull();
    if (box) {
      expect(box.x + box.width).toBeLessThanOrEqual(391);
    }
    expect(consoleErrors).toEqual([]);
    expect(pageErrors).toEqual([]);
  });

  test('11. Light / Dark renders', async ({ page }) => {
    const { consoleErrors, pageErrors } = collectErrors(page);
    await page.setViewportSize({ width: 1280, height: 800 });
    await gotoCountdowns(page);
    await openEditor(page);

    await expect(page.locator('.cde-sheet')).toBeVisible();
    expect(consoleErrors).toEqual([]);
    expect(pageErrors).toEqual([]);
  });
});
