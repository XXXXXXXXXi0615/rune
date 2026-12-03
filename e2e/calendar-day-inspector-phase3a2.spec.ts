import { expect, test, type Page } from '@playwright/test';
import { unlockWithDefaults } from './helpers/unlock';

/**
 * Rune Calendar Phase 3A-2 — Day Inspector content integration acceptance.
 *
 * A. one canonical selectedDate source       B. mode switching never moves the date
 * C. canvas scene shows in the Quick Float   D. in-place canvas edit/save/reload
 * E. C2: the retired settlement rail surface H. schedule/period/body/life intact
 * I. legacy lower presentation retired       J. 390/430 no horizontal overflow
 * K. runtime console errors = 0              L. gates (typecheck/build/tests) run in CI
 *
 * Calendar C2 supersedes C/D (the Full Canvas workspace is retired) and E/F/G
 * (the 結算 rail surface is retired — the immutable snapshot contract is covered
 * by `src/features/calendar/dailySettlement.test.ts`).
 */

const EVIDENCE = 'docs/reports/evidence/calendar-phase3a2';

async function boot(page: Page, path = '/calendar?date=2026-09-12&view=schedule', viewport = { width: 1440, height: 900 }, theme: 'light' | 'dark' = 'dark') {
  const errors: string[] = [];
  page.on('console', (message) => { if (message.type() === 'error') errors.push(message.text()); });
  page.on('pageerror', (error) => errors.push(error.message));
  await page.setViewportSize(viewport);
  await unlockWithDefaults(page);
  await page.goto(path, { waitUntil: 'commit' });
  await expect(page.locator('#pre-splash')).toHaveCount(0, { timeout: 15_000 });
  await page.evaluate((value) => document.documentElement.setAttribute('data-theme', value), theme);
  await expect(page.getByTestId('calendar-main-stage')).toBeVisible({ timeout: 15_000 });
  await page.waitForTimeout(200);
  return errors;
}

const rail = (page: Page) => page.getByRole('navigation', { name: '日曆工具' });
const overflowX = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);

async function createEvent(page: Page, title: string) {
  await page.getByRole('button', { name: '新增日程' }).click();
  await page.locator('#calendar-entry-title').fill(title);
  await page.locator('.cal-create-confirm-btn').click();
  await expect(page.getByRole('button', { name: '新增日程' })).toBeVisible();
}

async function addCanvasNote(page: Page, content: string) {
  // Calendar C2: the Quick Float is the only Canvas surface.
  await rail(page).getByRole('button', { name: '畫布' }).click();
  const float = page.getByTestId('canvas-quick-float');
  await expect(float).toBeVisible();
  await float.getByLabel('便箋內容').fill(content);
  await float.getByRole('button', { name: '新增便箋' }).click();
  await expect(float.locator('.calendar-canvas-note')).toContainText(content);
  await float.getByRole('button', { name: '關閉畫布' }).click();
  await expect(float).toHaveCount(0);
}

test('A+B. 1440 docked: selected-date context header drives all five modes without moving the date', async ({ page }, testInfo) => {
  const errors = await boot(page);
  const panel = page.getByTestId('calendar-utility-panel');
  const header = panel.locator('.calendar-inspector-head');

  // Header context comes from the canonical selectedDate (?date=2026-09-12).
  await expect(header).toContainText('9月12日');
  await expect(panel.locator('.calendar-inspector-meta')).toHaveText(/星期六 · 2026\.09\.12 · 農曆 .+/);
  const headerBox = await header.boundingBox();
  expect(headerBox!.height).toBeLessThanOrEqual(62);

  // Switching modes never changes the date context.
  const modes = ['身體', '生活', '日程'] as const;
  for (const mode of modes) {
    await rail(page).getByRole('button', { name: mode }).click();
    await expect(panel.locator('.calendar-inspector-date')).toHaveText('9月12日');
    await expect(panel.locator('.calendar-inspector-meta')).toContainText('2026.09.12');
    await expect(page).toHaveURL(/date=2026-09-12/);
  }
  // Phase C1: the Canvas mode carries the same selected date on its quick float.
  await rail(page).getByRole('button', { name: '畫布' }).click();
  const canvasFloat = page.getByTestId('canvas-quick-float');
  await expect(canvasFloat).toBeVisible();
  await expect(canvasFloat).toHaveAttribute('data-slot-date', '2026-09-12');
  await expect(canvasFloat).toContainText('9月12日');
  await expect(page).toHaveURL(/date=2026-09-12/);
  await rail(page).getByRole('button', { name: '日程' }).click();
  // Clicking a different day moves every mode's context with it.
  const cell = page.locator('.cal-day:not(.other-month)').nth(14);
  const nextDate = await cell.getAttribute('data-date');
  const [, nextMonth, nextDay] = nextDate!.split('-').map(Number);
  await cell.click();
  await expect(page).toHaveURL(new RegExp(`date=${nextDate}`));
  await expect(panel.locator('.calendar-inspector-date')).toHaveText(`${nextMonth}月${nextDay}日`);
  await expect(panel.locator('.calendar-inspector-meta')).toContainText(nextDate!.replaceAll('-', '.'));
  await rail(page).getByRole('button', { name: '畫布' }).click();
  await expect(page.getByTestId('canvas-quick-float')).toHaveAttribute('data-slot-date', nextDate!);

  for (const theme of ['dark', 'light'] as const) {
    await page.evaluate((value) => document.documentElement.setAttribute('data-theme', value), theme);
    await page.screenshot({ path: `${EVIDENCE}/calendar-3a2-1440-schedule-${theme}-${testInfo.project.name}.png` });
  }
  expect(errors).toEqual([]);
});

