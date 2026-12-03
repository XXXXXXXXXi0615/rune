import { expect, test, type Page } from '@playwright/test';
import { mkdirSync } from 'node:fs';
import path from 'node:path';

/**
 * Rune Login Pet — Context Menu prototype acceptance.
 * Isolated page /login-pet-gallery.html (no production route, no store writes).
 */

const EVIDENCE = path.resolve('docs/reports/evidence/rune-login-pet-action-gallery');
mkdirSync(EVIDENCE, { recursive: true });

const open = async (page: Page, width = 390, height = 844) => {
  await page.setViewportSize({ width, height });
  await page.goto('/login-pet-gallery.html');
  await expect(page.getByTestId('gallery-pet')).toBeVisible();
  await expect(page.getByTestId('pet-paw')).toBeVisible();
};

const petState = (page: Page) => page.getByTestId('gallery-pet').getAttribute('data-state');
const hitCenter = async (page: Page) => {
  const box = (await page.getByTestId('gallery-hit').boundingBox())!;
  return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
};

test('A · right-click opens the menu without breaking page context menus', async ({ page }, testInfo) => {
  await open(page);
  const centre = await hitCenter(page);
  // The stage outside the pet keeps the native browser context menu.
  const outsideBlocked = await page.evaluate(() => {
    const stage = document.querySelector('.pg-stage')!;
    const event = new MouseEvent('contextmenu', { bubbles: true, cancelable: true });
    stage.dispatchEvent(event);
    return event.defaultPrevented;
  });
  expect(outsideBlocked).toBe(false);

  await page.mouse.click(centre.x, centre.y, { button: 'right' });
  await expect(page.getByTestId('pet-menu')).toBeVisible();
  // A right click must not fire the click reaction.
  await expect.poll(async () => (await petState(page)) ?? '').not.toBe('action');
  const blocked = await page.evaluate(() => {
    const hit = document.querySelector('[data-testid="gallery-hit"]')!;
    const event = new MouseEvent('contextmenu', { bubbles: true, cancelable: true });
    hit.dispatchEvent(event);
    return event.defaultPrevented;
  });
  expect(blocked).toBe(true);
  await page.screenshot({ path: path.join(EVIDENCE, `A-contextmenu-${testInfo.project.name}.png`) });
});

test('B · pick an action, menu closes, manual replace, idle', async ({ page }, testInfo) => {
  await open(page);
  const centre = await hitCenter(page);
  await page.mouse.click(centre.x, centre.y, { button: 'right' });
  await page.getByTestId('menu-action-violin').click();
  await expect(page.getByTestId('pet-menu')).toHaveCount(0);
  await expect(page.getByTestId('gallery-video')).toHaveAttribute('data-clip', 'violin');
  await expect.poll(async () => (await petState(page)) ?? '').toBe('action');
  await expect.poll(() => page.evaluate(() => document.querySelector<HTMLVideoElement>('[data-testid="gallery-video"]')!.videoWidth), { timeout: 12_000 }).toBe(640);

  // Quick replace: reopen and pick twice; only the last one plays.
  await page.mouse.click(centre.x, centre.y, { button: 'right' });
  await page.getByTestId('menu-action-watermelon').click();
  await page.mouse.click(centre.x, centre.y, { button: 'right' });
  await page.getByTestId('menu-action-code').click();
  await expect(page.getByTestId('gallery-video')).toHaveAttribute('data-clip', 'code');
  await expect(page.locator('video')).toHaveCount(1);

  // Restore idle from the menu.
  await page.mouse.click(centre.x, centre.y, { button: 'right' });
  await page.getByTestId('menu-idle').click();
  await expect(page.getByTestId('gallery-video')).toHaveAttribute('data-clip', 'idle');
  await page.screenshot({ path: path.join(EVIDENCE, `B-action-code-${testInfo.project.name}.png`) });
});

