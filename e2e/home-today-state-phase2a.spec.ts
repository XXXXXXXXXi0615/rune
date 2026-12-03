import { expect, test, type Page } from '@playwright/test';
import { collectErrors, expectClean, prepareInteractiveApp, unlockWithDefaults } from './helpers/unlock';

/**
 * Today State (ribbon removal) contract — re-expressed on the current Home
 * composition (Phase 2B: semantic v7 layout inside HomeWidgetStack).
 *
 * What stays valid from the original phase: the Today ribbon is gone, the hero
 * connects densely to the next surface, canonical domain stores accept writes
 * and their owners reflect them, the check-in / hydration surfaces stay
 * reachable, light/dark/390 keep no overflow, and runtime errors stay at zero.
 *
 * Retired Home presentation assumptions (the editable `hwg-*` workspace, the
 * hydration / check-in grid widgets, the `.home-workspace` band and the v5
 * freeform layout fixture) are not restored.
 */

const shot = (name: string) => `e2e/screenshots/home-today-state/${name}.png`;

async function openHome(page: Page, width = 1440, height = 900) {
  await page.setViewportSize({ width, height });
  await unlockWithDefaults(page);
  await page.goto('/');
  await prepareInteractiveApp(page);
  await expect(page.getByTestId('home-widget-stack')).toBeVisible();
  await expect(page.getByTestId('moon-glass-clock')).toBeVisible();
}

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.removeItem('lunartide-check-in');
    localStorage.removeItem('lunartide-hydration-v1');
    (window as Window & { __todayUnhandled?: string[] }).__todayUnhandled = [];
    window.addEventListener('unhandledrejection', (event) => (window as Window & { __todayUnhandled?: string[] }).__todayUnhandled!.push(String(event.reason)));
  });
});

async function readHomeMetrics(page: Page) {
  return page.evaluate(() => {
    const rows = [...document.querySelectorAll<HTMLElement>('[data-home-widget-row]')];
    const first = rows[0]?.getBoundingClientRect();
    const second = rows[1]?.getBoundingClientRect();
    return {
      rowCount: rows.length,
      rowIds: rows.map((row) => row.getAttribute('data-widget-id')),
      heroToNextGap: first && second ? second.top - first.bottom : null,
      viewportWidth: document.documentElement.clientWidth,
      scrollWidth: document.documentElement.scrollWidth,
    };
  });
}

async function openDailyTideFromCheckIn(page: Page) {
  await page.getByTestId('top-utility-main').click();
  await expect(page.locator('.dt-window')).toBeVisible();
  await expect(page.locator('.dt-dock-tab[aria-label="報備"]')).toHaveAttribute('aria-pressed', 'true');
}

async function openHydrationTab(page: Page) {
  await page.getByRole('button', { name: '開啟今日飲水' }).click();
  await expect(page.locator('.dt-dock-tab[aria-label="飲水"]')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByTestId('hydration-tab')).toBeVisible();
}

test('ribbon is gone; the hero connects directly to the next widget with no reserved band', async ({ page }) => {
  const errors = collectErrors(page);
  await openHome(page);
  await expect(page.getByTestId('today-state-strip')).toHaveCount(0);

  const metrics = await readHomeMetrics(page);
  expect(metrics.rowCount).toBe(3);
  expect(metrics.rowIds).toEqual(['moon-clock', 'presence', 'pixel-world']);
  // The hero (clock) and the widget after it are one continuous dense stack.
  expect(metrics.heroToNextGap).not.toBeNull();
  expect(metrics.heroToNextGap!).toBeLessThan(40);
  expect(metrics.heroToNextGap!).toBeLessThanOrEqual(16);
  expect(metrics.scrollWidth - metrics.viewportWidth).toBe(0);

  await page.screenshot({ path: shot('home-today-state-ribbon-removed-desktop'), fullPage: true });
  expectClean(errors.pageErrors, errors.consoleErrors);
  expect(await page.evaluate(() => (window as Window & { __todayUnhandled?: string[] }).__todayUnhandled)).toEqual([]);
});

