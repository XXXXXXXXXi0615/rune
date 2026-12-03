import { expect, test, type Page } from '@playwright/test';
import { unlockWithDefaults } from './helpers/unlock';

/**
 * Rune Calendar Phase 3A-1 — Wide Workspace + Day Inspector shell acceptance.
 *
 * A. 1440x900 desktop: /calendar uses the route-scoped wide frame and a two-pane
 *    workspace; Home / Chat / Settings / Music keep the canonical 430px frame.
 * B. Docked Day Inspector: the retained modes, real schedule data, one panel instance,
 *    zero canonical writes on mode switching.
 * C. C2 revalidation: the workspace Canvas owner is the Quick Float; the Full
 *    Canvas workspace and the 結算 rail surface are retired and unreachable.
 * D. 900x800 tablet + 430/390 phone frames: correct degradation, single column,
 *    sheet presentation, 44px targets, no horizontal scroll.
 * E. One selectedDate source drives every inspector mode.
 */

const EVIDENCE = 'docs/reports/evidence/calendar-phase3a1';

async function boot(page: Page, path = '/calendar?date=2026-09-12', viewport = { width: 1440, height: 900 }, theme: 'light' | 'dark' = 'dark') {
  const errors: string[] = [];
  page.on('console', (message) => { if (message.type() === 'error') errors.push(message.text()); });
  page.on('pageerror', (error) => errors.push(error.message));
  await page.setViewportSize(viewport);
  await unlockWithDefaults(page);
  await page.goto(path, { waitUntil: 'commit' });
  await expect(page.locator('#pre-splash')).toHaveCount(0, { timeout: 15_000 });
  await page.evaluate((value) => document.documentElement.setAttribute('data-theme', value), theme);
  await expect(page.getByTestId('calendar-main-stage')).toBeVisible({ timeout: 15_000 });
  await page.waitForTimeout(150);
  return errors;
}

const appWidth = (page: Page) => page.evaluate(() => Math.round(document.getElementById('app')!.getBoundingClientRect().width));
const overflowX = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);

test('A. 1440 desktop: /calendar widens route-scoped, other routes keep the 430px frame', async ({ page }, testInfo) => {
  const errors = await boot(page);
  expect(await appWidth(page)).toBeGreaterThanOrEqual(1180);
  expect(await appWidth(page)).toBeLessThanOrEqual(1280);
  expect(await page.evaluate(() => document.getElementById('app')!.classList.contains('app--calendar-wide'))).toBe(true);
  expect(await page.evaluate(() => document.querySelector('[data-testid="calendar-main-stage"]')!.getAttribute('data-calendar-workspace'))).toBe('docked');
  for (const theme of ['dark', 'light'] as const) {
    await page.evaluate((value) => document.documentElement.setAttribute('data-theme', value), theme);
    await page.screenshot({ path: `${EVIDENCE}/calendar-3a1-1440-docked-${theme}-${testInfo.project.name}.png` });
  }

  for (const path of ['/', '/chat', '/settings', '/music']) {
    await page.goto(path, { waitUntil: 'commit' });
    await expect(page.locator('#pre-splash')).toHaveCount(0, { timeout: 15_000 });
    await page.waitForTimeout(200);
    expect(await appWidth(page), `${path} frame`).toBe(430);
    expect(await page.evaluate(() => document.getElementById('app')!.classList.contains('app--calendar-wide'))).toBe(false);
  }
  expect(errors).toEqual([]);
});

