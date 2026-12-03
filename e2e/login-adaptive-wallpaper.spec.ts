import { expect, test, type Page } from '@playwright/test';
import { mkdirSync } from 'node:fs';
import path from 'node:path';

/**
 * Production acceptance — adaptive login wallpaper (Owner-provided light art).
 * Light uses rune-login-light.png; dark keeps the existing midnight wallpaper.
 */

const EVIDENCE = path.resolve('docs/reports/evidence/rune-login-adaptive-wallpaper');
mkdirSync(EVIDENCE, { recursive: true });

const open = async (page: Page, width = 390, height = 844) => {
  await page.setViewportSize({ width, height });
  await page.addInitScript(() => {
    if (sessionStorage.getItem('__wall_seeded')) return;
    sessionStorage.setItem('__wall_seeded', '1');
    localStorage.removeItem('lunartide_data');
    localStorage.removeItem('lunartide-companion-pet-v1');
    localStorage.removeItem('lunartide_theme');
    localStorage.setItem('lunartide_update_seen_version_v1', '2026.06.15');
  });
  await page.goto('/login');
  await expect(page.getByTestId('login-pet')).toBeVisible();
  await expect(page.locator('#pre-splash')).toHaveCount(0);
  await page.waitForTimeout(400);
};

const layers = (page: Page) => page.evaluate(() => {
  const read = (sel: string) => {
    const node = document.querySelector<HTMLImageElement>(sel)!;
    return { opacity: Number(getComputedStyle(node).opacity), src: node.currentSrc.split('/').pop(), w: node.naturalWidth, h: node.naturalHeight };
  };
  return { theme: document.documentElement.dataset.theme, light: read('[data-testid="login-wallpaper-light"]'), dark: read('[data-testid="login-wallpaper-dark"]') };
});

const setTheme = async (page: Page, theme: 'light' | 'dark') => {
  if (await page.locator('html').getAttribute('data-theme') !== theme) {
    await page.getByTestId('rune-login-theme-toggle').click();
  }
  await expect(page.locator('html')).toHaveAttribute('data-theme', theme);
  await page.waitForTimeout(450);
};

test('A · light and dark resolve to their own wallpaper asset', async ({ page }) => {
  await open(page);
  await setTheme(page, 'dark');
  const dark = await layers(page);
  expect(dark.light.opacity).toBe(0);
  expect(dark.dark.opacity).toBe(1);
  expect(dark.dark.src).toBe('rune-login-curious-glass-desktop-v1.png');
  expect(dark.dark.w).toBe(1672);

  await setTheme(page, 'light');
  const light = await layers(page);
  expect(light.light.opacity).toBe(1);
  expect(light.light.src).toBe('rune-login-light.png');
  expect(light.light.w).toBe(1672);
  expect(light.light.h).toBe(941);
  expect(light.dark.opacity).toBe(1);
});

test('B · 350ms crossfade, and Reduced Motion switches instantly', async ({ page }) => {
  await open(page);
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  const transition = await page.evaluate(() => {
    const node = document.querySelector('[data-testid="login-wallpaper-light"]')!;
    return getComputedStyle(node).transitionDuration;
  });
  expect(transition).toBe('0.35s');
  await page.getByTestId('rune-login-theme-toggle').click();
  await page.waitForTimeout(90);
  const mid = await layers(page);
  // Mid-fade both layers are visible (the dark base never disappears).
  expect(mid.dark.opacity).toBe(1);
  expect(mid.light.opacity).toBeGreaterThan(0);
  expect(mid.light.opacity).toBeLessThan(1);
  await page.waitForTimeout(500);
  expect((await layers(page)).light.opacity).toBe(1);

  await page.emulateMedia({ reducedMotion: 'reduce' });
  const reduced = await page.evaluate(() => getComputedStyle(document.querySelector('[data-testid="login-wallpaper-light"]')!).transitionDuration);
  expect(Number.parseFloat(reduced)).toBe(0);
});

test('C · rapid theme switches settle on the last choice without errors', async ({ page }) => {
  const errors: string[] = [];
  page.on('console', message => { if (message.type() === 'error') errors.push(message.text()); });
  page.on('pageerror', error => errors.push(error.message));
  await open(page);
  for (let i = 0; i < 7; i += 1) {
    await page.getByTestId('rune-login-theme-toggle').click();
    await page.waitForTimeout(45);
  }
  await page.waitForTimeout(600);
  const final = await layers(page);
  const theme = await page.locator('html').getAttribute('data-theme');
  expect(final.theme).toBe(theme);
  expect(final.light.opacity).toBe(theme === 'light' ? 1 : 0);
  expect(errors).toEqual([]);
});

test('D · reload keeps the theme and the matching wallpaper', async ({ page }) => {
  await open(page);
  await setTheme(page, 'light');
  await page.reload();
  await expect(page.getByTestId('login-pet')).toBeVisible();
  await page.waitForTimeout(450);
  const after = await layers(page);
  expect(after.theme).toBe('light');
  expect(after.light.opacity).toBe(1);
  expect(after.light.src).toBe('rune-login-light.png');
});

