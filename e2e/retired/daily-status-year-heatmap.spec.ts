import { expect, test, type Page } from '@playwright/test';
import { mkdir, writeFile } from 'node:fs/promises';
import { collectErrors, expectClean, prepareInteractiveApp, unlockWithDefaults } from './helpers/unlock';
const EVIDENCE = '/Users/shidaoxiang/Documents/Daily-Status-Heatmap-20261105/evidence';
test.use({ timezoneId: 'Asia/Shanghai' });

async function boot(page: Page, width = 390, theme = 'dark') {
  const errors = collectErrors(page);
  await page.setViewportSize({ width, height: 900 });
  await page.clock.install({ time: new Date('2026-11-05T12:34:00+08:00') });
  await unlockWithDefaults(page);
  await page.route('http://127.0.0.1:47832/**', route => route.fulfill({ status: 200, contentType: 'text/event-stream', headers: { 'Access-Control-Allow-Origin': '*' }, body: ': test only\n\n' }));
  await page.addInitScript(() => {
    if (sessionStorage.getItem('year-heatmap-fixture')) return;
    sessionStorage.setItem('year-heatmap-fixture', '1');
    const record = (date: string, status = 'completed', stamp: string | null = date + 'T09:17:42+08:00') => ({
      id: 'history-' + date, date, kind: 'clock_in', status, clockInAt: stamp, clockOutAt: null, isLate: status === 'late', graceMinutesUsed: 0,
      report: status === 'makeup_required' ? null : { sleepOk: true, mainTask: '原有主要事項', curfewNote: '原有歷史備註' },
      makeupReason: null, moonDewAwarded: 0, ticketNumber: 'EXISTING-' + date, createdAt: date + 'T00:00:00+08:00', updatedAt: date + 'T09:17:42+08:00',
    });
    const records = [record('2026-11-05'), record('2026-11-04'), record('2026-11-03'), record('2026-11-02', 'makeup_required', null), record('2026-11-01'), record('2026-10-30', 'completed', null), record('2025-01-01', 'late'), record('2024-12-31')];
    records.push({ ...record('2024-12-31'), id: 'historical-clock-out', kind: 'clock_out', clockInAt: null, clockOutAt: '2024-12-31T20:05:00+08:00', report: null });
    localStorage.setItem('lunartide-check-in', JSON.stringify({ version: 1, state: { records, corrections: [], settlements: [], policy: { mode: 'simple', clockInDeadline: '23:59', clockOutDeadline: '23:59', graceMinutes: 30, makeupHours: 48, consequenceLevel: 'standard', requireReport: false }, milestoneRewards: [], dismissedTodayDate: null, acknowledgedMissedDate: null } }));
    (window as Window & { __heatmapRejections?: string[] }).__heatmapRejections = [];
    window.addEventListener('unhandledrejection', event => (window as Window & { __heatmapRejections?: string[] }).__heatmapRejections?.push(String(event.reason)));
  });
  await page.goto('/'); await prepareInteractiveApp(page);
  const toggle = page.getByRole('button', { name: theme === 'light' ? '切換至淺色模式' : '切換至深色模式', exact: true });
  if (await toggle.count()) await toggle.click();
  await page.getByTestId('top-utility-main').click();
  const dialog = page.getByRole('dialog', { name: '每日報備', exact: true });
  await expect(dialog).toHaveAttribute('data-motion', 'open');
  await dialog.getByRole('button', { name: '查看詳細紀錄', exact: true }).click();
  await expect(dialog.getByTestId('report-year-heatmap')).toBeVisible();
  return { dialog, errors };
}
const history = (page: Page) => page.evaluate(() => localStorage.getItem('lunartide-check-in'));
test.beforeEach(async ({ browserName }) => { await mkdir(`${EVIDENCE}/${browserName}`, { recursive: true }); });