test('C+D. 1440: the quick float shows the real scene and in-place edits survive reload', async ({ page }, testInfo) => {
  const errors = await boot(page);
  await createEvent(page, '月潮畫布預覽事件');
  await addCanvasNote(page, '預覽也要看見這張便箋');

  // Re-open the canvas mode (C2: the float is the editor).
  await rail(page).getByRole('button', { name: '畫布' }).click();
  const float = page.getByTestId('canvas-quick-float');
  await expect(float).toBeVisible();
  await expect(float).toHaveAttribute('data-slot-date', '2026-09-12');
  await expect(float.locator('.calendar-day-artboard')).toBeVisible();
  await expect(float.locator('.calendar-day-artboard')).toContainText('月潮畫布預覽事件');
  await expect(float.locator('.calendar-day-artboard')).toContainText('預覽也要看見這張便箋');
  await page.screenshot({ path: `${EVIDENCE}/calendar-3a2-1440-canvas-quick-float-${testInfo.project.name}.png` });

  // In-place editing → close → reload → canonical persistence.
  await float.getByLabel('便箋內容').fill('快速畫布編輯於重載後仍在');
  await float.getByRole('button', { name: '新增便箋' }).click();
  await expect(float.locator('.calendar-canvas-note').filter({ hasText: '快速畫布編輯於重載後仍在' })).toHaveCount(1);
  await page.reload();
  await expect(page.locator('#pre-splash')).toHaveCount(0, { timeout: 15_000 });
  // Reload keeps the canvas mode (URL) — the float projects the persisted notes.
  const reloaded = page.getByTestId('canvas-quick-float');
  await expect(reloaded).toBeVisible();
  await expect(reloaded.locator('.calendar-canvas-note')).toHaveCount(2);
  await expect(reloaded.locator('.calendar-day-artboard')).toContainText('快速畫布編輯於重載後仍在');
  await expect(page.getByRole('dialog', { name: '當日畫布工作區' })).toHaveCount(0);
  expect(errors).toEqual([]);
});

test('E+F+G. C2: the settlement rail surface is retired (snapshot contract lives in unit tests)', async ({ page }) => {
  const errors = [];
  page.on('console', (message) => { if (message.type() === 'error') errors.push(message.text()); });
  page.on('pageerror', (error) => errors.push(error.message));
  await unlockWithDefaults(page);
  await page.addInitScript(() => {
    const date = '2026-09-12';
    localStorage.setItem('lunartide-quests', JSON.stringify({ version: 1, state: { questMigrationVersion: 1, mainQuestByDate: {}, quests: [
      { id: 'set-done', title: '已完成任務', priority: 'medium', status: 'completed', dueAt: `${date}T08:00:00+08:00`, subtasks: [], focusedMinutes: 0, linkedFocusSessionIds: [], rewardTier: 'normal', source: 'manual', createdAt: `${date}T01:00:00Z`, updatedAt: `${date}T02:00:00Z` },
    ] } }));
  });
  await page.goto('/calendar?date=2026-09-12&view=settlement', { waitUntil: 'commit' });
  await expect(page.locator('#pre-splash')).toHaveCount(0, { timeout: 15_000 });

  // The retired mode parameter opens no settlement presentation; the docked
  // inspector falls back to its canonical default mode.
  await expect(page.getByTestId('calendar-utility-panel')).toHaveAttribute('data-utility', 'schedule');
  await expect(page.getByTestId('settlement-summary-slot')).toHaveCount(0);
  await expect(page.getByRole('dialog', { name: '今日結算票根' })).toHaveCount(0);
  await expect(rail(page).getByRole('button', { name: '結算' })).toHaveCount(0);
  // Reading the day writes nothing canonical (the data layer is untouched:
  // a fresh profile still has no receipt after visiting the retired route).
  expect(await page.evaluate(() => localStorage.getItem('lunartide-calendar-daily-settlements-v1'))).toBeNull();
  expect(errors).toEqual([]);
});

