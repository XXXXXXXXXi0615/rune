import { expect, test, type BrowserContext, type Page } from '@playwright/test';
import { existsSync, mkdirSync, readdirSync, renameSync } from 'node:fs';
import { resolve } from 'node:path';
import { prepareInteractiveApp, unlockWithDefaults } from './helpers/unlock';

/**
 * Rune Focus — Dynamic Island production integration (real 5173 runtime).
 *
 * The capsule must be the same continuous surface: collapsed pill → inline
 * panel below the top bar. Non-modal; the real focus-session store stays the
 * only timer owner (no second store, no extra ticker).
 */

const screens = resolve('docs/reports/evidence/rune-focus-dynamic-island-production/screens');
const videos = resolve('docs/reports/evidence/rune-focus-dynamic-island-production/video');

async function blockFonts(page: Page) {
  // The product font loader is non-blocking; Playwright still waits for
  // document.fonts.ready before screenshots, so keep captures deterministic.
  await page.route('https://fonts.googleapis.com/**', route => route.abort());
  await page.route('https://fonts.gstatic.com/**', route => route.abort());
}

async function boot(page: Page) {
  await blockFonts(page);
  await unlockWithDefaults(page);
  await page.goto('/journal');
  await prepareInteractiveApp(page);
}

async function startSession(page: Page) {
  await page.evaluate(() => window.dispatchEvent(new CustomEvent('tidebound:open-quick')));
  const panel = page.getByTestId('tidebound-quick-panel');
  await expect(panel).toBeVisible({ timeout: 15000 });
  await panel.getByRole('button', { name: '開始這一輪' }).click();
  await expect(page.getByTestId('route-focus-status')).toBeVisible({ timeout: 15000 });
  await page.keyboard.press('Escape');
  await expect(panel).toHaveCount(0, { timeout: 10000 });
  await page.waitForTimeout(400);
}

const capsule = (page: Page) => page.getByTestId('focus-capsule');
const compactButton = (page: Page) => page.getByTestId('route-focus-status');

function readHistory(page: Page) {
  return page.evaluate(() => {
    const raw = localStorage.getItem('lunartide_data');
    if (!raw) return 0;
    try {
      const parsed = JSON.parse(raw) as { state?: { focusSessionLog?: unknown[] } };
      return parsed?.state?.focusSessionLog?.length ?? 0;
    } catch {
      return 0;
    }
  });
}

function readCapsuleTime(page: Page) {
  return page.evaluate(() => document.querySelector('[data-testid="route-focus-status"] .route-status-timer')?.textContent ?? '');
}

function toSeconds(label: string): number {
  const match = label.match(/(\d{2}):(\d{2})/);
  return match ? Number(match[1]) * 60 + Number(match[2]) : -1;
}

test.describe.configure({ mode: 'serial' });

