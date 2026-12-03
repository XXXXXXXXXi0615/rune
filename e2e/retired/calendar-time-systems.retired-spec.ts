/**
 * RETIRED — Calendar C4 cleanup (the phase only *found* this; the breakage
 * predates it).
 *
 * This spec's subject is the Calendar "unified tabs" workspace: a top-level
 * tab strip (`.calendar-workspace-tabs`) with 概覽 / 日程 / 週期 / 身體 tabs, a
 * per-tab timezone notice, and a day projection anchored to those tabs.
 *
 * That tab system no longer exists. Phase C0 retired the top Calendar tab bar
 * (`.timehub-tabs`) and Phase C3 replaced the workspace tabs with the Day
 * Inspector — a single utility rail + one panel instance. Verified on the day of
 * retirement: `.calendar-workspace-tabs`, `.timezone-notice` and
 * `[data-testid="calendar-quest-projection"]` appear **nowhere** in `src`
 * (only dead CSS rules survive for some of them).
 *
 * State at retirement (Chromium, --workers=1): **6 failed / 4 passed**, and all
 * six failures are locator waits on the three absent selectors above — none is a
 * behavioural assertion.
 *
 * The four that still passed are generic and could be re-homed if someone wants
 * the coverage back — they need a new host spec, not a patch here:
 *   2.  `.cal-grid` visible on /calendar
 *   4b. the date-context menu offers only 新增日程 + 記錄生理周期
 *   7.  desktop light/dark renders without console errors
 *   8.  390px — no horizontal overflow
 *
 * Kept for reference only — not run (the `.retired-spec.ts` suffix keeps it out
 * of Playwright's default `testMatch`, which requires `*.spec.ts`).
 *
 * Original header:
 * Calendar Time Systems Unification — acceptance suite.
 * Browser: Google Chrome (channel: 'chrome' via chrome-local project).
 */
import { test, expect, type Page } from '@playwright/test';
import { unlockWithDefaults, collectErrors } from './helpers/unlock';

async function gotoCalendar(page: Page) {
  await unlockWithDefaults(page);
  await page.goto('/calendar', { waitUntil: 'commit' });
  await expect(page.locator('html')).toHaveAttribute('data-shell-ready', 'true', { timeout: 15000 });
  // Boot splash must be gone before any layout measurement (webkit runs slower)
  await expect(page.locator('#pre-splash')).toHaveCount(0, { timeout: 15000 });
  await expect(page.locator('#calendar-view')).toBeVisible({ timeout: 10000 });
  await page.waitForTimeout(400);
}

