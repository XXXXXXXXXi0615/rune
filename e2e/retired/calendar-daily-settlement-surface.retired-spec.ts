/**
 * RETIRED — Calendar C2 (Surface Consolidation).
 *
 * This spec exercised the Day Inspector 結算 mode (`SettlementSummarySlot` /
 * `settlement-summary-slot`, 結算今天 / 查看票根, the 今日結算票根 dialog), which
 * C2 removed together with the 結算 rail entry. The canonical settlement data
 * contract (immutable revisions, linking, storage) is covered by
 * `src/features/calendar/dailySettlement.test.ts`; the runtime absence of the
 * retired surface is asserted by `e2e/calendar-day-inspector-phase3a2.spec.ts`
 * (test E) and `e2e/calendar-shell-cleanup-c0.spec.ts`.
 *
 * Kept for reference only — not run (Playwright's `testDir` does not include
 * `e2e/retired`).
 */

import { expect, test, type Page } from '@playwright/test';
import { unlockWithDefaults } from './helpers/unlock';

/**
 * Calendar Daily Settlement — canonical contract, presented inside the
 * Day Inspector 結算 mode (Phase 3A-2 relocated the Phase 1 presentation from
 * the lower content flow; the data contract is unchanged).
 *
 * Locked here: create/persist, stale detection, immutable revision chain
 * (previousReceiptId + untouched prior snapshot), future-date guard, the
 * receipt artifact strings, and the inspector presentation contract.
 */

async function boot(page: Page, date = '2026-09-15', viewport: { width: number; height: number } = { width: 1280, height: 800 }) {
  await unlockWithDefaults(page);
  await page.addInitScript(({ date }) => {
    if (!sessionStorage.getItem('daily-settlement-seeded')) {
      localStorage.removeItem('lunartide-calendar-daily-settlements-v1');
      sessionStorage.setItem('daily-settlement-seeded', 'true');
    }
    localStorage.setItem('lunartide-quests', JSON.stringify({ version: 1, state: { questMigrationVersion: 1, mainQuestByDate: {}, quests: [
      { id: 'done', title: '完成項', priority: 'medium', status: 'completed', dueAt: `${date}T08:00:00+08:00`, subtasks: [], focusedMinutes: 0, linkedFocusSessionIds: [], rewardTier: 'normal', source: 'manual', createdAt: `${date}T01:00:00Z`, updatedAt: `${date}T02:00:00Z` },
      { id: 'open', title: '未完成項', priority: 'medium', status: 'available', dueAt: `${date}T09:00:00+08:00`, subtasks: [], focusedMinutes: 0, linkedFocusSessionIds: [], rewardTier: 'normal', source: 'manual', createdAt: `${date}T01:00:00Z`, updatedAt: `${date}T02:00:00Z` },
    ] } }));
  }, { date });
  await page.setViewportSize(viewport);
  await page.goto(`/calendar?date=${date}&view=settlement`);
  await expect(page.locator('#pre-splash')).toHaveCount(0, { timeout: 15_000 });
  await expect(page.getByTestId('settlement-summary-slot')).toBeVisible({ timeout: 15_000 });
}

test('creates, persists, detects stale sources and appends an immutable revision', async ({ page }) => {
  const errors: string[] = [];
  page.on('console', (message) => { if (message.type() === 'error') errors.push(message.text()); });
  page.on('pageerror', (error) => errors.push(error.message));
  await boot(page);
  const summary = page.getByTestId('settlement-summary-slot');
  await expect(summary).toContainText('今天尚未結算。');
  await expect(summary.getByTestId('settlement-summary-lines')).toContainText('—');
  await summary.getByRole('button', { name: '結算今天' }).click();
  const dialog = page.getByRole('dialog', { name: '今日結算票根' });
  await expect(dialog).toContainText('RUNE · 今日結算');
  await expect(dialog).toContainText('完成 1 · 未完成 1');
  await expect(dialog).not.toContainText(/MOONDIET|Nutrition|Protein|Carbs|Fat|Meal|kcal/i);
  await expect(dialog.getByRole('button', { name: '查看完整票根' })).toHaveCount(0);
  await dialog.getByRole('button', { name: '關閉' }).click();
  await page.reload();
  await expect(page.locator('#pre-splash')).toHaveCount(0, { timeout: 15_000 });
  await expect(summary).toContainText('今日已結算');
  await expect(summary.getByTestId('settlement-summary-revision')).toHaveText('RECEIPT #1');

  // complete the outstanding quest in the 日程 mode, then return to 結算 → stale
  await page.getByRole('navigation', { name: '日曆工具' }).getByRole('button', { name: '日程' }).click();
  await page.getByRole('button', { name: '完成：未完成項' }).click();
  await page.getByRole('navigation', { name: '日曆工具' }).getByRole('button', { name: '結算' }).click();
  await expect(summary).toContainText('今日資料在結算後有變更。');
  await summary.getByRole('button', { name: '查看原結算' }).click();
  await expect(dialog).toContainText('完成 1 · 未完成 1');
  await dialog.getByRole('button', { name: '關閉' }).click();
  await summary.getByRole('button', { name: '重新結算' }).click();
  await expect(dialog).toContainText('RECEIPT #2');
  await expect(dialog).toContainText('完成 2 · 未完成 0');
  const stored = await page.evaluate(() => JSON.parse(localStorage.getItem('lunartide-calendar-daily-settlements-v1') || '{}'));
  expect(stored.receipts).toHaveLength(2);
  expect(stored.receipts[1].previousReceiptId).toBe(stored.receipts[0].id);
  expect(stored.receipts[0].snapshot.lines[0].value).toBe('完成 1 · 未完成 1');
  expect(await page.evaluate(() => localStorage.getItem('lunartide-calendar-daily-settlements-v1'))).not.toContain('MoonDiet');
  expect(errors).toEqual([]);
});

