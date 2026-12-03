import { expect, test, type Page } from '@playwright/test';
import { unlockWithDefaults } from './helpers/unlock';

/**
 * HOTFIX regression — 節假日地區 entry reachability from the Settings root.
 *
 * The Phase 3B-3 spec (`calendar-holiday-region-preference-phase3b3.spec.ts`)
 * deep-links straight to `/settings/appearance/calendar-holidays`, so it passes
 * even when the registry row is missing and the panel is unreachable by a user.
 * This spec pins the real user path:
 *
 *   Settings root → 外觀 group → 節假日地區 row → panel → 中國大陸
 */

const ROOT = '/settings';
const PANEL = '/settings/appearance/calendar-holidays';

async function boot(page: Page, path: string) {
  const errors: string[] = [];
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  page.on('pageerror', (e) => errors.push(e.message));
  await page.setViewportSize({ width: 1280, height: 900 });
  await unlockWithDefaults(page);
  await page.goto(path, { waitUntil: 'commit' });
  await expect(page.locator('#pre-splash')).toHaveCount(0, { timeout: 15_000 });
  return errors;
}

const regionValue = (page: Page) =>
  page.evaluate(() => JSON.parse(localStorage.getItem('lunartide_data') || '{}').state?.holidayRegion ?? null);

test('1+2. the 節假日地區 row is rendered in the Settings root under 外觀', async ({ page }) => {
  const errors = await boot(page, ROOT);

  const appearance = page.locator('[data-settings-group="appearance"]');
  await expect(appearance).toBeVisible();
  await expect(appearance.getByRole('heading', { name: '外觀' })).toBeVisible();

  const row = appearance.locator('[data-settings-row="calendar-holidays"]');
  await expect(row).toBeVisible();
  await expect(row).toContainText('節假日地區');
  await expect(row).toContainText('選擇要顯示的節假日曆');

  expect(errors).toEqual([]);
});

test('3+4. clicking the row resolves the route and mounts the panel', async ({ page }) => {
  const errors = await boot(page, ROOT);

  await page.locator('[data-settings-row="calendar-holidays"]').click();
  await expect(page).toHaveURL(new RegExp(`${PANEL}$`));
  await expect(page.getByTestId('calendar-holiday-settings')).toBeVisible();

  expect(errors).toEqual([]);
});

test('5+6+7+8. the panel offers six canonical choices, writes CN, persists, and adds no key', async ({ page }) => {
  const errors = await boot(page, PANEL);

  const group = page.getByRole('radiogroup', { name: '節假日地區' });
  await expect(group).toBeVisible();

  const labels = ['不顯示', '中國大陸', '台灣', '香港', '日本', '美國'];
  for (const label of labels) {
    await expect(group.getByRole('radio', { name: label })).toBeVisible();
  }
  expect(await group.getByRole('radio').count()).toBe(6);

  const keysBefore = await page.evaluate(() => Object.keys(localStorage).sort());

  await expect(group.getByRole('radio', { name: '不顯示' })).toHaveAttribute('aria-checked', 'true');
  await group.getByRole('radio', { name: '中國大陸' }).click();
  await expect(group.getByRole('radio', { name: '中國大陸' })).toHaveAttribute('aria-checked', 'true');
  expect(await regionValue(page)).toBe('CN');

  await page.reload();
  await expect(page.locator('#pre-splash')).toHaveCount(0, { timeout: 15_000 });
  await expect(page.getByRole('radiogroup', { name: '節假日地區' }).getByRole('radio', { name: '中國大陸' }))
    .toHaveAttribute('aria-checked', 'true');
  expect(await regionValue(page)).toBe('CN');

  const newKeys = await page.evaluate((before) => Object.keys(localStorage).filter((k) => !before.includes(k)), keysBefore);
  expect(newKeys).toEqual([]);
  expect(await page.evaluate(() => Object.keys(localStorage).filter((k) => /holiday/i.test(k)))).toEqual([]);

  expect(errors).toEqual([]);
});
