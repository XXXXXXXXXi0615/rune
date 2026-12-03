import { expect, test } from '@playwright/test';
import { prepareInteractiveApp, unlockPreservingModules } from './helpers/unlock';

test('App Management presentation is retired while preferences remain untouched', async ({ page }) => {
  const sentinel = JSON.stringify({ state: { hiddenIds: ['diet'], hiddenRuneUtilityIds: ['moonlex'] }, version: 3 });
  await page.addInitScript((value) => localStorage.setItem('lunartide_module_preferences_v2', value), sentinel);
  await unlockPreservingModules(page);
  await page.goto('/settings');
  await prepareInteractiveApp(page);

  await expect(page.getByText('應用管理', { exact: true })).toHaveCount(0);
  await expect(page.locator('[data-testid="settings-modules-view"]')).toHaveCount(0);
  expect(await page.evaluate(() => localStorage.getItem('lunartide_module_preferences_v2'))).toBe(sentinel);
});

test('legacy modules route returns to grouped Settings without migrating preferences', async ({ page }) => {
  const sentinel = JSON.stringify({ state: { hiddenDesktopSidebarIds: ['stash'], hiddenMobileMoreIds: ['moonlex'] }, version: 3 });
  await page.addInitScript((value) => localStorage.setItem('lunartide_module_preferences_v2', value), sentinel);
  await unlockPreservingModules(page);
  await page.goto('/settings/modules');
  await prepareInteractiveApp(page);

  await expect(page).toHaveURL(/\/settings$/);
  await expect(page.locator('[data-settings-group]')).toHaveCount(5);
  expect(await page.evaluate(() => localStorage.getItem('lunartide_module_preferences_v2'))).toBe(sentinel);
});
