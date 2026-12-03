import { expect, test, type Page } from '@playwright/test';
import { collectErrors, prepareInteractiveApp, unlockWithDefaults } from './helpers/unlock';

async function prepare(page: Page) {
  await unlockWithDefaults(page);
  await page.addInitScript(() => {
    if (!sessionStorage.getItem('moon-clock-fixture-ready')) {
      localStorage.removeItem('lunartide-home-clock-v1');
      sessionStorage.setItem('moon-clock-fixture-ready', 'true');
    }
    (window as typeof window & { __clockUnhandled?: string[] }).__clockUnhandled = [];
    addEventListener('unhandledrejection', (event) => (window as typeof window & { __clockUnhandled?: string[] }).__clockUnhandled?.push(String(event.reason)));
  });
}

test('digital clock is a fixed hero and persists appearance without position', async ({ page }, testInfo) => {
  await prepare(page);
  const errors = collectErrors(page);
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/'); await prepareInteractiveApp(page);
  const closeDailyTide = page.locator('.dt-dock-close[aria-label="關閉"]');
  if (await closeDailyTide.isVisible().catch(() => false)) await closeDailyTide.click();
  const clock = page.getByTestId('moon-glass-clock');
  await expect(clock).toHaveClass(/flow-day-clock/);
  const initial = await clock.evaluate((el) => ({ width: el.getBoundingClientRect().width }));
  expect(initial.width).toBeLessThanOrEqual(1100);
  await expect(clock.locator('[data-pillar]')).toHaveCount(4);
  await expect(clock.locator('[data-pillar="year"]')).toHaveAttribute('aria-label', /^年柱：/);
  await expect(clock.locator('[data-pillar="month"]')).toHaveAttribute('aria-label', /^月柱：/);
  await expect(clock.locator('[data-pillar="day"]')).toHaveAttribute('aria-label', /^日柱：/);
  await expect(clock.locator('[data-pillar="hour"]')).toHaveAttribute('aria-label', /^時柱：/);
  await expect(clock.locator('.fdc-time-hm')).toHaveText(/\d{2}:\d{2}/);
  await expect(clock.locator('.fdc-time-secs')).toHaveText(/\d{2}/);

  await expect(clock.getByRole('button', { name: '拖曳首頁時鐘' })).toHaveCount(0);
  await expect(clock.getByRole('button', { name: '調整首頁時鐘大小' })).toHaveCount(0);
  const before = await clock.boundingBox(); expect(before).not.toBeNull();
  await page.mouse.move(before!.x + before!.width / 2, before!.y + before!.height / 2); await page.mouse.down(); await page.mouse.move(before!.x + 70, before!.y + 32, { steps: 5 }); await page.mouse.up();
  const afterPointer = await clock.boundingBox(); expect(afterPointer).not.toBeNull();
  expect(Math.abs(afterPointer!.x - before!.x)).toBeLessThan(0.1);
  expect(Math.abs(afterPointer!.y - before!.y)).toBeLessThan(0.1);
  await page.goto('/settings/appearance/home-clock'); await prepareInteractiveApp(page);
  await expect(page.getByText('固定 Hero 時鐘')).toBeVisible();
  await expect(page.getByRole('group', { name: '時鐘水平對齊' })).toHaveCount(0);
  await page.goto('/'); await prepareInteractiveApp(page);
  const stored = await page.evaluate(() => JSON.parse(localStorage.getItem('lunartide-home-clock-v1') || '{}').state?.settings || {});
  expect(stored.offsetX).toBeUndefined(); expect(stored.offsetY).toBeUndefined(); expect(stored.draggable).toBeUndefined();
  await page.screenshot({ path: `e2e/screenshots/home-clock-minimal-desktop-${testInfo.project.name}.png`, fullPage: true });
  expect(errors.consoleErrors).toEqual([]); expect(errors.pageErrors).toEqual([]); expect(await page.evaluate(() => (window as typeof window & { __clockUnhandled?: string[] }).__clockUnhandled)).toEqual([]);
});

test('settings keeps the fixed contract and 390px remains overflow-free', async ({ page }, testInfo) => {
  await prepare(page); const errors = collectErrors(page);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/settings/appearance/home-clock'); await prepareInteractiveApp(page);
  await expect(page.getByText('固定 Hero 時鐘')).toBeVisible();
  await expect(page.getByRole('group', { name: '時鐘水平對齊' })).toHaveCount(0);
  await page.goto('/'); await prepareInteractiveApp(page); await expect(page.getByTestId('moon-glass-clock')).toBeVisible();
  await expect(page.locator('.home-clock-zone')).toHaveClass(/is-center/);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
  const rect = await page.getByTestId('moon-glass-clock').boundingBox(); expect(rect!.x + rect!.width).toBeLessThanOrEqual(390);
  await page.screenshot({ path: `e2e/screenshots/home-clock-minimal-390-${testInfo.project.name}.png`, fullPage: true });
  expect(errors.consoleErrors).toEqual([]); expect(errors.pageErrors).toEqual([]); expect(await page.evaluate(() => (window as typeof window & { __clockUnhandled?: string[] }).__clockUnhandled)).toEqual([]);
});
