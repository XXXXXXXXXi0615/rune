import { expect, test } from '@playwright/test';
import { collectErrors, unlockWithDefaults, prepareInteractiveApp } from './helpers/unlock';

const periodRecords = [
  { id: 'period-june', startDate: '2026-06-06', endDate: '2026-06-10', symptoms: [], notes: '', createdAt: 1 },
  { id: 'period-july', startDate: '2026-07-04', endDate: '2026-07-08', symptoms: [], notes: '', createdAt: 2 },
  { id: 'period-august', startDate: '2026-08-01', endDate: '2026-08-05', symptoms: ['腹痛'], symptomTags: ['腹痛'], symptomRawText: '腹痛', notes: '', mood: 'calm', createdAt: 3 },
];


async function boot(page: import('@playwright/test').Page, width = 1440) {
  await page.clock.install({time: new Date('2026-08-02T10:00:00+08:00')});
  await page.setViewportSize({ width, height: width === 390 ? 844 : 900 });
  await page.addInitScript((records) => localStorage.setItem('lunartide_period_records_v1', JSON.stringify(records)), periodRecords);
  await unlockWithDefaults(page);
  await page.goto('/calendar?date=2026-08-02');
  await prepareInteractiveApp(page);
  await expect(page.getByTestId('calendar-main-stage')).toBeVisible();
}

test.describe('Period × Calendar read integration', () => {
  test('renders semantic period layers without replacing selection or today', async ({ page }) => {
    const { consoleErrors, pageErrors } = collectErrors(page);
    await boot(page);

    const actual = page.locator('[role="gridcell"][aria-label*="2026-08-02"][aria-label*="月經第 2 天"]');
    await expect(actual).toHaveAttribute('data-period-kind', 'actual');
    await expect(actual).toHaveAttribute('aria-pressed', 'true');
    await expect(page.locator('.cal-day.today')).toHaveCount(1);

    await expect(page.locator('[role="gridcell"][aria-label*="2026-08-29"][aria-label*="預測月經第 1 天"]')).toHaveAttribute('data-period-kind', 'predicted');
    await expect(page.locator('[role="gridcell"][aria-label*="2026-08-14"][aria-label*="預測排卵日"]')).toHaveAttribute('data-period-kind', 'ovulation');
    await expect(page.locator('[role="gridcell"][aria-label*="2026-08-13"][aria-label*="排卵期"]')).toHaveAttribute('data-period-kind', 'fertile');
    await expect(actual).toHaveAttribute('aria-label', /有心情紀錄/);
    await expect(actual).toHaveAttribute('aria-label', /有症狀紀錄/);

    expect(pageErrors).toEqual([]);
    expect(consoleErrors).toEqual([]);
  });

  test('month navigation and reload preserve canonical mapping', async ({ page }) => {
    const { consoleErrors, pageErrors } = collectErrors(page);
    await boot(page);
    await page.locator('.cal-month-nav .btn-icon').nth(1).click();
    await expect(page.locator('[role="gridcell"][aria-label*="2026-09-26"][aria-label*="預測月經第 1 天"]')).toBeVisible();
    await page.reload();
    await prepareInteractiveApp(page);
    await expect(page.locator('[role="gridcell"][aria-label*="2026-08-02"][aria-label*="月經第 2 天"]')).toBeVisible({ timeout: 15_000 });
    expect(pageErrors).toEqual([]);
    expect(consoleErrors).toEqual([]);
  });

  test('390px remains readable and overflow-free', async ({ page }) => {
    const { consoleErrors, pageErrors } = collectErrors(page);
    await boot(page, 390);
    await expect(page.locator('[role="gridcell"][aria-label*="2026-08-02"][aria-label*="月經第 2 天"] .cal-day-num')).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
    expect(pageErrors).toEqual([]);
    expect(consoleErrors).toEqual([]);
  });
});