for (const width of [360, 390, 430, 1440]) for (const theme of ['light', 'dark']) test(`year heatmap ${width} ${theme}`, async ({ page, browserName }) => {
  const { dialog, errors } = await boot(page, width, theme);
  const cells = dialog.locator('.rh-day');
  await expect(cells).toHaveCount(365);
  await expect(dialog.locator('.rh-week')).toHaveCount(53);
  await expect(dialog.locator('.rh-months span')).toHaveCount(12);
  const scroller = dialog.getByTestId('report-heatmap-scroll');
  const geometry = await scroller.evaluate(el => ({ width: el.clientWidth, content: el.scrollWidth, left: el.scrollLeft }));
  if (width < 768) {
    expect(geometry.content).toBeGreaterThan(geometry.width * 3);
    const viewport = (await scroller.boundingBox())!;
    await expect.poll(async () => { const b = (await dialog.locator('.rh-day[data-date-key="2026-11-05"]').boundingBox())!; return b.x >= viewport.x - 1 && b.x + b.width <= viewport.x + viewport.width + 1; }).toBe(true);
    const hit = await dialog.locator('.rh-day[data-date-key="2026-11-05"]').boundingBox();
    expect(Math.round(hit!.width)).toBeGreaterThanOrEqual(44); expect(Math.round(hit!.height)).toBeGreaterThanOrEqual(44);
  } else expect(geometry.content - geometry.width).toBeLessThanOrEqual(1);
  expect(await dialog.evaluate(el => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(1);
  expect(await dialog.locator('.dt-dock-body').evaluate(el => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(1);
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(1);
  const before = await history(page);
  const beforeSummary = await dialog.locator('.dt-status-overview').textContent();
  await dialog.locator('.rh-day[data-date-key="2026-11-05"]').click();
  const detail = dialog.getByTestId('report-selected-date');
  await expect(detail).toContainText('2026-11-05'); await expect(detail).toContainText('已報備');
  await expect(detail.locator('time')).toHaveText('09:17:42'); await expect(detail).toContainText('原有歷史備註');
  await expect(detail).toContainText('原有主要事項');
  expect(await history(page)).toBe(before);
  expect(await dialog.locator('.dt-status-overview').textContent()).toBe(beforeSummary);
  await detail.scrollIntoViewIfNeeded();
  await page.screenshot({ path: `${EVIDENCE}/${browserName}/${width}-${theme}-history.png` });
  await writeFile(`${EVIDENCE}/${browserName}/${width}-${theme}-geometry.json`, JSON.stringify(geometry, null, 2));
  expectClean(errors.pageErrors, errors.consoleErrors);
  expect(await page.evaluate(() => (window as Window & { __heatmapRejections?: string[] }).__heatmapRejections || [])).toEqual([]);
});

test('history browsing, keyboard, month/year boundaries and reload never write records', async ({ page, browserName }) => {
  const { dialog, errors } = await boot(page);
  const before = await history(page);
  const moodBefore = await page.evaluate(() => localStorage.getItem('lunartide-daily-mood-v1'));
  for (const [date, label] of [['2026-11-02', '當日沒有報備紀錄'], ['2026-10-20', '當日沒有報備紀錄'], ['2026-11-06', '尚未到來']]) {
    await dialog.locator(`.rh-day[data-date-key="${date}"]`).click();
    await expect(dialog.getByTestId('report-selected-date')).toContainText(label);
    expect(await history(page)).toBe(before);
  }
  await dialog.locator('.rh-day[data-date-key="2026-10-30"]').click();
  await expect(dialog.getByTestId('report-selected-date')).toContainText('原紀錄未提供報備時間');
  const year = dialog.getByRole('combobox', { name: '報備年份' });
  await year.selectOption('2025'); await dialog.locator('.rh-day[data-date-key="2025-01-01"]').click();
  await expect(dialog.getByTestId('report-selected-date')).toContainText('已報備 · 遲到');
  await year.selectOption('2024'); await expect(dialog.locator('.rh-day')).toHaveCount(366);
  const last = dialog.locator('.rh-day[data-date-key="2024-12-31"]');
  await last.click(); await expect(dialog.getByTestId('report-selected-date')).toContainText('2024-12-31');
  await expect(dialog.getByTestId('report-selected-date')).toContainText('20:05:00');
  await last.focus(); await page.keyboard.press('Control+Home');
  await expect(dialog.locator('.rh-day[data-date-key="2024-01-01"]')).toBeFocused();
  await page.keyboard.press('ArrowDown'); await expect(dialog.getByTestId('report-selected-date')).toContainText('2024-01-02');
  await page.keyboard.press('Control+End'); await expect(last).toBeFocused();
  expect(await history(page)).toBe(before);
  expect(await page.evaluate(() => localStorage.getItem('lunartide-daily-mood-v1'))).toBe(moodBefore);
  await page.screenshot({ path: `${EVIDENCE}/${browserName}/leap-year-keyboard.png` });
  await dialog.getByRole('button', { name: '收合詳細紀錄', exact: true }).click();
  await expect(dialog.locator('.rp-calendar-region')).toBeHidden();
  await dialog.getByRole('button', { name: '查看詳細紀錄', exact: true }).click();
  await expect(dialog.locator('.rh-root')).toBeVisible();
  await dialog.getByRole('button', { name: '關閉', exact: true }).click();
  await page.reload(); await prepareInteractiveApp(page); await page.getByTestId('top-utility-main').click();
  await dialog.getByRole('button', { name: '查看詳細紀錄', exact: true }).click();
  await year.selectOption('2024'); await dialog.locator('.rh-day[data-date-key="2024-12-31"]').click();
  await expect(dialog.getByTestId('report-selected-date')).toContainText('原有歷史備註');
  expect(await history(page)).toBe(before);
  const records = await page.evaluate(() => JSON.parse(localStorage.getItem('lunartide-check-in')!).state.records as {id:string}[]);
  expect(new Set(records.map(r => r.id)).size).toBe(records.length); expect(records).toHaveLength(9);
  expectClean(errors.pageErrors, errors.consoleErrors);
});

test('desktop resize, other tabs and collapsed content keep their owners', async ({ page, browserName }) => {
  const { dialog, errors } = await boot(page, 1440);
  const before = await history(page);
  await dialog.getByRole('button', { name: '切換為浮動視窗', exact: true }).click();
  const grip = dialog.getByRole('button', { name: '調整視窗大小', exact: true });
  await grip.focus(); await page.keyboard.press('Shift+ArrowRight');
  await expect(dialog).toHaveAttribute('data-window-mode', 'free');
  expect(await dialog.locator('.dt-dock-body').evaluate(el => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(1);
  for (const tab of [1, 2, 0]) await dialog.locator('.dt-dock-tab').nth(tab).click();
  await expect(dialog.locator('.rh-root')).toBeVisible();
  expect(await history(page)).toBe(before);
  await page.screenshot({ path: `${EVIDENCE}/${browserName}/desktop-resized.png` });
  expectClean(errors.pageErrors, errors.consoleErrors);
});

test.describe('native mobile touch', () => {
  test.use({ hasTouch: true });
  test('tap only reads a historical or future day', async ({ page, browserName }) => {
    const { dialog, errors } = await boot(page, 390);
    const before = await history(page);
    await dialog.locator('.rh-day[data-date-key="2026-11-05"]').tap();
    await expect(dialog.getByTestId('report-selected-date')).toContainText('09:17:42');
    await dialog.locator('.rh-day[data-date-key="2026-11-06"]').tap();
    await expect(dialog.getByTestId('report-selected-date')).toContainText('尚未到來');
    expect(await history(page)).toBe(before);
    await page.screenshot({ path: `${EVIDENCE}/${browserName}/mobile-touch-future.png` });
    expectClean(errors.pageErrors, errors.consoleErrors);
  });
});
