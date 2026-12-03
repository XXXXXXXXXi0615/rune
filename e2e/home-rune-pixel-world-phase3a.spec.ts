import { expect, test, type Page } from '@playwright/test';
import { collectErrors, prepareInteractiveApp, unlockWithDefaults } from './helpers/unlock';

const ROUTES = {
  tidewatch: '/tidewatch',
  stash: '/stash',
  moonlex: '/moonlex',
  chat: '/chat',
  music: '/music',
  calendar: '/calendar',
} as const;

async function openWorld(page: Page, width: number, hour: number, theme: 'light' | 'dark') {
  await page.setViewportSize({ width, height: width === 390 ? 844 : 900 });
  await unlockWithDefaults(page);
  await page.clock.install({ time: new Date(2026, 8, 8, hour, 30, 0) });
  await page.goto('/');
  await prepareInteractiveApp(page);
  await page.evaluate((value) => document.documentElement.setAttribute('data-theme', value), theme);
  await expect(page.getByTestId('rune-pixel-world')).toBeVisible();
}

test('world shell keeps canonical Home top and derives six canonical routes', async ({ page }) => {
  await openWorld(page, 430, 11, 'light');
  await expect(page.getByTestId('world-time')).toHaveCount(0);
  await expect(page.getByTestId('moon-glass-clock')).toBeVisible();
  await expect(page.getByTestId('home-presence-pill')).toBeVisible();
  await expect(page.locator('.mobile-tab-bar__chat-orb')).toBeVisible();
  await expect(page.getByTestId('home-nudge-card')).toHaveCount(0);
  for (const [moduleId, route] of Object.entries(ROUTES)) {
    const hotspot = page.locator(`[data-module-id="${moduleId}"]`);
    await expect(hotspot).toHaveAttribute('data-route', route);
    const box = await hotspot.boundingBox();
    expect(box?.width).toBeGreaterThanOrEqual(44);
    expect(box?.height).toBeGreaterThanOrEqual(44);
  }
});

test('hotspots navigate on first activation and keyboard Space', async ({ page }) => {
  await openWorld(page, 390, 11, 'light');
  await page.locator('[data-module-id="chat"]').click();
  await expect(page).toHaveURL(/\/chat$/);
  await page.getByRole('button', { name: 'Home' }).click();
  const tidewatch = page.locator('[data-module-id="tidewatch"]');
  await tidewatch.focus();
  await expect(tidewatch).toBeFocused();
  await expect(tidewatch.locator('.rune-world-hotspot__label')).toHaveCSS('opacity', '1');
  await page.keyboard.press('Space');
  await expect(page).toHaveURL(/\/tidewatch$/);
});

for (const [hour, expected] of [[5, 'dawn'], [8, 'day'], [17, 'dusk'], [20, 'night']] as const) {
  test(`world daypart ${expected} is deterministic and theme-independent`, async ({ page }) => {
    await openWorld(page, 390, hour, 'light');
    const world = page.getByTestId('rune-pixel-world');
    await expect(world).toHaveAttribute('data-world-daypart', expected);
    await page.evaluate(() => document.documentElement.setAttribute('data-theme', 'dark'));
    await expect(world).toHaveAttribute('data-world-daypart', expected);
  });
}

for (const [width, hour, theme, label] of [
  [390, 11, 'light', 'day'],
  [390, 22, 'dark', 'night'],
  [430, 11, 'light', 'day'],
  [430, 22, 'dark', 'night'],
  [1440, 11, 'light', 'day'],
  [1440, 22, 'dark', 'night'],
] as const) {
  test(`${width} ${theme} ${label} visual and safe-area closure`, async ({ page }, testInfo) => {
    const errors = collectErrors(page);
    await page.addInitScript(() => {
      (window as Window & { __worldUnhandled?: string[] }).__worldUnhandled = [];
      window.addEventListener('unhandledrejection', (event) => (window as Window & { __worldUnhandled?: string[] }).__worldUnhandled!.push(String(event.reason)));
    });
    await openWorld(page, width, hour, theme);
    await expect(page.getByTestId('rune-pixel-world')).toHaveAttribute('data-world-daypart', label);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBe(0);
    await page.locator('.app-main').evaluate((node) => { node.scrollTop = node.scrollHeight; });
    const geometry = await page.evaluate(() => {
      const rect = (selector: string) => document.querySelector<HTMLElement>(selector)!.getBoundingClientRect();
      const dock = rect('.mobile-tab-bar');
      const orb = rect('.mobile-tab-bar__chat-orb');
      const hotspots = Array.from(document.querySelectorAll<HTMLElement>('.rune-world-hotspot')).map((node) => node.getBoundingClientRect());
      const overlaps = (a: DOMRect, b: DOMRect) => a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top;
      return { dockOverlap: hotspots.some((item) => overlaps(item, dock)), orbOverlap: hotspots.some((item) => overlaps(item, orb)) };
    });
    expect(geometry).toEqual({ dockOverlap: false, orbOverlap: false });
    await page.screenshot({ path: `e2e/screenshots/home-rune-world-${width}-${theme}-${label}-${testInfo.project.name}.png`, fullPage: true });
    expect(errors.consoleErrors).toEqual([]);
    expect(errors.pageErrors).toEqual([]);
    expect(await page.evaluate(() => (window as Window & { __worldUnhandled?: string[] }).__worldUnhandled ?? [])).toEqual([]);
  });
}
