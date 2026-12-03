import { mkdir } from 'node:fs/promises';
import { expect, type Page } from '@playwright/test';
import { test } from './helpers/headerClosure';
import { prepareInteractiveApp, unlockWithDefaults } from './helpers/unlock';

/**
 * Hydration Settings Phase 2 — Quick Amount Picker acceptance.
 *
 * The settings quick section is a touch-first chip list over the canonical
 * `quickAmounts`; tapping a chip (or ＋) opens an in-surface wheel picker whose
 * draft only reaches `setQuickAmounts` on 完成. 取消 never writes.
 */

const EVIDENCE = 'docs/reports/evidence/hydration-quick-amount-picker-phase2';

async function openHydrationSettings(page: Page, width = 1440, height = 900) {
  await page.setViewportSize({ width, height });
  await unlockWithDefaults(page);
  await page.goto('/', { waitUntil: 'commit' });
  await expect(page.locator('#pre-splash')).toHaveCount(0, { timeout: 15_000 });
  await prepareInteractiveApp(page);
  await page.getByTestId('top-utility-main').click();
  await page.getByRole('dialog', { name: '今日狀態', exact: true }).getByRole('button', { name: '飲水', exact: true }).click();
  await expect(page.locator('.dt-window, .dt-sheet')).toBeVisible();
  const panel = page.getByTestId('hydration-tab');
  await expect(panel).toBeVisible();
  await panel.getByTestId('hyd-settings-toggle').click();
  await expect(panel.getByTestId('hyd-settings-view')).toBeVisible();
  return panel;
}

const storedQuickAmounts = (page: Page) =>
  page.evaluate(() => JSON.parse(localStorage.getItem('lunartide-hydration-v1') || '{}').state?.settings?.quickAmounts as number[]);

async function backToMain(page: Page) {
  const panel = page.getByTestId('hydration-tab');
  await panel.getByTestId('hyd-settings-back').click();
  await expect(panel.getByTestId('hyd-summary')).toBeVisible();
  return panel;
}

const draftValue = async (picker: ReturnType<Page['getByTestId']>) =>
  Number(((await picker.getByTestId('hyd-quick-picker-value').textContent()) ?? '').replace(' ml', ''));

/** Wheel momentum settles asynchronously (notably in WebKit) — read only once it stops moving. */
async function settledDraft(page: Page, picker: ReturnType<Page['getByTestId']>) {
  let last = await draftValue(picker);
  for (let attempt = 0; attempt < 25; attempt += 1) {
    await page.waitForTimeout(100);
    const current = await draftValue(picker);
    if (current === last) return current;
    last = current;
  }
  return last;
}

/**
 * Apply a wheel gesture and wait until it has actually moved the draft.
 * `mouse.wheel` is processed asynchronously (WebKit in particular), so a raw
 * `settledDraft` read can still observe the pre-gesture value.
 */
async function wheelUntilMoved(page: Page, picker: ReturnType<Page['getByTestId']>, from: number) {
  // The positioned flag precedes WheelPicker's own alignment frame. Wait for
  // the actual initial snap point before issuing a user gesture.
  await expect(picker.getByTestId('hyd-quick-picker-value')).toHaveText(`${from} ml`);
  await expect.poll(() => picker.getByRole('listbox').evaluate(el => Math.round(el.scrollTop / 44))).toBe(from / 50 - 1);
  await page.mouse.wheel(0, 44);
  await expect.poll(() => draftValue(picker), { timeout: 5000 }).toBeGreaterThan(from);
  return settledDraft(page, picker);
}

test.beforeAll(async () => { await mkdir(EVIDENCE, { recursive: true }); });

