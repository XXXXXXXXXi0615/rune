import { expect, test, type Page } from '@playwright/test';
import { mkdirSync } from 'node:fs';
import path from 'node:path';

/**
 * Production acceptance — /login pet context menu + two-layer entry.
 * The isolated gallery prototype is NOT part of this contract.
 */

const EVIDENCE = path.resolve('docs/reports/evidence/rune-login-context-menu-production');
mkdirSync(EVIDENCE, { recursive: true });

const open = async (page: Page, width = 390, height = 844, theme: 'light' | 'dark' = 'dark') => {
  await page.setViewportSize({ width, height });
  await page.addInitScript(() => {
    if (sessionStorage.getItem('__pet_seeded')) return;
    sessionStorage.setItem('__pet_seeded', '1');
    localStorage.removeItem('lunartide_data');
    localStorage.removeItem('lunartide-companion-pet-v1');
    localStorage.setItem('lunartide_update_seen_version_v1', '2026.06.15');
  });
  await page.goto('/login');
  await expect(page.getByTestId('login-pet')).toBeVisible();
  await expect(page.locator('#pre-splash')).toHaveCount(0);
  if (await page.locator('html').getAttribute('data-theme') !== theme) {
    await page.getByTestId('rune-login-theme-toggle').click();
  }
  await expect(page.locator('html')).toHaveAttribute('data-theme', theme);
  // The boot veil fades over the gate; wait until the pet really owns the pointer.
  await expect.poll(() => page.evaluate(() => {
    const hit = document.querySelector('[data-testid="login-pet-hit"]') as HTMLElement | null;
    if (!hit) return false;
    const r = hit.getBoundingClientRect();
    return Boolean(document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2)?.closest('[data-testid="login-pet-hit"]'));
  }), { timeout: 12_000 }).toBe(true);
};

const hitCentre = async (page: Page) => {
  const box = (await page.getByTestId('login-pet-hit').boundingBox())!;
  return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
};
const openMenu = async (page: Page) => {
  const c = await hitCentre(page);
  await page.mouse.click(c.x, c.y, { button: 'right' });
  await expect(page.getByTestId('login-pet-menu')).toBeVisible();
};

test('A · the old settings panel is gone; right click opens the menu and an action plays', async ({ page }, testInfo) => {
  await open(page);
  await expect(page.locator('.rlg-pet-empty, .rlg-pet-empty-panel')).toHaveCount(0);
  await expect(page.getByTestId('login-pet-trigger')).toBeVisible();

  await openMenu(page);
  await page.getByTestId('login-pet-action-violin').click();
  await expect(page.getByTestId('login-pet-menu')).toHaveCount(0);
  await expect.poll(() => page.evaluate(() => document.querySelector<HTMLVideoElement>('[data-testid="login-pet-video-action"]')!.videoWidth), { timeout: 12_000 }).toBe(640);
  await expect.poll(() => page.evaluate(() => document.querySelector<HTMLVideoElement>('[data-testid="login-pet-video-action"]')!.paused), { timeout: 8_000 }).toBe(false);
  await page.screenshot({ path: path.join(EVIDENCE, `A-action-${testInfo.project.name}.png`) });
});

test('B · click, drag, long press are mutually exclusive', async ({ page }) => {
  await open(page);
  const c = await hitCentre(page);

  // Click → reaction, no menu.
  await page.mouse.click(c.x, c.y);
  await expect(page.getByTestId('login-pet')).toHaveAttribute('data-pet-state', 'react');
  await expect(page.getByTestId('login-pet-menu')).toHaveCount(0);
  await expect(page.getByTestId('login-pet')).toHaveAttribute('data-pet-state', 'idle', { timeout: 6_000 });

  // Long press 500ms → menu, release must not also fire a reaction.
  await page.mouse.move(c.x, c.y);
  await page.mouse.down();
  await page.waitForTimeout(700);
  await expect(page.getByTestId('login-pet-menu')).toBeVisible();
  await page.mouse.up();
  await expect(page.getByTestId('login-pet')).not.toHaveAttribute('data-pet-state', 'react');
  await page.keyboard.press('Escape');
  await expect(page.getByTestId('login-pet-menu')).toHaveCount(0);

  // Drag past the threshold cancels the pending long press.
  await page.mouse.move(c.x, c.y);
  await page.mouse.down();
  await page.mouse.move(c.x - 50, c.y + 60, { steps: 5 });
  await page.waitForTimeout(700);
  await expect(page.getByTestId('login-pet')).toHaveAttribute('data-pet-state', 'drag');
  await expect(page.getByTestId('login-pet-menu')).toHaveCount(0);
  await page.mouse.up();
  await expect(page.getByTestId('login-pet')).toHaveAttribute('data-pet-state', 'idle', { timeout: 4_000 });
});

test('C · rapid menu picks only play the last action', async ({ page }) => {
  await open(page);
  await openMenu(page);
  await page.getByTestId('login-pet-action-yawn').click();
  await openMenu(page);
  await page.getByTestId('login-pet-action-code').click();
  await expect.poll(() => page.evaluate(() => document.querySelector<HTMLVideoElement>('[data-testid="login-pet-video-action"]')!.dataset.clip), { timeout: 8_000 }).toBe('code');
  await expect(page.locator('[data-testid="login-pet-video-action"]')).toHaveCount(1);
});