test('canonical writes stay accepted and the Home owners reflect them without runtime errors', async ({ page }) => {
  const errors = collectErrors(page);
  await openHome(page);

  // Hydration: written through the canonical hydration surface, reflected there
  // and persisted by the canonical store.
  await openHydrationTab(page);
  await expect(page.getByTestId('hyd-total')).toHaveText('0');
  await page.getByTestId('hyd-quick-500').click();
  await expect(page.getByTestId('hyd-total')).toHaveText('500');
  await expect(page.getByTestId('hydration-tab')).toContainText('/ 2000 ml');
  expect(await page.evaluate(() => localStorage.getItem('lunartide-hydration-v1'))).toContain('"amountMl":500');
  await page.keyboard.press('Escape');
  await expect(page.locator('.dt-window')).toHaveCount(0);
  await expect(page.getByTestId('daily-checkin-welcome')).toHaveCount(0);

  // Check-in: the canonical report action writes once and updates the top utility summary.
  await openDailyTideFromCheckIn(page);
  await page.getByTestId('report-action').click();
  await expect(page.getByTestId('report-today-result')).toContainText('今日已報備');
  await expect(page.getByTestId('top-utility-main')).toContainText('連續 1 天');
  expect(await page.evaluate(() => localStorage.getItem('lunartide-check-in'))).toContain('"kind":"clock_in"');

  await page.screenshot({ path: shot('home-today-state-writes-desktop'), fullPage: true });
  expectClean(errors.pageErrors, errors.consoleErrors);
  expect(await page.evaluate(() => (window as Window & { __todayUnhandled?: string[] }).__todayUnhandled)).toEqual([]);
});

test('check-in and hydration surfaces remain reachable from the Home utility entries', async ({ page }) => {
  const errors = collectErrors(page);
  await openHome(page);

  await openDailyTideFromCheckIn(page);
  await page.keyboard.press('Escape');
  await expect(page.locator('.dt-window')).toHaveCount(0);
  await expect(page.getByTestId('daily-checkin-welcome')).toHaveCount(0);

  await openHydrationTab(page);
  await expect(page.getByTestId('hyd-date')).toContainText('今日飲水');
  expectClean(errors.pageErrors, errors.consoleErrors);
});

test('light and dark keep a dense hero-to-widget seam on desktop without overflow', async ({ page }) => {
  const errors = collectErrors(page);
  await openHome(page);
  const themeToggle = page.locator('.home-theme-toggle');
  if (await themeToggle.getAttribute('data-theme-target') === 'light') await themeToggle.click();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
  const light = await readHomeMetrics(page);
  expect(light.heroToNextGap!).toBeLessThanOrEqual(16);
  expect(light.scrollWidth - light.viewportWidth).toBe(0);
  await page.screenshot({ path: shot('home-today-state-light-desktop'), fullPage: true });

  await themeToggle.click();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  const dark = await readHomeMetrics(page);
  expect(dark.heroToNextGap!).toBeLessThanOrEqual(16);
  expect(dark.scrollWidth - dark.viewportWidth).toBe(0);
  await page.screenshot({ path: shot('home-today-state-dark-desktop'), fullPage: true });
  expectClean(errors.pageErrors, errors.consoleErrors);
});

test('390px keeps Home dense and the viewport overflow-free', async ({ page }) => {
  const errors = collectErrors(page);
  await openHome(page, 390, 844);
  await expect(page.getByTestId('home-widget-stack')).toBeVisible();
  const metrics = await readHomeMetrics(page);
  expect(metrics.heroToNextGap!).toBeLessThanOrEqual(16);
  expect(metrics.scrollWidth - metrics.viewportWidth).toBe(0);
  await page.screenshot({ path: shot('home-today-state-mobile-390'), fullPage: true });
  expectClean(errors.pageErrors, errors.consoleErrors);
  expect(await page.evaluate(() => (window as Window & { __todayUnhandled?: string[] }).__todayUnhandled)).toEqual([]);
});
