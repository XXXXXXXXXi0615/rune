import { expect, test } from '@playwright/test';
import { collectErrors, expectClean, unlockWithDefaults } from './helpers/unlock';

for (const viewport of [{ width: 1440, height: 900 }, { width: 390, height: 844 }]) {
  for (const theme of ['light', 'dark'] as const) {
    test(`C2A Companion Settings ${viewport.width}px ${theme}`, async ({ page }) => {
      const errors = collectErrors(page);
      await unlockWithDefaults(page);
      await page.setViewportSize(viewport);
      await page.goto('/settings/companion', { waitUntil: 'commit' });
      await expect(page.locator('#pre-splash')).toHaveCount(0, { timeout: 15_000 });
      await page.locator('html').evaluate((node, value) => node.setAttribute('data-theme', value), theme);

      const panel = page.getByTestId('companion-display-settings');
      await expect(panel).toBeVisible();
      await expect(panel.locator('.settings-info-block')).toHaveCount(0);
      await expect(panel).toContainText('在 Rune Login 顯示 Companion');
      await expect(panel).toContainText('鎖定後不接受拖曳操作');
      await expect(panel).toContainText('Login Companion 大小');
      await expect(panel).toContainText('重設 Login 在目前裝置尺寸的位置');
      await expect(panel).not.toContainText('個別頁面');
      await expect(panel).not.toContainText('這個設定頁');
      await expect(panel).not.toContainText('目前頁面位置');
      await expect(panel).not.toContainText('目前頁面');
      await expect(panel).not.toContainText('每個頁面');
      await expect(panel).not.toContainText('在目前頁面顯示');
      await expect(panel).not.toContainText('隱藏此頁');
      await expect(panel).not.toContainText('重設目前頁面位置');
      await expect(page.getByTestId('companion-pet-host')).toHaveCount(0);

      const visible = panel.getByRole('switch', { name: '顯示桌寵' });
      const pinned = panel.getByRole('switch', { name: '鎖定位置' });
      const scale = panel.getByRole('slider', { name: '桌寵大小' });
      const reset = panel.getByRole('button', { name: '重設位置' });
      await expect(scale).toHaveAttribute('min', '0.75');
      await expect(scale).toHaveAttribute('max', '1.35');
      await expect(scale).toHaveValue('1');
      await expect(panel.locator('output')).toHaveText('100%');
      await expect(visible).toHaveAttribute('aria-checked', 'true');
      await visible.click();
      await expect(visible).toHaveAttribute('aria-checked', 'false');
      await visible.click();
      await pinned.click();
      await expect(pinned).toHaveAttribute('aria-checked', 'true');
      await pinned.click();
      await expect(pinned).toHaveAttribute('aria-checked', 'false');
      await scale.focus();
      await page.keyboard.press('ArrowRight');
      await expect(scale).toHaveValue('1.05');
      await expect(panel.locator('output')).toHaveText('105%');
      await scale.fill('0.75');
      await expect(panel.locator('output')).toHaveText('75%');
      await scale.fill('1.35');
      await expect(panel.locator('output')).toHaveText('135%');
      await scale.fill('1.05');
      await page.evaluate(async () => {
        const { useCompanionPetStore } = await import('/src/store/useCompanionPetStore.ts');
        const store = useCompanionPetStore.getState();
        store.setRoutePresentation('/login', { x: .2, y: .2, scale: 1.2 });
        store.setRoutePresentation('/stash', { hidden: true });
      });
      await reset.click();
      await expect(panel.locator('.companion-display-settings__status')).toHaveText('位置已重設');
      const routePresentation = await page.evaluate(async () => {
        const { useCompanionPetStore } = await import('/src/store/useCompanionPetStore.ts');
        return useCompanionPetStore.getState().preferences.routePresentation;
      });
      expect(routePresentation['/login']).toBeUndefined();
      expect(routePresentation['/stash']).toEqual({ hidden: true });

      const geometry = await page.evaluate(() => {
        const panel = document.querySelector<HTMLElement>('[data-testid="companion-display-settings"]')!;
        const controls = [...panel.querySelectorAll<HTMLElement>('.app-switch, input[type="range"], .companion-display-settings__reset')];
        return {
          minTargetHeight: Math.min(...controls.map((node) => node.getBoundingClientRect().height)),
          overflowX: document.documentElement.scrollWidth - document.documentElement.clientWidth,
          panelBackground: getComputedStyle(panel).backgroundColor,
          textColor: getComputedStyle(panel.querySelector<HTMLElement>('.settings-standard-copy > span')!).color,
        };
      });
      expect(geometry.minTargetHeight).toBeGreaterThanOrEqual(44);
      expect(geometry.overflowX).toBeLessThanOrEqual(0);
      expect(geometry.panelBackground).toBe('rgba(0, 0, 0, 0)');
      expect(geometry.textColor).not.toBe('rgba(0, 0, 0, 0)');

      await page.keyboard.press('Tab');
      await scale.focus();
      const sliderFocus = await scale.evaluate((node) => ({ outline: getComputedStyle(node).outlineWidth, visible: node.matches(':focus-visible') }));
      expect(sliderFocus.visible).toBe(true);
      expect(Number.parseFloat(sliderFocus.outline)).toBeGreaterThanOrEqual(2);
      await reset.focus();
      const resetFocus = await reset.evaluate((node) => ({ outline: getComputedStyle(node).outlineWidth, visible: node.matches(':focus-visible') }));
      expect(resetFocus.visible).toBe(true);
      expect(Number.parseFloat(resetFocus.outline)).toBeGreaterThanOrEqual(2);

      await page.reload({ waitUntil: 'commit' });
      await expect(page.locator('#pre-splash')).toHaveCount(0, { timeout: 15_000 });
      await expect(panel.getByRole('slider', { name: '桌寵大小' })).toHaveValue('1.05');
      await expect(panel.getByRole('switch', { name: '鎖定位置' })).toHaveAttribute('aria-checked', 'false');
      await expect(page.getByTestId('companion-pet-host')).toHaveCount(0);
      expectClean(errors.pageErrors, errors.consoleErrors);
    });
  }
}