test('no comma editor remains — chips carry the canonical quick amounts', async ({ page, browserName }) => {

  const panel = await openHydrationSettings(page);

  await expect(panel.getByTestId('hyd-quick-input')).toHaveCount(0);
  await expect(panel.getByTestId('hyd-quick-edit-toggle')).toHaveCount(0);
  await expect(panel.getByTestId('hyd-quick-save')).toHaveCount(0);
  await expect(panel.locator('.hyd-quick-chips input')).toHaveCount(0);

  await expect(panel.getByTestId('hyd-quick-chips')).toBeVisible();
  for (const amount of [200, 100, 250, 500]) {
    await expect(panel.getByTestId(`hyd-quick-chip-${amount}`)).toBeVisible();
  }
  await expect(panel.getByTestId('hyd-quick-add')).toBeVisible();
  expect(await storedQuickAmounts(page)).toEqual([200, 100, 250, 500]);
  await page.screenshot({ path: `${EVIDENCE}/chips-light-${browserName}.png`, fullPage: true });

  await page.locator('html').evaluate((element) => element.setAttribute('data-theme', 'dark'));
  await page.screenshot({ path: `${EVIDENCE}/chips-dark-${browserName}.png`, fullPage: true });

});

test('picker drafts with the wheel; only 完成 writes through the owner', async ({ page, browserName }) => {

  const panel = await openHydrationSettings(page);

  await panel.getByTestId('hyd-quick-chip-250').click();
  const picker = panel.getByTestId('hyd-quick-picker');
  await expect(picker).toBeVisible();
  // The wheel is positioned on the draft value before any gesture.
  await expect(picker).toHaveAttribute('data-hyd-picker-phase', 'positioned');
  await expect(picker.getByTestId('hyd-quick-picker-value')).toHaveText('250 ml');
  await expect(picker.getByRole('listbox', { name: '快捷補水量（ml）' })).toBeVisible();
  await expect(picker.getByTestId('hyd-quick-picker-delete')).toHaveText('刪除');

  // Wheel scroll steps in 50 ml multiples; the draft is not persisted while editing.
  await expect.poll(() => picker.getByRole('listbox').evaluate(el => Math.round(el.scrollTop / 44))).toBe(4);
  await picker.getByRole('listbox').hover();
  const firstStop = await wheelUntilMoved(page, picker, 250);
  expect(firstStop).toBeGreaterThan(250);
  expect(firstStop % 50).toBe(0);
  const secondStop = await wheelUntilMoved(page, picker, firstStop);
  expect(secondStop).toBeGreaterThan(firstStop);
  expect(secondStop % 50).toBe(0);
  expect(await storedQuickAmounts(page)).toEqual([200, 100, 250, 500]);
  await page.screenshot({ path: `${EVIDENCE}/picker-light-${browserName}.png`, fullPage: true });

  await picker.getByTestId('hyd-quick-picker-save').click();
  await expect(panel.getByTestId('hyd-quick-picker')).toHaveCount(0);
  await expect(panel.getByTestId(`hyd-quick-chip-${secondStop}`)).toBeVisible();
  await expect(panel.getByTestId('hyd-quick-chip-250')).toHaveCount(0);
  expect(await storedQuickAmounts(page)).toEqual([200, 100, secondStop, 500]);

});

test('取消 never writes the draft', async ({ page }) => {

  const panel = await openHydrationSettings(page);

  await panel.getByTestId('hyd-quick-chip-100').click();
  const picker = panel.getByTestId('hyd-quick-picker');
  await picker.getByRole('option', { name: '150', exact: true }).click();
  await expect(picker.getByTestId('hyd-quick-picker-value')).toHaveText('150 ml');
  await picker.getByTestId('hyd-quick-picker-cancel').click();

  await expect(panel.getByTestId('hyd-quick-picker')).toHaveCount(0);
  await expect(panel.getByTestId('hyd-quick-chip-100')).toBeVisible();
  await expect(panel.getByTestId('hyd-quick-chip-150')).toHaveCount(0);
  expect(await storedQuickAmounts(page)).toEqual([200, 100, 250, 500]);

});

