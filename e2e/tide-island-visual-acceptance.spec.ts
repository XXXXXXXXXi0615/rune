import { test, expect, type Page } from '@playwright/test';
import { mkdir } from 'node:fs/promises';
import { resolve } from 'node:path';
import { collectErrors, expectClean, prepareInteractiveApp, unlockWithDefaults } from './helpers/unlock';

const OUT = resolve('artifacts/tide-island');

async function seed(page: Page, theme: 'light' | 'dark', preset: 'classic' | 'tide-island') {
  const errors = collectErrors(page);
  await unlockWithDefaults(page);
  await page.addInitScript(({ selectedTheme, selectedPreset }) => {
    const raw = localStorage.getItem('lunartide_data');
    const data = raw ? JSON.parse(raw) : { state: {}, version: 0 };
    data.state = data.state || {};
    data.state.auth = { authEnabled: false };
    data.state.theme = selectedTheme;
    localStorage.setItem('lunartide_data', JSON.stringify(data));
    localStorage.setItem('lunartide-theme-preset', JSON.stringify({ state: { presetId: selectedPreset }, version: 0 }));
  }, { selectedTheme: theme, selectedPreset: preset });
  return errors;
}

async function open(page: Page, path = '/') {
  await page.goto(path, { waitUntil: 'domcontentloaded' });
  await prepareInteractiveApp(page);
  await expect(page.getByTestId('app-shell-ready')).toBeVisible();
}

test.describe('Tide Island visual acceptance', () => {
  test.beforeAll(async () => { await mkdir(OUT, { recursive: true }); });

  test('captures light, dark, shell, modal, mobile and classic evidence', async ({ page }) => {
    const errors = await seed(page, 'light', 'tide-island');
    await page.setViewportSize({ width: 1440, height: 1000 });
    await open(page);
    await expect(page.locator('html')).toHaveAttribute('data-appearance-preset', 'tide-island');
    await page.screenshot({ path: resolve(OUT, 'tide-island-home-light.png'), fullPage: true });
    await page.locator('.desktop-sidebar').screenshot({ path: resolve(OUT, 'tide-island-sidebar.png') });

    await page.evaluate(() => {
      const raw = localStorage.getItem('lunartide_data');
      const data = raw ? JSON.parse(raw) : { state: {} };
      data.state.theme = 'dark';
      localStorage.setItem('lunartide_data', JSON.stringify(data));
    });
    await page.evaluate(() => document.documentElement.dataset.theme = 'dark');
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
    await page.screenshot({ path: resolve(OUT, 'tide-island-home-dark.png'), fullPage: true });

    await open(page, '/settings');
    const appearance = page.locator('.settings-accordion-header', { hasText: '外觀' }).first();
    if (await appearance.getAttribute('aria-expanded') !== 'true') await appearance.click();
    await page.locator('.glass-row', { hasText: '外觀預設' }).first().click();
    await expect(page.locator('.theme-preset-sheet')).toBeVisible();
    await page.locator('.theme-preset-sheet').screenshot({ path: resolve(OUT, 'tide-island-components.png') });
    await page.screenshot({ path: resolve(OUT, 'tide-island-modal.png') });

    await page.setViewportSize({ width: 390, height: 844 });
    await open(page);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(390);
    await page.screenshot({ path: resolve(OUT, 'tide-island-mobile-390.png'), fullPage: true });

    await page.evaluate(() => localStorage.setItem('lunartide-theme-preset', JSON.stringify({ state: { presetId: 'classic' }, version: 0 })));
    await page.setViewportSize({ width: 1440, height: 1000 });
    await page.evaluate(() => document.documentElement.dataset.appearancePreset = 'classic');
    await expect(page.locator('html')).toHaveAttribute('data-appearance-preset', 'classic');
    await page.screenshot({ path: resolve(OUT, 'classic-home-regression.png'), fullPage: true });
    expectClean(errors.pageErrors, errors.consoleErrors);
  });

  test('theme swap does not change saved widget geometry', async ({ page }) => {
    const errors = await seed(page, 'light', 'classic');
    await page.setViewportSize({ width: 1440, height: 1000 });
    await open(page);
    const readGeometry = () => page.locator('.hwg-cell').evaluateAll((cells) => cells.map((cell) => {
      const rect = cell.getBoundingClientRect();
      return { id: cell.getAttribute('data-widget-id'), x: rect.x, y: rect.y, width: rect.width, height: rect.height };
    }));
    const before = await readGeometry();
    await page.evaluate(() => localStorage.setItem('lunartide-theme-preset', JSON.stringify({ state: { presetId: 'tide-island' }, version: 0 })));
    await page.reload({ waitUntil: 'domcontentloaded' });
    await prepareInteractiveApp(page);
    const after = await readGeometry();
    expect(after).toEqual(before);
    expectClean(errors.pageErrors, errors.consoleErrors);
  });
});
