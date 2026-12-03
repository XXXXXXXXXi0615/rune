import { expect, test, type Page } from '@playwright/test';
import { unlockWithDefaults } from './helpers/unlock';

async function ready(page: Page) {
  await expect(page.locator('html')).toHaveAttribute('data-shell-ready', 'true', { timeout: 15_000 });
  await expect(page.locator('#pre-splash')).toHaveCount(0, { timeout: 15_000 });
}

test('MoonDiet product routes, navigation and Calendar presentation are retired', async ({ page }) => {
  const errors: string[] = [];
  page.on('console', (message) => { if (message.type() === 'error') errors.push(`console:${message.text()}`); });
  page.on('pageerror', (error) => errors.push(`page:${error.message}`));
  await unlockWithDefaults(page);
  await page.addInitScript(() => {
    const raw = JSON.parse(localStorage.getItem('lunartide_data') || '{"state":{}}');
    raw.state = {
      ...raw.state,
      mealEntries: 'malformed-retired-payload',
      dietReceipts: [{ id: null, mealEntries: 'malformed' }],
      dietSettings: { settlementTime: '25:99' },
      cookingLogs: [{ id: null }],
      recipes: 'malformed',
    };
    localStorage.setItem('lunartide_data', JSON.stringify(raw));
  });

  await page.goto('/diet');
  await ready(page);
  await expect(page).toHaveURL(/\/calendar$/);
  await expect(page.locator('#calendar-view')).toBeVisible();
  const rail = page.getByRole('navigation', { name: '日曆工具' });
  await expect(rail.getByRole('button')).toHaveCount(4);
  expect(await rail.getByRole('button').allTextContents()).toEqual(['日程', '週期', '身體', '生活']);
  await expect(page.getByText('飲食', { exact: true })).toHaveCount(0);
  await expect(page.locator('[data-calendar-utility="diet"], [data-testid="diet-workspace"], .moon-diet-page')).toHaveCount(0);

  const persisted = await page.evaluate(() => JSON.parse(localStorage.getItem('lunartide_data') || '{"state":{}}').state ?? {});
  expect(persisted).not.toHaveProperty('mealEntries');
  expect(persisted).not.toHaveProperty('dietReceipts');
  expect(persisted).not.toHaveProperty('dietSettings');
  expect(persisted).not.toHaveProperty('cookingLogs');
  expect(persisted).not.toHaveProperty('recipes');

  await page.goto('/health/diet');
  await ready(page);
  await expect(page).toHaveURL(/\/calendar$/);
  await expect(page.getByRole('button', { name: '飲食' })).toHaveCount(0);
  expect(errors).toEqual([]);
});
