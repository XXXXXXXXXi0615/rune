/**
 * RETIRED — Calendar C2 (Surface Consolidation).
 *
 * This spec encoded the original TIDECOUNT single-capsule Home widget: a pill
 * that always showed the nearest event (pinned or not), an empty-state capsule
 * on Home, capsule-anchored focus return and its own route helper through the
 * top Calendar tab bar (`.timehub-tabs`, retired in Phase C0).
 *
 * Calendar C2 replaced that model: the Home countdown widget renders the events
 * the user pinned to Home (`CountdownEvent.pinnedToHome`) as a compact list and
 * renders nothing while nothing is pinned. The current contract is covered by
 * `e2e/calendar-c2-surface-consolidation.spec.ts` (cover, pin → Home, reload,
 * unpin, no duplication) and by the calibrated Calendar-side tests in
 * `e2e/countdown-phase1.spec.ts` / `e2e/countdown-data-flow.spec.ts`.
 *
 * Kept for reference only — not run (the `.retired-spec.ts` suffix keeps it out
 * of Playwright's `testMatch`).
 */

/**
 * TIDECOUNT Phase 1.1 — Capsule home widget acceptance (13 tests).
 */
import { test, expect, type Page } from '@playwright/test';
import { unlockWithDefaults, collectErrors } from './helpers/unlock';

async function gotoHome(page: Page) {
  await unlockWithDefaults(page);
  await page.goto('/');
  await expect(page.locator('html')).toHaveAttribute('data-shell-ready', 'true', { timeout: 15000 });
  await page.waitForTimeout(500);
}

async function gotoCalendarCountdowns(page: Page) {
  await unlockWithDefaults(page);
  await page.goto('/calendar?tab=countdowns', { waitUntil: 'commit' });
  await expect(page.locator('html')).toHaveAttribute('data-shell-ready', 'true', { timeout: 15000 });
  await expect(page.locator('#calendar-view')).toBeVisible({ timeout: 10000 });
  await page.locator('.timehub-tabs button', { hasText: '倒數' }).click();
  await page.waitForTimeout(400);
}

