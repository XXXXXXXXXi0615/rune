import { mkdir } from 'node:fs/promises';
import { expect, test, type Page } from '@playwright/test';
import { collectErrors, expectClean, prepareInteractiveApp, unlockWithDefaults } from './helpers/unlock';

const EVIDENCE = 'docs/reports/evidence/daily-status-compact-overview-phase-a';
const NOW = new Date('2026-10-16T04:58:00');

async function boot(page: Page, width: number, height = 900) {
  const errors = collectErrors(page);
  await page.clock.install({ time: NOW });
  await unlockWithDefaults(page);
  await page.route('http://127.0.0.1:47832/events', route => route.fulfill({
    status: 200,
    contentType: 'text/event-stream',
    headers: { 'Access-Control-Allow-Origin': 'http://127.0.0.1:5173' },
    body: ': no telemetry\n\n',
  }));
  await page.addInitScript(() => {
    const record = (date: string, status: 'completed' | 'late' | 'makeup_required') => ({
      id: `phase-a-${date}`, date, kind: 'clock_in', status,
      clockInAt: status === 'makeup_required' ? null : `${date}T04:30:00.000Z`,
      clockOutAt: null, isLate: status === 'late', graceMinutesUsed: 0,
      report: null, makeupReason: null, moonDewAwarded: 0,
      ticketNumber: `PA-${date}`, createdAt: `${date}T04:30:00.000Z`, updatedAt: `${date}T04:30:00.000Z`,
    });
    localStorage.setItem('lunartide-check-in', JSON.stringify({ version: 1, state: {
      records: [record('2026-10-02', 'completed'), record('2026-10-08', 'makeup_required'), record('2026-10-15', 'late')],
      corrections: [], settlements: [],
      policy: { mode: 'simple', clockInDeadline: '23:59', clockOutDeadline: '23:59', graceMinutes: 30, makeupHours: 48, consequenceLevel: 'standard', requireReport: false },
      milestoneRewards: [], dismissedTodayDate: null,
    } }));
    localStorage.setItem('lunartide-daily-mood-v1', JSON.stringify({ version: 2, moods: {
      '2026-10-15': { valence: 3 },
      '2026-10-16': { valence: 7 },
    } }));
    (window as Window & { __phaseARejections?: number }).__phaseARejections = 0;
    window.addEventListener('unhandledrejection', () => {
      const state = window as Window & { __phaseARejections?: number };
      state.__phaseARejections = (state.__phaseARejections ?? 0) + 1;
    });
  });
  await page.setViewportSize({ width, height });
  await page.goto('/');
  await prepareInteractiveApp(page);
  await page.getByTestId('top-utility-main').click();
  const dialog = page.getByRole('dialog', { name: '今日狀態', exact: true });
  await expect(dialog).toHaveAttribute('data-motion', 'open');
  return { dialog, errors };
}

function verifyRuntime(page: Page, errors: ReturnType<typeof collectErrors>) {
  return Promise.all([
    expect.poll(() => page.evaluate(() => (window as Window & { __phaseARejections?: number }).__phaseARejections ?? 0)).toBe(0),
    Promise.resolve(expectClean(errors.pageErrors, errors.consoleErrors)),
  ]);
}

test.beforeAll(async () => { await mkdir(EVIDENCE, { recursive: true }); });

test('container-width composition matrix', async ({ page }, testInfo) => {
  const { dialog, errors } = await boot(page, 1440);
  for (const width of [360, 380, 406, 480, 580, 720]) {
    await dialog.evaluate((node, value) => {
      node.style.width = `${value}px`;
      node.style.maxWidth = 'none';
    }, width);
    const metrics = await dialog.evaluate(node => {
      const overview = node.querySelector<HTMLElement>('.dt-status-overview')!;
      const calendar = node.querySelector<HTMLElement>('.dt-honeycomb-heatmap')!;
      const cells = Array.from(node.querySelectorAll<HTMLElement>('.dt-calendar-cell:not(.dt-calendar-cell--empty)'));
      return {
        overflow: node.scrollWidth - node.clientWidth,
        bodyOverflow: node.querySelector<HTMLElement>('.dt-dock-body')!.scrollWidth - node.querySelector<HTMLElement>('.dt-dock-body')!.clientWidth,
        columns: getComputedStyle(overview).gridTemplateColumns.split(' ').length,
        calendarOverflow: calendar.scrollWidth - calendar.clientWidth,
        minCellWidth: Math.min(...cells.map(cell => cell.getBoundingClientRect().width)),
        minCellHeight: Math.min(...cells.map(cell => cell.getBoundingClientRect().height)),
      };
    });
    expect(metrics.overflow).toBeLessThanOrEqual(0);
    expect(metrics.bodyOverflow).toBeLessThanOrEqual(0);
    expect(metrics.calendarOverflow).toBeLessThanOrEqual(0);
    expect(metrics.minCellWidth).toBeGreaterThanOrEqual(44);
    expect(metrics.minCellHeight).toBeGreaterThanOrEqual(48);
    expect(metrics.columns).toBe(width >= 406 ? 2 : 1);
    await expect(dialog.getByLabel('RUNE STATUS RAIL')).toHaveCount(1);
    await expect(dialog.getByTestId('daily-mood-summary')).toBeVisible();
    await expect(dialog.getByTestId('daily-mood')).toHaveCount(0);
    if (width === 406 || width === 480) {
      await page.screenshot({ path: `${EVIDENCE}/${width}-overview-${testInfo.project.name}.png` });
    }
  }
  await verifyRuntime(page, errors);
});

