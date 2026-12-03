/**
 * Daily Status calendar redesign — protective acceptance (retargeted to the
 * DS-HEATMAP-IA-01 IA: dialog 今日狀態, true 7-column month, 12-card year).
 * Retained here: state statuses, contrast floors, keyboard, reduced motion,
 * empty history and touch long-press no-write.
 * Evidence: docs/reports/evidence/daily-status-heatmap-ia/spec-evidence/redesign/
 * (the historical docs/reports/evidence/daily-checkin-calendar-redesign/ folder is untouched)
 */
import { expect, test } from '@playwright/test';
import { mkdir, writeFile } from 'node:fs/promises';
import { collectErrors, expectClean, prepareInteractiveApp, unlockWithDefaults } from './helpers/unlock';

const EVIDENCE = 'docs/reports/evidence/daily-status-heatmap-ia/spec-evidence/redesign';
const CELL_BY_WIDTH: Record<number, number> = { 320: 34, 390: 42, 430: 42, 1440: 42 };

test.beforeAll(async () => { await mkdir(EVIDENCE, { recursive: true }); });

for (const width of [320, 390, 430, 1440]) for (const theme of ['light', 'dark']) test(width + ' ' + theme + ' calendar and keyboard', async ({ page }, info) => {
  const errors = collectErrors(page);
  await page.clock.setFixedTime(new Date('2026-11-05T12:00:00'));
  await unlockWithDefaults(page);
  await page.setViewportSize({ width, height: 1000 });
  await page.addInitScript((nextTheme) => {
    const data = JSON.parse(localStorage.getItem('lunartide_data') || '{}');
    data.state = { ...data.state, theme: nextTheme };
    localStorage.setItem('lunartide_data', JSON.stringify(data));
    localStorage.setItem('lunartide-check-in', JSON.stringify({
      version: 1,
      state: {
        records: ['2026-11-02', '2026-11-05'].map((date) => ({
          id: date, date, kind: 'clock_in', status: 'completed', clockInAt: date + 'T04:57:00', clockOutAt: null,
          isLate: false, graceMinutesUsed: 0, report: null, makeupReason: null, moonDewAwarded: 0, ticketNumber: 'test', createdAt: date, updatedAt: date,
        })),
      },
    }));
  }, theme);
  await page.goto('/');
  await prepareInteractiveApp(page);
  await page.getByTestId('top-utility-main').click();
  const dialog = page.getByRole('dialog', { name: '今日狀態', exact: true });
  await expect(dialog).toHaveAttribute('data-motion', 'open');
  await expect(dialog.getByRole('grid')).toBeVisible();
  await expect(dialog.locator('.rh-day')).toHaveCount(30);
  // True 7-column month: 34px at the 320 sheet, 42px (capped) everywhere wider.
  const dimensions = await dialog.locator('.rh-day').evaluateAll((nodes) => nodes.map((node) => node.getBoundingClientRect().width));
  const expectedCell = CELL_BY_WIDTH[width];
  for (const value of dimensions) expect(Math.abs(value - expectedCell)).toBeLessThanOrEqual(0.6);
  expect(Math.max(...dimensions) - Math.min(...dimensions)).toBeLessThanOrEqual(0.05);
  await expect(dialog.locator('.rh-weekdays [role="columnheader"]')).toHaveCount(7);
  expect(await dialog.locator('.dt-dock-body').evaluate((el) => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(1);
  expect(await dialog.locator('.rh-scroll').evaluate((el) => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(1);
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(1);
  // State statuses: done / missed / upcoming / beforeStart / today.
  await expect(dialog.locator('[data-date-key="2026-11-02"]')).toHaveAttribute('data-status', 'done');
  await expect(dialog.locator('[data-date-key="2026-11-03"]')).toHaveAttribute('data-status', 'missed');
  await expect(dialog.locator('[data-date-key="2026-11-05"]')).toHaveAttribute('data-status', 'today');
  await expect(dialog.locator('[data-date-key="2026-11-06"]')).toHaveAttribute('data-status', 'upcoming');
  await expect(dialog.locator('[data-date-key="2026-11-01"] .rh-pixel')).toHaveCSS('visibility', 'hidden');
  await expect(dialog.locator('.rh-day-num')).toHaveCount(0);
  await page.waitForTimeout(850); // Final frame of the 20ms cell stagger.
  await page.screenshot({ path: EVIDENCE + '/' + width + '-' + theme + '-month-' + info.project.name + '.png' });
  if (width === 1440) {
    await dialog.evaluate((element) => ((element as HTMLElement).style.filter = 'grayscale(1)'));
    await page.screenshot({ path: EVIDENCE + '/' + width + '-' + theme + '-grayscale-' + info.project.name + '.png' });
    await dialog.evaluate((element) => ((element as HTMLElement).style.filter = ''));
  }
  // Contrast floors stay protected: done/missed cell fills >=3, body >=4.5, secondary >=3.
  const contrast = await dialog.evaluate((root) => {
    const canvas = document.createElement('canvas'); canvas.width = canvas.height = 1;
    const ctx = canvas.getContext('2d')!;
    const rgb = (color: string) => { ctx.clearRect(0, 0, 1, 1); ctx.fillStyle = color; ctx.fillRect(0, 0, 1, 1); return Array.from(ctx.getImageData(0, 0, 1, 1).data).slice(0, 3); };
    const lum = (color: string) => rgb(color).map((value) => { const channel = value / 255; return channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4; }).reduce((total, channel, index) => total + channel * [0.2126, 0.7152, 0.0722][index], 0);
    const ratio = (first: string, second: string) => { const a = lum(first); const b = lum(second); return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05); };
    const style = getComputedStyle(root);
    const token = (name: string) => style.getPropertyValue(name).trim();
    const fill = (key: string) => getComputedStyle(root.querySelector('[data-date-key="' + key + '"] .rh-pixel')!).backgroundColor;
    return {
      cells: ratio(fill('2026-11-02'), fill('2026-11-03')),
      body: ratio(token('--rp-text'), token('--rp-panel')),
      secondary: ratio(token('--rp-muted'), token('--rp-panel')),
    };
  });
  expect(contrast.cells).toBeGreaterThanOrEqual(3);
  expect(contrast.body).toBeGreaterThanOrEqual(4.5);
  expect(contrast.secondary).toBeGreaterThanOrEqual(3);
  await writeFile(EVIDENCE + '/' + width + '-' + theme + '-' + info.project.name + '-contrast.json', JSON.stringify(contrast, null, 2));
  // Keyboard: roving focus, arrow navigation, focus ring and Enter-to-read.
  const today = dialog.locator('[data-date-key="2026-11-05"]');
  await today.focus();
  await today.press('ArrowLeft');
  await expect(dialog.locator('[data-date-key="2026-11-04"]')).toBeFocused();
  await expect(dialog.locator('.rh-day:focus-visible')).toHaveCSS('outline-width', '2px');
  // Hover preview is asserted before the detail card can reflow the scroll body.
  await today.hover();
  await expect(dialog.getByRole('tooltip')).toContainText('04:57');
  await page.keyboard.press('Enter');
  await expect(dialog.getByTestId('report-selected-date')).toContainText('未簽到');
  // Year IA: 12 motion cards with 1月…12月 labels and ~18px mini pixels (13–18, not a fixed 14).
  await dialog.getByRole('tab', { name: '年', exact: true }).click();
  await expect(dialog.locator('.rh-mini')).toHaveCount(12);
  await expect(dialog.locator('.rh-mini-label')).toHaveCount(12);
  const labels = await dialog.locator('.rh-mini-label').allTextContents();
  expect(labels).toEqual(Array.from({ length: 12 }, (_, index) => String(index + 1) + '月'));
  await expect(dialog.locator('.rh-mini-badge')).toHaveCount(12);
  await page.waitForTimeout(850);
  await dialog.locator('.rh-mini').last().scrollIntoViewIfNeeded();
  const miniSizes = await dialog.locator('.rh-mini .rh-pixel').evaluateAll((nodes) => nodes.map((node) => node.getBoundingClientRect().width));
  expect(miniSizes.length).toBe(365);
  for (const miniWidth of miniSizes) expect(miniWidth).toBeGreaterThanOrEqual(13);
  for (const miniWidth of miniSizes) expect(miniWidth).toBeLessThanOrEqual(18.1);
  await page.screenshot({ path: EVIDENCE + '/' + width + '-' + theme + '-year-' + info.project.name + '.png' });
  const miniFocus = dialog.locator('.rh-mini').first();
  await miniFocus.focus();
  await miniFocus.press('ArrowRight');
  await expect(dialog.locator('.rh-mini').nth(1)).toBeFocused();
  await dialog.getByRole('button', { name: '2026 年 2 月，開啟月視圖', exact: true }).click();
  await expect(dialog.locator('.rh-period')).toContainText('2026 年 2 月');
  await dialog.getByRole('button', { name: '上個月', exact: true }).click();
  await expect(dialog.locator('.rh-period')).toContainText('2026 年 1 月');
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await dialog.getByRole('button', { name: '下個月', exact: true }).click();
  await expect(dialog.locator('.rh-month')).toHaveCSS('animation-name', 'none');
  await page.screenshot({ path: EVIDENCE + '/' + width + '-' + theme + '-' + info.project.name + '.png' });
  expectClean(errors.pageErrors, errors.consoleErrors);
});

test('empty history and touch long-press preserve canonical records', async ({ page }) => {
  await page.clock.setFixedTime(new Date('2026-11-05T12:00:00'));
  await unlockWithDefaults(page);
  await page.goto('/');
  await prepareInteractiveApp(page);
  await page.getByTestId('top-utility-main').click();
  const dialog = page.getByRole('dialog', { name: '今日狀態', exact: true });
  await expect(dialog).toHaveAttribute('data-motion', 'open');
  await expect(dialog.locator('.rh-day')).toHaveCount(30);
  await expect(dialog.locator('.rh-day:not([data-status="beforeStart"])')).toHaveCount(0);
  await expect(dialog.locator('.rh-day-num')).toHaveCount(0);
  const before = await page.evaluate(() => localStorage.getItem('lunartide-check-in'));
  const cell = dialog.locator('[data-date-key="2026-11-05"]');
  await cell.dispatchEvent('pointerdown', { pointerType: 'touch', pointerId: 1, clientX: 20, clientY: 20 });
  await expect(dialog.getByRole('tooltip')).toContainText('尚未開始');
  await cell.dispatchEvent('pointerup', { pointerType: 'touch', pointerId: 1 });
  await cell.click();
  await expect(dialog.getByTestId('report-selected-date')).toHaveCount(0);
  expect(await page.evaluate(() => localStorage.getItem('lunartide-check-in'))).toBe(before);
  await dialog.getByRole('tab', { name: '年', exact: true }).click();
  await expect(dialog.locator('.rh-mini')).toHaveCount(12);
  await expect(dialog.locator('.rh-mini .rh-pixel:not(.is-beforeStart)')).toHaveCount(0);
  await expect(dialog.locator('.rh-mini .rh-pixel.is-beforeStart')).toHaveCount(365);
  await expect(dialog.locator('.rh-mini-badge').first()).toHaveText('尚未開始');
});
