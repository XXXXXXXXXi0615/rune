import { expect, test, type Page } from '@playwright/test';
import { unlockWithDefaults } from './helpers/unlock';

/**
 * Calendar selected-date identity hotfix.
 *
 * The month surface, the URL `?date=` and the Day Inspector must always refer
 * to the exact same `YYYY-MM-DD` key. A cell is selected only on a full-key
 * match; another month's same-numbered day must never appear selected.
 */

async function boot(page: Page, path: string) {
  const errors: string[] = [];
  page.on('console', (message) => { if (message.type() === 'error') errors.push(message.text()); });
  page.on('pageerror', (error) => errors.push(error.message));
  await page.setViewportSize({ width: 1440, height: 900 });
  await unlockWithDefaults(page);
  await page.goto(path, { waitUntil: 'commit' });
  await expect(page.locator('#pre-splash')).toHaveCount(0, { timeout: 15_000 });
  await expect(page.getByTestId('calendar-main-stage')).toBeVisible({ timeout: 15_000 });
  await page.waitForTimeout(150);
  return errors;
}

const selectedDates = (page: Page) => page.evaluate(() => Array.from(document.querySelectorAll('.cal-day.selected')).map((node) => node.getAttribute('data-date')));
const monthLabel = (page: Page) => page.locator('.cal-month-label').textContent();

/** URL · month highlight · Inspector header must agree on one date key. */
async function expectAgreement(page: Page, dateKey: string) {
  const [year, month, day] = dateKey.split('-').map(Number);
  await expect(page).toHaveURL(new RegExp(`date=${dateKey}`));
  expect(await selectedDates(page)).toEqual([dateKey]);
  await expect(page.locator('.calendar-inspector-date')).toHaveText(`${month}月${day}日`);
  await expect(page.locator('.calendar-inspector-meta')).toContainText(dateKey.replaceAll('-', '.'));
}

test('deep link to another month: the selection never leaks onto a same-numbered day', async ({ page }) => {
  const errors = await boot(page, '/calendar?date=2026-05-22');

  // The visible month contains the canonical selected date and owns the highlight.
  expect(await monthLabel(page)).toContain('2026年5月');
  await expectAgreement(page, '2026-05-22');

  // The brief's scenario: with September in view, September 22 is NOT selected
  // (same day-of-month as the canonical 2026-05-22).
  for (let step = 0; step < 4; step += 1) await page.getByRole('button', { name: '下個月' }).click();
  expect(await monthLabel(page)).toContain('2026年9月');
  expect(await selectedDates(page)).toEqual([]);
  await expect(page.locator('.cal-day[data-date="2026-09-22"]')).toHaveAttribute('aria-pressed', 'false');
  expect(await page.locator('.cal-day[data-date="2026-09-22"].selected').count()).toBe(0);
  // The URL and Inspector still describe the canonical selection.
  await expect(page).toHaveURL(/date=2026-05-22/);
  await expect(page.locator('.calendar-inspector-date')).toHaveText('5月22日');
  expect(errors).toEqual([]);
});

test('selecting the visible month date moves URL, highlight, and Inspector together', async ({ page }) => {
  const errors = await boot(page, '/calendar?date=2026-05-22');
  for (let step = 0; step < 4; step += 1) await page.getByRole('button', { name: '下個月' }).click();
  await page.locator('.cal-day[data-date="2026-09-22"]').click();

  await expectAgreement(page, '2026-09-22');

  // May 22 no longer owns the selection anywhere in the workspace.
  expect(await page.locator('.cal-day[data-date="2026-05-22"].selected').count()).toBe(0);
  for (let step = 0; step < 4; step += 1) await page.getByRole('button', { name: '上個月' }).click();
  expect(await monthLabel(page)).toContain('2026年5月');
  expect(await selectedDates(page)).toEqual([]);
  await expect(page.locator('.calendar-inspector-date')).toHaveText('9月22日');
  expect(errors).toEqual([]);
});

test('same day-of-month across adjacent months stays independent', async ({ page }) => {
  const errors = await boot(page, '/calendar?date=2026-09-22');
  await expectAgreement(page, '2026-09-22');

  // October 22 must not inherit the September selection.
  await page.getByRole('button', { name: '下個月' }).click();
  expect(await monthLabel(page)).toContain('2026年10月');
  expect(await selectedDates(page)).toEqual([]);
  await expect(page.locator('.cal-day[data-date="2026-10-22"]')).toHaveAttribute('aria-pressed', 'false');

  // Selecting October 22 keeps both months independent on the way back.
  await page.locator('.cal-day[data-date="2026-10-22"]').click();
  await expectAgreement(page, '2026-10-22');
  await page.getByRole('button', { name: '上個月' }).click();
  expect(await selectedDates(page)).toEqual([]);
  await expect(page.locator('.cal-day[data-date="2026-09-22"]')).toHaveAttribute('aria-pressed', 'false');
  await expect(page.locator('.calendar-inspector-date')).toHaveText('10月22日');
  expect(errors).toEqual([]);
});
