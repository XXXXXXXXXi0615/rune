import { expect, test, type Page } from '@playwright/test';
import { mkdir } from 'node:fs/promises';
import { resolve } from 'node:path';
import { collectErrors, expectClean, prepareInteractiveApp, unlockWithDefaults } from './helpers/unlock';

const OUT = resolve('artifacts/home-clock-mobile-2x2');
const VIEWPORTS = [
  { width: 360, height: 800 },
  { width: 390, height: 844 },
  { width: 430, height: 932 },
  { width: 1440, height: 900 },
] as const;

type Rect = { left: number; top: number; right: number; bottom: number; width: number; height: number };
const overlaps = (a: Rect, b: Rect) => a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top;

async function boot(page: Page, viewport: typeof VIEWPORTS[number]) {
  await page.setViewportSize(viewport);
  await page.addInitScript(() => {
    (window as typeof window & { __homeClockRejections?: string[] }).__homeClockRejections = [];
    window.addEventListener('unhandledrejection', (event) => {
      (window as typeof window & { __homeClockRejections: string[] }).__homeClockRejections.push(String(event.reason));
    });
  });
  await unlockWithDefaults(page);
  await page.goto('/');
  await prepareInteractiveApp(page);
  await expect(page.getByTestId('moon-glass-clock')).toBeVisible();
}

test.beforeAll(async () => mkdir(OUT, { recursive: true }));