test('capsule morphs into an inline, non-modal panel without reflowing the page', async ({ page }, info) => {
  await page.setViewportSize({ width: 430, height: 900 });
  await boot(page);
  await startSession(page);
  await expect(capsule(page)).toHaveAttribute('data-expanded', 'false');
  await page.screenshot({ path: `${screens}/01-capsule-430.png` });

  const before = await page.evaluate(() => {
    const rect = (selector: string) => {
      const element = document.querySelector(selector)!;
      const box = element.getBoundingClientRect();
      return { x: +box.x.toFixed(1), y: +box.y.toFixed(1), w: +box.width.toFixed(1), h: +box.height.toFixed(1), bottom: +box.bottom.toFixed(1) };
    };
    return {
      island: rect('[data-testid="focus-capsule"]'),
      bar: rect('.system-top-bar'),
      daily: rect('.stb-utility'),
      workspace: rect('.app-main'),
      mainHeight: document.querySelector('.app-main')!.scrollHeight,
      dock: rect('.mobile-tab-bar'),
    };
  });

  await compactButton(page).click();
  await page.waitForTimeout(900);
  await expect(capsule(page)).toHaveAttribute('data-expanded', 'true');
  await expect(page.getByTestId('focus-capsule-panel')).toBeVisible();
  await page.screenshot({ path: `${screens}/02-expanded-430.png` });

  const after = await page.evaluate(() => {
    const rect = (selector: string) => {
      const element = document.querySelector(selector)!;
      const box = element.getBoundingClientRect();
      return { x: +box.x.toFixed(1), y: +box.y.toFixed(1), w: +box.width.toFixed(1), h: +box.height.toFixed(1), bottom: +box.bottom.toFixed(1) };
    };
    const panel = rect('[data-testid="focus-capsule-panel"]');
    const daily = rect('.stb-utility');
    const dock = document.querySelector('.mobile-tab-bar')?.getBoundingClientRect();
    const overlaps = Math.max(0, Math.min(panel.x + panel.w, daily.x + daily.w) - Math.max(panel.x, daily.x))
      * Math.max(0, Math.min(panel.bottom, daily.y + daily.h) - Math.max(panel.y, daily.y));
    return {
      surfaces: document.querySelectorAll('[data-testid="focus-capsule"]').length,
      island: rect('[data-testid="focus-capsule"]'),
      panel,
      daily,
      overlaps: Math.round(overlaps),
      ariaModal: document.querySelector('[data-testid="focus-capsule"]')?.getAttribute('aria-modal'),
      role: document.querySelector('[data-testid="focus-capsule"]')?.getAttribute('role'),
      dockTop: dock ? +dock.top.toFixed(1) : null,
      workspace: rect('.app-main'),
      mainHeight: document.querySelector('.app-main')!.scrollHeight,
      overflow: document.documentElement.scrollWidth - innerWidth,
    };
  });

  expect(after.surfaces).toBe(1);
  expect(after.island.w).toBeGreaterThanOrEqual(280);
  expect(after.island.w).toBeLessThanOrEqual(340);
  expect(after.island.y).toBeGreaterThanOrEqual(before.bar.bottom);
  expect(after.overlaps).toBe(0);
  expect(after.ariaModal).toBeNull();
  expect(after.role).toBeNull();
  expect(after.workspace).toEqual(before.workspace);
  expect(after.mainHeight).toBe(before.mainHeight);
  expect(after.overflow).toBe(0);
  if (after.dockTop !== null) expect(after.island.bottom).toBeLessThan(after.dockTop);

  await page.keyboard.press('Escape');
  await page.waitForTimeout(700);
  await expect(capsule(page)).toHaveAttribute('data-expanded', 'false');
  const collapsed = await page.evaluate(() => {
    const box = document.querySelector('[data-testid="focus-capsule"]')!.getBoundingClientRect();
    return { w: +box.width.toFixed(1), h: +box.height.toFixed(1), focus: document.activeElement?.getAttribute('data-testid') ?? null };
  });
  expect(collapsed.focus).toBe('route-focus-status');
  expect(collapsed.h).toBeCloseTo(44, 0);
  await page.keyboard.press('Tab');
  const tabInside = await page.evaluate(() => Boolean(document.activeElement?.closest('[data-testid="focus-capsule"]')));
  expect(tabInside).toBe(false);
  await info.attach('morph-geometry', { body: Buffer.from(JSON.stringify({ before, after, collapsed }, null, 2)), contentType: 'application/json' });
});

test('rapid toggling keeps one surface and never resets the session', async ({ page }) => {
  await page.setViewportSize({ width: 430, height: 900 });
  await boot(page);
  await startSession(page);
  const initial = await readCapsuleTime(page);
  for (let index = 0; index < 10; index += 1) {
    if (index % 2 === 0) await compactButton(page).click();
    else await page.getByTestId('focus-capsule-close').click();
    await page.waitForTimeout(40);
  }
  await page.waitForTimeout(900);
  const state = await page.evaluate(() => ({
    surfaces: document.querySelectorAll('[data-testid="focus-capsule"]').length,
    expanded: document.querySelector('[data-testid="focus-capsule"]')?.getAttribute('data-expanded'),
  }));
  const final = await readCapsuleTime(page);
  expect(state.surfaces).toBe(1);
  expect(state.expanded).toBe('false');
  expect(final).toMatch(/\d{2}:\d{2}/);
  expect(initial).toMatch(/\d{2}:\d{2}/);
  expect(toSeconds(final)).toBeGreaterThan(0);
  expect(toSeconds(final)).toBeLessThanOrEqual(toSeconds(initial));
});