test('B. docked Day Inspector: month + inspector side by side, retained modes, real schedule data', async ({ page }) => {
  const errors = await boot(page);
  const stage = page.getByTestId('calendar-main-stage');
  const card = page.locator('.timehub-calendar-card');
  const layout = page.getByTestId('calendar-utility-layout');
  const panel = page.getByTestId('calendar-utility-panel');

  // Side by side, no overlap, inspector inside the workspace.
  await expect(panel).toBeVisible();
  await expect(panel).toHaveAttribute('data-presentation', 'docked');
  const geometry = await page.evaluate(() => {
    const rect = (selector: string) => document.querySelector(selector)!.getBoundingClientRect();
    const cardBox = rect('.timehub-calendar-card');
    const layoutBox = rect('[data-testid="calendar-utility-layout"]');
    const panelBox = rect('[data-testid="calendar-utility-panel"]');
    const stageBox = rect('[data-testid="calendar-main-stage"]');
    const railBox = rect('.calendar-utility-rail');
    return {
      cardRight: cardBox.right, layoutLeft: layoutBox.left, panelRight: panelBox.right,
      stageRight: stageBox.right, railRight: railBox.right, railWidth: railBox.width,
      panelWidth: panelBox.width, gap: railBox.left - panelBox.right,
    };
  });
  expect(geometry.cardRight).toBeLessThanOrEqual(geometry.layoutLeft + 1);
  expect(geometry.panelRight + geometry.railWidth).toBeLessThanOrEqual(geometry.stageRight + 1);
  expect(geometry.railRight).toBeLessThanOrEqual(geometry.stageRight + 1);
  expect(geometry.panelWidth).toBeLessThanOrEqual(380.5);
  expect(Math.abs(geometry.gap)).toBeLessThanOrEqual(0.5);
  expect(await overflowX(page)).toBe(0);

  // 日程 must show real existing schedule data: create an event through the UI.
  expect(await panel.locator('[data-calendar-utility]').last().getAttribute('data-calendar-utility')).toBe('schedule');
  await panel.getByRole('button', { name: '新增日程' }).click();
  await page.locator('#calendar-entry-title').fill('月潮驗收日程');
  await page.locator('.cal-create-confirm-btn').click();
  await expect(panel.getByText('月潮驗收日程')).toBeVisible();
  await expect(panel).toContainText('1 筆日程');

  const canonicalBefore = await page.evaluate(() => Object.fromEntries(['lunartide_data', 'lunartide-check-in', 'lunartide-hydration-v1', 'lunartide-moonlex-v1', 'lunartide-calendar-daily-settlements-v1'].map((key) => [key, localStorage.getItem(key)])));

  // Four retained modes on one panel instance; the 畫布 slot carries the canonical date.
  const rail = page.getByRole('navigation', { name: '日曆工具' });
  expect(await rail.getByRole('button').allTextContents()).toEqual(['日程', '畫布', '身體', '生活']);
  await panel.evaluate((node) => { node.dataset.phase3a1Instance = 'stable'; });
  // Calendar C2 retired the 結算 mode; the remaining modes share one panel instance.
  const expectations = [
    ['身體', 'body-workspace'],
    ['生活', 'life-workspace'],
    ['日程', null],
  ] as const;
  for (const [label, marker] of expectations) {
    await rail.getByRole('button', { name: label }).click();
    await expect(panel).toHaveAttribute('data-phase3a1-instance', 'stable');
    await expect(panel).toHaveAttribute('data-utility', label === '身體' ? 'body' : label === '生活' ? 'life' : 'schedule');
    if (marker) await expect(panel.getByTestId(marker)).toBeVisible();
    else await expect(panel.locator('#calendar-workspace-schedule').getByText('月潮驗收日程')).toBeVisible();
  }
  await expect(rail.getByRole('button', { name: '結算' })).toHaveCount(0);
  // Phase C1: the Canvas mode opens the Quick Float beside the rail instead of
  // the docked pane; closing it returns to the persistent docked inspector.
  await rail.getByRole('button', { name: '畫布' }).click();
  await expect(page.getByTestId('canvas-quick-float')).toBeVisible();
  await expect(panel).toHaveCount(0);
  await page.getByTestId('canvas-quick-float').getByRole('button', { name: '關閉畫布' }).click();
  await expect(page.getByTestId('canvas-quick-float')).toHaveCount(0);
  await expect(panel).toBeVisible();
  expect(await page.evaluate(() => Object.fromEntries(['lunartide_data', 'lunartide-check-in', 'lunartide-hydration-v1', 'lunartide-moonlex-v1', 'lunartide-calendar-daily-settlements-v1'].map((key) => [key, localStorage.getItem(key)])))).toEqual(canonicalBefore);
  // The docked pane is persistent — Escape must not tear the workspace down.
  await page.keyboard.press('Escape');
  await expect(panel).toBeVisible();
  expect(errors).toEqual([]);
});

