import { expect, test, type Locator, type Page } from '@playwright/test';
import { prepareInteractiveApp, unlockWithDefaults } from './helpers/unlock';

const EVIDENCE = 'docs/reports/evidence/calendar-date-wheel-rune-avatar';

function collectErrors(page: Page) {
  const errors: string[] = [];
  page.on('console', message => { if (message.type() === 'error') errors.push(`console:${message.text()}`); });
  page.on('pageerror', error => errors.push(`pageerror:${error.message}`));
  return errors;
}

async function ready(page: Page, width = 1440, height = 900) {
  await page.setViewportSize({ width, height });
  await page.addInitScript(() => {
    if (!sessionStorage.getItem('date-wheel-rune-seeded')) {
      localStorage.removeItem('lunartide_period_records_v1');
      sessionStorage.setItem('date-wheel-rune-seeded', 'true');
    }
    (window as typeof window & { __dateWheelUnhandled?: string[] }).__dateWheelUnhandled = [];
    window.addEventListener('unhandledrejection', event => {
      (window as typeof window & { __dateWheelUnhandled: string[] }).__dateWheelUnhandled.push(String(event.reason));
    });
  });
  await unlockWithDefaults(page);
  await page.goto('/calendar');
  await prepareInteractiveApp(page);
}

async function scrollColumn(picker: Locator, label: '年' | '月' | '日', value: string) {
  const column = picker.getByRole('listbox', { name: label });
  const values = await column.locator('[role="option"]').allTextContents();
  const index = values.findIndex(option => option.trim() === value);
  if (index < 0) throw new Error(`wheel option missing: ${value}`);
  if ((await column.locator('[aria-selected="true"]').textContent())?.trim() === value) return;
  await column.locator('[role="option"]').nth(index).evaluate(element => (element as HTMLElement).click());
  await expect(column.locator('[aria-selected="true"]')).toHaveText(value);
}

async function expectRuntimeClean(page: Page, errors: string[]) {
  expect(errors).toEqual([]);
  expect(await page.evaluate(() => (window as typeof window & { __dateWheelUnhandled?: string[] }).__dateWheelUnhandled ?? [])).toEqual([]);
}

test('CalendarEntry shares the date wheel, clamps dates and persists start/end', async ({ page }) => {
  const errors = collectErrors(page);
  await ready(page);
  await page.locator('.cal-day.today').click({ button: 'right' });
  await page.getByRole('dialog', { name: '選擇日期操作' }).getByRole('button', { name: /新增日程/ }).click();
  const sheet = page.getByRole('dialog', { name: '新增日程' });
  await sheet.getByLabel('標題').fill('Wheel 日程');

  await sheet.getByRole('button', { name: '日期', exact: true }).click();
  let picker = page.getByTestId('date-wheel-picker');
  await expect(picker).toHaveAttribute('data-presentation', 'popover');
  const monthWheel = picker.getByRole('listbox', { name: '月' });
  const initialMonth = (await monthWheel.locator('[aria-selected="true"]').textContent())!.trim();
  // Wait for the actual initial alignment and compare against today's month,
  // rather than an August assumption which already passes in other months.
  await expect.poll(() => monthWheel.evaluate(el => Math.round(el.scrollTop / 44))).toBe(Number(initialMonth) - 1);
  await monthWheel.hover();
  await page.mouse.wheel(0, initialMonth === '12' ? -44 : 44);
  await expect(monthWheel.locator('[aria-selected="true"]')).not.toHaveText(initialMonth);
  await scrollColumn(picker, '月', '08');
  await scrollColumn(picker, '日', '31');
  await scrollColumn(picker, '月', '02');
  await expect(picker.getByRole('listbox', { name: '日' }).locator('[aria-selected="true"]')).toHaveText('28');
  await scrollColumn(picker, '年', '2028');
  await scrollColumn(picker, '日', '29');
  await page.waitForTimeout(120);
  await scrollColumn(picker, '月', '02');
  await expect(picker.getByRole('listbox', { name: '月' }).locator('[aria-selected="true"]')).toHaveText('02');
  await picker.getByRole('button', { name: '確認' }).click();
  await expect(sheet.getByRole('button', { name: '日期', exact: true })).toContainText('2028 年 2 月 29 日');

  await sheet.getByRole('button', { name: '結束日期（選填）' }).click();
  picker = page.getByTestId('date-wheel-picker');
  await scrollColumn(picker, '日', '01');
  await scrollColumn(picker, '月', '03');
  await picker.getByRole('button', { name: '確認' }).click();
  await sheet.getByRole('button', { name: '建立' }).click();
  await expect(sheet).toHaveCount(0);
  await page.reload();
  await prepareInteractiveApp(page);
  const persisted = await page.evaluate(() => {
    const stored = JSON.parse(localStorage.getItem('lunartide_data') || '{}');
    return stored.state?.customEvents?.find((entry: { title?: string }) => entry.title === 'Wheel 日程');
  });
  expect(persisted).toMatchObject({ date: '2028-02-29', endDate: '2028-03-01' });
  await page.goto('/calendar?date=2028-02-29');
  await prepareInteractiveApp(page);
  await expect(page.getByText('Wheel 日程', { exact: true })).toBeVisible();
  await page.screenshot({ path: `${EVIDENCE}/calendar-entry-wheel-persisted.png`, fullPage: true });
  await expectRuntimeClean(page, errors);
});