test('E · matrix: wallpaper covers the viewport and never leaves a gap', async ({ page }, testInfo) => {
  test.setTimeout(240_000);
  const views = [['320', 320, 720], ['360', 360, 780], ['390', 390, 844], ['430', 430, 932], ['1440', 1440, 900]] as const;
  for (const [name, width, height] of views) {
    for (const theme of ['light', 'dark'] as const) {
      await open(page, width, height);
      await setTheme(page, theme);
      const geometry = await page.evaluate(() => {
        const wall = document.querySelector('.rlg-curious-wallpaper')!.getBoundingClientRect();
        return { x: wall.x, y: wall.y, w: wall.width, h: wall.height, vw: innerWidth, vh: innerHeight, overflow: document.documentElement.scrollWidth - innerWidth };
      });
      expect(geometry.overflow).toBeLessThanOrEqual(1);
      expect(Math.abs(geometry.x)).toBeLessThanOrEqual(1);
      expect(Math.abs(geometry.y)).toBeLessThanOrEqual(1);
      expect(geometry.w).toBeGreaterThanOrEqual(width - 1);
      expect(geometry.h).toBeGreaterThanOrEqual(height - 1);
      await page.screenshot({ path: path.join(EVIDENCE, `E-${name}-${theme}-${testInfo.project.name}.png`) });
    }
  }
});

test('F · the pet menu and the login form still work after switching', async ({ page }) => {
  await open(page);
  await setTheme(page, 'light');
  await expect(page.getByTestId('rune-create')).toBeVisible();
  const hit = (await page.getByTestId('login-pet-hit').boundingBox())!;
  await page.mouse.click(hit.x + hit.width / 2, hit.y + hit.height / 2, { button: 'right' });
  await expect(page.getByTestId('login-pet-menu')).toBeVisible();
  await page.getByTestId('login-pet-action-yawn').click();
  await expect(page.getByTestId('login-pet-video-action')).toHaveAttribute('data-clip', 'yawn');
  const keys = await page.evaluate(() => Object.keys(localStorage));
  expect(keys.filter(key => /wallpaper-light|adaptive-wall/i.test(key))).toEqual([]);
});

test('G · switching the theme keeps the pet, its action and the login form intact', async ({ page }) => {
  await open(page);
  await setTheme(page, 'dark');

  // Wait until the boot veil no longer owns the pet's hit point, otherwise the
  // drag below would be swallowed by the veil instead of the pet.
  const hitCentre = async () => {
    const box = (await page.getByTestId('login-pet-hit').boundingBox())!;
    return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
  };
  await expect.poll(async () => {
    const c = await hitCentre();
    return page.evaluate(({ x, y }) => {
      const hit = document.querySelector('[data-testid="login-pet-hit"]');
      const top = document.elementFromPoint(x, y);
      return !!hit && !!top && (hit === top || hit.contains(top));
    }, c);
  }, { timeout: 8_000 }).toBe(true);

  // Move the pet with a real two-stage drag (threshold, then travel).
  const beforeDrag = await page.getByTestId('login-pet').getAttribute('data-pet-char-rect');
  const start = await hitCentre();
  await page.mouse.move(start.x, start.y);
  await page.mouse.down();
  await page.mouse.move(start.x - 20, start.y + 30, { steps: 6 });
  await expect(page.getByTestId('login-pet')).toHaveAttribute('data-pet-state', 'drag');
  await page.mouse.move(start.x - 90, start.y + 90, { steps: 8 });
  await page.mouse.up();
  await expect(page.getByTestId('login-pet')).toHaveAttribute('data-pet-state', 'idle', { timeout: 6_000 });
  const moved = await page.getByTestId('login-pet').getAttribute('data-pet-char-rect');
  expect(moved).toBeTruthy();
  expect(moved).not.toBe(beforeDrag);

  const movedHit = (await page.getByTestId('login-pet-hit').boundingBox())!;
  await page.mouse.click(movedHit.x + movedHit.width / 2, movedHit.y + movedHit.height / 2, { button: 'right' });
  await page.getByTestId('login-pet-menu').waitFor();
  await page.getByTestId('login-pet-action-yawn').click();
  await expect.poll(() => page.getByTestId('login-pet-video-action').getAttribute('data-clip'), { timeout: 10_000 }).toBe('yawn');
  await expect.poll(() => page.evaluate(() => document.querySelector<HTMLVideoElement>('[data-testid="login-pet-video-action"]')?.paused), { timeout: 10_000 }).toBe(false);

  const accessKey = await page.getByTestId('rune-access-key').innerText();
  expect(accessKey.length).toBeGreaterThan(0);

  await page.getByTestId('rune-login-theme-toggle').click();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
  await page.waitForTimeout(450);

  expect(await page.getByTestId('login-pet').getAttribute('data-pet-char-rect')).toBe(moved);
  await expect(page.getByTestId('login-pet-video-action')).toHaveAttribute('data-clip', 'yawn');
  await expect(page.getByTestId('login-pet')).toHaveAttribute('data-pet-state', 'action');
  expect(await page.evaluate(() => document.querySelector<HTMLVideoElement>('[data-testid="login-pet-video-action"]')?.paused)).toBe(false);
  expect(await page.getByTestId('rune-access-key').innerText()).toBe(accessKey);
  expect((await layers(page)).light.opacity).toBe(1);
});
