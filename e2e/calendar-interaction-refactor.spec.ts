import { expect, test, type Page } from '@playwright/test';
import { prepareInteractiveApp, unlockWithDefaults } from './helpers/unlock';

const EVIDENCE = 'docs/reports/evidence/calendar-interaction-refactor';

function collectRuntimeErrors(page: Page) {
  const errors: string[] = [];
  page.on('console', message => { if (message.type() === 'error') errors.push(`console:${message.text()}`); });
  page.on('pageerror', error => errors.push(`pageerror:${error.message}`));
  return errors;
}

async function ready(page: Page, width = 1440, height = 900) {
  await page.setViewportSize({ width, height });
  await page.addInitScript(() => {
    if (!sessionStorage.getItem('calendar-interaction-seeded')) {
      localStorage.removeItem('lunartide_period_records_v1');
      sessionStorage.setItem('calendar-interaction-seeded', 'true');
    }
    (window as typeof window & { __calendarUnhandled?: string[] }).__calendarUnhandled = [];
    window.addEventListener('unhandledrejection', event => {
      (window as typeof window & { __calendarUnhandled: string[] }).__calendarUnhandled.push(String(event.reason));
    });
  });
  await unlockWithDefaults(page);
  await page.goto('/calendar');
  await prepareInteractiveApp(page);
}

async function expectRuntimeClean(page: Page, errors: string[]) {
  expect(errors).toEqual([]);
  expect(await page.evaluate(() => (window as typeof window & { __calendarUnhandled?: string[] }).__calendarUnhandled ?? [])).toEqual([]);
}

test('desktop right-click creates unified schedule and period records that survive reload', async ({ page }) => {
  const errors = collectRuntimeErrors(page);
  await ready(page);
  const day = page.locator('.cal-day.today');
  const date = await day.getAttribute('data-date');
  expect(date).toBeTruthy();

  await day.click({ button: 'right' });
  const context = page.getByRole('dialog', { name: '選擇日期操作' });
  await expect(context).toHaveAttribute('data-date', date!);
  await expect(context.getByRole('button', { name: /新增日程/ })).toBeVisible();
  await expect(context.getByRole('button', { name: /記錄生理周期/ })).toBeVisible();
  await page.screenshot({ path: `${EVIDENCE}/desktop-day-context-menu.png`, fullPage: true });

  await context.getByRole('button', { name: /新增日程/ }).click();
  const entrySheet = page.getByRole('dialog', { name: '新增日程' });
  await entrySheet.getByLabel('標題').fill('統一日程驗收');
  await entrySheet.getByLabel('類型').selectOption('anniversary');
  await entrySheet.getByLabel('備註').fill('canonical CalendarEntry');
  await entrySheet.getByRole('button', { name: '建立' }).click();
  await expect(page.getByText('統一日程驗收', { exact: true })).toBeVisible();

  await day.click({ button: 'right' });
  await page.getByRole('dialog', { name: '選擇日期操作' }).getByRole('button', { name: /記錄生理周期/ }).click();
  const periodSheet = page.getByTestId('period-record-sheet');
  await periodSheet.getByRole('radio', { name: '點滴' }).click();
  await periodSheet.getByRole('button', { name: '儲存' }).click();
  await expect(day).toHaveAttribute('data-period-kind', 'actual');

  await page.reload();
  await prepareInteractiveApp(page);
  await expect(page.getByText('統一日程驗收', { exact: true })).toBeVisible();
  await expect(page.locator(`.cal-day[data-date="${date}"]`)).toHaveAttribute('data-period-kind', 'actual');
  const stored = await page.evaluate(() => {
    const raw = JSON.parse(localStorage.getItem('lunartide_data') || '{}');
    return { entries: raw.state?.customEvents ?? [], legacy: raw.state?.timeEvents ?? null, periods: JSON.parse(localStorage.getItem('lunartide_period_records_v1') || '[]') };
  });
  expect(stored.entries.some((entry: { title?: string; category?: string }) => entry.title === '統一日程驗收' && entry.category === 'anniversary')).toBe(true);
  expect(stored.legacy).toEqual([]);
  expect(stored.periods).toHaveLength(1);
  await page.screenshot({ path: `${EVIDENCE}/calendar-entry-period-after-reload.png`, fullPage: true });
  await expectRuntimeClean(page, errors);
});

test('keyboard triggers (ContextMenu key / Shift+F10) open the same day context menu', async ({ page }) => {
  const errors = collectRuntimeErrors(page);
  await ready(page);
  const day = page.locator('.cal-day.today');
  const date = await day.getAttribute('data-date');
  expect(date).toBeTruthy();

  await day.focus();
  await page.keyboard.press('Shift+F10');
  const context = page.getByRole('dialog', { name: '選擇日期操作' });
  await expect(context).toBeVisible();
  await expect(context).toHaveAttribute('data-date', date!);
  await expect(context.getByRole('button', { name: /新增日程/ })).toBeVisible();
  await expect(context.getByRole('button', { name: /記錄生理周期/ })).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(context).toHaveCount(0);
  await expect(day).toBeFocused();

  await page.keyboard.press('ContextMenu');
  await expect(page.getByRole('dialog', { name: '選擇日期操作' })).toBeVisible();
  await expect(page.getByRole('dialog', { name: '選擇日期操作' })).toHaveAttribute('data-date', date!);
  await page.keyboard.press('Escape');
  await expect(context).toHaveCount(0);
  await expect(day).toBeFocused();
  await expectRuntimeClean(page, errors);
});

test('mobile long-press opens the same context menu and restores date-cell focus', async ({ page }) => {
  const errors = collectRuntimeErrors(page);
  await ready(page, 390, 844);
  const day = page.locator('.cal-day.today');
  const box = await day.boundingBox();
  await day.dispatchEvent('pointerdown', { pointerType: 'touch', pointerId: 7, clientX: box!.x + 10, clientY: box!.y + 10, isPrimary: true });
  await page.waitForTimeout(620);
  await day.dispatchEvent('pointerup', { pointerType: 'touch', pointerId: 7, clientX: box!.x + 10, clientY: box!.y + 10, isPrimary: true });
  const context = page.getByRole('dialog', { name: '選擇日期操作' });
  await expect(context).toBeVisible();
  await expect(context.getByRole('button', { name: /新增日程/ })).toBeVisible();
  await expect(context.getByRole('button', { name: /記錄生理周期/ })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await page.screenshot({ path: `${EVIDENCE}/mobile-long-press-context-menu.png`, fullPage: true });
  await page.keyboard.press('Escape');
  await expect(context).toHaveCount(0);
  await expect(day).toBeFocused();
  await expectRuntimeClean(page, errors);
});