test('C. the workspace Canvas owner is the Quick Float and the retired surfaces stay absent', async ({ page }) => {
  const errors = await boot(page);
  const rail = page.getByRole('navigation', { name: '日曆工具' });

  // Canvas: the rail palette opens the Quick Float on the canonical scene...
  await rail.getByRole('button', { name: '畫布' }).click();
  const float = page.getByTestId('canvas-quick-float');
  await expect(float).toBeVisible();
  await expect(float.locator('.calendar-canvas-watermark')).toBeAttached();
  await expect(float.locator('.calendar-day-canvas-shell')).toHaveAttribute('data-variant', 'quick');
  // ...and no larger Canvas workspace is reachable from it.
  await expect(page.getByRole('button', { name: '展開畫布' })).toHaveCount(0);
  await expect(page.getByRole('dialog', { name: '當日畫布工作區' })).toHaveCount(0);
  await float.getByRole('button', { name: '關閉畫布' }).click();
  await expect(float).toHaveCount(0);

  // Settlement (C2): the rail entry and its panel/Receipt presentation are gone.
  await expect(rail.getByRole('button', { name: '結算' })).toHaveCount(0);
  await expect(page.getByTestId('settlement-summary-slot')).toHaveCount(0);
  expect(errors).toEqual([]);
});

test('D1. 900x800 tablet: layout degrades to one column with no horizontal scroll', async ({ page }, testInfo) => {
  const errors = await boot(page, '/calendar?date=2026-09-12', { width: 900, height: 800 });
  expect(await appWidth(page)).toBe(430);
  expect(await page.evaluate(() => document.querySelector('[data-testid="calendar-main-stage"]')!.getAttribute('data-calendar-workspace'))).toBe('sheet');
  const card = await page.locator('.timehub-calendar-card').boundingBox();
  const stage = await page.getByTestId('calendar-main-stage').boundingBox();
  expect(await page.locator('.calendar-utility-rail').count()).toBe(0);
  expect(card!.x).toBeGreaterThanOrEqual(stage!.x - 1);
  expect(card!.x + card!.width).toBeLessThanOrEqual(stage!.x + stage!.width + 1);
  expect(await overflowX(page)).toBe(0);
  await page.screenshot({ path: `${EVIDENCE}/calendar-3a1-900-degraded-${testInfo.project.name}.png` });
  // The Day Inspector stays reachable through the sheet.
  await page.locator('.cal-day:not(.other-month)').nth(9).click();
  const tabletSheet = page.locator('.mobile-shell-overlay--sheet.calendar-inspector-sheet');
  await tabletSheet.getByRole('navigation', { name: '日曆工具' }).getByRole('button', { name: '身體' }).click();
  await expect(tabletSheet.getByTestId('calendar-utility-panel').getByTestId('body-workspace')).toBeVisible();
  expect(errors).toEqual([]);
});

