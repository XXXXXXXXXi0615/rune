import { expect, test } from '@playwright/test';
import { collectErrors, expectClean, prepareInteractiveApp, unlockWithDefaults } from './helpers/unlock';

for (const viewport of [{ width: 1440, height: 900 }, { width: 390, height: 844 }]) {
  test(`Home recovery presentation is retired at ${viewport.width}`, async ({ page }) => {
    const errors = collectErrors(page);
    await page.setViewportSize(viewport);
    await unlockWithDefaults(page);
    await page.goto('/');
    await prepareInteractiveApp(page);

    await expect(page.getByTestId('companion-pet-host')).toHaveCount(0);

    const launcher = page.getByTestId('route-status-island');
    await launcher.focus();
    await page.keyboard.press('Enter');
    await expect(page.getByRole('menu', { name: 'Rune 快捷工具' }).getByRole('menuitem')).toHaveCount(7);
    await expect(page.getByRole('button', { name: '找回桌寵', exact: true })).toHaveCount(0);
    await expect(page.getByTestId('companion-recovery-panel')).toHaveCount(0);
    await expect(page.getByText('重設目前裝置尺寸的預設位置', { exact: true })).toHaveCount(0);

    if (viewport.width >= 768) {
      const geometry = await page.getByTestId('rune-launcher-popover').evaluate((node) => {
        const rect = node.getBoundingClientRect();
        return { height: rect.height, overflowX: document.documentElement.scrollWidth - document.documentElement.clientWidth };
      });
      expect(geometry.height).toBeCloseTo(204, 2);
      expect(geometry.overflowX).toBeLessThanOrEqual(0);
      await page.keyboard.press('Escape');
    } else {
      await expect(page.getByRole('dialog', { name: 'Rune 快捷工具' })).toBeVisible();
      await page.getByRole('button', { name: '關閉', exact: true }).click();
    }

    const actions = await page.evaluate(async () => {
      const { useCompanionPetStore } = await import('/src/store/useCompanionPetStore.ts');
      const state = useCompanionPetStore.getState();
      return {
        setEnabled: typeof state.setEnabled,
        setPinned: typeof state.setPinned,
        setScale: typeof state.setScale,
        resetPosition: typeof state.resetPosition,
        setRoutePresentation: typeof state.setRoutePresentation,
        resetRoutePresentation: typeof state.resetRoutePresentation,
      };
    });
    expect(Object.values(actions)).toEqual(['function', 'function', 'function', 'function', 'function', 'function']);

    await page.goto('/settings/companion');
    await prepareInteractiveApp(page);
    const settings = page.getByTestId('companion-display-settings');
    await expect(settings.getByRole('switch', { name: '顯示桌寵' })).toBeVisible();
    await expect(settings.getByRole('switch', { name: '鎖定位置' })).toBeVisible();
    await expect(settings.getByRole('slider', { name: '桌寵大小' })).toBeVisible();
    await expect(settings.getByRole('button', { name: '重設位置' })).toBeVisible();

    expectClean(errors.pageErrors, errors.consoleErrors);
  });
}
