import { expect, test, type Page } from '@playwright/test';
import { prepareInteractiveApp, unlockWithDefaults } from './helpers/unlock';

const VIEWPORTS = [
  { width: 360, height: 800 },
  { width: 390, height: 844 },
  { width: 430, height: 932 },
  { width: 1440, height: 900 },
] as const;

async function boot(page: Page, viewport: typeof VIEWPORTS[number], theme: 'light' | 'dark') {
  const runtimeErrors: string[] = [];
  page.on('console', (message) => { if (message.type() === 'error') runtimeErrors.push(message.text()); });
  page.on('pageerror', (error) => runtimeErrors.push(error.message));
  await page.addInitScript(() => {
    (window as Window & { __homeWidgetUnhandled?: string[] }).__homeWidgetUnhandled = [];
    window.addEventListener('unhandledrejection', (event) => {
      (window as Window & { __homeWidgetUnhandled?: string[] }).__homeWidgetUnhandled?.push(String(event.reason));
    });
  });
  await unlockWithDefaults(page);
  await page.setViewportSize(viewport);
  await page.goto('/');
  await prepareInteractiveApp(page);
  await page.evaluate((value) => document.documentElement.setAttribute('data-theme', value), theme);
  await expect(page.getByTestId('moon-glass-clock')).toBeVisible();
  return runtimeErrors;
}

for (const viewport of VIEWPORTS) {
  for (const theme of ['light', 'dark'] as const) {
    test(`${viewport.width}x${viewport.height} ${theme}: static widget contract`, async ({ page }) => {
      const errors = await boot(page, viewport, theme);
      const before = await page.evaluate(() => ({
        layout: localStorage.getItem('lunartide-home-widget-layout-v1'),
        presence: localStorage.getItem('lunartide-home-presence-layout-v1'),
      }));

      const shells = page.locator('[data-home-widget-shell]');
      await expect(shells).toHaveCount(3);
      await expect(shells.nth(0)).toHaveAttribute('data-home-widget-preset', 'large');
      await expect(shells.nth(0).getByTestId('moon-glass-clock')).toBeVisible();
      await expect(shells.nth(1)).toHaveAttribute('data-home-widget-preset', 'medium');
      await expect(shells.nth(1).getByTestId('home-presence-pill')).toBeVisible();
      await expect(shells.nth(2)).toHaveAttribute('data-home-widget-preset', 'large');
      await expect(shells.nth(2).getByTestId('rune-pixel-world')).toBeVisible();
      await expect(page.getByTestId('home-checkin-surface')).toHaveCount(0);
      await expect(page.getByTestId('top-utility-island')).toHaveCount(1);
      await expect(page.getByTestId('world-time')).toHaveCount(0);
      await expect(page.getByTestId('moon-glass-clock')).toHaveCount(1);

      const geometry = await page.evaluate(() => {
        const app = document.querySelector<HTMLElement>('#app')!;
        const main = document.querySelector<HTMLElement>('.app-main')!;
        const stack = document.querySelector<HTMLElement>('[data-testid="home-widget-stack"]')!;
        const shellBoxes = [...document.querySelectorAll<HTMLElement>('[data-home-widget-shell]')].map((node) => node.getBoundingClientRect());
        const nestedScrollOwners = [...document.querySelectorAll<HTMLElement>('.home-view *')].filter((node) => {
          const style = getComputedStyle(node);
          return /auto|scroll/.test(style.overflowY) && node.scrollHeight > node.clientHeight + 1;
        }).length;
        return {
          app: app.getBoundingClientRect().toJSON(),
          stack: stack.getBoundingClientRect().toJSON(),
          mainOverflowY: getComputedStyle(main).overflowY,
          nestedScrollOwners,
          horizontalOverflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
          ordered: shellBoxes.every((box, index) => index === 0 || shellBoxes[index - 1].bottom < box.top),
          clockToNextGap: shellBoxes[1].top - shellBoxes[0].bottom,
          dockInset: getComputedStyle(app).getPropertyValue('--dock-effective-inset').trim(),
        };
      });
      expect(geometry.horizontalOverflow).toBe(0);
      expect(geometry.mainOverflowY).toBe('auto');
      expect(geometry.nestedScrollOwners).toBe(0);
      expect(geometry.ordered).toBe(true);
      expect(geometry.clockToNextGap).toBeLessThanOrEqual(16);
      expect(geometry.dockInset).not.toBe('');
      expect(geometry.app.width).toBeLessThanOrEqual(430);
      expect(Math.abs(geometry.app.x - (viewport.width - geometry.app.width) / 2)).toBeLessThanOrEqual(1);
      expect(geometry.stack.width).toBeLessThanOrEqual(430);

      await page.getByRole('button', { name: '收合導覽列' }).click();
      await expect(page.locator('#app')).toHaveAttribute('data-dock-collapsed', 'true');
      const collapsedInset = await page.locator('#app').evaluate((node) => getComputedStyle(node).getPropertyValue('--dock-effective-inset').trim());
      expect(collapsedInset).not.toBe(geometry.dockInset);

      await page.setViewportSize({ width: viewport.width === 360 ? 390 : viewport.width, height: viewport.height });
      await page.evaluate((value) => document.documentElement.setAttribute('data-theme', value), theme === 'light' ? 'dark' : 'light');
      const after = await page.evaluate(() => ({
        layout: localStorage.getItem('lunartide-home-widget-layout-v1'),
        presence: localStorage.getItem('lunartide-home-presence-layout-v1'),
      }));
      expect(after).toEqual(before);
      expect(errors).toEqual([]);
      expect(await page.evaluate(() => (window as Window & { __homeWidgetUnhandled?: string[] }).__homeWidgetUnhandled)).toEqual([]);
    });
  }
}
