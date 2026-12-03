import { test, expect, type Page } from '@playwright/test';
import { mkdirSync, writeFileSync } from 'node:fs';
import { unlockWithDefaults, prepareInteractiveApp } from './helpers/unlock';

const out = 'docs/reports/moonlex-phase1.2';

/**
 * Phase 1.2 outer-scroll drift closure.
 *
 * `overflow: hidden` still allows programmatic scrolling, so scrollIntoView()
 * could push the whole document (and the flow-positioned SystemTopBar) up by a
 * few px. MoonLex keeps `.app-main` as the only scroll owner and puts
 * `overflow: clip` on body — route-scoped via :has() — which makes the outer
 * document strictly unscrollable. This spec codifies that contract numerically.
 */
async function outerState(page: Page) {
  return page.evaluate(() => {
    const header = document.querySelector('.system-top-bar')!.getBoundingClientRect();
    return {
      docScrollTop: document.documentElement.scrollTop,
      bodyScrollTop: document.body.scrollTop,
      headerTop: header.top,
      headerBottom: header.bottom,
      bodyOverflowY: getComputedStyle(document.body).overflowY,
      mainScrollTop: document.querySelector<HTMLElement>('.app-main')!.scrollTop,
    };
  });
}

for (const [width, height] of [[360, 800], [390, 844], [430, 932], [1440, 900]]) {
  test(`${width}x${height}: outer document stays at 0 while app-main scrolls`, async ({ page }, info) => {
    const consoleErrors: string[] = [], pageErrors: string[] = [];
    page.on('console', e => { if (e.type() === 'error') consoleErrors.push(e.text()); });
    page.on('pageerror', e => pageErrors.push(e.message));
    await page.setViewportSize({ width, height });
    await unlockWithDefaults(page);
    await page.goto('/moonlex');
    await prepareInteractiveApp(page);
    await expect(page.locator('html')).toHaveAttribute('data-shell-ready', 'true');
    await page.locator('.moonlex-overview-hitbox').filter({ hasText: 'serendipity' }).click();
    await expect(page.locator('.moonlex-active-card')).toBeVisible();

    // Route-scoped clip contract: body is a strict non-scroll container on /moonlex.
    const baseline = await outerState(page);
    expect(baseline.bodyOverflowY).toBe('clip');
    expect(baseline.docScrollTop).toBe(0);
    expect(baseline.bodyScrollTop).toBe(0);
    expect(baseline.headerTop).toBe(0);

    const samples: Array<Record<string, number | string>> = [];
    const snap = async (label: string) => {
      const state = await outerState(page);
      samples.push({ label, ...state, headerDrift: state.headerTop - baseline.headerTop });
      expect(state.docScrollTop).toBe(0);
      expect(state.bodyScrollTop).toBe(0);
      expect(state.headerTop).toBeCloseTo(baseline.headerTop, 1);
    };

    // 1. Scroll the owned scrollport through its full range.
    await page.locator('.app-main').evaluate(e => { e.scrollTop = e.scrollHeight; });
    await page.waitForTimeout(200);
    await snap('app-main-scrolled-bottom');
    const midState = await outerState(page);
    expect(midState.mainScrollTop).toBeGreaterThan(0);

    // 2. scrollIntoView must not push the outer document (the historical 8px drift).
    await page.locator('.moonlex-active-card').evaluate(e => e.scrollIntoView({ block: 'start' }));
    await page.waitForTimeout(200);
    await snap('scroll-into-view-card');

    // 3. Focus-driven scrolling (focus + Tab) must not move the outer document.
    await page.locator('.moonlex-search input').focus();
    await page.keyboard.press('Tab');
    await snap('focus-driven-scroll');

    // 4. Direct programmatic attempts on the outer document must clamp back to 0.
    await page.evaluate(() => {
      document.documentElement.scrollTop = 40;
      document.body.scrollTop = 40;
      document.documentElement.scrollTo(0, 40);
    });
    await page.waitForTimeout(100);
    await snap('forced-outer-scroll-clamped');

    // 5. Route scoping: leaving /moonlex releases the clip (body returns to its
    //    global contract) — proves :has() scoping, not a global lock.
    await page.goto('/');
    await expect(page.locator('html')).toHaveAttribute('data-shell-ready', 'true');
    const homeOverflow = await page.evaluate(() => getComputedStyle(document.body).overflowY);
    expect(homeOverflow).not.toBe('clip');

    expect(consoleErrors).toEqual([]);
    expect(pageErrors).toEqual([]);
    mkdirSync(out, { recursive: true });
    writeFileSync(`${out}/${info.project.name}-${width}x${height}-drift.json`, JSON.stringify({ baseline, samples, homeOverflow }, null, 2));
  });
}