test('pause freezes the real session; resume keeps the same capsule', async ({ page }) => {
  await page.setViewportSize({ width: 430, height: 900 });
  await boot(page);
  await startSession(page);
  await compactButton(page).click();
  await page.waitForTimeout(600);
  await page.getByTestId('focus-capsule-toggle').click();
  await page.waitForTimeout(300);
  await page.keyboard.press('Escape');
  await page.waitForTimeout(600);
  const pausedLabel = await readCapsuleTime(page);
  expect(pausedLabel.startsWith('Ⅱ')).toBe(true);
  const pausedSeconds = toSeconds(pausedLabel);
  await page.waitForTimeout(2200);
  const stillPaused = await readCapsuleTime(page);
  expect(stillPaused).toBe(pausedLabel);

  await compactButton(page).click();
  await page.waitForTimeout(500);
  await page.getByTestId('focus-capsule-toggle').click();
  await page.waitForTimeout(2300);
  await page.keyboard.press('Escape');
  await page.waitForTimeout(500);
  const runningLabel = await readCapsuleTime(page);
  expect(toSeconds(runningLabel)).toBeLessThan(pausedSeconds);
});

test('ending writes exactly one history record and keeps the settlement semantics', async ({ page }, info) => {
  test.setTimeout(120000);
  await page.setViewportSize({ width: 430, height: 900 });
  await boot(page);
  const before = await readHistory(page);
  await startSession(page);
  await page.waitForTimeout(32_000);
  await compactButton(page).click();
  await page.waitForTimeout(600);
  await page.getByTestId('focus-capsule-end').click();
  await page.waitForTimeout(1500);
  const after = await readHistory(page);
  expect(after).toBe(before + 1);
  await expect(capsule(page)).toHaveCount(0, { timeout: 10000 });
  await page.screenshot({ path: `${screens}/03-ended-430.png` });
  await info.attach('history', { body: Buffer.from(JSON.stringify({ before, after }, null, 2)), contentType: 'application/json' });
});

test('SPA route change and reload keep the same session', async ({ page }) => {
  await page.setViewportSize({ width: 430, height: 900 });
  await boot(page);
  await startSession(page);
  await page.waitForTimeout(1200);
  const beforeNav = await readCapsuleTime(page);
  await page.getByTestId('route-status-island').click();
  await expect(page.getByTestId('rune-launcher-popover')).toBeVisible();
  await page.getByRole('button', { name: '打開Calendar' }).click();
  await expect(page).toHaveURL(/\/calendar/);
  await expect(capsule(page)).toHaveCount(1);
  await page.waitForTimeout(2200);
  const afterNav = await readCapsuleTime(page);
  expect(toSeconds(afterNav)).toBeLessThan(toSeconds(beforeNav));

  await page.reload();
  await prepareInteractiveApp(page);
  await expect(capsule(page)).toHaveCount(1, { timeout: 15000 });
  await page.waitForTimeout(1200);
  const afterReload = await readCapsuleTime(page);
  expect(toSeconds(afterReload)).toBeLessThanOrEqual(toSeconds(afterNav));
  expect(toSeconds(afterReload)).toBeGreaterThanOrEqual(toSeconds(afterNav) - 6);
  await expect(page.getByTestId('focus-capsule')).toHaveAttribute('data-expanded', 'false');
});

