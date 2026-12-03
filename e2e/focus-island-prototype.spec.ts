import { expect, test, type BrowserContext, type Page } from '@playwright/test';
import { existsSync, mkdirSync, readdirSync, renameSync } from 'node:fs';
import { resolve } from 'node:path';

/**
 * Rune Focus — Dynamic Island prototype acceptance.
 * Dev-only entry: /focus-island-prototype.html (not part of the production build).
 */

const screens = resolve('docs/reports/evidence/rune-focus-dynamic-island/screens');
const videos = resolve('docs/reports/evidence/rune-focus-dynamic-island/video');

async function open(page: Page, options: { chrome?: boolean } = {}) {
  await page.goto(`/focus-island-prototype.html${options.chrome ? '' : '?chrome=0'}`);
  await expect(page.getByTestId('proto-frame')).toBeVisible();
  await expect.poll(() => page.evaluate(() => Boolean(window.__focusIsland))).toBe(true);
}

function api(page: Page) {
  return {
    start: (minutes = 25, task = '寫程式') => page.evaluate(([m, t]) => window.__focusIsland!.start(m, t), [minutes, task] as const),
    pause: () => page.evaluate(() => window.__focusIsland!.pause()),
    resume: () => page.evaluate(() => window.__focusIsland!.resume()),
    end: () => page.evaluate(() => window.__focusIsland!.end()),
    complete: () => page.evaluate(() => window.__focusIsland!.completeNow()),
    error: () => page.evaluate(() => window.__focusIsland!.simulateError()),
    setTheme: (theme: 'light' | 'dark' | 'pearl') => page.evaluate(t => window.__focusIsland!.setTheme(t), theme),
    setReduced: (value: boolean) => page.evaluate(v => window.__focusIsland!.setReduced(v), value),
    setAnchor: (value: 'below' | 'cover') => page.evaluate(v => window.__focusIsland!.setAnchor(v), value),
    snapshot: () => page.evaluate(() => window.__focusIsland!.snapshot()),
  };
}

function island(page: Page) {
  return page.getByTestId('focus-island');
}

test.describe.configure({ mode: 'serial' });

test('compact ↔ expanded morph: one surface, page does not reflow', async ({ page }, info) => {
  await page.setViewportSize({ width: 430, height: 900 });
  await open(page);
  const control = api(page);
  await control.start(25);
  await expect(island(page)).toHaveAttribute('data-expanded', 'false');
  await page.waitForTimeout(400);
  await page.screenshot({ path: `${screens}/01-compact-430.png` });

  const before = await page.evaluate(() => {
    const rect = (selector: string) => {
      const element = document.querySelector(selector)!.getBoundingClientRect();
      return { x: +element.x.toFixed(1), y: +element.y.toFixed(1), w: +element.width.toFixed(1), h: +element.height.toFixed(1), bottom: +element.bottom.toFixed(1) };
    };
    return { island: rect('[data-testid="focus-island"]'), hero: rect('.proto-hero'), daily: rect('.proto-daily'), header: rect('.proto-top') };
  });

  await page.getByTestId('focus-island-compact').click();
  await page.waitForTimeout(900);
  await expect(island(page)).toHaveAttribute('data-expanded', 'true');
  await expect(page.getByTestId('focus-island-panel')).toBeVisible();
  await page.screenshot({ path: `${screens}/02-expanded-430.png` });

  const after = await page.evaluate(() => {
    const rect = (selector: string) => {
      const element = document.querySelector(selector)!.getBoundingClientRect();
      return { x: +element.x.toFixed(1), y: +element.y.toFixed(1), w: +element.width.toFixed(1), h: +element.height.toFixed(1), bottom: +element.bottom.toFixed(1) };
    };
    return {
      surfaces: document.querySelectorAll('[data-testid="focus-island"]').length,
      island: rect('[data-testid="focus-island"]'),
      hero: rect('.proto-hero'),
      daily: rect('.proto-daily'),
      header: rect('.proto-top'),
      panel: rect('[data-testid="focus-island-panel"]'),
    };
  });

  expect(after.surfaces).toBe(1);
  expect(after.island.w).toBeGreaterThanOrEqual(280);
  expect(after.island.w).toBeLessThanOrEqual(340);
  expect(after.island.h).toBeGreaterThan(before.island.h + 40);
  // Page content must not move because of the expansion.
  expect(after.hero).toEqual(before.hero);
  // Header controls must not be covered when anchored below.
  expect(after.panel.y).toBeGreaterThanOrEqual(after.header.bottom);
  const overlapsDaily = Math.max(0, Math.min(after.panel.x + after.panel.w, after.daily.x + after.daily.w) - Math.max(after.panel.x, after.daily.x))
    * Math.max(0, Math.min(after.panel.bottom, after.daily.bottom) - Math.max(after.panel.y, after.daily.y));
  expect(overlapsDaily).toBe(0);
  // The slot yields its space to the daily status instead of leaving a hole.
  expect(after.daily.w).toBeGreaterThan(before.daily.w + 40);

  await page.keyboard.press('Escape');
  await page.waitForTimeout(700);
  await expect(island(page)).toHaveAttribute('data-expanded', 'false');
  const collapsed = await page.evaluate(() => {
    const element = document.querySelector('[data-testid="focus-island"]')!.getBoundingClientRect();
    return { w: +element.width.toFixed(1), h: +element.height.toFixed(1), focus: document.activeElement?.getAttribute('data-testid') ?? null };
  });
  expect(collapsed.w).toBeCloseTo(104, 0);
  expect(collapsed.h).toBeCloseTo(44, 0);
  expect(collapsed.focus).toBe('focus-island-compact');
  await info.attach('morph-geometry', { body: Buffer.from(JSON.stringify({ before, after, collapsed }, null, 2)), contentType: 'application/json' });
});

