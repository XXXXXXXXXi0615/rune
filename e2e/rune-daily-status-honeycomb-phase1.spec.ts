import { expect, test, type Page } from '@playwright/test';
import { collectErrors, expectClean, prepareInteractiveApp, unlockWithDefaults } from './helpers/unlock';

const TODAY = '2026-09-20';
const DONE = '2026-09-18';
const MISSED = '2026-09-19';
const FUTURE = '2026-09-21';

async function boot(page: Page, width: number) {
  const errors = collectErrors(page);
  await page.clock.install({ time: new Date('2026-09-20T10:00:00') });
  await unlockWithDefaults(page);
  await page.addInitScript(({ done, missed }) => {
    const record = (date: string, status: string) => ({ id: date, date, kind: 'clock_in', status, clockInAt: status === 'completed' ? `${date}T08:00:00.000Z` : null, clockOutAt: null, isLate: false, graceMinutesUsed: 0, report: null, makeupReason: null, moonDewAwarded: 0, ticketNumber: date, createdAt: `${date}T08:00:00.000Z`, updatedAt: `${date}T08:00:00.000Z` });
    localStorage.setItem('lunartide-check-in', JSON.stringify({ version: 1, state: { records: [record(done, 'completed'), record(missed, 'makeup_required')], corrections: [], settlements: [], policy: { mode: 'simple', clockInDeadline: '23:59', clockOutDeadline: '23:59', graceMinutes: 30, makeupHours: 48, consequenceLevel: 'standard', requireReport: false }, milestoneRewards: [], dismissedTodayDate: null } }));
  }, { done: DONE, missed: MISSED });
  await page.setViewportSize({ width, height: width === 1440 ? 900 : width === 430 ? 932 : width === 390 ? 844 : 800 });
  await page.goto('/', { waitUntil: 'commit' });
  await expect(page.locator('#pre-splash')).toHaveCount(0, { timeout: 15000 });
  await prepareInteractiveApp(page);
  await page.getByTestId('top-utility-main').click();
  await expect(page.getByTestId('report-calendar')).toBeVisible();
  return errors;
}

for (const width of [1440, 360, 390, 430]) {
  test(`${width}: honeycomb states, inline detail and no overflow`, async ({ page }, testInfo) => {
    const errors = await boot(page, width);
    const heatmap = page.getByTestId('report-calendar');
    await expect(heatmap.locator('.dt-honeycomb-week')).toHaveCount(5);
    await expect(heatmap.locator('.dt-honeycomb-frame polygon')).toHaveCount(30);
    await expect(heatmap.locator(`[data-date-key="${DONE}"]`)).toHaveClass(/dt-calendar-cell--checked/);
    await expect(heatmap.locator(`[data-date-key="${MISSED}"]`)).toHaveClass(/dt-calendar-cell--missed/);
    await expect(heatmap.locator(`[data-date-key="${TODAY}"]`)).toHaveClass(/dt-calendar-cell--today/);
    await expect(heatmap.locator(`[data-date-key="${FUTURE}"]`)).toHaveClass(/dt-calendar-cell--future/);
    await expect(page.getByTestId('report-monthly')).toBeVisible();
    await expect(page.getByTestId('report-missed')).toBeVisible();
    const geometry = await heatmap.evaluate((root) => {
      const weeks = [...root.querySelectorAll<HTMLElement>('.dt-honeycomb-week')];
      const cells = [...root.querySelectorAll<HTMLElement>('button.dt-calendar-cell')];
      const bounds = root.getBoundingClientRect();
      return { stagger: weeks[1].getBoundingClientRect().left - weeks[0].getBoundingClientRect().left, minCell: Math.min(...cells.map((cell) => cell.getBoundingClientRect().width)), escaped: cells.some((cell) => cell.getBoundingClientRect().right > bounds.right + 1), overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth };
    });
    expect(geometry.stagger).toBeGreaterThan(1);
    expect(geometry.minCell).toBeGreaterThan(30);
    expect(geometry.escaped).toBe(false);
    expect(geometry.overflow).toBeLessThanOrEqual(0);
    for (const [date, state] of [[DONE, '準時'], [MISSED, '漏簽'], [TODAY, '未報備'], [FUTURE, '尚未到來']] as const) {
      await heatmap.locator(`[data-date-key="${date}"]`).click();
      await expect(page.getByTestId('report-selected-date')).toContainText(state);
      await expect(page.locator('.dt-window, .dt-sheet').getByRole('dialog')).toHaveCount(0);
      await expect(page.getByRole('dialog', { name: '今日狀態' })).toHaveCount(1);
    }
    await heatmap.locator(`[data-date-key="${DONE}"]`).focus();
    await page.keyboard.press('Enter');
    await expect(heatmap.locator(`[data-date-key="${DONE}"]`)).toHaveAttribute('aria-pressed', 'true');
    await page.screenshot({ path: testInfo.outputPath(`honeycomb-${width}.png`) });
    expectClean(errors.pageErrors, errors.consoleErrors);
  });
}