test('＋ adds and 刪除 removes through the existing owner, capped at six', async ({ page, browserName }) => {

  const panel = await openHydrationSettings(page);

  // Add: the first unused fallback becomes the draft; a new entry has no 刪除 action.
  await panel.getByTestId('hyd-quick-add').click();
  const picker = panel.getByTestId('hyd-quick-picker');
  await expect(picker.getByTestId('hyd-quick-picker-value')).toHaveText('750 ml');
  await expect(picker.getByTestId('hyd-quick-picker-delete')).toHaveCount(0);
  await picker.getByTestId('hyd-quick-picker-save').click();
  await expect(panel.getByTestId('hyd-quick-chip-750')).toBeVisible();
  expect(await storedQuickAmounts(page)).toEqual([200, 100, 250, 500, 750]);

  await panel.getByTestId('hyd-quick-add').click();
  await expect(picker.getByTestId('hyd-quick-picker-value')).toHaveText('1000 ml');
  await picker.getByTestId('hyd-quick-picker-save').click();
  expect(await storedQuickAmounts(page)).toEqual([200, 100, 250, 500, 750, 1000]);
  await expect(panel.getByTestId('hyd-quick-add')).toHaveCount(0);

  // Delete is a draft toggle: 完成 applies, 取消 keeps the chip.
  await panel.getByTestId('hyd-quick-chip-750').click();
  await picker.getByTestId('hyd-quick-picker-delete').click();
  await expect(picker.getByTestId('hyd-quick-picker-remove-note')).toHaveText('將移除 +750 ml');
  await expect(picker.getByTestId('hyd-quick-picker-value')).toHaveCount(0);
  // A full-page capture can transiently resize Chromium to 1×1 and remount
  // the responsive owner. Capture the actual viewport without changing it.
  await page.screenshot({ path: `${EVIDENCE}/picker-remove-${browserName}.png` });
  await picker.getByTestId('hyd-quick-picker-save').click();
  await expect(panel.getByTestId('hyd-quick-chip-750')).toHaveCount(0);
  expect(await storedQuickAmounts(page)).toEqual([200, 100, 250, 500, 1000]);

  await panel.getByTestId('hyd-quick-chip-1000').click();
  await picker.getByTestId('hyd-quick-picker-delete').click();
  await picker.getByTestId('hyd-quick-picker-cancel').click();
  await expect(panel.getByTestId('hyd-quick-chip-1000')).toBeVisible();
  expect(await storedQuickAmounts(page)).toEqual([200, 100, 250, 500, 1000]);

});

test('恢復預設 restores the canonical defaults immediately, with no dialog', async ({ page }) => {

  const panel = await openHydrationSettings(page);

  await panel.getByTestId('hyd-quick-chip-250').click();
  const picker = panel.getByTestId('hyd-quick-picker');
  await picker.getByRole('option', { name: '400', exact: true }).click();
  await picker.getByTestId('hyd-quick-picker-save').click();
  expect(await storedQuickAmounts(page)).toEqual([200, 100, 400, 500]);

  await panel.getByTestId('hyd-settings-reset').click();
  await expect(panel.getByTestId('hyd-quick-chip-100')).toBeVisible();
  await expect(panel.getByTestId('hyd-quick-chip-250')).toBeVisible();
  await expect(panel.getByTestId('hyd-quick-chip-400')).toHaveCount(0);
  await expect(panel.getByTestId('hyd-quick-chip-200')).toBeVisible();
  expect(await storedQuickAmounts(page)).toEqual([100, 200, 250, 500]);
  expect(await page.getByText('確定', { exact: true }).count()).toBe(0);

});

