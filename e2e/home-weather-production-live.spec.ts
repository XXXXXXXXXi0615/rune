import { expect, test } from '@playwright/test';
import { mkdirSync } from 'node:fs';
import path from 'node:path';
import { isEnvironmentalNoise, prepareInteractiveApp, unlockWithDefaults } from './helpers/unlock';

/** Production Home Weather — real Open-Meteo proof (opt-in). */
const EVIDENCE = path.resolve('docs/reports/evidence/rune-home-weather-production');
mkdirSync(EVIDENCE, { recursive: true });
test.skip(process.env.HW_LIVE !== '1', 'Opt-in live API proof; set HW_LIVE=1');

test('live: Home strip loads Open-Meteo, searches Tokyo and exposes source', async ({ page }, testInfo) => {
  test.setTimeout(120_000);
  const errors: string[] = [];
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text().slice(0, 200)); });
  page.on('pageerror', (e) => errors.push(e.message.slice(0, 200)));
  await page.setViewportSize({ width: 390, height: 844 });
  await unlockWithDefaults(page);
  await page.goto('/');
  await prepareInteractiveApp(page);
  const closeDailyTide = page.locator('.dt-dock-close[aria-label="關閉"]');
  if (await closeDailyTide.isVisible().catch(() => false)) await closeDailyTide.click();
  const strip = page.getByTestId('home-weather-strip');
  await expect(strip).toBeVisible();
  await expect(strip).toHaveAttribute('data-weather-state', 'idle');

  await strip.click();
  await page.getByTestId('home-weather-city-input').fill('台北市');
  await page.getByTestId('home-weather-city-台北市').waitFor({ timeout: 60_000 });
  await page.getByTestId('home-weather-city-台北市').click();
  await expect(page.getByTestId('home-weather-compact')).toBeVisible({ timeout: 60_000 });
  await expect(strip).toHaveAttribute('data-weather-source', 'network');
  expect(await strip.getAttribute('data-weather-request-url')).toContain('https://api.open-meteo.com/v1/forecast');
  expect(await strip.getAttribute('data-weather-timezone')).toBe('Asia/Taipei');
  expect(Number(await strip.getAttribute('data-weather-fetch-ms'))).toBeGreaterThan(0);
  await expect(page.getByTestId('home-weather-hourly').locator('article')).toHaveCount(12);
  await expect(page.getByTestId('home-weather-daily').locator('article')).toHaveCount(7);
  await page.screenshot({ path: path.join(EVIDENCE, `live-taipei-390-${testInfo.project.name}.png`), animations: 'disabled' });

  await page.getByTestId('home-weather-city-input').fill('東京');
  await page.getByTestId('home-weather-city-東京').waitFor({ timeout: 60_000 });
  await page.getByTestId('home-weather-city-東京').click();
  await expect(page.getByTestId('home-weather-compact')).toContainText('東京', { timeout: 60_000 });
  await expect(strip).toHaveAttribute('data-weather-timezone', 'Asia/Tokyo');
  await expect(page.getByTestId('home-weather-sheet')).toContainText('Asia/Tokyo');
  await page.screenshot({ path: path.join(EVIDENCE, `live-tokyo-390-${testInfo.project.name}.png`), animations: 'disabled' });
  expect(errors.filter((error) => !isEnvironmentalNoise(error))).toEqual([]);
});
