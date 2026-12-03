import { expect, test, type Page } from '@playwright/test';
import { collectErrors, expectClean, prepareInteractiveApp, unlockWithDefaults } from './helpers/unlock';

const TODAY = '2026-09-20';
const LATE = '2026-09-17';
const DONE = '2026-09-18';
const MISSED = '2026-09-19';

async function boot(page: Page, width: number, desktop: boolean) {
  const errors = collectErrors(page);
  await page.clock.install({ time: new Date('2026-09-20T10:00:00') });
  await unlockWithDefaults(page);
  await page.addInitScript(({ width, desktop }) => {
    const record = (date: string, status: string) => ({ id: date, date, kind: 'clock_in', status, clockInAt: status === 'makeup_required' ? null : `${date}T08:00:00.000Z`, clockOutAt: null, isLate: status === 'late', graceMinutesUsed: 0, report: null, makeupReason: null, moonDewAwarded: 0, ticketNumber: date, createdAt: `${date}T08:00:00.000Z`, updatedAt: `${date}T08:00:00.000Z` });
    localStorage.setItem('lunartide-check-in', JSON.stringify({ version: 1, state: { records: [record('2026-09-17', 'late'), record('2026-09-18', 'completed'), record('2026-09-19', 'makeup_required'), record('2026-09-20', 'completed')], corrections: [], settlements: [], policy: { mode: 'simple', clockInDeadline: '23:59', clockOutDeadline: '23:59', graceMinutes: 30, makeupHours: 48, consequenceLevel: 'standard', requireReport: false }, milestoneRewards: [], dismissedTodayDate: null } }));
    if (desktop) localStorage.setItem('lunartide-daily-tide-window-position', JSON.stringify({ x: 100, y: 80, width }));
  }, { width, desktop });
  await page.setViewportSize({ width: desktop ? 1440 : width, height: desktop ? 900 : width === 430 ? 932 : width === 390 ? 844 : 800 });
  await page.goto('/', { waitUntil: 'commit' });
  await expect(page.locator('#pre-splash')).toHaveCount(0, { timeout: 15000 });
  await prepareInteractiveApp(page);
  await page.getByTestId('top-utility-main').click();
  await expect(page.getByTestId('report-calendar')).toBeVisible();
  return errors;
}

for (const mode of [
  ...[720, 640, 480, 360].map((width) => ({ width, desktop: true })),
  ...[360, 390, 430].map((width) => ({ width, desktop: false })),
]) {
  test(`${mode.desktop ? 'desktop float' : 'mobile'} ${mode.width}: stable hexes and status priority`, async ({ page }, testInfo) => {
    const errors = await boot(page, mode.width, mode.desktop);
    const win = page.locator('.dt-window, .dt-sheet');
    const heatmap = page.getByTestId('report-calendar');
    const header = win.locator('.dt-calendar-head');
    await expect(header.getByTestId('report-stats')).toBeVisible();
    await expect(header.getByTestId('report-monthly')).toHaveText('本月 3 次');
    await expect(header.getByTestId('report-missed')).toHaveText('漏簽 17 天');
    await expect(heatmap.locator(`[data-date-key="${LATE}"]`)).toHaveAttribute('aria-label', `${LATE} 遲到`);
    await expect(heatmap.locator(`[data-date-key="${TODAY}"]`)).toHaveClass(/dt-calendar-cell--today/);
    const geometry = await heatmap.evaluate((root) => {
      const cells = [...root.querySelectorAll<HTMLElement>('button.dt-calendar-cell')];
      const frames = cells.map((cell) => cell.querySelector<SVGElement>('.dt-honeycomb-frame')!.getBoundingClientRect());
      const missed = root.querySelector<HTMLElement>('.dt-calendar-cell--missed')!;
      const late = root.querySelector<HTMLElement>('.dt-calendar-cell--late')!;
      const today = root.querySelector<HTMLElement>('.dt-calendar-cell--today')!;
      const stroke = (cell: HTMLElement) => getComputedStyle(cell.querySelector('polygon')!).stroke;
      const x = missed.querySelector<SVGElement>('.dt-calendar-cell-mark')!.getBoundingClientRect();
      return { ratios: frames.map((r) => r.width / r.height), maxFrameWidth: Math.max(...frames.map((r) => r.width)), xWidth: x.width, missStroke: stroke(missed), lateStroke: stroke(late), todayStroke: stroke(today), overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth };
    });
    for (const ratio of geometry.ratios) expect(Math.abs(ratio - 48 / 44)).toBeLessThan(0.015);
    expect(geometry.maxFrameWidth).toBeLessThanOrEqual(48.5);
    expect(geometry.xWidth).toBeLessThanOrEqual(12);
    expect(geometry.lateStroke).not.toBe(geometry.missStroke);
    expect(geometry.todayStroke).not.toBe(geometry.lateStroke);
    expect(geometry.overflow).toBeLessThanOrEqual(0);
    const late = heatmap.locator(`[data-date-key="${LATE}"]`);
    await late.click();
    await expect(win.getByTestId('report-selected-date')).toContainText('遲到');
    const detailNearHeader = await win.evaluate((root) => root.querySelector('.dt-calendar-selection')!.getBoundingClientRect().bottom <= root.querySelector('.dt-honeycomb-heatmap')!.getBoundingClientRect().top + 1);
    expect(detailNearHeader).toBe(true);
    const selectedStroke = await late.locator('polygon').evaluate((node) => getComputedStyle(node).stroke);
    expect(selectedStroke).toBe(geometry.lateStroke);
    await heatmap.locator(`[data-date-key="${MISSED}"]`).click();
    await expect(win.getByTestId('report-selected-date')).toContainText('漏簽');
    await heatmap.locator(`[data-date-key="${TODAY}"]`).click();
    await expect(win.getByTestId('report-selected-date')).toContainText('已報備');
    expect(await heatmap.locator(`[data-date-key="${TODAY}"] polygon`).evaluate((node) => getComputedStyle(node).stroke)).toBe(geometry.todayStroke);
    await expect(page.getByRole('dialog', { name: '今日狀態' })).toHaveCount(1);
    await page.screenshot({ path: testInfo.outputPath(`honeycomb-1.1-${mode.desktop ? 'float' : 'mobile'}-${mode.width}.png`) });
    expectClean(errors.pageErrors, errors.consoleErrors);
  });
}