test('rapid toggling settles without ghosts or a reset session', async ({ page }) => {
  await page.setViewportSize({ width: 430, height: 900 });
  await open(page);
  const control = api(page);
  await control.start(25);
  await page.waitForTimeout(1200);
  const initial = await control.snapshot();

  for (let index = 0; index < 8; index += 1) {
    if (index % 2 === 0) await page.getByTestId('focus-island-compact').click();
    else await page.getByRole('button', { name: '收合專注鐘', exact: true }).click();
    await page.waitForTimeout(45);
  }
  await page.waitForTimeout(900);
  const settled = await page.evaluate(() => {
    const panel = document.querySelector('[data-testid="focus-island-panel"]');
    return {
      surfaces: document.querySelectorAll('[data-testid="focus-island"]').length,
      expanded: document.querySelector('[data-testid="focus-island"]')!.getAttribute('data-expanded'),
      panelVisible: panel ? getComputedStyle(panel).visibility === 'visible' : false,
    };
  });
  const state = await control.snapshot();
  expect(settled.surfaces).toBe(1);
  expect(settled.expanded).toBe('false');
  expect(settled.panelVisible).toBe(false);
  expect(state.sessionId).toBe(initial.sessionId);
  expect(state.status).toBe('running');
  expect(state.pauseCount).toBe(initial.pauseCount);
  // Still counting down from the same session (no reset), allowing real elapsed test time.
  expect(state.remainingSeconds).toBeLessThan(initial.remainingSeconds);
  expect(state.remainingSeconds).toBeGreaterThan(initial.remainingSeconds - 20);
});