test('viewport matrix keeps the island inside the frame and clear of the header controls', async ({ browser }) => {
  for (const [width, height] of [[320, 700], [390, 844], [430, 932], [1440, 900]] as const) {
    const context = await browser.newContext({ viewport: { width, height } });
    const page = await context.newPage();
    try {
      await boot(page);
      await startSession(page);
      await compactButton(page).click();
      await page.waitForTimeout(800);
      const geometry = await page.evaluate(() => {
        const rect = (selector: string) => {
          const element = document.querySelector(selector);
          if (!element) return null;
          const box = element.getBoundingClientRect();
          return { x: +box.x.toFixed(1), y: +box.y.toFixed(1), w: +box.width.toFixed(1), h: +box.height.toFixed(1), right: +box.right.toFixed(1), bottom: +box.bottom.toFixed(1) };
        };
        const panel = rect('[data-testid="focus-capsule-panel"]')!;
        const daily = rect('.stb-utility')!;
        const bar = rect('.system-top-bar')!;
        const dock = rect('.mobile-tab-bar');
        const hits = [...document.querySelectorAll('[data-testid="focus-capsule-panel"] .focus-capsule-actions button, [data-testid="focus-capsule-panel"] .focus-capsule-close')]
          .filter(element => element.getClientRects().length)
          .map(element => element.getBoundingClientRect().toJSON() as DOMRect);
        const overlap = Math.max(0, Math.min(panel.right, daily.right) - Math.max(panel.x, daily.x))
          * Math.max(0, Math.min(panel.bottom, daily.bottom) - Math.max(panel.y, daily.y));
        return {
          overflow: document.documentElement.scrollWidth - innerWidth,
          barWidth: bar.w,
          island: rect('[data-testid="focus-capsule"]')!,
          panel,
          dailyOverlap: Math.round(overlap),
          insideFrame: panel.x >= bar.x - 0.5 && panel.right <= bar.x + bar.w + 0.5,
          dockClear: dock ? panel.bottom < dock.y : true,
          hits: hits.map(box => +box.height.toFixed(1)),
        };
      });
      expect(geometry.overflow, `${width} overflow`).toBe(0);
      expect(geometry.island.w).toBeLessThanOrEqual(Math.min(340, geometry.barWidth - 16) + 1);
      expect(geometry.insideFrame, `${width} frame`).toBe(true);
      expect(geometry.dailyOverlap, `${width} daily overlap`).toBe(0);
      expect(geometry.dockClear, `${width} dock`).toBe(true);
      for (const hit of geometry.hits) expect(hit).toBeGreaterThanOrEqual(31.9);
      if (width === 320 || width === 390 || width === 1440) await page.screenshot({ path: `${screens}/04-matrix-${width}.png` });
    } finally {
      await context.close();
    }
  }
});

test('reduced motion and the forced-colours pearl fallback', async ({ browser }) => {
  const context = await browser.newContext({ viewport: { width: 430, height: 900 }, reducedMotion: 'reduce' });
  const page = await context.newPage();
  try {
    await boot(page);
    await startSession(page);
    const compact = await capsule(page).boundingBox();
    await compactButton(page).click();
    await page.waitForTimeout(80);
    const expanded = await capsule(page).boundingBox();
    expect(compact!.width).toBeLessThan(140);
    expect(expanded!.width).toBeGreaterThanOrEqual(280);
    expect(expanded!.height).toBeGreaterThan(compact!.height + 40);
    await page.screenshot({ path: `${screens}/05-reduced-motion-430.png` });

    await page.emulateMedia({ forcedColors: 'active' });
    await page.waitForTimeout(300);
    const bg = await page.evaluate(() => getComputedStyle(document.querySelector('[data-testid="focus-capsule"]')!).backgroundColor);
    expect(bg).not.toBe('rgba(0, 0, 0, 0)');
    await page.screenshot({ path: `${screens}/06-forced-colors-430.png` });
  } finally {
    await context.close();
  }
});