test('future dates cannot be settled', async ({ page }) => {
  await boot(page, '2099-01-01');
  const summary = page.getByTestId('settlement-summary-slot');
  await expect(summary).toContainText('尚未到這一天。');
  await expect(summary.getByRole('button', { name: '結算今天' })).toHaveCount(0);
  await expect(summary.getByTestId('settlement-summary-lines')).toHaveCount(0);
});

const VIEWPORTS = [{ width: 360, height: 800 }, { width: 390, height: 844 }, { width: 430, height: 932 }, { width: 1440, height: 900 }];

for (const viewport of VIEWPORTS) {
  test(`${viewport.width}x${viewport.height}: settlement lives in the Day Inspector with no legacy lower block`, async ({ page }) => {
    const errors: string[] = [];
    page.on('console', (message) => { if (message.type() === 'error') errors.push(message.text()); });
    page.on('pageerror', (error) => errors.push(error.message));
    await boot(page, '2026-09-15', viewport);
    const summary = page.getByTestId('settlement-summary-slot');

    // Retired lower-content presentation is structurally absent.
    expect(await page.evaluate(() => ({
      strip: document.querySelectorAll('.calendar-selected-day-strip').length,
      lowerTodo: document.querySelectorAll('.calendar-main-stage > .calendar-todo-list').length,
      section: document.querySelectorAll('[data-testid="daily-settlement-section"]').length,
    }))).toEqual({ strip: 0, lowerTodo: 0, section: 0 });

    const geometry = await summary.evaluate((node) => {
      const rect = node.getBoundingClientRect();
      const style = getComputedStyle(node);
      const button = node.querySelector('button')!.getBoundingClientRect();
      return {
        width: rect.width, x: rect.x, right: rect.right,
        position: style.position,
        buttonHeight: button.height,
        horizontalOverflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
      };
    });
    expect(geometry.position).toBe('static');
    expect(geometry.buttonHeight).toBeGreaterThanOrEqual(44);
    expect(geometry.horizontalOverflow).toBeLessThanOrEqual(0);

    // Sheet presentation (phone frames / 430px frame at 900): full-width bottom sheet,
    // with the summary inset by the panel body padding.
    if (viewport.width < 1024) {
      const sheet = page.locator('.mobile-shell-overlay--sheet.calendar-inspector-sheet');
      await expect(sheet).toBeVisible();
      const panelBox = await sheet.getByTestId('calendar-utility-panel').boundingBox();
      expect(panelBox).not.toBeNull();
      expect(Math.abs(panelBox!.x)).toBeLessThanOrEqual(1);
      expect(Math.abs(panelBox!.x + panelBox!.width - viewport.width)).toBeLessThanOrEqual(1);
      expect(geometry.x).toBeGreaterThanOrEqual(panelBox!.x);
      expect(geometry.right).toBeLessThanOrEqual(panelBox!.x + panelBox!.width + 1);
    } else {
      // Docked pane: the summary stays inside the inspector column.
      const panel = page.getByTestId('calendar-utility-panel');
      const panelBox = await panel.boundingBox();
      expect(panelBox).not.toBeNull();
      expect(geometry.x).toBeGreaterThanOrEqual(panelBox!.x);
      expect(geometry.right).toBeLessThanOrEqual(panelBox!.x + panelBox!.width + 1);
    }

    // The receipt artifact keeps its presentation: fixed overlay, compact then full.
    await summary.getByRole('button', { name: '結算今天' }).click();
    const dialog = page.getByRole('dialog', { name: '今日結算票根' });
    await expect(dialog).toBeVisible();
    const dialogRect = await dialog.evaluate((node) => {
      const rect = node.getBoundingClientRect();
      return { x: Math.round(rect.x), y: Math.round(rect.y), w: Math.round(rect.width), h: Math.round(rect.height) };
    });
    expect(dialogRect.x).toBeGreaterThanOrEqual(0);
    expect(dialogRect.y).toBeGreaterThanOrEqual(0);
    expect(dialogRect.w).toBeLessThanOrEqual(viewport.width);
    expect(dialogRect.h).toBeLessThanOrEqual(viewport.height);
    await expect(dialog.getByRole('button', { name: '查看完整票根' })).toHaveCount(0);
    await expect(dialog.locator('.daily-settlement-receipt')).toBeVisible();
    await dialog.getByRole('button', { name: '關閉' }).click();
    await expect(dialog).toHaveCount(0);
    expect(errors).toEqual([]);
  });
}