test('C · long-press opens the menu; drag and movement cancel it', async ({ page }) => {
  await open(page);
  const centre = await hitCenter(page);
  // Long press (500ms) opens the menu and must not also fire the click reaction.
  await page.mouse.move(centre.x, centre.y);
  await page.mouse.down();
  await page.waitForTimeout(640);
  await expect(page.getByTestId('pet-menu')).toBeVisible();
  await page.mouse.up();
  await expect(page.getByTestId('pet-menu')).toBeVisible();
  expect(await petState(page)).not.toBe('action');
  await page.keyboard.press('Escape');
  await expect(page.getByTestId('pet-menu')).toHaveCount(0);

  // A short press stays a click reaction and never opens the menu.
  await page.mouse.click(centre.x, centre.y);
  await expect.poll(async () => (await petState(page)) ?? '').toBe('action');
  await expect(page.getByTestId('pet-menu')).toHaveCount(0);

  // Moving past the threshold starts a drag and cancels the pending long press.
  await page.mouse.move(centre.x, centre.y);
  await page.mouse.down();
  await page.mouse.move(centre.x - 40, centre.y + 40, { steps: 5 });
  await page.waitForTimeout(700);
  await expect(page.getByTestId('pet-menu')).toHaveCount(0);
  await expect.poll(async () => (await petState(page)) ?? '').toBe('drag');
  await page.mouse.up();
  await expect.poll(async () => (await petState(page)) ?? '').toBe('idle');
});

test('D · menu flips and clamps inside the viewport', async ({ page }, testInfo) => {
  await open(page, 390, 844);
  const centre = await hitCenter(page);
  await page.mouse.click(centre.x, centre.y, { button: 'right' });
  await expect(page.getByTestId('pet-menu')).toBeVisible();
  const box = (await page.getByTestId('pet-menu').boundingBox())!;
  expect(box.x).toBeGreaterThanOrEqual(0);
  expect(box.y).toBeGreaterThanOrEqual(0);
  expect(box.x + box.width).toBeLessThanOrEqual(390 + 1);
  expect(box.y + box.height).toBeLessThanOrEqual(844 + 1);
  // Internal scroll available on a short viewport.
  await page.keyboard.press('Escape');
  await page.setViewportSize({ width: 320, height: 560 });
  await page.waitForTimeout(150);
  const centre2 = await hitCenter(page);
  await page.mouse.click(centre2.x, centre2.y, { button: 'right' });
  const menu = page.getByTestId('pet-menu');
  await expect(menu).toBeVisible();
  const scrollable = await menu.locator('.pg-menu__scroll').evaluate(node => node.scrollHeight >= node.clientHeight);
  expect(scrollable).toBe(true);
  await page.screenshot({ path: path.join(EVIDENCE, `D-clamp-${testInfo.project.name}.png`) });
});

test('E · dismiss, focus return, keyboard entry and arrows', async ({ page }) => {
  await open(page);
  const centre = await hitCenter(page);
  const hit = page.getByTestId('gallery-hit');
  await hit.focus();
  await page.keyboard.press('Shift+F10');
  await expect(page.getByTestId('pet-menu')).toBeVisible();
  await expect(page.getByTestId('menu-action-look')).toBeFocused();
  await page.keyboard.press('ArrowDown');
  await expect(page.getByTestId('menu-action-yawn')).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(page.getByTestId('pet-menu')).toHaveCount(0);
  await expect(hit).toBeFocused();

  // Outside click closes.
  await page.mouse.click(centre.x, centre.y, { button: 'right' });
  await expect(page.getByTestId('pet-menu')).toBeVisible();
  await page.mouse.click(10, 300);
  await expect(page.getByTestId('pet-menu')).toHaveCount(0);
});

