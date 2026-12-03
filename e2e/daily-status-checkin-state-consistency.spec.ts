import { expect, test, type Page } from '@playwright/test';
import { collectErrors, expectClean, prepareInteractiveApp, unlockWithDefaults } from './helpers/unlock';

const fixedNow = new Date(2026, 9, 2, 14, 26, 0);

async function openStash(page: Page) {
  await page.goto('/stash');
  await prepareInteractiveApp(page);
  await expect(page.getByTestId('top-utility-main')).toBeVisible();
}

async function openReport(page: Page) {
  await page.getByTestId('top-utility-main').click();
  const window = page.locator('.dt-window, .dt-sheet');
  await expect(window).toBeVisible();
  await window.locator('.dt-dock-tab[aria-label="報備"]').click();
  return window;
}

test.beforeEach(async ({ page }) => {
  await page.clock.install({ time: fixedNow });
  await page.addInitScript(() => {
    if (!sessionStorage.getItem('checkin-consistency-fixture-ready')) {
      localStorage.removeItem('lunartide-check-in');
      sessionStorage.setItem('checkin-consistency-fixture-ready', '1');
    }
    (window as Window & { __checkInUnhandled?: string[] }).__checkInUnhandled = [];
    window.addEventListener('unhandledrejection', (event) => {
      (window as Window & { __checkInUnhandled?: string[] }).__checkInUnhandled!.push(String(event.reason));
    });
  });
  await unlockWithDefaults(page);
});

test('top status and Report share pending, receipt, reload, and next-day state', async ({ page }) => {
  const errors = collectErrors(page);
  await openStash(page);

  const top = page.getByTestId('top-utility-main');
  await expect(top).toContainText('DAILY STATUS');
  await expect(top).toContainText('未報備');
  await expect(top).toContainText('14:26');

  let report = await openReport(page);
  await expect(report.getByTestId('report-today-pending')).toContainText('○ 今日未報備');
  await expect(report.getByTestId('report-today-pending')).toContainText('14:26');

  await report.getByTestId('report-action').click();
  await expect(report.getByTestId('report-today-result')).toContainText('✓ 今日已報備');
  await expect(report.getByTestId('report-today-result')).toContainText('14:26');
  await expect(top).toContainText('已報備');
  await expect(top).toContainText('14:26');
  // The header's obs-check ✓ is the reported marker (in the DOM regardless of opacity).
  await expect(top.locator('.obs-check')).toHaveText('✓');
  await expect(report.locator('[data-date-key="2026-10-02"]')).toHaveAttribute('aria-label', /已報備|遲到/);

  await page.keyboard.press('Escape');
  await page.reload();
  await prepareInteractiveApp(page);
  await expect(page.getByTestId('top-utility-main')).toContainText('DAILY STATUS');
  await expect(page.getByTestId('top-utility-main')).toContainText('已報備');
  await expect(page.getByTestId('top-utility-main')).toContainText('14:26');
  report = await openReport(page);
  await expect(report.getByTestId('report-today-result')).toContainText('✓ 今日已報備');
  await expect(report.getByTestId('report-today-result')).toContainText('14:26');

  await page.keyboard.press('Escape');
  await page.clock.setFixedTime(new Date(2026, 9, 3, 9, 5, 0));
  await page.reload();
  await prepareInteractiveApp(page);
  const nextHeader = page.getByTestId('top-utility-main');
  await expect(nextHeader).toContainText('DAILY STATUS');
  await expect(nextHeader).toContainText('未報備');
  await expect(nextHeader).toContainText('09:05');
  report = await openReport(page);
  await expect(report.getByTestId('report-today-pending')).toContainText('○ 今日未報備');
  await expect(report.getByTestId('report-today-pending')).toContainText('09:05');

  expectClean(errors.pageErrors, errors.consoleErrors);
  expect(await page.evaluate(() => (window as Window & { __checkInUnhandled?: string[] }).__checkInUnhandled ?? [])).toEqual([]);
});

test('a missed placeholder never renders as a successful report', async ({ page }) => {
  await page.addInitScript(() => {
    const date = '2026-10-02';
    localStorage.setItem('lunartide-check-in', JSON.stringify({
      state: {
        records: [{
          id: 'missed-today', date, kind: 'clock_in', status: 'makeup_required',
          clockInAt: null, clockOutAt: null, isLate: false, graceMinutesUsed: 0,
          report: null, makeupReason: null, moonDewAwarded: 0, ticketNumber: 'TC-MISS',
          createdAt: '2026-10-02T12:00:00.000Z', updatedAt: '2026-10-02T12:00:00.000Z',
        }],
      },
      version: 1,
    }));
  });
  await openStash(page);

  await expect(page.getByTestId('top-utility-main')).toContainText('DAILY STATUS');
  await expect(page.getByTestId('top-utility-main')).toContainText('未報備');
  const report = await openReport(page);
  await expect(report.getByTestId('report-today-pending')).toContainText('○ 今日未報備');
  await expect(report.getByTestId('report-today-result')).toHaveCount(0);
});