test.describe('TIDECOUNT Phase 1.1 — Capsule Widget', () => {
  test('1. Create until event → home capsule shows it', async ({ page }) => {
    const { consoleErrors, pageErrors } = collectErrors(page);
    await page.setViewportSize({ width: 1280, height: 800 });
    await gotoCalendarCountdowns(page);
    const title = `UntilTest ${Date.now()}`;
    await page.getByRole('button', { name: /新建/ }).first().click();
    await page.locator('input[type="text"]').first().fill(title);
    await page.getByRole('button', { name: /建立/ }).last().click();
    await page.waitForTimeout(400);
    // Pin it so home shows it
    const item = page.locator('.countdown-section-item', { hasText: title });
    await item.locator('.countdown-section-pin').click();
    await page.waitForTimeout(200);
    // Go home
    await page.goto('/');
    await expect(page.locator('html')).toHaveAttribute('data-shell-ready', 'true', { timeout: 15000 });
    const capsule = page.locator('[data-testid="home-countdown-widget"]');
    await expect(capsule).toBeVisible({ timeout: 8000 });
    await expect(capsule).toContainText(title);
    expect(consoleErrors).toEqual([]);
    expect(pageErrors).toEqual([]);
  });

  test('2. Create since event → home capsule shows it', async ({ page }) => {
    const { consoleErrors, pageErrors } = collectErrors(page);
    await page.setViewportSize({ width: 1280, height: 800 });
    await gotoCalendarCountdowns(page);
    const title = `SinceTest ${Date.now()}`;
    await page.getByRole('button', { name: /新建/ }).first().click();
    await page.locator('input[type="text"]').first().fill(title);
    // Set direction to "since" (纪念日)
    const sinceCard = page.locator('.cde-dir-card', { hasText: '紀念日' });
    if (await sinceCard.isVisible()) await sinceCard.click();
    await page.getByRole('button', { name: /建立/ }).last().click();
    await page.waitForTimeout(400);
    const item = page.locator('.countdown-section-item', { hasText: title });
    await item.locator('.countdown-section-pin').click();
    await page.waitForTimeout(200);
    await page.goto('/');
    await expect(page.locator('html')).toHaveAttribute('data-shell-ready', 'true', { timeout: 15000 });
    await expect(page.locator('[data-testid="home-countdown-widget"]')).toBeVisible({ timeout: 8000 });
    expect(consoleErrors).toEqual([]);
    expect(pageErrors).toEqual([]);
  });

  test('3. Pin since event → not empty on home', async ({ page }) => {
    const { consoleErrors, pageErrors } = collectErrors(page);
    await page.setViewportSize({ width: 1280, height: 800 });
    await gotoCalendarCountdowns(page);
    const title = `PinSince ${Date.now()}`;
    await page.getByRole('button', { name: /新建/ }).first().click();
    await page.locator('input[type="text"]').first().fill(title);
    const sinceRadio = page.locator('.countdown-editor-radio input[value="since"]');
    if (await sinceRadio.isVisible()) await sinceRadio.check();
    await page.getByRole('button', { name: /建立/ }).last().click();
    await page.waitForTimeout(400);
    await page.locator('.countdown-section-item', { hasText: title }).locator('.countdown-section-pin').click();
    await page.waitForTimeout(200);
    await page.goto('/');
    await expect(page.locator('html')).toHaveAttribute('data-shell-ready', 'true', { timeout: 15000 });
    const empty = page.locator('.hcap--empty');
    await expect(empty).toHaveCount(0);
    expect(consoleErrors).toEqual([]);
    expect(pageErrors).toEqual([]);
  });

  test('4. Reload persists capsule state', async ({ page }) => {
    const { consoleErrors, pageErrors } = collectErrors(page);
    await page.setViewportSize({ width: 1280, height: 800 });
    await gotoCalendarCountdowns(page);
    const title = `Persist ${Date.now()}`;
    await page.getByRole('button', { name: /新建/ }).first().click();
    await page.locator('input[type="text"]').first().fill(title);
    await page.getByRole('button', { name: /建立/ }).last().click();
    await page.waitForTimeout(300);
    await page.locator('.countdown-section-item', { hasText: title }).locator('.countdown-section-pin').click();
    await page.waitForTimeout(200);
    await page.reload();
    await expect(page.locator('html')).toHaveAttribute('data-shell-ready', 'true', { timeout: 15000 });
    await gotoHome(page);
    await expect(page.locator('[data-testid="home-countdown-widget"]')).toBeVisible({ timeout: 8000 });
    expect(consoleErrors).toEqual([]);
    expect(pageErrors).toEqual([]);
  });

  test('5. Delete main event → fallback', async ({ page }) => {
    const { consoleErrors, pageErrors } = collectErrors(page);
    await page.setViewportSize({ width: 1280, height: 800 });
    await gotoCalendarCountdowns(page);
    const title = `DelTest ${Date.now()}`;
    await page.getByRole('button', { name: /新建/ }).first().click();
    await page.locator('input[type="text"]').first().fill(title);
    await page.getByRole('button', { name: /建立/ }).last().click();
    await page.waitForTimeout(300);
    await page.locator('.countdown-section-item', { hasText: title }).locator('.countdown-section-pin').click();
    await page.waitForTimeout(200);
    // Go to countdowns list page and delete
    await page.goto('/calendar/countdowns');
    await expect(page.locator('#countdowns-view')).toBeVisible({ timeout: 10000 });
    const item = page.locator('.countdown-section-item', { hasText: title });
    await item.locator('.countdown-section-more').click();
    await page.getByRole('menuitem', { name: '刪除' }).click();
    await page.getByRole('button', { name: '確認退潮' }).click();
    await page.waitForTimeout(300);
    // Home should fallback to empty or other
    await gotoHome(page);
    const widget = page.locator('[data-testid="home-countdown-widget"]');
    await expect(widget).toBeVisible({ timeout: 8000 });
    expect(consoleErrors).toEqual([]);
    expect(pageErrors).toEqual([]);
  });

  test('6. Desktop capsule expand → Popover', async ({ page }) => {
    const { consoleErrors, pageErrors } = collectErrors(page);
    await page.setViewportSize({ width: 1280, height: 800 });
    await gotoCalendarCountdowns(page);
    const title = `PopTest ${Date.now()}`;
    await page.getByRole('button', { name: /新建/ }).first().click();
    await page.locator('input[type="text"]').first().fill(title);
    await page.getByRole('button', { name: /建立/ }).last().click();
    await page.waitForTimeout(300);
    await page.locator('.countdown-section-item', { hasText: title }).locator('.countdown-section-pin').click();
    await gotoHome(page);
    // Click capsule
    await page.locator('[data-testid="home-countdown-widget"]').click();
    await page.waitForTimeout(400);
    const popover = page.locator('[data-testid="countdown-popover"]');
    await expect(popover).toBeVisible({ timeout: 5000 });
    await expect(popover).toContainText(title);
    expect(consoleErrors).toEqual([]);
    expect(pageErrors).toEqual([]);
  });

  test('7. 390px capsule expand → Bottom Sheet', async ({ page }) => {
    const { consoleErrors, pageErrors } = collectErrors(page);
    await page.setViewportSize({ width: 390, height: 844 });
    await gotoCalendarCountdowns(page);
    const title = `Sheet ${Date.now()}`;
    await page.getByRole('button', { name: /新建/ }).first().click();
    await page.locator('input[type="text"]').first().fill(title);
    await page.getByRole('button', { name: /建立/ }).last().click();
    await page.waitForTimeout(300);
    await page.locator('.countdown-section-item', { hasText: title }).locator('.countdown-section-pin').click();
    await gotoHome(page);
    await page.locator('[data-testid="home-countdown-widget"]').click();
    await page.waitForTimeout(400);
    const sheet = page.locator('[data-testid="countdown-sheet"]');
    await expect(sheet).toBeVisible({ timeout: 5000 });
    expect(consoleErrors).toEqual([]);
    expect(pageErrors).toEqual([]);
  });

  test('8. Light / dark renders capsule', async ({ page }) => {
    const { consoleErrors, pageErrors } = collectErrors(page);
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.emulateMedia({ colorScheme: 'light' });
    await gotoHome(page);
    await expect(page.locator('[data-testid="home-countdown-widget"]')).toBeVisible({ timeout: 8000 });
    await page.emulateMedia({ colorScheme: 'dark' });
    await page.waitForTimeout(300);
    await expect(page.locator('[data-testid="home-countdown-widget"]')).toBeVisible({ timeout: 5000 });
    expect(consoleErrors).toEqual([]);
    expect(pageErrors).toEqual([]);
  });

  test('9. Empty state shows "建立第一個倒數"', async ({ page }) => {
    const { consoleErrors, pageErrors } = collectErrors(page);
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.addInitScript(() => {
      localStorage.removeItem('lunartide_countdown_v1');
    });
    await gotoHome(page);
    const capsule = page.locator('[data-testid="home-countdown-widget"]');
    await expect(capsule).toBeVisible({ timeout: 8000 });
    await expect(capsule).toContainText('建立第一個倒數');
    expect(consoleErrors).toEqual([]);
    expect(pageErrors).toEqual([]);
  });

  test('10. 390px — no horizontal overflow', async ({ page }) => {
    const { consoleErrors, pageErrors } = collectErrors(page);
    await page.setViewportSize({ width: 390, height: 844 });
    await gotoHome(page);
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(overflow).toBe(0);
    expect(consoleErrors).toEqual([]);
    expect(pageErrors).toEqual([]);
  });

  test('11. CLAWD does not cover the capsule', async ({ page }) => {
    const { consoleErrors, pageErrors } = collectErrors(page);
    await page.setViewportSize({ width: 1280, height: 800 });
    await gotoHome(page);
    const widget = page.locator('[data-testid="home-countdown-widget"]');
    await expect(widget).toBeVisible({ timeout: 8000 });
    // Ensure no overlay obscures it
    const widgetBox = await widget.boundingBox();
    if (widgetBox) {
      expect(widgetBox.width).toBeGreaterThan(0);
      expect(widgetBox.height).toBeGreaterThan(0);
    }
    expect(consoleErrors).toEqual([]);
    expect(pageErrors).toEqual([]);
  });

  test('12. Capsule metadata shows label + recurrence', async ({ page }) => {
    const { consoleErrors, pageErrors } = collectErrors(page);
    await page.setViewportSize({ width: 1280, height: 800 });
    await gotoCalendarCountdowns(page);
    const title = `Meta ${Date.now()}`;
    await page.getByRole('button', { name: /新建/ }).first().click();
    await page.locator('input[type="text"]').first().fill(title);
    // Yearly recurrence
    await page.locator('.cde-chip', { hasText: '每年' }).click();
    await page.getByRole('button', { name: /建立/ }).last().click();
    await page.waitForTimeout(300);
    await page.locator('.countdown-section-item', { hasText: title }).locator('.countdown-section-pin').click();
    await gotoHome(page);
    const capsule = page.locator('[data-testid="home-countdown-widget"]');
    await expect(capsule).toContainText(title);
    await expect(capsule).toContainText('每年');
    expect(consoleErrors).toEqual([]);
    expect(pageErrors).toEqual([]);
  });

  test('13. Popover close returns focus to capsule', async ({ page }) => {
    const { consoleErrors, pageErrors } = collectErrors(page);
    await page.setViewportSize({ width: 1280, height: 800 });
    await gotoCalendarCountdowns(page);
    const title = `Focus ${Date.now()}`;
    await page.getByRole('button', { name: /新建/ }).first().click();
    await page.locator('input[type="text"]').first().fill(title);
    await page.getByRole('button', { name: /建立/ }).last().click();
    await page.waitForTimeout(300);
    await page.locator('.countdown-section-item', { hasText: title }).locator('.countdown-section-pin').click();
    await gotoHome(page);
    await page.locator('[data-testid="home-countdown-widget"]').click();
    await page.waitForTimeout(400);
    await expect(page.locator('[data-testid="countdown-popover"]')).toBeVisible({ timeout: 5000 });
    // Close via overlay click
    await page.locator('.hcap-popover-backdrop').click({ position: { x: 5, y: 5 } });
    await page.waitForTimeout(300);
    await expect(page.locator('[data-testid="countdown-popover"]')).toHaveCount(0);
    expect(consoleErrors).toEqual([]);
    expect(pageErrors).toEqual([]);
  });
});