for (const viewport of [{ width: 430, height: 932 }, { width: 390, height: 844 }]) {
  test(`D2. ${viewport.width}: month stays single column, DayInspector uses the sheet, 44px targets`, async ({ page }, testInfo) => {
    const errors = await boot(page, '/calendar?date=2026-09-12', viewport);
    expect(await appWidth(page)).toBe(viewport.width);
    expect(await page.evaluate(() => document.querySelector('[data-testid="calendar-main-stage"]')!.getAttribute('data-calendar-workspace'))).toBe('sheet');
    const card = await page.locator('.timehub-calendar-card').boundingBox();
    expect(await page.locator('.calendar-utility-rail').count()).toBe(0);
    expect(card!.x).toBeGreaterThanOrEqual(15);
    expect(card!.x + card!.width).toBeLessThanOrEqual(viewport.width - 15);
    expect(await overflowX(page)).toBe(0);

    await page.locator('.cal-day:not(.other-month)').nth(9).click();
    const sheet = page.locator('.mobile-shell-overlay--sheet.calendar-inspector-sheet');
    const railNav = sheet.getByRole('navigation', { name: '日曆工具' });
    const targets = await railNav.getByRole('button').evaluateAll((nodes) => nodes.map((node) => { const box = node.getBoundingClientRect(); return [box.width, box.height]; }));
    expect(targets.every(([width, height]) => width >= 44 && height >= 44)).toBe(true);

    const panel = sheet.getByTestId('calendar-utility-panel');
    await expect(panel).toBeVisible();
    await expect(panel).toHaveAttribute('data-presentation', 'sheet');
    const closeBox = await panel.getByRole('button', { name: '關閉日程面板' }).boundingBox();
    expect(closeBox!.width).toBeGreaterThanOrEqual(44);
    expect(closeBox!.height).toBeGreaterThanOrEqual(44);
    if (viewport.width === 390) await page.screenshot({ path: `${EVIDENCE}/calendar-3a1-390-sheet-${testInfo.project.name}.png` });
    await page.screenshot({ path: `${EVIDENCE}/calendar-3a1-${viewport.width}-sheet-${testInfo.project.name}.png` });
    await page.keyboard.press('Escape');
    await expect(page.getByTestId('calendar-utility-panel')).toHaveCount(0);

    // Phone frames present the same quick canvas inside the sheet (C2: no expand).
    await page.locator('.cal-day:not(.other-month)').nth(9).click();
    const reopenedTabs = sheet.getByRole('navigation', { name: '日曆工具' });
    await reopenedTabs.getByRole('button', { name: '畫布' }).click();
    await expect(sheet.getByTestId('calendar-utility-panel').locator('.calendar-day-canvas-shell')).toHaveAttribute('data-variant', 'quick');
    await expect(page.getByRole('button', { name: '展開畫布' })).toHaveCount(0);
    await expect(page.getByRole('dialog', { name: '當日畫布工作區' })).toHaveCount(0);
    await sheet.getByRole('button', { name: '關閉畫布面板' }).click();
    await expect(page.getByTestId('calendar-utility-panel')).toHaveCount(0);
    expect(errors).toEqual([]);
  });
}

test('E. one selectedDate source drives every Day Inspector mode (1440 and 390)', async ({ page }) => {
  const errors = await boot(page);
  const rail = page.getByRole('navigation', { name: '日曆工具' });
  const panel = page.getByTestId('calendar-utility-panel');
  await rail.getByRole('button', { name: '畫布' }).click();
  await expect(page.getByTestId('canvas-quick-float')).toHaveAttribute('data-slot-date', '2026-09-12');

  // Selecting another day only writes the canonical selected date (URL + state).
  const cell = page.locator('.cal-day:not(.other-month)').nth(9);
  const nextDate = await cell.getAttribute('data-date');
  await cell.click();
  await expect(page).toHaveURL(new RegExp(`date=${nextDate}`));
  await expect(page.getByTestId('canvas-quick-float')).toHaveAttribute('data-slot-date', nextDate!);
  await rail.getByRole('button', { name: '身體' }).click();
  await expect(panel.getByTestId('body-workspace')).toBeVisible();
  await expect(panel).toHaveAttribute('data-utility', 'body');
  // Phone frame reads the same URL date through the sheet.
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(`/calendar?date=${nextDate}&view=canvas`, { waitUntil: 'commit' });
  await expect(page.locator('#pre-splash')).toHaveCount(0, { timeout: 15_000 });
  await expect(page.getByTestId('calendar-utility-panel').locator('.calendar-day-paper-header b')).toHaveText(nextDate!.replaceAll('-', '.'));
  expect(errors).toEqual([]);
});