test('F · paw opens the menu, hide then re-summon', async ({ page }, testInfo) => {
  await open(page);
  await page.getByTestId('pet-paw').click();
  await expect(page.getByTestId('pet-menu')).toBeVisible();
  await expect(page.getByTestId('pet-paw')).toHaveAttribute('aria-expanded', 'true');
  await page.getByTestId('menu-hide').click();
  await expect(page.getByTestId('gallery-pet')).toHaveCount(0);
  await expect(page.getByTestId('pet-menu')).toHaveCount(0);
  await expect(page.getByTestId('pet-summon')).toBeVisible();
  await page.getByTestId('pet-paw').click();
  await expect(page.getByTestId('gallery-pet')).toBeVisible();
  await page.screenshot({ path: path.join(EVIDENCE, `F-resummon-${testInfo.project.name}.png`) });
});

test('G · matrix: viewports, themes, contrast and menu bounds', async ({ page }, testInfo) => {
  test.setTimeout(180_000);
  const themes = ['dark', 'light', 'pearl'] as const;
  const views = [['320', 320, 720], ['390', 390, 844], ['430', 430, 932], ['1440', 1440, 900]] as const;
  for (const [name, width, height] of views) {
    for (const theme of themes) {
      await open(page, width, height);
      await page.getByRole('button', { name: theme === 'dark' ? 'Dark' : theme === 'light' ? 'Light' : 'Pearl' }).click();
      await expect(page.locator('.pg')).toHaveAttribute('data-theme-mode', theme);
      const centre = await hitCenter(page);
      await page.mouse.click(centre.x, centre.y, { button: 'right' });
      const menu = page.getByTestId('pet-menu');
      await expect(menu).toBeVisible();
      const box = (await menu.boundingBox())!;
      expect(box.x).toBeGreaterThanOrEqual(0);
      expect(box.y).toBeGreaterThanOrEqual(0);
      expect(box.x + box.width).toBeLessThanOrEqual(width + 1);
      expect(box.y + box.height).toBeLessThanOrEqual(height + 1);
      // Readability: the menu surface is near-opaque and the ink contrasts with it.
      const contrast = await menu.evaluate(node => {
        const parse = (value: string) => value.match(/[\d.]+/g)?.map(Number) ?? [0, 0, 0, 1];
        const lum = (c: number[]) => c.slice(0, 3).reduce((sum, v, i) => {
          const s = v / 255;
          return sum + (s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4) * [0.2126, 0.7152, 0.0722][i];
        }, 0);
        const surface = parse(getComputedStyle(node).backgroundColor);
        const alpha = surface[3] ?? 1;
        const base = [255, 255, 255].map((v, i) => surface[i] * alpha + v * (1 - alpha));
        const ink = lum(parse(getComputedStyle(node.querySelector('.pg-menu__title')!).color));
        const back = lum(base);
        return { ratio: (Math.max(ink, back) + 0.05) / (Math.min(ink, back) + 0.05), alpha };
      });
      expect(contrast.alpha).toBeGreaterThanOrEqual(0.9);
      expect(contrast.ratio).toBeGreaterThanOrEqual(4.5);
      expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(1);
      await page.screenshot({ path: path.join(EVIDENCE, `G-${name}-${theme}-${testInfo.project.name}.png`) });
      await page.keyboard.press('Escape');
    }
  }
});

test('H · reduced motion, no store writes, zero errors', async ({ page }) => {
  const errors: string[] = [];
  page.on('console', message => { if (message.type() === 'error') errors.push(message.text()); });
  page.on('pageerror', error => errors.push(error.message));
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await open(page);
  await expect(page.getByTestId('gallery-video')).toBeHidden();
  await expect(page.getByTestId('gallery-poster')).toBeVisible();
  const before = await page.evaluate(() => JSON.stringify({ ...localStorage }));
  const centre = await hitCenter(page);
  await page.mouse.click(centre.x, centre.y, { button: 'right' });
  await page.getByTestId('menu-action-hotpot').click();
  await expect(page.getByTestId('gallery-poster')).toHaveAttribute('src', /涮火锅/);
  const after = await page.evaluate(() => JSON.stringify({ ...localStorage }));
  expect(after).toBe(before);
  expect(errors).toEqual([]);
});
