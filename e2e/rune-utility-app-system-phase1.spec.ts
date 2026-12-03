import { expect, test } from '@playwright/test';
import { collectErrors, expectClean, prepareInteractiveApp, unlockWithDefaults } from './helpers/unlock';

async function ready(page: import('@playwright/test').Page, width: number) {
  await page.setViewportSize({ width, height: 844 });
  await unlockWithDefaults(page);
  await page.goto('/');
  await prepareInteractiveApp(page);
}

test('desktop Rune Avatar expands directly to the seven fixed utility apps', async ({ page }) => {
  const errors = collectErrors(page);
  await ready(page, 1280);
  await expect(page.locator('.rune-orb')).toHaveCount(0);
  await expect(page.locator('.rune-launcher-action')).toHaveCount(0);
  await page.getByTestId('route-status-island').click();
  await expect(page.getByRole('menu', { name: 'Rune 快捷工具' })).toBeVisible();
  await expect(page.locator('.rune-launcher-action[data-orbit-slot="0"]')).toBeVisible();
  await expect(page.locator('.rune-launcher-action[data-orbit-slot="3"]')).toBeVisible();
  const geometry = await page.locator('.rune-launcher-action').evaluateAll((nodes) => nodes.map((node) => {
    const rect = node.getBoundingClientRect(); return { width: rect.width, height: rect.height };
  }));
  expect(geometry.every((rect) => rect.width >= 44 && rect.height >= 44)).toBe(true);
  await page.keyboard.press('Escape');
  await expect(page.locator('.rune-launcher-action')).toHaveCount(0);
  await expect(page.getByTestId('route-status-island')).toBeFocused();
  await page.getByTestId('route-status-island').click();
  await page.mouse.click(640, 300);
  await expect(page.locator('.rune-launcher-action')).toHaveCount(0);
  expectClean(errors.pageErrors, errors.consoleErrors);
});

test('390px launcher sheet stays compact and Settings route remains reachable', async ({ page }) => {
  const errors = collectErrors(page);
  await ready(page, 390);
  await page.getByTestId('route-status-island').click();
  await expect(page.getByRole('dialog', { name: 'Rune 快捷工具' })).toBeVisible();
  await expect(page.locator('.rune-launcher-action[data-orbit-slot="0"]')).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= 390)).toBe(true);
  await page.getByRole('button', { name: '關閉' }).click();
  await page.getByTestId('route-status-island').click();
  await page.getByRole('menuitem', { name: '打開設定' }).click();
  await expect(page).toHaveURL(/\/settings$/);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= 390)).toBe(true);
  expectClean(errors.pageErrors, errors.consoleErrors);
});