test('Period start/end use the same wheel and preserve existing range validation', async ({ page }) => {
  const errors = collectErrors(page);
  await ready(page);
  await page.locator('.cal-day.today').click({ button: 'right' });
  await page.getByRole('dialog', { name: '選擇日期操作' }).getByRole('button', { name: /記錄生理周期/ }).click();
  const sheet = page.getByTestId('period-record-sheet');
  await sheet.getByRole('button', { name: '開始日期' }).click();
  let picker = page.getByTestId('date-wheel-picker');
  await scrollColumn(picker, '日', '20');
  await scrollColumn(picker, '月', '08');
  await picker.getByRole('button', { name: '確認' }).click();
  await sheet.getByRole('button', { name: '結束日期' }).click();
  picker = page.getByTestId('date-wheel-picker');
  await scrollColumn(picker, '日', '18');
  await scrollColumn(picker, '月', '08');
  await picker.getByRole('button', { name: '確認' }).click();
  await expect(sheet.getByText('結束日期不能早於開始日期')).toBeVisible();
  await sheet.getByRole('button', { name: '結束日期' }).click();
  picker = page.getByTestId('date-wheel-picker');
  await scrollColumn(picker, '日', '24');
  await scrollColumn(picker, '月', '08');
  await picker.getByRole('button', { name: '確認' }).click();
  await sheet.getByRole('button', { name: '儲存' }).click();
  await page.reload();
  await prepareInteractiveApp(page);
  const records = await page.evaluate(() => JSON.parse(localStorage.getItem('lunartide_period_records_v1') || '[]'));
  expect(records).toEqual(expect.arrayContaining([expect.objectContaining({ startDate: '2026-08-20', endDate: '2026-08-24' })]));
  await expectRuntimeClean(page, errors);
});

test('390px wheel is a touch-safe bottom sheet without horizontal overflow', async ({ page }) => {
  const errors = collectErrors(page);
  await ready(page, 390, 844);
  const day = page.locator('.cal-day.today');
  const box = await day.boundingBox();
  await day.dispatchEvent('pointerdown', { pointerType: 'touch', pointerId: 9, clientX: box!.x + 8, clientY: box!.y + 8, isPrimary: true });
  await page.waitForTimeout(620);
  await day.dispatchEvent('pointerup', { pointerType: 'touch', pointerId: 9, clientX: box!.x + 8, clientY: box!.y + 8, isPrimary: true });
  await page.getByRole('dialog', { name: '選擇日期操作' }).getByRole('button', { name: /新增日程/ }).click();
  await page.getByRole('dialog', { name: '新增日程' }).getByRole('button', { name: '日期', exact: true }).click();
  const picker = page.getByTestId('date-wheel-picker');
  await expect(picker).toHaveAttribute('data-presentation', 'bottom-sheet');
  const dayWheel = picker.getByRole('listbox', { name: '日' });
  const before = await dayWheel.locator('[aria-selected="true"]').textContent();
  const options = await dayWheel.locator('[role="option"]').allTextContents();
  const next = options.find((value) => value !== before);
  expect(next).toBeDefined();
  await dayWheel.getByRole('option', { name: next!, exact: true }).click();
  await expect(dayWheel.locator('[aria-selected="true"]')).toHaveText(next!);
  await page.screenshot({ path: `${EVIDENCE}/mobile-date-wheel-bottom-sheet.png`, fullPage: true });
  await page.keyboard.press('Escape');
  await expect(picker).toHaveCount(0);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await expectRuntimeClean(page, errors);
});

test('Top Rune Avatar is the sole launcher beside Calendar', async ({ page }) => {
  const errors = collectErrors(page);
  await ready(page);
  const avatar = page.getByTestId('route-status-island');
  await expect(avatar).toHaveAttribute('aria-label', '開啟 Rune 功能選單');
  await expect(avatar.locator('.rune-brand-logo')).toBeVisible();
  await expect(page.getByTestId('rune-orb-host')).toHaveCount(0);
  await avatar.click();
  await expect(page.getByRole('menu', { name: 'Rune 快捷工具' }).getByRole('menuitem')).toHaveCount(7);
  await page.keyboard.press('Escape');
  await expect(avatar).toBeFocused();
  await expectRuntimeClean(page, errors);
});

test('390px uses the same Avatar and opens the compact utility sheet', async ({ page }) => {
  await ready(page, 390, 844);
  await expect(page.getByTestId('rune-orb-host')).toHaveCount(0);
  await page.getByTestId('route-status-island').click();
  await expect(page.getByRole('dialog', { name: 'Rune 快捷工具' })).toBeVisible();
});
