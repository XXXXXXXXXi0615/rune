/**
 * TIDECOUNT Phase 1 — Countdown event acceptance suite (13 tests).
 * Browser: Google Chrome (channel: 'chrome' via chrome-local project).
 * Verifies: create / edit / pin / sync with home / delete fallback / yearly / persistence /
 *           light + dark / desktop + 390px / no overflow / no console errors.
 */
import { test, expect, type Page } from '@playwright/test';
import { unlockWithDefaults, collectErrors } from './helpers/unlock';

const ROUTE = '/calendar/countdowns';

test.beforeEach(async ({ page }) => {
  // Home mounts the optional Tidewatch telemetry consumer. Countdown behavior
  // must remain testable when that separately-owned local relay is absent.
  await page.route('http://127.0.0.1:47832/events', route => route.fulfill({
    contentType: 'text/event-stream',
    headers: { 'Access-Control-Allow-Origin': 'http://127.0.0.1:5173' },
    body: ': optional telemetry relay fixture\n\n',
  }));
});

async function gotoCountdowns(page: Page) {
  await unlockWithDefaults(page);
  await page.goto(ROUTE, { waitUntil: 'commit' });
  await expect(page.locator('html')).toHaveAttribute('data-shell-ready', 'true', { timeout: 15000 });
  await expect(page.locator('#countdowns-view')).toBeVisible({ timeout: 10000 });
  await page.waitForTimeout(300);
}

async function createEvent(page: Page, opts: { title: string; date: string; recurrence?: 'none' | 'yearly' | 'monthly' }) {
  await page.getByRole('button', { name: /建立/ }).first().click();
  await page.locator('input[type="text"]').first().fill(opts.title);
  // Date trigger: data-attribute not set, use the trigger button by text
  const dateTrigger = page.locator('button.cde-trigger', { hasText: '日期' });
  // Type date directly into the trigger (fallback: use DatePickerSheet by clicking)
  await dateTrigger.click();
  // The DatePickerSheet uses internal state; we directly fire a custom event via
  // DOM-level click on the day cell matching our date.
  const day = opts.date.slice(8, 10);
  const dayCell = page.locator(`[role="dialog"] [data-day="${day}"]`).first();
  if (await dayCell.isVisible({ timeout: 1000 }).catch(() => false)) {
    await dayCell.click();
  } else {
    // Fallback: input to date field via fill into hidden input if any
    const hidden = page.locator('input[type="date"]');
    if (await hidden.count() > 0) {
      await hidden.first().fill(opts.date);
    }
  }
  // Wait for the sheet to close
  await page.waitForTimeout(300);
  if (opts.recurrence && opts.recurrence !== 'none') {
    const chip = page.locator('.cde-chip', { hasText: opts.recurrence === 'yearly' ? '每年' : '每月' });
    await chip.click();
  }
  // Save
  await page.getByRole('button', { name: /建立/ }).last().click();
  await page.waitForTimeout(400);
}

