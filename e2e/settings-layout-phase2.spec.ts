import { expect, test, type Page } from '@playwright/test';
import { collectErrors, expectClean, prepareInteractiveApp, unlockWithDefaults } from './helpers/unlock';

const SCREENSHOT_DIR = 'e2e/screenshots';

async function openSettings(page: Page) {
  await page.addInitScript(() => {
    (window as typeof window & { __settingsUnhandled?: string[] }).__settingsUnhandled = [];
    window.addEventListener('unhandledrejection', (event) => {
      (window as typeof window & { __settingsUnhandled: string[] }).__settingsUnhandled.push(String(event.reason));
    });
  });
  await unlockWithDefaults(page);
  await page.goto('/settings');
  await prepareInteractiveApp(page);
  await expect(page.locator('.settings-entry-card')).toHaveCount(6);
}

async function expectNoUnhandledRejections(page: Page) {
  expect(await page.evaluate(() => (window as typeof window & { __settingsUnhandled?: string[] }).__settingsUnhandled ?? [])).toEqual([]);
}

async function setTheme(page: Page, theme: 'light' | 'dark') {
  const current = await page.locator('html').getAttribute('data-theme');
  if (current !== theme) {
    await page.getByRole('button', { name: theme === 'light' ? '切換至淺色模式' : '切換至深色模式' }).click();
  }
  await expect(page.locator('html')).toHaveAttribute('data-theme', theme);
}

async function expectTwoColumns(page: Page) {
  const boxes = await page.locator('.settings-entry-card').evaluateAll((cards) => cards.map((card) => {
    const rect = card.getBoundingClientRect();
    return { x: rect.x, y: rect.y, width: rect.width, height: rect.height };
  }));
  expect(boxes).toHaveLength(6);
  expect(Math.abs(boxes[0].y - boxes[1].y)).toBeLessThan(2);
  expect(boxes[1].x).toBeGreaterThan(boxes[0].x + boxes[0].width);
  expect(boxes[2].y).toBeGreaterThan(boxes[0].y + boxes[0].height);
  expect(new Set(boxes.map((box) => Math.round(box.height))).size).toBe(1);
  expect(boxes[0].height).toBeGreaterThanOrEqual(96);
  expect(boxes[0].height).toBeLessThanOrEqual(108);
}

async function intersectionArea(page: Page) {
  return page.evaluate(() => {
    const pet = document.querySelector<HTMLElement>('.companion-pet');
    if (!pet) return 0;
    const petStyle = getComputedStyle(pet);
    // Policy suspension (Home/Settings views) removes the pet from the
    // interaction surface; hidden-style boxes must not count as collisions.
    if (petStyle.visibility === 'hidden' || petStyle.display === 'none') return 0;
    const rect = pet.getBoundingClientRect();
    if (rect.width === 0 || rect.height === 0) return 0;
    const petRect = { left: rect.left, top: rect.top, right: rect.right, bottom: rect.bottom };
    return [...document.querySelectorAll<HTMLElement>('.settings-entry-card, .settings-back-button, .desktop-sidebar, .system-top-bar, .stb-header, .mobile-tab-bar, [data-testid="companion-focus-island"], .usage-ctrl-panel')]
      .filter((element) => {
        const style = getComputedStyle(element);
        return style.display !== 'none' && style.visibility !== 'hidden';
      })
      .map((element) => element.getBoundingClientRect())
      .reduce((largest, target) => {
        const targetRect = { left: target.left, top: target.top, right: target.right, bottom: target.bottom };
        const width = Math.max(0, Math.min(petRect.right, targetRect.right) - Math.max(petRect.left, targetRect.left));
        const height = Math.max(0, Math.min(petRect.bottom, targetRect.bottom) - Math.max(petRect.top, targetRect.top));
        return Math.max(largest, width * height);
      }, 0);
  });
}

test('desktop light/dark renders the current bounded 2 × 3 landing grid', async ({ page }) => {
  const errors = collectErrors(page);
  await page.setViewportSize({ width: 1440, height: 900 });
  await openSettings(page);

  await expectTwoColumns(page);
  await expect(page.locator('.settings-grid-layout')).toHaveCSS('max-width', 'none');
  const layoutWidth = await page.locator('.settings-grid-layout').evaluate((element) => element.getBoundingClientRect().width);
  expect(layoutWidth).toBeLessThanOrEqual(1120);
  await expect(page.locator('.settings-entry-card[data-pet-safe-region="settings-entry"]')).toHaveCount(6);
  await expect(page.locator('.settings-back-button[data-pet-safe-region="settings-back"]')).toBeVisible();

  await page.setViewportSize({ width: 1920, height: 1080 });
  await expectTwoColumns(page);
  expect(await page.locator('.settings-grid-layout').evaluate((element) => element.getBoundingClientRect().width)).toBeLessThanOrEqual(1120);
  await page.setViewportSize({ width: 1440, height: 900 });

  await setTheme(page, 'light');
  await page.screenshot({ path: `${SCREENSHOT_DIR}/settings-grid-desktop-light.png`, fullPage: true });
  await setTheme(page, 'dark');
  await page.screenshot({ path: `${SCREENSHOT_DIR}/settings-grid-desktop-dark.png`, fullPage: true });
  await expectNoUnhandledRejections(page);
  expectClean(errors.pageErrors, errors.consoleErrors);
});

test('all six entries preserve their canonical destinations', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await openSettings(page);
  const destinations: Record<string, string> = {
    appearance: '/settings/appearance/wallpaper',
    chat: '/settings/advanced/providers',
    privacy: '/settings/lunaris/memory',
    data: '/settings/data/storage',
    modules: '/settings/modules',
    advanced: '/settings/advanced/usage',
  };
  for (const [key, destination] of Object.entries(destinations)) {
    await page.locator(`[data-settings-entry="${key}"]`).click();
    await expect(page).toHaveURL(new RegExp(`${destination.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`));
    await page.goto('/settings');
    await expect(page.locator('.settings-entry-card')).toHaveCount(6);
  }
});

test('tablet keeps readable two-column cards', async ({ page }) => {
  await page.setViewportSize({ width: 900, height: 900 });
  await openSettings(page);
  await expectTwoColumns(page);
  await page.screenshot({ path: `${SCREENSHOT_DIR}/settings-grid-tablet.png`, fullPage: true });
});

test('390px keeps two-column cards without overflow or CLAWD collision', async ({ page }) => {
  const errors = collectErrors(page);
  await page.setViewportSize({ width: 390, height: 844 });
  await openSettings(page);
  const boxes = await page.locator('.settings-entry-card').evaluateAll((cards) => cards.map((card) => card.getBoundingClientRect().toJSON()));
  expect(boxes).toHaveLength(6);
  expect(boxes.every((box) => box.x >= 0 && box.right <= 390)).toBe(true);
  expect(Math.abs(boxes[0].y - boxes[1].y)).toBeLessThan(2);
  expect(boxes[1].x).toBeGreaterThan(boxes[0].x + boxes[0].width);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
  // The companion is suspended on the Settings view, so collision stays 0.
  await expect(page.locator('.companion-pet')).toBeHidden();
  await expect.poll(() => intersectionArea(page)).toBe(0);
  await page.screenshot({ path: `${SCREENSHOT_DIR}/settings-grid-mobile-390.png`, fullPage: true });
  await expectNoUnhandledRejections(page);
  expectClean(errors.pageErrors, errors.consoleErrors);
});
