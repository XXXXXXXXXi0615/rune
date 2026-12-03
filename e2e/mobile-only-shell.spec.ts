import { expect, test, type Page } from '@playwright/test';
import { mkdir } from 'node:fs/promises';
import { resolve } from 'node:path';
import { collectErrors, expectClean, prepareInteractiveApp, unlockWithDefaults } from './helpers/unlock';

const OUT = resolve('artifacts/mobile-only-shell');

async function open(page: Page, width: number, height: number, path = '/') {
  await page.setViewportSize({ width, height });
  await unlockWithDefaults(page);
  await page.goto(path);
  await prepareInteractiveApp(page);
  await expect(page.getByTestId('app-shell-ready')).toBeVisible();
}

test.beforeAll(async () => mkdir(OUT, { recursive: true }));

test('single mobile shell and canonical dock at every viewport', async ({ page }) => {
  const errors = collectErrors(page);
  for (const [width, height] of [[360, 800], [390, 844], [430, 932], [1440, 900]] as const) {
    await open(page, width, height);
    await expect(page.locator('.desktop-sidebar,.mobile-sidebar-toggle,[data-tab-id="more"]')).toHaveCount(0);
    await expect(page.locator('.home-app-launcher__app')).toHaveCount(0);
    await expect(page.locator('.mobile-tab-bar__item')).toHaveCount(4);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);

    const shell = await page.locator('#app').boundingBox();
    expect(shell).not.toBeNull();
    if (width > 430) {
      expect(shell!.width).toBeLessThanOrEqual(431);
      expect(Math.abs((shell!.x + shell!.width / 2) - width / 2)).toBeLessThan(2);
    }
    await expect(page.getByTestId('companion-pet-host')).toHaveCount(0);
    await page.screenshot({ path: resolve(OUT, `home-${width}x${height}.png`), fullPage: true });
  }
  expectClean(errors.pageErrors, errors.consoleErrors);
});

test('canonical dock navigation, back navigation, theme and direct reload stay clean', async ({ page }) => {
  const errors = collectErrors(page);
  await open(page, 390, 844);
  await expect(page.locator('[data-launcher-id]')).toHaveCount(0);
  const navigation = page.getByRole('navigation', { name: '主要導航' });
  for (const [name, url] of [['聊天', /\/chat/], ['Calendar', /\/calendar/]] as const) {
    await navigation.getByRole('button', { name, exact: true }).click();
    await expect(page).toHaveURL(url);
    await page.goBack();
    await expect(page).toHaveURL(/\/$/);
  }
  await page.goto('/settings');
  await prepareInteractiveApp(page);
  await page.reload();
  await prepareInteractiveApp(page);
  await expect(page.locator('.desktop-sidebar')).toHaveCount(0);
  await page.goto('/');
  await prepareInteractiveApp(page);
  await page.locator('.system-top-bar').getByRole('button').first().click();
  await expect(page.locator('html')).toHaveAttribute('data-theme', /dark|light/);
  expectClean(errors.pageErrors, errors.consoleErrors);
});