for (const viewport of VIEWPORTS) {
  test(`${viewport.width}x${viewport.height} renders the canonical compact Flow Day composition`, async ({ page }) => {
    const errors = collectErrors(page);
    await boot(page, viewport);
    const result = await page.evaluate(() => {
      const rect = (element: Element): Rect => {
        const value = element.getBoundingClientRect();
        return { left: value.left, top: value.top, right: value.right, bottom: value.bottom, width: value.width, height: value.height };
      };
      const shell = rect(document.querySelector('#app')!);
      const pillars = [...document.querySelectorAll('.fdc-pillar-column')].map(rect);
      const chips = [...document.querySelectorAll('.fdc-glass-capsule')].map(rect);
      const glyphs = [...document.querySelectorAll('.fdc-char-text')].map(rect);
      const timeWrap = rect(document.querySelector('.fdc-digital-clock-wrapper')!);
      const context = rect(document.querySelector('.fdc-context-line')!);
      const presence = rect(document.querySelector('[data-home-presence-pill]')!);
      // Phase 2B: the surface below presence is the next Home widget (Pixel World),
      // not the retired companion board.
      const nextSurface = rect(document.querySelector('[data-home-widget-id="pixel-world"]')!);
      const dock = rect(document.querySelector('.mobile-tab-bar')!);
      const handle = rect(document.querySelector('.mobile-tab-bar [data-tab-id="collapse"]')!);
      const status = rect(document.querySelector('[data-testid="route-status-island"]')!);
      const petElement = document.querySelector<HTMLElement>('.companion-pet');
      const pet = petElement && getComputedStyle(petElement).visibility !== 'hidden' ? rect(petElement) : null;
      const floating = [...document.querySelectorAll<HTMLElement>('[data-testid="usage-ctrl-orb"]')]
        .filter((element) => element.offsetParent !== null).map(rect);
      const rows = [...new Set(pillars.map((item) => Math.round(item.top)))];
      const columns = [...new Set(pillars.map((item) => Math.round(item.left)))];
      return { shell, pillars, chips, glyphs, timeWrap, context, presence, nextSurface, dock, handle, status, pet, floating, rows, columns, horizontalOverflow: document.documentElement.scrollWidth > document.documentElement.clientWidth };
    });

    // Four pillars in a single compact row
    expect(result.pillars).toHaveLength(4);
    expect(result.rows).toHaveLength(1);
    expect(result.columns.length).toBeGreaterThanOrEqual(4);
    for (const pillar of result.pillars) {
      expect(pillar.width).toBeGreaterThan(0);
      expect(pillar.height).toBeGreaterThanOrEqual(22);
      expect(pillar.height).toBeLessThanOrEqual(60);
      expect(pillar.left).toBeGreaterThanOrEqual(result.shell.left - 1);
      expect(pillar.right).toBeLessThanOrEqual(result.shell.right + 1);
    }
    for (let first = 0; first < result.pillars.length; first += 1) {
      for (let second = first + 1; second < result.pillars.length; second += 1) {
        expect(overlaps(result.pillars[first], result.pillars[second])).toBe(false);
      }
    }
    // Glyph pairs stay inside their chip
    result.glyphs.forEach((glyph, index) => {
      const chip = result.chips[Math.floor(index / 2)];
      expect(glyph.left).toBeGreaterThanOrEqual(chip.left - 1);
      expect(glyph.right).toBeLessThanOrEqual(chip.right + 1);
    });
    // Time wrap (primary) sits ABOVE the pillar strip; context below it
    const stripTop = Math.min(...result.pillars.map((item) => item.top));
    const stripBottom = Math.max(...result.pillars.map((item) => item.bottom));
    expect(result.timeWrap.bottom).toBeLessThanOrEqual(stripTop + 4);
    expect(result.context.top).toBeGreaterThanOrEqual(stripBottom - 4);
    expect(result.presence.top).toBeGreaterThanOrEqual(result.context.bottom);
    expect(result.nextSurface.top).toBeGreaterThanOrEqual(result.presence.bottom);
    expect(result.horizontalOverflow).toBe(false);
    expect(result.dock.height).toBeCloseTo(66, 0);
    expect(result.handle.width).toBeGreaterThanOrEqual(44);
    expect(result.handle.height).toBeGreaterThanOrEqual(44);
    for (const control of result.floating) {
      expect(control.left).toBeGreaterThanOrEqual(result.shell.left);
      expect(control.right).toBeLessThanOrEqual(result.shell.right);
      expect(control.width).toBeGreaterThanOrEqual(44);
      expect(overlaps(control, result.status)).toBe(false);
      result.pillars.forEach((pillar) => expect(overlaps(control, pillar)).toBe(false));
    }
    if (result.pet) {
      // Registered pet-safe regions only. The Pixel World surface is roamable
      // Home content (its hotspots register separately), so it is not listed.
      const protectedRects = [
        ...result.pillars.map((rect, index) => ({ name: `pillar-${index + 1}`, rect })),
        { name: 'timeWrap', rect: result.timeWrap }, { name: 'status', rect: result.status },
        { name: 'presence', rect: result.presence },
        { name: 'dock', rect: result.dock }, { name: 'dock-handle', rect: result.handle },
        ...result.floating.map((rect, index) => ({ name: `floating-${index + 1}`, rect })),
      ];
      expect(protectedRects.filter((item) => overlaps(result.pet!, item.rect)).map((item) => item.name), JSON.stringify(result.pet)).toEqual([]);
    }

    await page.evaluate(() => document.documentElement.setAttribute('data-theme', 'light'));
    await page.screenshot({ path: resolve(OUT, `${viewport.width}x${viewport.height}-light.png`), fullPage: true });
    const dockBeforeTheme = await page.locator('.mobile-tab-bar').boundingBox();
    await page.evaluate(() => document.documentElement.setAttribute('data-theme', 'dark'));
    await page.screenshot({ path: resolve(OUT, `${viewport.width}x${viewport.height}-dark.png`), fullPage: true });
    expect(await page.locator('.mobile-tab-bar').boundingBox()).toEqual(dockBeforeTheme);
    expect(await page.evaluate(() => (window as typeof window & { __homeClockRejections?: string[] }).__homeClockRejections ?? [])).toEqual([]);
    expectClean(errors.pageErrors, errors.consoleErrors);
  });
}