test('dialogs keep their layers and outside interaction collapses the island', async ({ page }) => {
  await page.setViewportSize({ width: 430, height: 900 });
  await boot(page);
  await startSession(page);
  await compactButton(page).click();
  await page.waitForTimeout(600);
  await expect(capsule(page)).toHaveAttribute('data-expanded', 'true');

  // The launcher is outside the island: clicking it collapses the island and
  // the launcher dialog paints above the shell.
  await page.getByTestId('route-status-island').click();
  await expect(page.getByTestId('rune-launcher-popover')).toBeVisible();
  await expect(capsule(page)).toHaveAttribute('data-expanded', 'false');
  const hit = await page.evaluate(() => {
    const popover = document.querySelector('[data-testid="rune-launcher-popover"]') as HTMLElement;
    const box = popover.getBoundingClientRect();
    const target = document.elementFromPoint(box.x + box.width / 2, box.y + 12);
    return { inside: Boolean(target && popover.contains(target)), dialogs: document.querySelectorAll('[role="dialog"][aria-modal="true"]').length };
  });
  expect(hit.inside).toBe(true);
  expect(hit.dialogs).toBe(0);

  // The capsule is still there and still counts while the launcher is open.
  await page.keyboard.press('Escape');
  await page.waitForTimeout(400);
  await expect(capsule(page)).toHaveCount(1);
});

test('light, dark and the pearl (forced-colours) fallback stay readable', async ({ page }, info) => {
  await page.setViewportSize({ width: 430, height: 900 });
  await boot(page);
  await startSession(page);
  await compactButton(page).click();
  await page.waitForTimeout(700);
  const backgrounds: Array<{ theme: string; background: string }> = [];
  for (const theme of ['light', 'dark'] as const) {
    await page.evaluate(value => {
      document.documentElement.setAttribute('data-theme', value);
      document.documentElement.setAttribute('data-appearance-preset', 'lunar-tide');
    }, theme);
    await page.waitForTimeout(250);
    backgrounds.push({
      theme,
      background: await page.evaluate(() => getComputedStyle(document.querySelector('[data-testid="focus-capsule"]')!).backgroundColor),
    });
    await page.screenshot({ path: `${screens}/07-theme-${theme}-430.png` });
  }
  expect(new Set(backgrounds.map(entry => entry.background)).size).toBe(2);
  await page.emulateMedia({ forcedColors: 'active' });
  await page.waitForTimeout(300);
  const fallback = await page.evaluate(() => getComputedStyle(document.querySelector('[data-testid="focus-capsule"]')!).backgroundColor);
  expect(fallback).not.toBe('rgba(0, 0, 0, 0)');
  await page.screenshot({ path: `${screens}/08-pearl-fallback-430.png` });
  await info.attach('theme-backgrounds', { body: Buffer.from(JSON.stringify({ backgrounds, fallback }, null, 2)), contentType: 'application/json' });
});

test('production morph recording', async ({ browser }) => {
  if (!existsSync(videos)) mkdirSync(videos, { recursive: true });
  const before = new Set(readdirSync(videos));
  const context: BrowserContext = await browser.newContext({
    viewport: { width: 430, height: 900 },
    recordVideo: { dir: videos, size: { width: 430, height: 900 } },
  });
  const page = await context.newPage();
  try {
    await blockFonts(page);
    await unlockWithDefaults(page);
    await page.goto('/journal');
    await prepareInteractiveApp(page);
    await page.waitForTimeout(600);
    await page.evaluate(() => window.dispatchEvent(new CustomEvent('tidebound:open-quick')));
    const panel = page.getByTestId('tidebound-quick-panel');
    await expect(panel).toBeVisible({ timeout: 15000 });
    await panel.getByRole('button', { name: '開始這一輪' }).click();
    await page.keyboard.press('Escape');
    await expect(panel).toHaveCount(0);
    await page.waitForTimeout(1200);
    await compactButton(page).click();
    await page.waitForTimeout(1500);
    await page.getByTestId('focus-capsule-toggle').click();
    await page.waitForTimeout(1000);
    await page.getByTestId('focus-capsule-toggle').click();
    await page.waitForTimeout(1000);
    await page.keyboard.press('Escape');
    await page.waitForTimeout(1200);
    await compactButton(page).click();
    await page.waitForTimeout(900);
    await page.getByTestId('focus-capsule-end').click();
    await page.waitForTimeout(1500);
  } finally {
    await context.close();
  }
  const created = readdirSync(videos).filter(name => name.endsWith('.webm') && !before.has(name));
  expect(created.length).toBe(1);
  renameSync(resolve(videos, created[0]), resolve(videos, 'morph-demo.webm'));
});