test.describe('Calendar Time Systems — unified tabs', () => {
  test('1. Calendar has 4 tabs, no 待辦 tab', async ({ page }) => {
    const { consoleErrors, pageErrors } = collectErrors(page);
    await page.setViewportSize({ width: 1280, height: 800 });
    await gotoCalendar(page);
    const tabs = page.locator('.calendar-workspace-tabs button[role="tab"]');
    await expect(tabs).toHaveCount(4);
    const labels = await tabs.allTextContents();
    // Phase 3: single workspace navigation — no duplicate Health tab system
    expect(labels.some((l) => l.startsWith('概覽'))).toBe(true);
    expect(labels.some((l) => l.startsWith('日程'))).toBe(true);
    expect(labels.some((l) => l.startsWith('週期'))).toBe(true);
    expect(labels.some((l) => l.startsWith('身體'))).toBe(true);
    expect(labels.some((l) => l.startsWith('飲食'))).toBe(false);
    // TIDEQUEST owns tasks; Calendar has no independent todo tab
    expect(labels.some((l) => l.startsWith('待辦'))).toBe(false);
    expect(consoleErrors).toEqual([]);
    expect(pageErrors).toEqual([]);
  });

  test('2. 行程 tab shows calendar grid', async ({ page }) => {
    const { consoleErrors, pageErrors } = collectErrors(page);
    await page.setViewportSize({ width: 1280, height: 800 });
    await gotoCalendar(page);
    // Phase 3: the calendar grid is always visible above the workspace
    await expect(page.locator('.cal-grid')).toBeVisible();
    expect(consoleErrors).toEqual([]);
    expect(pageErrors).toEqual([]);
  });

  test('3. 倒數 tab shows countdown section', async ({ page }) => {
    const { consoleErrors, pageErrors } = collectErrors(page);
    await page.setViewportSize({ width: 1280, height: 800 });
    await gotoCalendar(page);
    await page.locator('.calendar-workspace-tabs button', { hasText: '日程' }).click();
    await page.waitForTimeout(300);
    await expect(page.locator('[data-testid="countdown-section"]')).toBeVisible({ timeout: 5000 });
    await expect(page.locator('.timezone-notice')).toBeVisible();
    expect(consoleErrors).toEqual([]);
    expect(pageErrors).toEqual([]);
  });

  test('4. TIDEQUEST day projection: 查看全部 → /quests (browse, not create)', async ({ page }) => {
    const { consoleErrors, pageErrors } = collectErrors(page);
    await page.setViewportSize({ width: 1280, height: 800 });
    await gotoCalendar(page);
    const projection = page.locator('[data-testid="calendar-quest-projection"]');
    await expect(projection).toBeVisible({ timeout: 5000 });
    await projection.getByRole('button', { name: '查看全部' }).click();
    await expect.poll(() => new URL(page.url()).pathname).toBe('/quests');
    await expect(page.locator('[data-testid="quest-page-root"]')).toBeVisible({ timeout: 10000 });
    expect(consoleErrors).toEqual([]);
    expect(pageErrors).toEqual([]);
  });

  test('4b. Calendar date context offers only schedule and period actions', async ({ page }) => {
    const { consoleErrors, pageErrors } = collectErrors(page);
    await page.setViewportSize({ width: 1280, height: 800 });
    await gotoCalendar(page);
    await page.locator('.cal-day.today').click({ button: 'right' });
    const dialog = page.getByRole('dialog', { name: '選擇日期操作' });
    await expect(dialog).toBeVisible();
    await expect(dialog.getByText('新增日程', { exact: true })).toBeVisible();
    await expect(dialog.getByText('記錄生理周期', { exact: true })).toBeVisible();
    await expect(dialog.getByText('新增時光')).toHaveCount(0);
    await expect(dialog.getByText('新增事件')).toHaveCount(0);
    await expect(dialog.getByText('新建任務')).toHaveCount(0);
    expect(consoleErrors).toEqual([]);
    expect(pageErrors).toEqual([]);
  });

  test('5. 打卡 tab shows check-in summary', async ({ page }) => {
    const { consoleErrors, pageErrors } = collectErrors(page);
    await page.setViewportSize({ width: 1280, height: 800 });
    await gotoCalendar(page);
    await page.locator('.calendar-workspace-tabs button', { hasText: '概覽' }).click();
    await page.waitForTimeout(300);
    await expect(page.locator('.timehub-board', { hasText: 'Rune 打卡' })).toBeVisible({ timeout: 5000 });
    expect(consoleErrors).toEqual([]);
    expect(pageErrors).toEqual([]);
  });

  test('6. 回顧 tab shows placeholder', async ({ page }) => {
    const { consoleErrors, pageErrors } = collectErrors(page);
    await page.setViewportSize({ width: 1280, height: 800 });
    await gotoCalendar(page);
    await page.locator('.calendar-workspace-tabs button', { hasText: '概覽' }).click();
    await page.waitForTimeout(300);
    await expect(page.locator('.timehub-board', { hasText: '回顧功能即將到來' })).toBeVisible({ timeout: 5000 });
    expect(consoleErrors).toEqual([]);
    expect(pageErrors).toEqual([]);
  });

  test('7. Desktop light/dark renders without error', async ({ page }) => {
    const { consoleErrors, pageErrors } = collectErrors(page);
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.emulateMedia({ colorScheme: 'light' });
    await gotoCalendar(page);
    await expect(page.locator('#calendar-view')).toBeVisible();
    await page.emulateMedia({ colorScheme: 'dark' });
    await page.waitForTimeout(200);
    await expect(page.locator('#calendar-view')).toBeVisible();
    expect(consoleErrors).toEqual([]);
    expect(pageErrors).toEqual([]);
  });

  test('8. 390px — no horizontal overflow', async ({ page }) => {
    const { consoleErrors, pageErrors } = collectErrors(page);
    await page.setViewportSize({ width: 390, height: 844 });
    await gotoCalendar(page);
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(overflow).toBe(0);
    expect(consoleErrors).toEqual([]);
    expect(pageErrors).toEqual([]);
  });

  test('9. Timezone notice shows on countdown tab', async ({ page }) => {
    const { consoleErrors, pageErrors } = collectErrors(page);
    await page.setViewportSize({ width: 1280, height: 800 });
    await gotoCalendar(page);
    await page.locator('.calendar-workspace-tabs button', { hasText: '日程' }).click();
    await page.waitForTimeout(300);
    await expect(page.locator('.timezone-notice')).toBeVisible();
    await expect(page.locator('.timezone-notice')).toContainText('裝置時區');
    expect(consoleErrors).toEqual([]);
    expect(pageErrors).toEqual([]);
  });
});
