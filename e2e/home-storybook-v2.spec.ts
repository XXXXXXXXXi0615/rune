import { expect, test, type Page } from '@playwright/test';
import { collectErrors, expectClean, prepareInteractiveApp, unlockWithDefaults } from './helpers/unlock';

const shot = (name: string) => `e2e/screenshots/${name}.png`;

async function seedV2(page: Page) {
  await unlockWithDefaults(page);
  await page.addInitScript(() => {
    const now = new Date();
    const app = JSON.parse(localStorage.getItem('lunartide_data') || '{"state":{},"version":0}');
    app.state = app.state || {};
    app.state.theme = 'light';
    app.state.providers = [];
    app.state.activityLogs = Array.from({ length: 42 }, (_, i) => ({ id: `v2-${i}`, type: 'home', title: 'V2 activity', createdAt: now.getTime() - i * 2 * 86400000 }));
    localStorage.setItem('lunartide_data', JSON.stringify(app));
    localStorage.setItem('lunartide_update_seen_version_v1', '2026.08.09');
    (window as Window & { __v2Unhandled?: string[] }).__v2Unhandled = [];
    addEventListener('unhandledrejection', (event) => (window as Window & { __v2Unhandled?: string[] }).__v2Unhandled!.push(String(event.reason)));
  });
}

async function open(page: Page) {
  await page.setViewportSize({ width: 1440, height: 900 });
  await seedV2(page);
  await page.goto('/');
  await prepareInteractiveApp(page);
}

test('simplified Home preserves canonical elements and removes widget grid', async ({ page }) => {
  const errors = collectErrors(page);
  await open(page);

  // Clock present
  await expect(page.getByTestId('moon-glass-clock')).toBeVisible();
  // Presence pill present
  await expect(page.getByTestId('home-presence-pill')).toBeVisible();
  // Retired CTA absent
  await expect(page.getByTestId('home-start-tidebound')).toHaveCount(0);

  // Widget grid absent
  await expect(page.locator('.hwg-grid')).toHaveCount(0);
  // Widget toolbar absent
  await expect(page.locator('.hwg-toolbar-v3')).toHaveCount(0);
  // Edit mode absent
  await expect(page.getByRole('button', { name: '編輯首頁' })).toHaveCount(0);

  expectClean(errors.pageErrors, errors.consoleErrors);
  expect(await page.evaluate(() => (window as Window & { __v2Unhandled?: string[] }).__v2Unhandled)).toEqual([]);
});

test('simplified Home CLAWD safe regions and screenshots remain stable', async ({ page }) => {
  const errors = collectErrors(page);
  await open(page);
  const home = page.locator('.home-view--apple-health');
  // CLAWD does not intersect protected regions
  await expect.poll(async () => page.evaluate(() => {
    const pet = document.querySelector('.companion-pet')?.getBoundingClientRect();
    const regions = [...document.querySelectorAll<HTMLElement>('[data-pet-safe-region]')].map((node) => node.getBoundingClientRect());
    return !pet || regions.every((region) => pet.right <= region.left || pet.left >= region.right || pet.bottom <= region.top || pet.top >= region.bottom);
  }), { timeout: 5000 }).toBe(true);
  await page.screenshot({ path: shot('home-storybook-v2-desktop'), fullPage: true });
  await home.evaluate(el => el.setAttribute('data-decoration', 'off'));
  await expect(home.locator('.home-storybook-decor')).toHaveCount(0);
  expectClean(errors.pageErrors, errors.consoleErrors);
});

test('390px simplified Home does not overflow', async ({ page }) => {
  const errors = collectErrors(page);
  await page.setViewportSize({ width: 390, height: 844 });
  await seedV2(page);
  await page.goto('/');
  await prepareInteractiveApp(page);
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBe(0);
  expectClean(errors.pageErrors, errors.consoleErrors);
});