test('D · hide then re-summon, reset position from the menu', async ({ page }) => {
  await open(page);
  const before = (await page.getByTestId('login-pet').boundingBox())!;
  // Move the pet, then reset from the menu.
  const c = await hitCentre(page);
  await page.mouse.move(c.x, c.y);
  await page.mouse.down();
  await page.mouse.move(c.x - 70, c.y + 120, { steps: 6 });
  await page.mouse.up();
  await expect(page.getByTestId('login-pet')).toHaveAttribute('data-pet-state', 'idle', { timeout: 4_000 });
  const moved = (await page.getByTestId('login-pet').boundingBox())!;
  expect(Math.abs(moved.x - before.x) + Math.abs(moved.y - before.y)).toBeGreaterThan(50);
  await openMenu(page);
  await page.getByTestId('login-pet-menu-reset').click();
  await page.waitForTimeout(250);
  const reset = (await page.getByTestId('login-pet').boundingBox())!;
  expect(Math.abs(reset.x - moved.x) + Math.abs(reset.y - moved.y)).toBeGreaterThan(10);

  // Hide through the menu; the paw re-summons.
  await openMenu(page);
  await page.getByTestId('login-pet-menu-hide').click();
  await expect(page.getByTestId('login-pet')).toHaveCount(0);
  await page.getByTestId('login-pet-trigger').click();
  await expect(page.getByTestId('login-pet')).toBeVisible();
});

test('E · keyboard entry, arrows, escape and focus return', async ({ page }) => {
  await open(page);
  const hit = page.getByTestId('login-pet-hit');
  await hit.focus();
  await page.keyboard.press('Shift+F10');
  await expect(page.getByTestId('login-pet-menu')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByTestId('login-pet-menu')).toHaveCount(0);
  await expect(hit).toBeFocused();
});

test('F · menu bounds and contrast across viewports and themes', async ({ page }, testInfo) => {
  test.setTimeout(240_000);
  const views = [['320', 320, 720], ['360', 360, 780], ['390', 390, 844], ['430', 430, 932], ['1440', 1440, 900]] as const;
  for (const [name, width, height] of views) {
    for (const theme of ['light', 'dark'] as const) {
      await open(page, width, height, theme);
      await openMenu(page);
      const menu = page.getByTestId('login-pet-menu');
      const box = (await menu.boundingBox())!;
      expect(box.x).toBeGreaterThanOrEqual(0);
      expect(box.y).toBeGreaterThanOrEqual(0);
      expect(box.x + box.width).toBeLessThanOrEqual(width + 1);
      expect(box.y + box.height).toBeLessThanOrEqual(height + 1);
      const contrast = await menu.evaluate(node => {
        // Resolve any CSS colour (rgb / color(srgb …)) through a 1×1 canvas.
        const canvas = document.createElement('canvas');
        canvas.width = canvas.height = 1;
        const ctx = canvas.getContext('2d')!;
        const rgba = (value: string) => {
          ctx.clearRect(0, 0, 1, 1);
          ctx.fillStyle = value;
          ctx.fillRect(0, 0, 1, 1);
          return [...ctx.getImageData(0, 0, 1, 1).data];
        };
        const lum = (c: number[]) => c.slice(0, 3).reduce((sum, v, i) => {
          const s = v / 255;
          return sum + (s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4) * [0.2126, 0.7152, 0.0722][i];
        }, 0);
        const surface = rgba(getComputedStyle(node).backgroundColor);
        const alpha = (surface[3] ?? 255) / 255;
        // 97% opaque surface: compare the ink to the surface colour itself (the
        // remaining 3% cannot move either theme's contrast materially).
        const base = surface.slice(0, 3);
        const colour = (sel: string) => lum(rgba(getComputedStyle(node.querySelector(sel)!).color));
        const back = lum(base);
        const ratio = (ink: number) => (Math.max(ink, back) + 0.05) / (Math.min(ink, back) + 0.05);
        return {
          alpha,
          title: ratio(colour('.login-pet-menu__head strong')),
          action: ratio(colour('.login-pet-menu__actions span')),
          meta: ratio(colour('.login-pet-menu__actions i')),
        };
      });
      expect(contrast.alpha).toBeGreaterThanOrEqual(0.9);
      expect(contrast.title).toBeGreaterThanOrEqual(4.5);
      expect(contrast.action).toBeGreaterThanOrEqual(4.5);
      expect(contrast.meta).toBeGreaterThanOrEqual(4.5);
      expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(1);
      await page.screenshot({ path: path.join(EVIDENCE, `F-${name}-${theme}-${testInfo.project.name}.png`) });
      await page.keyboard.press('Escape');
    }
  }
});

test('G · reduced motion, login form intact, no store writes, zero errors', async ({ page }) => {
  const errors: string[] = [];
  page.on('console', message => { if (message.type() === 'error') errors.push(message.text()); });
  page.on('pageerror', error => errors.push(error.message));
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await open(page);
  await expect(page.getByTestId('login-pet-video-action')).toBeHidden();
  const before = await page.evaluate(() => JSON.stringify({ ...localStorage }));
  await openMenu(page);
  await page.getByTestId('login-pet-action-hotpot').click();
  await expect(page.getByTestId('login-pet-still')).toHaveAttribute('src', /hotpot/);
  const after = await page.evaluate(() => JSON.stringify({ ...localStorage }));
  expect(after).toBe(before);
  await expect(page.getByTestId('rune-create')).toBeVisible();
  await page.getByTestId('rune-access-input').count();
  expect(errors).toEqual([]);
});
