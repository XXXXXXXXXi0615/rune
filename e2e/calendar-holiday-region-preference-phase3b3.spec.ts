import { expect, test, type Page } from '@playwright/test';
import { unlockWithDefaults } from './helpers/unlock';

/**
 * Rune Calendar Phase 3B-3 — 節假日地區 preference acceptance.
 *
 * 1. default null → 「不顯示」        2. select CN → canonical store value
 * 3. CN/2026 markers appear           4. select null → markers disappear
 * 5. select TW → no fabricated marks  6. persists across reload
 * 7. no IP/locale/timezone inference  8. no customEvents mutation
 * 9. no extra localStorage holiday key
 */

const EVIDENCE = 'docs/reports/evidence/calendar-phase3b3';
const PANEL = '/settings/appearance/calendar-holidays';

async function boot(page: Page, options: { locale?: string; timezone?: string; viewport?: { width: number; height: number }; path?: string } = {}) {
  const errors: string[] = [];
  page.on('console', (message) => { if (message.type() === 'error') errors.push(message.text()); });
  page.on('pageerror', (error) => errors.push(error.message));
  await page.setViewportSize(options.viewport ?? { width: 390, height: 844 });
  await unlockWithDefaults(page);
  await page.goto(options.path ?? PANEL, { waitUntil: 'commit' });
  await expect(page.locator('#pre-splash')).toHaveCount(0, { timeout: 15_000 });
  return errors;
}

const regionValue = (page: Page) => page.evaluate(() => JSON.parse(localStorage.getItem('lunartide_data') || '{}').state?.holidayRegion ?? null);

test('1+2. defaults to 不顯示 and selecting 中國大陸 writes the canonical store value', async ({ page }, testInfo) => {
  const errors = await boot(page);
  const group = page.getByRole('radiogroup', { name: '節假日地區' });
  await expect(group).toBeVisible();
  await expect(group.getByRole('radio', { name: '不顯示' })).toHaveAttribute('aria-checked', 'true');
  expect(await regionValue(page)).toBeNull();
  await page.screenshot({ path: `${EVIDENCE}/calendar-3b3-settings-${testInfo.project.name}.png` });

  await group.getByRole('radio', { name: '中國大陸' }).click();
  await expect(group.getByRole('radio', { name: '中國大陸' })).toHaveAttribute('aria-checked', 'true');
  await expect(group.getByRole('radio', { name: '不顯示' })).toHaveAttribute('aria-checked', 'false');
  expect(await regionValue(page)).toBe('CN');
  expect(errors).toEqual([]);
});

test('3+4. CN markers appear on supported dates and disappear with 不顯示', async ({ page }, testInfo) => {
  const errors = await boot(page);
  const group = page.getByRole('radiogroup', { name: '節假日地區' });
  await group.getByRole('radio', { name: '中國大陸' }).click();
  await page.goto('/calendar?date=2026-09-25', { waitUntil: 'commit' });
  await expect(page.locator('#pre-splash')).toHaveCount(0, { timeout: 15_000 });
  await expect(page.locator('.cal-day[data-date="2026-09-25"] .cal-holiday-mark')).toHaveCount(2);
  await page.screenshot({ path: `${EVIDENCE}/calendar-3b3-cn-markers-390-${testInfo.project.name}.png` });
  // Phone frames keep the inspector in a sheet — open it from the rail.
  await page.getByRole('navigation', { name: '日曆工具' }).getByRole('button', { name: '日程' }).click();
  // C3-A retired the duplicate inspector Holiday card; the compact header
  // identity is the single Holiday presentation for the selected day.
  await expect(page.getByTestId('inspector-holiday-identity')).toBeVisible();
  await page.getByTestId('calendar-utility-panel').getByRole('button', { name: '關閉日程面板' }).click();
  await expect(page.getByTestId('calendar-utility-panel')).toHaveCount(0);

  await page.goto(PANEL, { waitUntil: 'commit' });
  await expect(page.locator('#pre-splash')).toHaveCount(0, { timeout: 15_000 });
  await page.getByRole('radiogroup', { name: '節假日地區' }).getByRole('radio', { name: '不顯示' }).click();
  expect(await regionValue(page)).toBeNull();
  await page.goto('/calendar?date=2026-09-25', { waitUntil: 'commit' });
  await expect(page.locator('#pre-splash')).toHaveCount(0, { timeout: 15_000 });
  expect(await page.locator('.cal-holiday-mark').count()).toBe(0);
  await page.getByRole('navigation', { name: '日曆工具' }).getByRole('button', { name: '日程' }).click();
  // C3-A: no region means no Holiday presentation at all.
  await expect(page.getByTestId('inspector-holiday-identity')).toHaveCount(0);
  expect(errors).toEqual([]);
});