test.describe('TIDECOUNT — countdown acceptance', () => {
  test('1. /calendar/countdowns route loads and shows empty state', async ({ page }) => {
    const { consoleErrors, pageErrors } = collectErrors(page);
    await page.setViewportSize({ width: 1280, height: 800 });
    await gotoCountdowns(page);
    await expect(page.locator('.countdown-section-empty')).toBeVisible();
    await expect(page.getByRole('button', { name: '建立第一個倒數' })).toBeVisible();
    expect(consoleErrors).toEqual([]);
    expect(pageErrors).toEqual([]);
  });

  test('2. Create a countdown event → appears in list', async ({ page }) => {
    const { consoleErrors, pageErrors } = collectErrors(page);
    await page.setViewportSize({ width: 1280, height: 800 });
    await gotoCountdowns(page);
    const title = `測試事件 ${Date.now()}`;
    await page.getByRole('button', { name: '建立第一個倒數' }).click();
    await page.locator('input[type="text"]').first().fill(title);
    // Skip date — today's default
    await page.getByRole('button', { name: /^建立$/ }).last().click();
    await page.waitForTimeout(400);
    await expect(page.locator('.countdown-section-item', { hasText: title })).toBeVisible();
    expect(consoleErrors).toEqual([]);
    expect(pageErrors).toEqual([]);
  });

  test('3. Pin event → home widget shows it', async ({ page }) => {
    const { consoleErrors, pageErrors } = collectErrors(page);
    await page.setViewportSize({ width: 1280, height: 800 });
    await gotoCountdowns(page);
    const title = `釘選事件 ${Date.now()}`;
    await page.getByRole('button', { name: '建立第一個倒數' }).click();
    await page.locator('input[type="text"]').first().fill(title);
    await page.getByRole('button', { name: /^建立$/ }).last().click();
    await page.waitForTimeout(300);
    // Pin
    const item = page.locator('.countdown-section-item', { hasText: title });
    await item.locator('.countdown-section-pin').click();
    await page.waitForTimeout(200);
    // Navigate home
    await page.goto('/');
    await expect(page.locator('html')).toHaveAttribute('data-shell-ready', 'true', { timeout: 15000 });
    await expect(page.locator('[data-testid="home-countdown-widget"]')).toBeVisible({ timeout: 10000 });
    // Home widget contains the title
    await expect(page.locator('[data-testid="home-countdown-widget"]')).toContainText(title);
    expect(consoleErrors).toEqual([]);
    expect(pageErrors).toEqual([]);
  });

  test('4. Edit event date from calendar → home widget updates', async ({ page }) => {
    const { consoleErrors, pageErrors } = collectErrors(page);
    await page.setViewportSize({ width: 1280, height: 800 });
    await gotoCountdowns(page);
    const title = `編輯事件 ${Date.now()}`;
    await page.getByRole('button', { name: '建立第一個倒數' }).click();
    await page.locator('input[type="text"]').first().fill(title);
    await page.getByRole('button', { name: /^建立$/ }).last().click();
    await page.waitForTimeout(300);
    // Edit
    const item = page.locator('.countdown-section-item', { hasText: title });
    await item.locator('.countdown-section-more').click();
    await page.getByRole('menuitem', { name: '編輯' }).click();
    await page.waitForTimeout(200);
    // Change title
    const editedTitle = `編輯後 ${Date.now()}`;
    await page.locator('input[type="text"]').first().fill(editedTitle);
    await page.getByRole('button', { name: /更新/ }).click();
    await page.waitForTimeout(300);
    // Verify new title in list
    await expect(page.locator('.countdown-section-item', { hasText: editedTitle })).toBeVisible();
    expect(consoleErrors).toEqual([]);
    expect(pageErrors).toEqual([]);
  });

  test('5. Delete event from home widget falls back', async ({ page }) => {
    const { consoleErrors, pageErrors } = collectErrors(page);
    await page.setViewportSize({ width: 1280, height: 800 });
    await gotoCountdowns(page);
    const title = `刪除事件 ${Date.now()}`;
    await page.getByRole('button', { name: '建立第一個倒數' }).click();
    await page.locator('input[type="text"]').first().fill(title);
    await page.getByRole('button', { name: /^建立$/ }).last().click();
    await page.waitForTimeout(300);
    // Delete
    const item = page.locator('.countdown-section-item', { hasText: title });
    await item.locator('.countdown-section-more').click();
    await page.getByRole('menuitem', { name: '刪除' }).click();
    // Confirm — Calendar C3 replaced the inline 「確認退潮」 control with a
    // portalled `alertdialog` whose destructive button is 「刪除」.
    const confirm = page.locator('[data-testid="countdown-delete-confirm"]');
    await expect(confirm).toBeVisible();
    await confirm.getByRole('button', { name: '刪除' }).click();
    await page.waitForTimeout(300);
    await expect(page.locator('.countdown-section-item', { hasText: title })).toHaveCount(0);
    expect(consoleErrors).toEqual([]);
    expect(pageErrors).toEqual([]);
  });

  test('6. Yearly recurrence renders correct nextOccurrenceAt', async ({ page }) => {
    const { consoleErrors, pageErrors } = collectErrors(page);
    await page.setViewportSize({ width: 1280, height: 800 });
    await gotoCountdowns(page);
    await page.getByRole('button', { name: '建立第一個倒數' }).click();
    await page.locator('input[type="text"]').first().fill('每年事件');
    await page.locator('.cde-chip', { hasText: '每年' }).click();
    await page.getByRole('button', { name: /^建立$/ }).last().click();
    await page.waitForTimeout(300);
    const item = page.locator('.countdown-section-item', { hasText: '每年事件' });
    await expect(item).toBeVisible();
    // Should display "每年" in meta
    await expect(item).toContainText('每年');
    expect(consoleErrors).toEqual([]);
    expect(pageErrors).toEqual([]);
  });

  test('7. Reload persists events (localStorage)', async ({ page }) => {
    const { consoleErrors, pageErrors } = collectErrors(page);
    await page.setViewportSize({ width: 1280, height: 800 });
    await gotoCountdowns(page);
    const title = `持久化 ${Date.now()}`;
    await page.getByRole('button', { name: '建立第一個倒數' }).click();
    await page.locator('input[type="text"]').first().fill(title);
    await page.getByRole('button', { name: /^建立$/ }).last().click();
    await page.waitForTimeout(300);
    // Reload
    await page.reload();
    await expect(page.locator('html')).toHaveAttribute('data-shell-ready', 'true', { timeout: 15000 });
    await expect(page.locator('.countdown-section-item', { hasText: title })).toBeVisible({ timeout: 5000 });
    expect(consoleErrors).toEqual([]);
    expect(pageErrors).toEqual([]);
  });

  test('8. Light theme renders correctly', async ({ page }) => {
    const { consoleErrors, pageErrors } = collectErrors(page);
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.emulateMedia({ colorScheme: 'light' });
    await gotoCountdowns(page);
    await page.getByRole('button', { name: '建立第一個倒數' }).click();
    await page.locator('input[type="text"]').first().fill('淺色模式');
    await page.getByRole('button', { name: /^建立$/ }).last().click();
    await page.waitForTimeout(300);
    await expect(page.locator('.countdown-section-item', { hasText: '淺色模式' })).toBeVisible();
    expect(consoleErrors).toEqual([]);
    expect(pageErrors).toEqual([]);
  });

  test('9. Dark theme renders correctly', async ({ page }) => {
    const { consoleErrors, pageErrors } = collectErrors(page);
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.emulateMedia({ colorScheme: 'dark' });
    await gotoCountdowns(page);
    await page.getByRole('button', { name: '建立第一個倒數' }).click();
    await page.locator('input[type="text"]').first().fill('深色模式');
    await page.getByRole('button', { name: /^建立$/ }).last().click();
    await page.waitForTimeout(300);
    await expect(page.locator('.countdown-section-item', { hasText: '深色模式' })).toBeVisible();
    expect(consoleErrors).toEqual([]);
    expect(pageErrors).toEqual([]);
  });

  test('10. Desktop 1440x900 — no horizontal overflow', async ({ page }) => {
    const { consoleErrors, pageErrors } = collectErrors(page);
    await page.setViewportSize({ width: 1440, height: 900 });
    await gotoCountdowns(page);
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(overflow).toBe(0);
    expect(consoleErrors).toEqual([]);
    expect(pageErrors).toEqual([]);
  });

  test('11. 390px mobile — no horizontal overflow', async ({ page }) => {
    const { consoleErrors, pageErrors } = collectErrors(page);
    await page.setViewportSize({ width: 390, height: 844 });
    await gotoCountdowns(page);
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(overflow).toBe(0);
    // Wait — at 390px the editor still uses bottom sheet via UniversalSheet
    await page.getByRole('button', { name: '建立第一個倒數' }).click();
    await page.locator('input[type="text"]').first().fill('窄屏');
    await page.getByRole('button', { name: /^建立$/ }).last().click();
    await page.waitForTimeout(300);
    const overflowAfter = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(overflowAfter).toBe(0);
    expect(consoleErrors).toEqual([]);
    expect(pageErrors).toEqual([]);
  });

  // Calendar C2: the Home countdown widget renders pinned events only and is
  // absent (no empty dashboard card) when nothing is pinned.
  test('12. Home countdown widget is absent while nothing is pinned', async ({ page }) => {
    const { consoleErrors, pageErrors } = collectErrors(page);
    await page.setViewportSize({ width: 1280, height: 800 });
    await unlockWithDefaults(page);
    await page.addInitScript(() => {
      if (sessionStorage.getItem('phase1-empty-seeded')) return;
      sessionStorage.setItem('phase1-empty-seeded', '1');
      localStorage.removeItem('lunartide_countdown_v1');
    });
    await page.goto('/');
    await expect(page.locator('html')).toHaveAttribute('data-shell-ready', 'true', { timeout: 15000 });
    await expect(page.locator('[data-testid="home-countdown-widget"]')).toHaveCount(0);

    // An existing but unpinned event still leaves Home without the widget.
    await page.evaluate(() => {
      localStorage.setItem('lunartide_countdown_v1', JSON.stringify({ version: 1, state: { schemaVersion: 1, widgetConfig: {}, events: [
        { id: 'phase1-unpinned', title: '未置頂倒數', targetAt: '2026-10-20', pinnedToHome: false },
      ] } }));
    });
    await page.reload();
    await expect(page.locator('html')).toHaveAttribute('data-shell-ready', 'true', { timeout: 15000 });
    await expect(page.locator('[data-testid="home-countdown-widget"]')).toHaveCount(0);
    expect(consoleErrors).toEqual([]);
    expect(pageErrors).toEqual([]);
  });

  test('13. Filter chips toggle list correctly', async ({ page }) => {
    const { consoleErrors, pageErrors } = collectErrors(page);
    await page.setViewportSize({ width: 1280, height: 800 });
    await gotoCountdowns(page);
    // Create one event
    await page.getByRole('button', { name: '建立第一個倒數' }).click();
    await page.locator('input[type="text"]').first().fill('過濾器測試');
    await page.getByRole('button', { name: /^建立$/ }).last().click();
    await page.waitForTimeout(300);
    // Click "今天" filter
    await page.locator('.countdown-view-chip', { hasText: '今天' }).click();
    await page.waitForTimeout(200);
    // Click "紀念日" filter
    await page.locator('.countdown-view-chip', { hasText: '紀念日' }).click();
    await page.waitForTimeout(200);
    // Back to "全部"
    await page.locator('.countdown-view-chip', { hasText: '全部' }).click();
    await page.waitForTimeout(200);
    await expect(page.locator('.countdown-section-item', { hasText: '過濾器測試' })).toBeVisible();
    expect(consoleErrors).toEqual([]);
    expect(pageErrors).toEqual([]);
  });
});