test('pause freezes the wall clock and resume continues', async ({ page }) => {
  await page.setViewportSize({ width: 430, height: 900 });
  await open(page);
  const control = api(page);
  await control.start(25);
  await page.waitForTimeout(1100);
  await page.getByTestId('focus-island-compact').click();
  await page.waitForTimeout(500);
  await page.getByTestId('island-toggle').click();
  await page.waitForTimeout(300);
  const paused = await control.snapshot();
  expect(paused.status).toBe('paused');
  await page.waitForTimeout(2200);
  const stillPaused = await control.snapshot();
  expect(stillPaused.remainingSeconds).toBe(paused.remainingSeconds);

  // Collapsed paused capsule keeps the paused marker.
  await page.keyboard.press('Escape');
  await page.waitForTimeout(700);
  await expect(page.getByTestId('focus-island-compact')).toContainText('Ⅱ');

  // Resume from the panel and confirm the wall clock continues.
  await page.getByTestId('focus-island-compact').click();
  await page.waitForTimeout(500);
  await page.getByTestId('island-toggle').click();
  await page.waitForTimeout(2300);
  const resumed = await control.snapshot();
  expect(resumed.status).toBe('running');
  expect(resumed.remainingSeconds).toBeLessThan(paused.remainingSeconds);
  expect(resumed.pauseCount).toBe(1);
});

test('end keeps the existing confirmation step and does not create a second session', async ({ page }) => {
  await page.setViewportSize({ width: 430, height: 900 });
  await open(page);
  const control = api(page);
  await control.start(25);
  await page.waitForTimeout(400);
  await page.getByTestId('focus-island-compact').click();
  await page.waitForTimeout(600);
  await page.getByTestId('island-end').click();
  await expect(page.getByTestId('island-end-confirm')).toBeVisible();
  await page.getByTestId('island-end-confirm').click();
  await page.waitForTimeout(500);
  await expect(island(page)).toHaveCount(0);
  const idle = await control.snapshot();
  expect(idle.status).toBe('idle');
  expect(idle.sessionId).toBeNull();

  await control.start(25);
  await page.waitForTimeout(300);
  const next = await control.snapshot();
  expect(next.sessionId).not.toBeNull();
  expect(next.sessionId).not.toBe(idle.sessionId);
});

test('switching the page does not reset the timer', async ({ page }) => {
  await page.setViewportSize({ width: 430, height: 900 });
  await open(page);
  const control = api(page);
  await control.start(25);
  await page.waitForTimeout(1100);
  const before = await control.snapshot();
  await page.getByRole('button', { name: '統計', exact: true }).click();
  await expect(page.getByText('專注統計（示意）')).toBeVisible();
  await page.waitForTimeout(2200);
  const after = await control.snapshot();
  expect(after.sessionId).toBe(before.sessionId);
  expect(after.status).toBe('running');
  expect(after.remainingSeconds).toBeLessThan(before.remainingSeconds);
  await expect(island(page)).toHaveCount(1);
});

test('reload restores the running session from endAt', async ({ page }) => {
  await page.setViewportSize({ width: 430, height: 900 });
  await open(page);
  const control = api(page);
  await control.start(25);
  await page.waitForTimeout(2200);
  const before = await control.snapshot();
  await page.reload();
  await expect(page.getByTestId('proto-frame')).toBeVisible();
  await expect.poll(() => page.evaluate(() => Boolean(window.__focusIsland))).toBe(true);
  await page.waitForTimeout(600);
  const after = await control.snapshot();
  expect(after.sessionId).toBe(before.sessionId);
  expect(after.status).toBe('running');
  expect(after.remainingSeconds).toBeLessThanOrEqual(before.remainingSeconds);
  expect(after.remainingSeconds).toBeGreaterThanOrEqual(before.remainingSeconds - 4);
  await expect(island(page)).toHaveAttribute('data-expanded', 'false');
  await page.screenshot({ path: `${screens}/06-reload-restored-430.png` });
});

test('reduced motion switches layout instantly', async ({ page }) => {
  await page.setViewportSize({ width: 430, height: 900 });
  await open(page);
  const control = api(page);
  await control.setReduced(true);
  await control.start(25);
  await page.waitForTimeout(300);
  const compact = await page.getByTestId('focus-island').boundingBox();
  await page.getByTestId('focus-island-compact').click();
  await page.waitForTimeout(80);
  const expanded = await page.getByTestId('focus-island').boundingBox();
  expect(compact!.width).toBeCloseTo(104, 0);
  expect(expanded!.width).toBeGreaterThanOrEqual(280);
  expect(expanded!.height).toBeGreaterThan(compact!.height + 40);
  await page.screenshot({ path: `${screens}/07-reduced-motion-430.png` });
});