test('reload persistence, main-surface parity and store envelope integrity', async ({ page }) => {

  const panel = await openHydrationSettings(page);

  await panel.getByTestId('hyd-quick-chip-250').click();
  await panel.getByTestId('hyd-quick-picker').getByRole('option', { name: '400', exact: true }).click();
  await panel.getByTestId('hyd-quick-picker-save').click();
  await expect(panel.getByTestId('hyd-quick-chip-400')).toBeVisible();

  await page.reload({ waitUntil: 'commit' });
  await expect(page.locator('#pre-splash')).toHaveCount(0, { timeout: 15_000 });
  await prepareInteractiveApp(page);
  await page.getByTestId('top-utility-main').click();
  await page.getByRole('dialog', { name: '今日狀態', exact: true }).getByRole('button', { name: '飲水', exact: true }).click();
  await expect(page.locator('.dt-window, .dt-sheet')).toBeVisible();
  await expect(page.getByTestId('hydration-tab')).toBeVisible();
  await page.getByTestId('hydration-tab').getByTestId('hyd-settings-toggle').click();
  await expect(page.getByTestId('hydration-tab').getByTestId('hyd-quick-chip-400')).toBeVisible();

  // Main hydration surface is unchanged and reflects the edited amounts.
  const main = await backToMain(page);
  await expect(main.getByTestId('hyd-quick-row')).toContainText('+400');
  await expect(main.getByTestId('hyd-quick-row')).not.toContainText('+250');
  await expect(main.getByTestId('hyd-progress')).toBeVisible();
  await expect(main.getByTestId('hyd-summary')).toContainText('/ 2000 ml');
  await expect(main.locator('.hyd-milestones')).toHaveCount(0);

  const envelope = await page.evaluate(() => JSON.parse(localStorage.getItem('lunartide-hydration-v1') || '{}'));
  expect(envelope.version).toBe(3);
  expect(Object.keys(envelope.state.settings).sort()).toEqual(['dailyGoalMl', 'quickAmounts']);
  expect(envelope.state.settings.quickAmounts).toEqual([200, 100, 400, 500]);

});

for (const width of [390, 430] as const) {
  test(`${width}px mobile — picker fits, wheel is swipeable, header stays put`, async ({ page, browserName }) => {
  
    const panel = await openHydrationSettings(page, width, width === 390 ? 844 : 932);

    const chipBoxes = await panel.locator('.hyd-quick-chip').evaluateAll((nodes) => nodes.map((node) => {
      const box = node.getBoundingClientRect();
      return { height: box.height, reachable: (() => {
        const hit = document.elementFromPoint(box.left + box.width / 2, box.top + box.height / 2);
        return hit === node || node.contains(hit);
      })() };
    }));
    expect(chipBoxes.every((box) => box.height >= 44 && box.reachable)).toBe(true);

    await panel.getByTestId('hyd-quick-chip-250').click();
    const picker = panel.getByTestId('hyd-quick-picker');
    await expect(picker).toBeVisible();
    await expect(picker).toHaveAttribute('data-hyd-picker-phase', 'positioned');
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);

    const optionBox = await picker.getByRole('option', { name: '250', exact: true }).boundingBox();
    expect(optionBox?.height ?? 0).toBeGreaterThanOrEqual(44);

    // Wheel gesture changes the draft…
    await expect.poll(() => picker.getByRole('listbox').evaluate(el => Math.round(el.scrollTop / 44))).toBe(4);
  await picker.getByRole('listbox').hover();
    const mobileStop = await wheelUntilMoved(page, picker, 250);
    expect(mobileStop).toBeGreaterThan(250);
    expect(mobileStop % 50).toBe(0);
    // …while scrolling the sheet body does not.
    await page.evaluate(() => { const body = document.querySelector<HTMLElement>('.dt-dock-body'); if (body) body.scrollTop = body.scrollHeight; });
    await page.waitForTimeout(200);
    expect(await draftValue(picker)).toBe(mobileStop);

    const shell = await page.evaluate(() => {
      const win = document.querySelector<HTMLElement>('.dt-sheet, .dt-window')!;
      const header = win.querySelector<HTMLElement>('.dt-dock-header')!;
      const box = header.getBoundingClientRect();
      return { headerVisible: box.width > 0 && box.height > 0,
        footerCount: win.querySelectorAll('.dt-dock-footer').length,
        overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth };
    });
    expect(shell.headerVisible).toBe(true);
    expect(shell.footerCount).toBe(0);
    expect(shell.overflow).toBeLessThanOrEqual(0);
    await page.screenshot({ path: `${EVIDENCE}/picker-${width}-${browserName}.png`, fullPage: true });

    await picker.getByTestId('hyd-quick-picker-save').click();
    await expect(panel.getByTestId(`hyd-quick-chip-${mobileStop}`)).toBeVisible();
  
  });
}
