import { expect, test, type Page } from '@playwright/test';
import { collectErrors, unlockWithDefaults } from './helpers/unlock';

const seedRecords = [
  { id: 'june', startDate: '2026-06-06', endDate: '2026-06-10', symptoms: [], notes: '', createdAt: 1 },
  { id: 'july', startDate: '2026-07-04', endDate: '2026-07-08', symptoms: [], notes: '', createdAt: 2 },
];


async function focusCalendarMonth(page: import('@playwright/test').Page, targetYear: number, targetMonth: number) {
  // Grid always opens on the current month; navigate to the fixture month.
  const now = new Date();
  let diff = (now.getFullYear() * 12 + now.getMonth()) - (targetYear * 12 + (targetMonth - 1));
  const prev = page.locator('.cal-month-nav .btn-icon').nth(0);
  const next = page.locator('.cal-month-nav .btn-icon').nth(1);
  while (diff > 0) { await prev.click(); await page.waitForTimeout(100); diff -= 1; }
  while (diff < 0) { await next.click(); await page.waitForTimeout(100); diff += 1; }
  await page.waitForTimeout(200);
}

async function boot(page: Page, width = 1440) {
  await page.setViewportSize({ width, height: width === 390 ? 844 : width === 1024 ? 768 : 900 });
  await page.addInitScript((records) => {
    if (sessionStorage.getItem('period-phase2b-seeded') === '1') return;
    sessionStorage.setItem('period-phase2b-seeded', '1');
    localStorage.setItem('lunartide_period_records_v1', JSON.stringify(records));
  }, seedRecords);
  await unlockWithDefaults(page);
  await page.goto('/calendar?date=2026-08-01');
  await expect(page.getByTestId('calendar-notebook')).toBeVisible({ timeout: 15_000 });
  await focusCalendarMonth(page, 2026, 8);
}

async function createRecord(page: Page) {
  await page.getByTestId('calendar-period-section').getByRole('button', { name: '記錄生理周期' }).click();
  const sheet = page.getByTestId('period-record-sheet');
  await expect(sheet).toBeVisible();
  await sheet.getByRole('radio', { name: '中', exact: true }).click();
  await sheet.getByRole('slider', { name: '心情' }).press('Home');
  await sheet.getByRole('button', { name: '儲存' }).click();
  await expect(sheet).toHaveCount(0);
}

async function setWheelDate(page: Page, field: '開始日期' | '結束日期', year: string, month: string, day: string) {
  await page.getByTestId('period-record-sheet').getByRole('button', { name: field }).click();
  const picker = page.getByTestId('date-wheel-picker');
  for (const [label, value] of [['年', year], ['日', day], ['月', month]] as const) {
    const column = picker.getByRole('listbox', { name: label });
    const values = await column.locator('[role="option"]').allTextContents();
    const index = values.findIndex(option => option.trim() === value);
    if ((await column.locator('[aria-selected="true"]').textContent())?.trim() === value) continue;
    await column.locator('[role="option"]').nth(index).evaluate(element => (element as HTMLElement).click());
    await expect(column.locator('[aria-selected="true"]')).toHaveText(value);
  }
  await expect(picker).toHaveAttribute('data-value', `${year}-${month}-${day}`);
  await picker.getByRole('button', { name: '確認' }).click();
}