test('H+I. 1440: existing modes intact and the legacy lower presentation is retired', async ({ page }) => {
  const errors = await boot(page);
  await createEvent(page, '日程模式保留事件');

  // Retired blocks are structurally absent from the workspace.
  expect(await page.evaluate(() => ({
    strip: document.querySelectorAll('.calendar-selected-day-strip').length,
    lowerTodo: document.querySelectorAll('.calendar-main-stage > .calendar-todo-list').length,
    section: document.querySelectorAll('[data-testid="daily-settlement-section"]').length,
  }))).toEqual({ strip: 0, lowerTodo: 0, section: 0 });

  // 日程 carries events + the relocated day-quest list.
  const panel = page.getByTestId('calendar-utility-panel');
  await expect(panel).toContainText('日程模式保留事件');
  await expect(panel.getByTestId('calendar-todo-list')).toContainText('這一天沒有待辦。');

  for (const [mode, marker] of [['身體', 'body-workspace'], ['生活', 'life-workspace']] as const) {
    await rail(page).getByRole('button', { name: mode }).click();
    await expect(panel.getByTestId(marker)).toBeVisible();
  }
  await rail(page).getByRole('button', { name: '日程' }).click();
  await expect(panel.getByText('日程模式保留事件')).toBeVisible();
  expect(await overflowX(page)).toBe(0);
  expect(errors).toEqual([]);
});

test('J. 900/430/390: sheet inspector carries the content with zero horizontal overflow', async ({ page }, testInfo) => {
  const errors = await boot(page, '/calendar?date=2026-09-12&view=canvas', { width: 900, height: 800 });
  for (const viewport of [{ width: 900, height: 800 }, { width: 430, height: 932 }, { width: 390, height: 844 }]) {
    await page.setViewportSize(viewport);
    await page.goto('/calendar?date=2026-09-12&view=canvas', { waitUntil: 'commit' });
    await expect(page.locator('#pre-splash')).toHaveCount(0, { timeout: 15_000 });
    // C2: phone frames present the same quick canvas in the existing sheet.
    const sheetPanel = page.getByTestId('calendar-utility-panel');
    await expect(sheetPanel.locator('.calendar-day-canvas-shell')).toBeVisible({ timeout: 15_000 });
    await expect(sheetPanel).toHaveAttribute('data-utility', 'canvas');
    await expect(sheetPanel.locator('.calendar-day-canvas-shell')).toHaveAttribute('data-variant', 'quick');
    await expect(page.getByRole('button', { name: '展開畫布' })).toHaveCount(0);
    expect(await overflowX(page)).toBe(0);
    // Sheet mode switching is close-then-open: the rail owns switching and sits
    // behind the sheet.
    await sheetPanel.getByRole('button', { name: '關閉畫布面板' }).click();
    await expect(page.getByTestId('calendar-utility-panel')).toHaveCount(0);
    await page.locator('.cal-day:not(.other-month)').nth(9).click();
    await page.locator('.mobile-shell-overlay--sheet.calendar-inspector-sheet').getByRole('navigation', { name: '日曆工具' }).getByRole('button', { name: '身體' }).click();
    await expect(page.getByTestId('calendar-utility-panel').getByTestId('body-workspace')).toBeVisible();
    await page.getByTestId('calendar-utility-panel').getByRole('button', { name: '關閉身體面板' }).click();
    expect(await overflowX(page)).toBe(0);
    if (viewport.width === 390) await page.screenshot({ path: `${EVIDENCE}/calendar-3a2-390-sheet-${testInfo.project.name}.png` });
  }
  expect(errors).toEqual([]);
});
