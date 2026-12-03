import { test, expect } from '@playwright/test';
import { unlockWithDefaults, collectErrors } from './helpers/unlock';
import { getHomeLauncherModules } from '../src/features/navigation/appModuleRegistry';

const LAUNCHER_COUNT = getHomeLauncherModules().length;

test.describe('Global navigation on the canonical mobile-only shell', () => {

  test('Desktop preview is a centered mobile shell with no sidebar and no More tab', async ({ page }) => {
    const { consoleErrors, pageErrors } = collectErrors(page);
    await page.setViewportSize({ width: 1440, height: 900 });
    await unlockWithDefaults(page);
    await page.goto('/');
    await expect(page.locator('.home-app-launcher__app')).toHaveCount(0, { timeout: 8000 });

    // Mobile-only shell: retired desktop sidebar and legacy More tab never render.
    await expect(page.locator('.desktop-sidebar')).toHaveCount(0);
    await expect(page.locator('[data-tab-id="more"]')).toHaveCount(0);
    await expect(page.locator('.liquid-dock-shell')).toHaveCount(0);

    const shell = await page.locator('#app').boundingBox();
    expect(shell).not.toBeNull();
    expect(Math.abs(shell!.x + shell!.width / 2 - 720)).toBeLessThan(2);
    expect(shell!.width).toBeLessThanOrEqual(431);

    const overflow = await page.evaluate(() =>
      document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(overflow).toBeLessThanOrEqual(0);

    expect(pageErrors).toEqual([]);
    expect(consoleErrors).toEqual([]);
  });

  test('Mobile (390px) renders the four-item Dock and the registry-driven launcher', async ({ page }) => {
    const { consoleErrors, pageErrors } = collectErrors(page);
    await page.setViewportSize({ width: 390, height: 844 });
    await unlockWithDefaults(page);
    await page.goto('/');
    await expect(page.locator('.mobile-tab-bar')).toBeVisible({ timeout: 8000 });

    // Four-item dock, no sidebar, no More tab.
    await expect(page.locator('.mobile-tab-bar__item')).toHaveCount(4);
    await expect(page.locator('.desktop-sidebar')).toHaveCount(0);
    await expect(page.locator('[data-tab-id="more"]')).toHaveCount(0);

    await expect(page.locator('.home-app-launcher__app')).toHaveCount(0);
    await page.getByRole('button', { name: '開啟 Rune 快捷工具' }).click();
    await page.getByRole('menuitem', { name: '開啟應用' }).click();
    await expect(page.locator('[data-app-module-id]')).toHaveCount(LAUNCHER_COUNT);

    const overflow = await page.evaluate(() =>
      document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(overflow).toBeLessThanOrEqual(0);

    expect(pageErrors).toEqual([]);
    expect(consoleErrors).toEqual([]);
  });

  test('Dock active state maps canonical tabs only', async ({ page }) => {
    const { consoleErrors, pageErrors } = collectErrors(page);
    await page.setViewportSize({ width: 390, height: 844 });
    await unlockWithDefaults(page);
    await page.goto('/');
    await expect(page.locator('.mobile-tab-bar')).toBeVisible({ timeout: 8000 });

    const active = () => page.locator('.mobile-tab-bar__item[aria-current="page"]');
    await expect(active()).toHaveAttribute('data-tab-id', 'home');

    await page.goto('/chat');
    await expect(active()).toHaveAttribute('data-tab-id', 'chat');
    await page.goto('/music');
    await expect(active()).toHaveAttribute('data-tab-id', 'music');
    await page.goto('/calendar');
    await expect(active()).toHaveAttribute('data-tab-id', 'calendar');
    // /settings is settings-owned; no canonical Dock tab claims it.
    await page.goto('/settings');
    await expect(active()).toHaveCount(0);

    expect(pageErrors).toEqual([]);
    expect(consoleErrors).toEqual([]);
  });

  test('Module preference toggles never affect the canonical launcher', async ({ page }) => {
    const { consoleErrors, pageErrors } = collectErrors(page);
    await page.setViewportSize({ width: 390, height: 844 });
    await unlockWithDefaults(page);
    await page.goto('/settings/modules');
    await expect(page.locator('[data-testid="settings-modules-view"]')).toBeVisible({ timeout: 8000 });

    const lifeLedgerToggle = page.locator('.modules-row[data-module-id="lifeLedger"] [role="switch"]');
    await expect(lifeLedgerToggle).toBeVisible();
    await lifeLedgerToggle.click();
    await expect(lifeLedgerToggle).toHaveAttribute('aria-checked', 'false');

    // Rune Apps remains registry-driven after a preference change.
    await page.goto('/');
    await page.getByRole('button', { name: '開啟 Rune 快捷工具' }).click();
    await page.getByRole('menuitem', { name: '開啟應用' }).click();
    await expect(page.locator(`[data-app-module-id="lifeLedger"]`)).toBeVisible();
    await expect(page.locator('[data-app-module-id]')).toHaveCount(LAUNCHER_COUNT);

    expect(pageErrors).toEqual([]);
    expect(consoleErrors).toEqual([]);
  });
});