test('5. selecting 台灣 persists the preference with no fabricated markers', async ({ page }) => {
  const errors = await boot(page);
  await page.getByRole('radiogroup', { name: '節假日地區' }).getByRole('radio', { name: '台灣' }).click();
  expect(await regionValue(page)).toBe('TW');
  await page.goto('/calendar?date=2026-09-25', { waitUntil: 'commit' });
  await expect(page.locator('#pre-splash')).toHaveCount(0, { timeout: 15_000 });
  expect(await page.locator('.cal-holiday-mark').count()).toBe(0);
  await expect(page.getByTestId('holiday-section')).toHaveCount(0);
  await expect(page.locator('.toast')).toHaveCount(0);
  expect(errors).toEqual([]);
});

test('6. the selected region survives a reload and null persists explicitly', async ({ page }) => {
  const errors = await boot(page);
  const group = page.getByRole('radiogroup', { name: '節假日地區' });
  await group.getByRole('radio', { name: '日本' }).click();
  await page.reload();
  await expect(page.locator('#pre-splash')).toHaveCount(0, { timeout: 15_000 });
  await expect(page.getByRole('radiogroup', { name: '節假日地區' }).getByRole('radio', { name: '日本' })).toHaveAttribute('aria-checked', 'true');
  expect(await regionValue(page)).toBe('JP');

  await page.getByRole('radiogroup', { name: '節假日地區' }).getByRole('radio', { name: '不顯示' }).click();
  await page.reload();
  await expect(page.locator('#pre-splash')).toHaveCount(0, { timeout: 15_000 });
  await expect(page.getByRole('radiogroup', { name: '節假日地區' }).getByRole('radio', { name: '不顯示' })).toHaveAttribute('aria-checked', 'true');
  expect(await regionValue(page)).toBeNull();
  expect(errors).toEqual([]);
});

test.describe('CN locale + Asia/Shanghai timezone context', () => {
  test.use({ locale: 'zh-CN', timezoneId: 'Asia/Shanghai' });

  test('7+9. CN locale / Asia-Shanghai timezone infer nothing, and no extra holiday key appears', async ({ page }) => {
    const errors: string[] = [];
    page.on('console', (message) => { if (message.type() === 'error') errors.push(message.text()); });
    await page.setViewportSize({ width: 390, height: 844 });
    await unlockWithDefaults(page);
    await page.goto('/calendar?date=2026-09-25', { waitUntil: 'commit' });
    await expect(page.locator('#pre-splash')).toHaveCount(0, { timeout: 15_000 });
    expect(await page.evaluate(() => [navigator.language, Intl.DateTimeFormat().resolvedOptions().timeZone])).toEqual(['zh-CN', 'Asia/Shanghai']);
    expect(await page.locator('.cal-holiday-mark').count()).toBe(0);
    await expect(page.getByTestId('holiday-section')).toHaveCount(0);

    // Selecting a region creates no second storage key.
    await page.goto(PANEL, { waitUntil: 'commit' });
    await expect(page.locator('#pre-splash')).toHaveCount(0, { timeout: 15_000 });
    await page.getByRole('radiogroup', { name: '節假日地區' }).getByRole('radio', { name: '美國' }).click();
    expect(await page.evaluate(() => Object.keys(localStorage).filter((key) => /holiday/i.test(key)))).toEqual([]);
    expect(errors).toEqual([]);
  });
});

test('8. selecting a region never mutates customEvents', async ({ page }) => {
  const errors = await boot(page);
  const eventsBefore = await page.evaluate(() => JSON.stringify(JSON.parse(localStorage.getItem('lunartide_data') || '{}').state?.customEvents ?? []));
  const group = page.getByRole('radiogroup', { name: '節假日地區' });
  await group.getByRole('radio', { name: '中國大陸' }).click();
  await group.getByRole('radio', { name: '不顯示' }).click();
  await group.getByRole('radio', { name: '香港' }).click();
  expect(await page.evaluate(() => JSON.stringify(JSON.parse(localStorage.getItem('lunartide_data') || '{}').state?.customEvents ?? []))).toBe(eventsBefore);
  expect(errors).toEqual([]);
});