test('completed and error states are explicit', async ({ page }) => {
  await page.setViewportSize({ width: 430, height: 900 });
  await open(page);
  const control = api(page);
  await control.start(25);
  await page.waitForTimeout(300);
  await control.complete();
  await page.waitForTimeout(400);
  await expect(page.getByTestId('focus-island-compact')).toContainText('完成');
  await page.getByTestId('focus-island-compact').click();
  await page.waitForTimeout(600);
  await expect(page.getByTestId('focus-island-panel')).toContainText('本輪完成');
  await page.screenshot({ path: `${screens}/08-completed-430.png` });
  await page.getByRole('button', { name: '關閉', exact: true }).click();
  await page.waitForTimeout(400);
  await expect(island(page)).toHaveCount(0);

  await control.start(25);
  await page.waitForTimeout(300);
  await control.error();
  await page.waitForTimeout(300);
  await expect(page.getByTestId('focus-island-compact').locator('.island-error-dot')).toBeVisible();
  await page.getByTestId('focus-island-compact').click();
  await page.waitForTimeout(600);
  await expect(page.getByTestId('island-error')).toBeVisible();
  await expect(page.getByTestId('island-error')).toContainText('本輪仍在計時');
  await page.screenshot({ path: `${screens}/09-error-430.png` });
  await page.getByRole('button', { name: '知道了', exact: true }).click();
  await expect(page.getByTestId('island-error')).toHaveCount(0);
  const running = await control.snapshot();
  expect(running.status).toBe('running');
});

test('viewport matrix keeps controls reachable and the frame overflow-free', async ({ page }) => {
  for (const [width, height] of [[320, 700], [390, 844], [430, 932], [1440, 900]] as const) {
    await page.setViewportSize({ width, height });
    await open(page, { chrome: width === 1440 });
    const control = api(page);
    await control.start(25);
    await page.waitForTimeout(400);
    await page.getByTestId('focus-island-compact').click();
    await page.waitForTimeout(800);
    const frame = page.getByTestId('proto-frame');
    const geometry = await page.evaluate(() => {
      const frameEl = document.querySelector('[data-testid="proto-frame"]')!.getBoundingClientRect();
      const islandEl = document.querySelector('[data-testid="focus-island"]')!.getBoundingClientRect();
      const daily = document.querySelector('.proto-daily')!.getBoundingClientRect();
      const panel = document.querySelector('[data-testid="focus-island-panel"]')!.getBoundingClientRect();
      const hits = [...document.querySelectorAll('[data-testid="focus-island-panel"] .island-actions button')].filter(element => element.getClientRects().length)
        .map(element => element.getBoundingClientRect().toJSON() as DOMRect);
      const overlap = Math.max(0, Math.min(panel.right, daily.right) - Math.max(panel.left, daily.left))
        * Math.max(0, Math.min(panel.bottom, daily.bottom) - Math.max(panel.top, daily.top));
      return {
        overflow: document.documentElement.scrollWidth - innerWidth,
        frameWidth: +frameEl.width.toFixed(1),
        island: { x: +islandEl.x.toFixed(1), w: +islandEl.width.toFixed(1), h: +islandEl.height.toFixed(1), right: +islandEl.right.toFixed(1) },
        dailyOverlap: Math.round(overlap),
        hits: hits.map(box => ({ w: +box.width.toFixed(1), h: +box.height.toFixed(1) })),
      };
    });
    expect(geometry.overflow, `${width}px overflow`).toBe(0);
    expect(geometry.island.w).toBeGreaterThanOrEqual(Math.min(280, geometry.frameWidth - 16) - 1);
    expect(geometry.island.w).toBeLessThanOrEqual(Math.min(340, geometry.frameWidth - 16) + 1);
    expect(geometry.island.x).toBeGreaterThanOrEqual(-0.5);
    expect(geometry.island.right).toBeLessThanOrEqual(width + 0.5);
    expect(geometry.dailyOverlap, `${width}px daily overlap`).toBe(0);
    for (const box of geometry.hits) expect(box.h).toBeGreaterThanOrEqual(31.9);
    if (width === 320 || width === 390 || width === 1440) await page.screenshot({ path: `${screens}/10-matrix-${width}.png` });
    await expect(frame).toBeVisible();
    await page.keyboard.press('Escape');
  }
});

