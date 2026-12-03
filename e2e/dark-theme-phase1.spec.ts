import { test, expect, type Page } from '@playwright/test';
import { unlockWithDefaults, collectErrors, prepareInteractiveApp } from './helpers/unlock';

const DESKTOP = { width: 1440, height: 900 };
const MOBILE = { width: 390, height: 844 };
const ROUTES = ['/', '/chat', '/journal', '/music', '/calendar'];

async function seedTheme(page: Page, theme: 'light' | 'dark') {
  await page.addInitScript((initialTheme) => {
    if (!sessionStorage.getItem('__lunartide_dark_theme_seeded')) {
      const raw = localStorage.getItem('lunartide_data');
      const data = raw ? JSON.parse(raw) : { state: {}, version: 0 };
      data.state = { ...(data.state || {}), theme: initialTheme };
      localStorage.setItem('lunartide_data', JSON.stringify(data));
      sessionStorage.setItem('__lunartide_dark_theme_seeded', 'true');
    }
    (window as Window & { __darkThemeUnhandled?: string[] }).__darkThemeUnhandled = [];
    window.addEventListener('unhandledrejection', (event) => {
      (window as Window & { __darkThemeUnhandled: string[] }).__darkThemeUnhandled.push(String(event.reason));
    });
  }, theme);
}

async function openApp(page: Page, theme: 'light' | 'dark', viewport = DESKTOP) {
  await unlockWithDefaults(page);
  await seedTheme(page, theme);
  await page.setViewportSize(viewport);
  await page.goto('/');
  await page.waitForLoadState('domcontentloaded');
  await expect(page.getByTestId('app-shell-ready')).toBeVisible();
  await prepareInteractiveApp(page);
}

type SurfaceAudit = {
  selector: string;
  backgroundColor: string;
  backgroundImage: string;
  borderColor: string;
  color: string;
  boxShadow: string;
  opacity: string;
  backdropFilter: string;
};

async function auditSurface(page: Page, selector: string): Promise<SurfaceAudit> {
  return page.locator(selector).first().evaluate((element, target) => {
    const style = getComputedStyle(element);
    return {
      selector: target,
      backgroundColor: style.backgroundColor,
      backgroundImage: style.backgroundImage,
      borderColor: style.borderColor,
      color: style.color,
      boxShadow: style.boxShadow,
      opacity: style.opacity,
      backdropFilter: style.backdropFilter || style.getPropertyValue('-webkit-backdrop-filter'),
    };
  }, selector);
}

async function visibleLightSurfaceLeaks(page: Page) {
  return page.locator('body *').evaluateAll((elements) => elements.flatMap((element) => {
    const style = getComputedStyle(element);
    const rect = element.getBoundingClientRect();
    const match = style.backgroundColor.match(/rgba?\((\d+)[, ]+(\d+)[, ]+(\d+)(?:[, /]+([\d.]+))?/);
    if (!match || rect.width * rect.height < 400 || style.display === 'none' || style.visibility === 'hidden') return [];
    const [, red, green, blue, alpha = '1'] = match;
    const isBrightOpaqueSurface = Number(red) >= 235 && Number(green) >= 230 && Number(blue) >= 215 && Number(alpha) >= 0.35;
    if (!isBrightOpaqueSurface) return [];
    return [{
      tag: element.tagName,
      className: typeof element.className === 'string' ? element.className.slice(0, 120) : '',
      backgroundColor: style.backgroundColor,
      area: Math.round(rect.width * rect.height),
    }];
  }));
}

test('desktop Light and Fairy Night close all Home surface leaks', async ({ page }) => {
  const errors = collectErrors(page);
  await openApp(page, 'light');
  await page.screenshot({ path: 'e2e/screenshots/dark-theme-phase1-desktop-light.png', fullPage: true });

  await page.locator('.system-top-bar .home-theme-toggle').click();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');

  const selectors = [
    '.system-top-bar',
    '.desktop-sidebar',
    '.desktop-sidebar-header',
    '.desktop-nav-item',
    '.desktop-nav-item.active',
    '.desktop-module-grid-section',
    '.desktop-module-tile',
    '.desktop-sidebar-footer',
    '.home-view--apple-health',
    '.home-fixed-zone',
    '.moon-glass-clock',
    '.mgc-time',
    '.mgc-meta-row',
    '[data-testid="home-presence-pill"]',
    '.hwg-root',
    '.hwg-cell',
    '.hwg-tb-btn',
    '.home-theme-toggle',
  ];
  const audit = await Promise.all(selectors.map((selector) => auditSurface(page, selector)));

  expect(audit.find((item) => item.selector === '.desktop-sidebar')?.backgroundImage).not.toContain('rgb(244, 233, 214)');
  expect(audit.find((item) => item.selector === '.desktop-nav-item.active')?.backgroundImage).not.toContain('rgb(217, 229, 216)');
  expect(audit.find((item) => item.selector === '.mgc-meta-row')?.backgroundColor).not.toBe('rgba(255, 247, 224, 0.7)');
  expect(audit.find((item) => item.selector === '.hwg-tb-btn')?.backgroundColor).not.toBe('rgba(255, 250, 238, 0.66)');
  expect(await visibleLightSurfaceLeaks(page)).toEqual([]);

  for (const testId of ['tiderail-orb']) {
    const control = page.getByTestId(testId);
    if (await control.isVisible().catch(() => false)) {
      const background = await control.evaluate((element) => {
        const style = getComputedStyle(element);
        return `${style.backgroundColor} ${style.backgroundImage}`;
      });
      expect(background).not.toMatch(/rgba?\(255,\s*25[0-5],\s*2[3-5]\d(?:,|\s\/)/);
      expect(background).not.toContain('rgb(255, 253, 246)');
    }
  }

  await page.screenshot({ path: 'e2e/screenshots/dark-theme-phase1-desktop-dark.png', fullPage: true });
  const tideRail = page.getByTestId('tiderail-orb');
  if (await tideRail.isVisible().catch(() => false)) {
    await tideRail.click();
    await expect(page.getByTestId('tiderail-palette')).toBeVisible();
    expect(await visibleLightSurfaceLeaks(page)).toEqual([]);
    await tideRail.click();
  }
  await test.info().attach('dark-theme-computed-audit', {
    body: Buffer.from(JSON.stringify(audit, null, 2)),
    contentType: 'application/json',
  });

  for (const route of ROUTES) {
    await page.goto(route);
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  }
  expect(errors.consoleErrors).toEqual([]);
  expect(errors.pageErrors).toEqual([]);
  expect(await page.evaluate(() => (window as Window & { __darkThemeUnhandled?: string[] }).__darkThemeUnhandled ?? [])).toEqual([]);
});

test('390px Home keeps Fairy Night surfaces without overflow', async ({ page }) => {
  const errors = collectErrors(page);
  await openApp(page, 'dark', MOBILE);
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  await expect(page.locator('.home-view--apple-health')).toBeVisible();
  await expect(page.locator('.mgc-meta-row')).not.toHaveCSS('background-color', 'rgba(255, 247, 224, 0.7)');
  expect(await visibleLightSurfaceLeaks(page)).toEqual([]);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth + 1)).toBe(true);
  await page.screenshot({ path: 'e2e/screenshots/dark-theme-phase1-mobile-dark.png', fullPage: true });
  expect(errors.consoleErrors).toEqual([]);
  expect(errors.pageErrors).toEqual([]);
});
