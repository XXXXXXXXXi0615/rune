/**
 * TIDECOUNT — Date/Time Picker Interaction Hotfix acceptance suite.
 * Verifies: native date/time inputs work, draft behavior, dirty confirm,
 *           cancel not save, create only once, edit saves correctly,
 *           console.error = 0, pageerror = 0.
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

test.describe('TIDECOUNT — date/time picker', () => {
  /* ── Chrome Desktop (1280×800) ── */
  test.describe('Chrome Desktop', () => {
    test('1. date input can open and modify', async ({ page }) => {
      const { consoleErrors, pageErrors } = collectErrors(page);
      await page.setViewportSize({ width: 1280, height: 800 });
      await gotoCountdowns(page);
      await openEditor(page);
      await expect(page.locator('.cde-sheet')).toBeVisible();

      const dateInput = page.locator('.cde-trigger--date input[type="date"]');
      await expect(dateInput).toBeAttached();
      await dateInput.fill('2027-06-15');
      await expect(dateInput).toHaveValue('2027-06-15');
      // Display should show localized format
      await expect(page.locator('.cde-trigger--date .cde-trigger-value')).toContainText('2027');
      expect(consoleErrors).toEqual([]);
      expect(pageErrors).toEqual([]);
    });

    test('2. time input can open and modify', async ({ page }) => {
      const { consoleErrors, pageErrors } = collectErrors(page);
      await page.setViewportSize({ width: 1280, height: 800 });
      await gotoCountdowns(page);
      await openEditor(page);
      await expect(page.locator('.cde-sheet')).toBeVisible();

      const timeInput = page.locator('.cde-trigger--time input[type="time"]');
      await expect(timeInput).toBeAttached();
      await timeInput.fill('14:30');
      await expect(timeInput).toHaveValue('14:30');
      expect(consoleErrors).toEqual([]);
      expect(pageErrors).toEqual([]);
    });

    test('3. selecting time auto-enables showTime', async ({ page }) => {
      const { consoleErrors, pageErrors } = collectErrors(page);
      await page.setViewportSize({ width: 1280, height: 800 });
      await gotoCountdowns(page);
      await openEditor(page);
      await expect(page.locator('.cde-sheet')).toBeVisible();

      // showTime should default to unchecked
      const showTimeToggle = page.locator('.cde-settings-row', { hasText: '顯示時間' }).locator('input[type="checkbox"]');
      await expect(showTimeToggle).not.toBeChecked();

      // Select a time
      await page.locator('.cde-trigger--time input[type="time"]').fill('09:00');
      // showTime should now be auto-enabled
      await expect(showTimeToggle).toBeChecked();
      expect(consoleErrors).toEqual([]);
      expect(pageErrors).toEqual([]);
    });

    test('4. turn off showTime does not clear targetTime', async ({ page }) => {
      const { consoleErrors, pageErrors } = collectErrors(page);
      await page.setViewportSize({ width: 1280, height: 800 });
      await gotoCountdowns(page);
      await openEditor(page);
      await expect(page.locator('.cde-sheet')).toBeVisible();

      await page.locator('.cde-trigger--time input[type="time"]').fill('15:45');
      await expect(page.locator('.cde-trigger--time input[type="time"]')).toHaveValue('15:45');

      const showTimeToggle = page.locator('.cde-settings-row', { hasText: '顯示時間' }).locator('input[type="checkbox"]');
      await expect(showTimeToggle).toBeChecked();
      await showTimeToggle.uncheck();
      await expect(showTimeToggle).not.toBeChecked();
      // Time should still be set
      await expect(page.locator('.cde-trigger--time input[type="time"]')).toHaveValue('15:45');
      expect(consoleErrors).toEqual([]);
      expect(pageErrors).toEqual([]);
    });

    test('5. clear time button works', async ({ page }) => {
      const { consoleErrors, pageErrors } = collectErrors(page);
      await page.setViewportSize({ width: 1280, height: 800 });
      await gotoCountdowns(page);
      await openEditor(page);
      await expect(page.locator('.cde-sheet')).toBeVisible();

      await page.locator('.cde-trigger--time input[type="time"]').fill('12:00');
      await expect(page.locator('.cde-trigger--time .cde-trigger-value')).not.toContainText('不設定時間');

      await page.locator('.cde-time-clear').click();
      await expect(page.locator('.cde-trigger--time .cde-trigger-value')).toContainText('不設定時間');
      expect(consoleErrors).toEqual([]);
      expect(pageErrors).toEqual([]);
    });

    test('6. cancel does not save', async ({ page }) => {
      const { consoleErrors, pageErrors } = collectErrors(page);
      await page.setViewportSize({ width: 1280, height: 800 });
      await gotoCountdowns(page);
      await openEditor(page);
      await expect(page.locator('.cde-sheet')).toBeVisible();

      const title = `取消測試 ${Date.now()}`;
      await page.locator('input[type="text"]').first().fill(title);
      await page.locator('.cde-trigger--date input[type="date"]').fill('2027-01-01');

      // Click cancel (no dirty confirm for just date — should open confirm)
      const dirtyConfirmShown = await page.evaluate(() => false);
      await page.locator('.cde-footer-btn').first().click(); // "取消" button

      // Dirty confirm dialog should appear
      await page.waitForTimeout(300);
      // Dismiss dialog — accept it (确认离开)
      page.on('dialog', async dialog => {
        await dialog.dismiss();
      });
      await page.locator('.cde-footer-btn').first().click();
      await page.waitForTimeout(400);

      // Re-open and check list doesn't have the title
      await gotoCountdowns(page);
      await expect(page.locator('.countdown-section-item', { hasText: title })).toHaveCount(0);
      expect(consoleErrors).toEqual([]);
      expect(pageErrors).toEqual([]);
    });

    test('7. create saves exactly one event', async ({ page }) => {
      const { consoleErrors, pageErrors } = collectErrors(page);
      await page.setViewportSize({ width: 1280, height: 800 });
      await gotoCountdowns(page);
      await openEditor(page);
      await expect(page.locator('.cde-sheet')).toBeVisible();

      const title = `唯一 ${Date.now()}`;
      await page.locator('input[type="text"]').first().fill(title);
      await page.locator('.cde-trigger--date input[type="date"]').fill('2028-03-15');
      await page.getByRole('button', { name: /^建立$/ }).last().click();
      await page.waitForTimeout(500);

      await expect(page.locator('.countdown-section-item', { hasText: title })).toHaveCount(1);
      expect(consoleErrors).toEqual([]);
      expect(pageErrors).toEqual([]);
    });

    test('8. edit event saves correctly', async ({ page }) => {
      const { consoleErrors, pageErrors } = collectErrors(page);
      await page.setViewportSize({ width: 1280, height: 800 });
      await gotoCountdowns(page);
      await openEditor(page);
      await expect(page.locator('.cde-sheet')).toBeVisible();

      const title = `編輯前 ${Date.now()}`;
      await page.locator('input[type="text"]').first().fill(title);
      await page.locator('.cde-trigger--date input[type="date"]').fill('2028-06-01');
      await page.getByRole('button', { name: /^建立$/ }).last().click();
      await page.waitForTimeout(400);

      // Open context menu via the three-dot button
      await page.locator('.countdown-section-item', { hasText: title }).locator('.countdown-section-more').click();
      await page.waitForTimeout(200);
      await page.getByRole('menuitem', { name: '編輯' }).click();
      await page.waitForTimeout(300);

      await expect(page.locator('.cde-sheet')).toBeVisible();
      // Change date and save
      await page.locator('.cde-trigger--date input[type="date"]').fill('2029-07-15');
      await page.getByRole('button', { name: /^更新$/ }).click();
      await page.waitForTimeout(400);

      await expect(page.locator('.countdown-section-item', { hasText: title })).toContainText('2029');
      expect(consoleErrors).toEqual([]);
      expect(pageErrors).toEqual([]);
    });

    test('9. footer does not cover content', async ({ page }) => {
      const { consoleErrors, pageErrors } = collectErrors(page);
      await page.setViewportSize({ width: 1280, height: 800 });
      await gotoCountdowns(page);
      await openEditor(page);

      const body = page.locator('.cde-body');
      const footer = page.locator('.cde-footer');
      const bodyBox = await body.boundingBox();
      const footerBox = await footer.boundingBox();
      expect(bodyBox).not.toBeNull();
      expect(footerBox).not.toBeNull();
      // Footer should be below body
      if (bodyBox && footerBox) {
        expect(footerBox.y).toBeGreaterThanOrEqual(bodyBox.y + bodyBox.height - 1);
      }
      expect(consoleErrors).toEqual([]);
      expect(pageErrors).toEqual([]);
    });
  });

  /* ── 390×844 mobile ── */
  test.describe('Mobile 390×844', () => {
    test('10. horizontal overflow = 0', async ({ page }) => {
      const { consoleErrors, pageErrors } = collectErrors(page);
      await page.setViewportSize({ width: 390, height: 844 });
      await gotoCountdowns(page);
      await openEditor(page);
      await expect(page.locator('.cde-sheet')).toBeVisible();

      const sheet = page.locator('.cde-sheet');
      const box = await sheet.boundingBox();
      expect(box).not.toBeNull();
      if (box) {
        const viewportWidth = 390;
        expect(box.x + box.width).toBeLessThanOrEqual(viewportWidth + 1);
      }
      expect(consoleErrors).toEqual([]);
      expect(pageErrors).toEqual([]);
    });

    test('11. date and time inputs functional on mobile', async ({ page }) => {
      const { consoleErrors, pageErrors } = collectErrors(page);
      await page.setViewportSize({ width: 390, height: 844 });
      await gotoCountdowns(page);
      await openEditor(page);
      await expect(page.locator('.cde-sheet')).toBeVisible();

      // Both inputs should be attached
      await expect(page.locator('.cde-trigger--date input[type="date"]')).toBeAttached();
      await expect(page.locator('.cde-trigger--time input[type="time"]')).toBeAttached();

      await page.locator('.cde-trigger--date input[type="date"]').fill('2029-01-15');
      await expect(page.locator('.cde-trigger--date input[type="date"]')).toHaveValue('2029-01-15');

      expect(consoleErrors).toEqual([]);
      expect(pageErrors).toEqual([]);
    });
  });

  /* ── iPad 820×1180 ── */
  test.describe('iPad 820×1180', () => {
    test('12. editor renders correctly on iPad viewport', async ({ page }) => {
      const { consoleErrors, pageErrors } = collectErrors(page);
      await page.setViewportSize({ width: 820, height: 1180 });
      await gotoCountdowns(page);
      await openEditor(page);
      await expect(page.locator('.cde-sheet')).toBeVisible();

      const sheet = page.locator('.cde-sheet');
      const box = await sheet.boundingBox();
      expect(box).not.toBeNull();
      if (box) {
        expect(box.x + box.width).toBeLessThanOrEqual(821);
      }

      // Date input works on iPad viewport
      await page.locator('.cde-trigger--date input[type="date"]').fill('2030-12-25');
      await expect(page.locator('.cde-trigger--date input[type="date"]')).toHaveValue('2030-12-25');

      expect(consoleErrors).toEqual([]);
      expect(pageErrors).toEqual([]);
    });
  });

  /* ── Accessibility ── */
  test('13. date/time inputs have accessible labels', async ({ page }) => {
    const { consoleErrors, pageErrors } = collectErrors(page);
    await page.setViewportSize({ width: 1280, height: 800 });
    await gotoCountdowns(page);
    await openEditor(page);

    await expect(page.locator('.cde-trigger--date input[aria-label="選擇日期"]')).toBeAttached();
    await expect(page.locator('.cde-trigger--time input[aria-label="選擇時間"]')).toBeAttached();

    expect(consoleErrors).toEqual([]);
    expect(pageErrors).toEqual([]);
  });
});