for (const width of [360, 390, 430]) {
  test(`${width}px real mobile bottom sheet`, async ({ page }, testInfo) => {
    const { dialog, errors } = await boot(page, width, width === 360 ? 800 : width === 390 ? 844 : 932);
    await expect(dialog).toHaveClass(/dt-sheet/);
    await expect(dialog.locator('[data-dt-resize], .dt-term-resize')).toHaveCount(0);
    await expect(dialog.getByLabel('RUNE STATUS RAIL')).toHaveCount(1);
    await expect(dialog.getByTestId('daily-mood-summary')).toContainText('7 / 10');
    const toggle = dialog.getByRole('button', { name: '編輯心境' });
    const hit = await toggle.boundingBox();
    expect(hit?.width).toBeGreaterThanOrEqual(44);
    expect(hit?.height).toBeGreaterThanOrEqual(44);
    expect(await dialog.evaluate(node => node.scrollWidth - node.clientWidth)).toBeLessThanOrEqual(0);
    await page.screenshot({ path: `${EVIDENCE}/${width}-mobile-collapsed-${testInfo.project.name}.png` });
    if (width === 390) {
      await toggle.click();
      await expect(dialog.getByTestId('daily-mood')).toBeVisible();
      await page.screenshot({ path: `${EVIDENCE}/${width}-mobile-expanded-${testInfo.project.name}.png` });
    }
    await verifyRuntime(page, errors);
  });
}

test('canonical progress, mood disclosure, date semantics and other tabs', async ({ page }, testInfo) => {
  const { dialog, errors } = await boot(page, 1440);
  await expect(dialog.getByTestId('report-today-pending')).toContainText('今日未報備');
  await expect(dialog.getByTestId('report-rail-value')).toHaveText('本月報備 2 / 31 天');
  await expect(dialog.getByTestId('report-missed')).toHaveText('漏簽 13 天');
  await expect(dialog.getByRole('progressbar', { name: '本月報備天數' })).toHaveAttribute('value', '2');
  await expect(dialog.getByTestId('daily-mood-summary')).toContainText('今日心境');
  await expect(dialog.getByTestId('daily-mood-summary')).toContainText('7 / 10');
  await expect(dialog.getByTestId('daily-mood-summary')).toContainText('偏正向');

  const report = dialog.getByTestId('report-action');
  const reportBox = await report.boundingBox();
  const overviewBox = await dialog.getByTestId('status-overview').boundingBox();
  expect(reportBox?.width).toBeGreaterThan((overviewBox?.width ?? 0) * .9);
  await report.click();
  await expect(dialog.getByTestId('report-today-result')).toContainText('今日已報備');
  await expect(dialog.getByTestId('report-rail-value')).toHaveText('本月報備 3 / 31 天');

  await dialog.getByRole('button', { name: '編輯心境' }).click();
  const editor = dialog.getByTestId('daily-mood');
  await expect(editor).toBeVisible();
  await editor.getByRole('slider', { name: '今日心境' }).press('Home');
  await expect(dialog.getByTestId('daily-mood-summary')).toContainText('1 / 10');
  await editor.getByRole('button', { name: '清除紀錄' }).click();
  await expect(dialog.getByTestId('daily-mood-summary')).toContainText('尚未記錄');
  await dialog.getByRole('button', { name: '收合心境' }).click();
  await expect(editor).toHaveCount(0);

  await dialog.locator('[data-date-key="2026-10-15"]').click();
  await expect(dialog.getByTestId('daily-mood-summary')).toContainText('2026-10-15 心境');
  await expect(dialog.getByTestId('daily-mood-summary')).toContainText('3 / 10');
  await expect(dialog.getByTestId('daily-mood-summary')).toContainText('負向');
  await dialog.getByRole('button', { name: '查看心境' }).click();
  await expect(dialog.getByTestId('daily-mood-readonly')).toContainText('3 / 10');
  await expect(dialog.getByRole('slider', { name: '今日心境' })).toHaveCount(0);
  await page.screenshot({ path: `${EVIDENCE}/desktop-expanded-history-${testInfo.project.name}.png` });

  await dialog.getByRole('tab', { name: '飲水', exact: true }).click();
  await expect(dialog.getByTestId('hyd-total')).toBeVisible();
  await dialog.getByRole('tab', { name: '作息', exact: true }).click();
  await expect(dialog.getByLabel('作息狀態', { exact: true })).toBeVisible();
  await dialog.getByRole('tab', { name: '報備', exact: true }).click();
  await expect(dialog.getByTestId('report-calendar')).toBeVisible();
  await verifyRuntime(page, errors);
});