test.describe('Period × Calendar shared write integration', () => {
  test('create, edit and delete refresh Calendar immediately', async ({ page }) => {
    const { consoleErrors, pageErrors } = collectErrors(page);
    await boot(page);
    await createRecord(page);
    const detail = page.getByTestId('calendar-period-section');
    await expect(detail).toContainText('月經第 1 天');
    await expect(page.locator('[role="gridcell"][aria-label*="2026-08-01"][aria-label*="月經第 1 天"]')).toHaveAttribute('data-period-kind', 'actual');
    await detail.getByRole('button', { name: '編輯生理周期' }).click();
    const sheet = page.getByTestId('period-record-sheet');
    await sheet.getByRole('radio', { name: '重', exact: true }).click();
    await sheet.getByRole('slider', { name: '心情' }).press('End');
    await sheet.getByRole('button', { name: '儲存' }).click();
    await detail.getByRole('button', { name: '編輯生理周期' }).click();
    await page.getByTestId('period-record-sheet').getByRole('button', { name: '刪除' }).click();
    await page.getByTestId('period-record-sheet').getByRole('button', { name: '確認刪除' }).click();
    await expect(detail.getByRole('button', { name: '記錄生理周期' })).toBeVisible();
    await expect(page.locator('[role="gridcell"][aria-label*="2026-08-01"][data-period-kind="actual"]')).toHaveCount(0);
    expect(pageErrors).toEqual([]); expect(consoleErrors).toEqual([]);
  });

  test('duplicate-date choice is explicit and reload preserves canonical writes', async ({ page }) => {
    const { consoleErrors, pageErrors } = collectErrors(page);
    await boot(page);
    await page.getByTestId('calendar-period-section').getByRole('button', { name: '記錄生理周期' }).click();
    const sheet = page.getByTestId('period-record-sheet');
    await setWheelDate(page, '開始日期', '2026', '07', '04');
    await setWheelDate(page, '結束日期', '2026', '07', '08');
    await expect(sheet.getByRole('button', { name: '開始日期' })).toContainText('2026 年 7 月 4 日');
    await expect(sheet.getByRole('button', { name: '結束日期' })).toContainText('2026 年 7 月 8 日');
    await sheet.getByRole('slider', { name: '心情' }).press('ArrowRight');
    await sheet.getByRole('button', { name: '儲存' }).click();
    await expect(sheet).toContainText('已存在相同日期範圍');
    await sheet.getByRole('button', { name: '更新原紀錄' }).click();
    await page.reload();
    await expect(page.getByTestId('calendar-notebook')).toBeVisible({ timeout: 15_000 });
    const persisted = await page.evaluate(() => JSON.parse(localStorage.getItem('lunartide_period_records_v1') || '[]'));
    expect(persisted.filter((record: { startDate: string }) => record.startDate === '2026-07-04')).toHaveLength(1);
    expect(persisted.find((record: { startDate: string; mood: string }) => record.startDate === '2026-07-04')?.mood).toBe('gentle');
    expect(pageErrors).toEqual([]); expect(consoleErrors).toEqual([]);
  });

  test('PeriodPage opens the same shared editor and responsive layouts do not overflow', async ({ page }) => {
    const { consoleErrors, pageErrors } = collectErrors(page);
    await boot(page, 390);
    await page.getByTestId('calendar-period-section').getByRole('button', { name: '記錄生理周期' }).click();
    await expect(page.getByTestId('period-record-sheet')).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
    await page.getByTestId('period-record-sheet').getByRole('button', { name: '取消' }).click();
    await page.goto('/period');
    await page.getByRole('button', { name: '記錄今日潮位', exact: true }).click();
    await expect(page.getByTestId('period-record-sheet')).toBeVisible();
    expect(pageErrors).toEqual([]); expect(consoleErrors).toEqual([]);
  });

  test('1024px editor remains contained and keyboard-closeable', async ({ page }) => {
    const { consoleErrors, pageErrors } = collectErrors(page);
    await boot(page, 1024);
    await page.getByTestId('calendar-period-section').getByRole('button', { name: '記錄生理周期' }).click();
    const sheet = page.getByTestId('period-record-sheet');
    await expect(sheet).toBeVisible();
    await expect(sheet.getByLabel('開始日期')).toBeFocused();
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
    await sheet.press('Escape');
    await expect(sheet).toHaveCount(0);
    expect(pageErrors).toEqual([]); expect(consoleErrors).toEqual([]);
  });
});