test('cover anchor is available for iOS-like placement', async ({ page }) => {
  await page.setViewportSize({ width: 430, height: 900 });
  await open(page);
  const control = api(page);
  await control.start(25);
  await page.waitForTimeout(300);
  await control.setAnchor('cover');
  await page.getByTestId('focus-island-compact').click();
  await page.waitForTimeout(800);
  const geometry = await page.evaluate(() => {
    const header = document.querySelector('.proto-top')!.getBoundingClientRect();
    const panel = document.querySelector('[data-testid="focus-island-panel"]')!.getBoundingClientRect();
    return { panelTop: +panel.top.toFixed(1), headerBottom: +header.bottom.toFixed(1) };
  });
  expect(geometry.panelTop).toBeLessThan(geometry.headerBottom);
  await page.screenshot({ path: `${screens}/12-cover-430.png` });
});

test('theme variants keep the island readable', async ({ page }, info) => {
  await page.setViewportSize({ width: 430, height: 900 });
  await open(page);
  const control = api(page);
  await control.start(25);
  await page.waitForTimeout(400);
  await page.getByTestId('focus-island-compact').click();
  await page.waitForTimeout(700);
  const colors: Array<{ theme: string; background: string; color: string }> = [];
  for (const theme of ['light', 'dark', 'pearl'] as const) {
    await control.setTheme(theme);
    await page.waitForTimeout(250);
    const read = await page.evaluate(() => {
      const element = document.querySelector('[data-testid="focus-island"]') as HTMLElement;
      const style = getComputedStyle(element);
      return { theme: document.documentElement.getAttribute('data-theme') ?? document.querySelector('.proto-stage')!.getAttribute('data-theme') ?? '', background: style.backgroundColor, color: style.color };
    });
    colors.push(read);
    await page.screenshot({ path: `${screens}/11-theme-${theme}.png` });
  }
  expect(new Set(colors.map(entry => entry.background)).size).toBe(3);
  await info.attach('theme-colors', { body: Buffer.from(JSON.stringify(colors, null, 2)), contentType: 'application/json' });
});

test('morph recording', async ({ browser }) => {
  if (!existsSync(videos)) mkdirSync(videos, { recursive: true });
  const before = new Set(readdirSync(videos));
  const context: BrowserContext = await browser.newContext({
    viewport: { width: 430, height: 900 },
    recordVideo: { dir: videos, size: { width: 430, height: 900 } },
  });
  const page = await context.newPage();
  try {
    await page.goto('/focus-island-prototype.html');
    await expect(page.getByTestId('proto-frame')).toBeVisible();
    await expect.poll(() => page.evaluate(() => Boolean(window.__focusIsland))).toBe(true);
    await page.waitForTimeout(600);
    await page.evaluate(() => window.__focusIsland!.start(25, '寫程式'));
    await page.waitForTimeout(1400);
    await page.getByTestId('focus-island-compact').click();
    await page.waitForTimeout(1500);
    await page.getByTestId('island-toggle').click();
    await page.waitForTimeout(1200);
    await page.getByTestId('island-toggle').click();
    await page.waitForTimeout(1200);
    await page.keyboard.press('Escape');
    await page.waitForTimeout(1200);
    await page.getByTestId('focus-island-compact').click();
    await page.waitForTimeout(900);
    await page.getByTestId('island-end').click();
    await page.waitForTimeout(600);
    await page.getByTestId('island-end-confirm').click();
    await page.waitForTimeout(1200);
  } finally {
    await context.close();
  }
  const created = readdirSync(videos).filter(name => name.endsWith('.webm') && !before.has(name));
  expect(created.length).toBe(1);
  renameSync(resolve(videos, created[0]), resolve(videos, 'morph-demo.webm'));
});
