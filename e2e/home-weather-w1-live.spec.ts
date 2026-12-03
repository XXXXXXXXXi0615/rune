import { expect, test } from '@playwright/test';
import { mkdirSync } from 'node:fs';
import path from 'node:path';

/**
 * W1 Home Weather — REAL Open-Meteo proof (opt-in).
 *
 * Run explicitly:
 *   HW_LIVE=1 npx playwright test e2e/home-weather-w1-live.spec.ts --project=chromium --workers=1
 *
 * This is intentionally separate from the synthetic fixture suite so a network
 * outage cannot be mistaken for a UI regression.
 */

const EVIDENCE = path.resolve('docs/reports/evidence/rune-home-weather-w1');
mkdirSync(EVIDENCE, { recursive: true });

test.skip(process.env.HW_LIVE !== '1', 'Opt-in live API proof; set HW_LIVE=1');

test('live: Open-Meteo forecast + real city search', async ({ page }, testInfo) => {
  test.setTimeout(120_000);
  const errors: string[] = [];
  page.on('console', (message) => { if (message.type() === 'error') errors.push(message.text().slice(0, 200)); });
  page.on('pageerror', (error) => errors.push(error.message.slice(0, 200)));

  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/home-weather-prototype.html?mode=live&palette=light&variant=a');
  await page.getByTestId('hw-root').waitFor();
  await expect(page.locator('[data-testid="hw-root"][data-hw-state="ready"]')).toBeVisible({ timeout: 60_000 });

  const root = page.getByTestId('hw-root');
  await expect(root).toHaveAttribute('data-hw-source', 'network');
  await expect(root).toHaveAttribute('data-hw-stale', 'false');
  const requestUrl = await root.getAttribute('data-hw-request-url');
  expect(requestUrl).toContain('https://api.open-meteo.com/v1/forecast');
  expect(requestUrl).toContain('latitude=25.033');
  expect(Number(await root.getAttribute('data-hw-fetch-ms'))).toBeGreaterThan(0);
  await expect(page.getByTestId('hw-capsule')).toContainText('°');
  await expect(page.getByTestId('hw-hourly').locator('article')).toHaveCount(12);
  await expect(page.getByTestId('hw-daily').locator('article')).toHaveCount(7);
  await page.screenshot({ path: path.join(EVIDENCE, `live-taipei-390-light-${testInfo.project.name}.png`), animations: 'disabled' });

  await page.getByTestId('hw-city-input').fill('東京');
  await page.getByTestId('hw-city-option-東京').waitFor({ timeout: 30_000 });
  await page.getByTestId('hw-city-option-東京').click();
  await expect(page.locator('[data-testid="hw-root"][data-hw-state="ready"]')).toBeVisible({ timeout: 60_000 });
  await expect(root).toHaveAttribute('data-hw-source', 'network');
  const tokyoUrl = await root.getAttribute('data-hw-request-url');
  expect(tokyoUrl).toContain('latitude=35.6895');
  await expect(page.getByTestId('hw-details')).toContainText('東京');
  await expect(page.getByTestId('hw-details')).toContainText('Asia/Tokyo');
  await page.screenshot({ path: path.join(EVIDENCE, `live-tokyo-search-390-light-${testInfo.project.name}.png`), animations: 'disabled' });

  expect(errors).toEqual([]);
});
