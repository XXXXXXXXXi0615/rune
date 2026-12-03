import { expect, type Page } from '@playwright/test';
import { test, seedHeader, openHeader } from './helpers/headerClosure';
import { mkdir } from 'node:fs/promises';
import { resolve } from 'node:path';
import { prepareInteractiveApp } from './helpers/unlock';

/**
 * Phase D.1 top-bar composition:
 *   [Rune avatar: identity] [Utility Island: today state] [Theme Toggle: appearance]
 *
 * The wide Rune wordmark capsule is retired from SystemTopBar; Rune identity is a
 * 44–48px avatar anchor and the Utility Island owns the primary capsule.
 */
const OUT = resolve('artifacts/mobile-status-island');
const intersects = (a: { x:number;y:number;width:number;height:number }, b: { x:number;y:number;width:number;height:number }) =>
  a.x < b.x + b.width && a.x + a.width > b.x && a.y < b.y + b.height && a.y + a.height > b.y;

async function open(page: Page, width: number, height: number, path = '/') {
  await page.setViewportSize({ width, height });
  await seedHeader(page);
  await openHeader(page);
  if (path !== '/') await page.goto(path, { waitUntil: 'domcontentloaded' });
  await prepareInteractiveApp(page);
  await expect(page.getByTestId('app-shell-ready')).toBeVisible();
}

test.beforeAll(async () => mkdir(OUT, { recursive: true }));

test('Home keeps one Rune avatar anchor and one primary Utility Island without overlap', async ({ page }) => {

  for (const [width, height] of [[360, 800], [390, 844], [430, 932], [1440, 900]] as const) {
    await open(page, width, height);
    const shell = page.locator('#app');
    const avatar = page.getByTestId('route-status-island');
    await expect(avatar).toHaveCount(1);
    // Identity is an avatar-only anchor with a screen-reader name — no wordmark.
    await expect(avatar).toHaveAccessibleName('開啟 Rune 功能選單');
    await expect(avatar.locator('img, svg').first()).toBeVisible();
    await expect(page.locator('.system-top-bar .route-status-wordmark')).toHaveCount(0);
    await expect(page.locator('.system-top-bar')).not.toContainText('Home');
    await expect(page.locator('[data-tab-id="home"]')).toHaveAttribute('aria-label', '首頁');
    await expect(page.locator('.desktop-sidebar')).toHaveCount(0);

    const [shellBox, avatarBox, islandBox, themeBox, barBox, clockBox] = await Promise.all([
      shell.boundingBox(),
      avatar.boundingBox(),
      page.getByTestId('pair-identity-capsule').boundingBox(),
      page.locator('.home-theme-toggle').boundingBox(),
      page.locator('.system-top-bar').boundingBox(),
      page.locator('[data-testid="moon-glass-clock"]').boundingBox(),
    ]);
    expect(shellBox && avatarBox && islandBox && themeBox && barBox && clockBox).toBeTruthy();

    // Avatar: leading edge, 44–48px interactive footprint.
    expect(avatarBox!.x - shellBox!.x).toBeLessThanOrEqual(12);
    expect(avatarBox!.width).toBeGreaterThanOrEqual(44);
    expect(avatarBox!.width).toBeLessThanOrEqual(48);
    expect(avatarBox!.height).toBeGreaterThanOrEqual(44);
    expect(avatarBox!.height).toBeLessThanOrEqual(48);
    // Appearance toggle stays a 44px control.
    expect(themeBox!.width).toBeGreaterThanOrEqual(44);
    expect(themeBox!.height).toBeGreaterThanOrEqual(44);
    // Utility Island owns the middle space.
    expect(islandBox!.width).toBeGreaterThanOrEqual(112);
    expect(islandBox!.height).toBeGreaterThanOrEqual(44);

    // Exactly three groups, zero overlap between them.
    expect(intersects(avatarBox!, islandBox!), `avatar/island overlap ${width}`).toBe(false);
    expect(intersects(avatarBox!, themeBox!), `avatar/theme overlap ${width}`).toBe(false);
    expect(intersects(islandBox!, themeBox!), `island/theme overlap ${width}`).toBe(false);

    // Home content starts below the bar (Phase D.1 keeps the bar a 52px band).
    expect(barBox!.height).toBeLessThanOrEqual(60);
    expect(clockBox!.y).toBeGreaterThanOrEqual(barBox!.y + barBox!.height - 1);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);

    await expect(page.locator('.companion-pet')).toHaveCount(0);
    await page.screenshot({ path: resolve(OUT, `home-${width}x${height}.png`), fullPage: true });
  }

});

test('idle route chrome keeps the canonical Rune identity anchor', async ({ page }) => {

  await open(page, 390, 844);
  for (const path of ['/chat', '/calendar', '/settings'] as const) {
    await page.goto(path, { waitUntil: 'domcontentloaded' });
    await prepareInteractiveApp(page);
    const avatar = page.getByTestId('route-status-island');
    await expect(avatar).toHaveAccessibleName('開啟 Rune 功能選單');
    await expect(avatar.locator('img, svg').first()).toBeVisible();
    await expect(page.locator('.system-top-bar .route-status-wordmark')).toHaveCount(0);
  }
  await page.goto('/');
  await prepareInteractiveApp(page);
  const avatar = page.getByTestId('route-status-island');
  // The avatar is the canonical Launcher control on every standard route.
  await avatar.click();
  await expect(page.getByRole('menu', { name: 'Rune 快捷工具' })).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(avatar).toBeFocused();
  await expect(page.getByRole('button', { name: /TIDEBOUND/ })).toHaveCount(0);
  for (let i = 0; i < 2; i += 1) {
    await page.locator('.home-theme-toggle').click();
    await expect(avatar).toBeVisible();
    const style = await avatar.evaluate((el) => ({ color: getComputedStyle(el).color, background: getComputedStyle(el).backgroundColor }));
    expect(style.color).not.toBe(style.background);
  }

});
