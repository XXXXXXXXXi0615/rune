import { expect, test, type Page } from '@playwright/test';
import { mkdir } from 'node:fs/promises';
import { resolve } from 'node:path';
import { collectErrors, expectClean, prepareInteractiveApp, unlockWithDefaults } from './helpers/unlock';

const OUT = resolve('artifacts/rune-brand-logo');
const VIEWPORTS = [
  { width: 360, height: 800 },
  { width: 390, height: 844 },
  { width: 430, height: 932 },
  { width: 1440, height: 900 },
] as const;

async function open(page: Page, theme: 'light' | 'dark', width: number, height: number) {
  await page.setViewportSize({ width, height });
  await unlockWithDefaults(page);
  await page.addInitScript((value) => localStorage.setItem('theme', value), theme);
  await page.goto('/');
  await prepareInteractiveApp(page);
  await expect(page.getByTestId('app-shell-ready')).toBeVisible();
}

test.beforeAll(async () => mkdir(OUT, { recursive: true }));

for (const theme of ['light', 'dark'] as const) {
  test(`neutral Rune brand logo keeps fixed geometry in ${theme}`, async ({ page }) => {
    const errors = collectErrors(page);

    for (const { width, height } of VIEWPORTS) {
      await open(page, theme, width, height);
      const shell = page.locator('#app');
      const island = page.getByTestId('route-status-island');
      const logo = island.locator('.rune-brand-logo');
      const image = logo.locator('.rune-brand-logo__image');
      const wordmark = island.locator('.route-status-wordmark');

      await expect(logo).toHaveAttribute('data-rune-brand-mood', 'neutral');
      await expect(image).toBeVisible();
      await expect(image).toHaveAttribute('src', /branding\/rune\/rune-logo-neutral\.png$/);
      await expect(logo.locator('.rune-brand-logo__candidate')).toHaveCount(0);

      const geometry = await page.evaluate(() => {
        const shellElement = document.querySelector('#app')!;
        const islandElement = document.querySelector('[data-testid="route-status-island"]')!;
        const logoElement = document.querySelector('.rune-brand-logo')!;
        const imageElement = document.querySelector('.rune-brand-logo__image') as HTMLImageElement;
        const wordmarkElement = document.querySelector('.route-status-wordmark')!;
        const rect = (element: Element) => {
          const box = element.getBoundingClientRect();
          return { x: box.x, y: box.y, width: box.width, height: box.height };
        };
        return {
          shell: rect(shellElement), island: rect(islandElement), logo: rect(logoElement),
          image: rect(imageElement), wordmark: rect(wordmarkElement),
          objectFit: getComputedStyle(imageElement).objectFit,
          imageBackground: getComputedStyle(imageElement).backgroundColor,
          naturalWidth: imageElement.naturalWidth,
          naturalHeight: imageElement.naturalHeight,
          overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
        };
      });

      const expectedLogoSize = width >= 768 ? 34 : 30;
      expect(geometry.island.height).toBe(38);
      expect(geometry.logo.width).toBe(expectedLogoSize);
      expect(geometry.logo.height).toBe(expectedLogoSize);
      expect(geometry.image).toEqual(geometry.logo);
      expect(geometry.wordmark.width).toBe(78);
      expect(geometry.wordmark.height).toBe(32);
      expect(Math.abs((geometry.island.x + geometry.island.width / 2) - (geometry.shell.x + geometry.shell.width / 2))).toBeLessThan(2);
      expect(geometry.objectFit).toBe('contain');
      expect(geometry.imageBackground).toBe('rgba(0, 0, 0, 0)');
      expect(geometry.naturalWidth).toBeGreaterThan(0);
      expect(geometry.naturalHeight).toBeGreaterThan(0);
      expect(geometry.overflow).toBe(0);

      await page.screenshot({ path: resolve(OUT, `${theme}-${width}x${height}.png`), fullPage: true });
    }

    expectClean(errors.pageErrors, errors.consoleErrors);
  });
}

test('neutral failure falls back to the legacy mark without changing pill geometry', async ({ page }) => {
  await page.route('**/branding/rune/rune-logo-neutral.png', (route) => route.abort());
  await open(page, 'light', 390, 844);
  const island = page.getByTestId('route-status-island');
  const logo = island.locator('.rune-brand-logo');
  await expect(logo.locator('.rune-brand-logo__image')).toHaveCount(0);
  await expect(logo.locator('.rune-brand-logo__legacy')).toBeVisible();
  await expect(island).toHaveCSS('height', '38px');
  await expect(logo).toHaveCSS('width', '30px');
  await expect(logo).toHaveCSS('height', '30px');
});
