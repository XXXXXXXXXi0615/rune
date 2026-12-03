import { expect, test } from '@playwright/test';
import { prepareInteractiveApp, unlockWithDefaults } from './helpers/unlock';

for (const evidence of [
  { width: 360, height: 800, theme: 'light' },
  { width: 390, height: 844, theme: 'light' },
  { width: 430, height: 932, theme: 'dark' },
  { width: 1440, height: 900, theme: 'dark' },
] as const) {
  test(`${evidence.width} ${evidence.theme}: visible integration evidence`, async ({ page }, testInfo) => {
    await unlockWithDefaults(page);
    await page.setViewportSize({ width: evidence.width, height: evidence.height });
    await page.goto('/');
    await prepareInteractiveApp(page);
    await page.evaluate((theme) => document.documentElement.setAttribute('data-theme', theme), evidence.theme);
    const family = page.getByTestId('top-utility-island');
    await expect(family).toBeVisible();
    const box = await family.boundingBox();
    expect(box?.width).toBeGreaterThan(120);
    expect(box?.height).toBeGreaterThanOrEqual(44);
    await expect(page.getByTestId('home-checkin-surface')).toHaveCount(0);
    await expect(page.locator('.usage-report-backdrop,.usage-report-dialog')).toHaveCount(0);
    await page.screenshot({ path: testInfo.outputPath(`top-utility-${evidence.width}-${evidence.theme}-collapsed.png`) });
    await page.getByTestId('top-utility-main').click();
    await expect(page.locator('.dt-window, .dt-sheet')).toBeVisible();
    await page.screenshot({ path: testInfo.outputPath(`top-utility-${evidence.width}-${evidence.theme}-expanded.png`) });
  });
}

test('single shell trigger, zero-write open, live usage, keyboard closure', async ({ page }) => {
  const errors: string[] = [];
  page.on('console', (message) => { if (message.type() === 'error') errors.push(message.text()); });
  page.on('pageerror', (error) => errors.push(error.message));
  await page.addInitScript(() => {
    window.addEventListener('unhandledrejection', (event) => console.error('[unhandledrejection]', event.reason));
  });
  await unlockWithDefaults(page);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/');
  await prepareInteractiveApp(page);

  const trigger = page.getByTestId('top-utility-main');
  const orb = page.getByTestId('usage-ctrl-orb');
  await expect(trigger).toHaveCount(1);
  await expect(orb).toHaveCount(1);
  await expect(page.getByTestId('home-checkin-surface')).toHaveCount(0);
  const before = await page.evaluate(() => ({ usage: localStorage.getItem('lunartide-usage'), checkin: localStorage.getItem('lunartide-check-in') }));
  await orb.click();
  const panel = page.locator('.dt-window, .dt-sheet');
  await expect(panel).toBeVisible();
  const first = await panel.locator('.usage-ctrl-today-value').textContent();
  await page.waitForTimeout(1200);
  const second = await panel.locator('.usage-ctrl-today-value').textContent();
  expect(second).not.toBe(first);
  const afterOpen = await page.evaluate(() => ({ usage: localStorage.getItem('lunartide-usage'), checkin: localStorage.getItem('lunartide-check-in') }));
  expect(afterOpen.checkin).toBe(before.checkin);
  const geometry = await panel.evaluate((node) => {
    const box = node.getBoundingClientRect();
    const dock = document.querySelector<HTMLElement>('.mobile-tab-bar')?.getBoundingClientRect();
    return { left: box.left, right: box.right, bottom: box.bottom, width: box.width, viewport: innerWidth, viewportHeight: innerHeight, dockTop: dock?.top ?? innerHeight, overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth };
  });
  expect(geometry.left).toBeGreaterThanOrEqual(0);
  expect(geometry.right).toBeLessThanOrEqual(geometry.viewport);
  expect(geometry.bottom).toBeLessThanOrEqual(geometry.viewportHeight + 1);
  expect(geometry.overflow).toBe(0);
  await page.keyboard.press('Escape');
  await expect(panel).toHaveCount(0);
  await expect(page.locator('.dt-window, .dt-sheet')).toHaveCount(0);
  await trigger.click();
  await expect(page.locator('.dt-window, .dt-sheet')).toBeVisible();
  expect(errors).toEqual([]);
});
