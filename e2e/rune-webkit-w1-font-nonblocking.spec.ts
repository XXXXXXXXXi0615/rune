import { expect, test, type Page, type Route } from '@playwright/test';
import { mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { collectErrors, expectClean, prepareInteractiveApp } from './helpers/unlock';

/**
 * Rune WebKit W1 — the post-`load` Google Fonts stylesheet must never be able to hold
 * the app's own CSS hostage. W0 proved that a pending screen-media sheet suspends
 * WebKit's style application for the whole document; these tests assert, on both
 * engines, that the local stylesheet cascade stays applied while the font request is
 * delayed, aborted, or permanently pending.
 */

const evidenceDir = fileURLToPath(new URL('../docs/reports/evidence/rune-webkit-w1-font-nonblocking/', import.meta.url));
const FONT_URL = '**fonts.googleapis.com/**';
const STUB_CSS = ':root{--w1-font-marker:applied}';
const SEED = [{
  id: 'w1-prompt', title: 'Visual Prompt', type: 'prompt',
  content: '# Visual Prompt\n\nimage composition guidance only', tags: ['visual'], source: 'local',
  pinned: false, promptCategory: 'visual_generation',
  createdAt: '2026-01-04T00:00:00.000Z', updatedAt: '2026-01-04T00:00:00.000Z',
}];

function localCssMarkers(page: Page) {
  return page.evaluate(() => {
    const app = document.getElementById('app');
    const dock = document.querySelector<HTMLElement>('.mobile-tab-bar');
    const rail = document.querySelector<HTMLElement>('.prompt-filters');
    const shell = document.querySelector<HTMLElement>('.stash-header');
    const root = getComputedStyle(document.documentElement);
    const link = document.querySelector<HTMLLinkElement>('link[data-rune-font-sheet]');
    return {
      appDisplay: app ? getComputedStyle(app).display : null,
      appPosition: app ? getComputedStyle(app).position : null,
      appHeight: app ? Math.round(parseFloat(getComputedStyle(app).height)) : 0,
      shellDisplay: shell ? getComputedStyle(shell).display : null,
      dockPosition: dock ? getComputedStyle(dock).position : null,
      dockZIndex: dock ? getComputedStyle(dock).zIndex : null,
      railDisplay: rail ? getComputedStyle(rail).display : null,
      railOverflowX: rail ? getComputedStyle(rail).overflowX : null,
      fontUiVar: root.getPropertyValue('--font-ui').trim().slice(0, 32),
      fontMarker: root.getPropertyValue('--w1-font-marker').trim(),
      fontSheetState: (window as unknown as { __runeFontSheetState?: string }).__runeFontSheetState
        ?? (link ? link.getAttribute('data-rune-font-sheet') : null),
      fontSheetMedia: link ? link.media : null,
      fontSheetCount: document.querySelectorAll('link[data-rune-font-sheet]').length,
    };
  });
}

/** `430px`/`absolute`/`flex` come from global.css, MobileTabBar.css and the stash route
 * chunk. UA defaults (`none`/`static`/`block`) are exactly the W0 failure signature. */
function expectLocalCssApplied(markers: Awaited<ReturnType<typeof localCssMarkers>>) {
  // `#app` is a plain div: UA default is `display:block; position:static; height:auto`.
  expect(markers.appDisplay, '#app display from global.css').toBe('flex');
  expect(markers.appPosition, '#app position from global.css').toBe('relative');
  expect(markers.appHeight, '#app 100dvh height from global.css').toBeGreaterThan(500);
  expect(markers.dockPosition, 'dock position from MobileTabBar.css').toBe('absolute');
  expect(markers.dockZIndex, 'dock z-index from MobileTabBar.css').toBe('100');
  expect(markers.railDisplay, 'prompt rail display from stash route CSS').toBe('flex');
  expect(markers.railOverflowX, 'prompt rail scroll from stash route CSS').toBe('auto');
  expect(markers.fontUiVar).toContain('Ubuntu');
}

async function bootStash(page: Page, theme: 'light' | 'dark') {
  const errors = collectErrors(page);
  await page.addInitScript(({ items, selectedTheme }) => {
    localStorage.setItem('lunartide_update_seen_version_v1', '2026.06.15');
    localStorage.setItem('lunartide_data', JSON.stringify({
      state: {
        auth: { authEnabled: false, isUnlocked: true }, theme: selectedTheme,
        conversations: [], providers: [], aiRoles: {},
      },
      version: 2,
    }));
    localStorage.setItem('lunartide_inspiration_items', JSON.stringify(items));
    localStorage.setItem('lunartide-rune-stash-v1', JSON.stringify({ state: { items: [] }, version: 1 }));
    localStorage.setItem('lunartide-rune-cursor-v1', JSON.stringify({ state: { installedPacks: {}, activePackId: 'builtin:rune-default' }, version: 1 }));
    sessionStorage.setItem('lunartide_auth_unlocked', 'true');
    sessionStorage.setItem('lunartide_session', 'true');
  }, { items: SEED, selectedTheme: theme });
  await page.goto('/stash');
  await prepareInteractiveApp(page);
  await page.getByRole('tab', { name: 'Prompt', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Prompt Library' })).toBeVisible();
  return errors;
}

function serveFonts(route: Route, delayMs: number) {
  return (async () => {
    if (delayMs > 0) await new Promise((resolve) => setTimeout(resolve, delayMs));
    await route.fulfill({ status: 200, contentType: 'text/css', body: STUB_CSS });
  })();
}

test.beforeAll(() => { mkdirSync(evidenceDir, { recursive: true }); });

test('A+E · a normal font load keeps local CSS applied and promotes the sheet', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.route(FONT_URL, (route) => serveFonts(route, 0));
  const errors = await bootStash(page, 'light');

  expectLocalCssApplied(await localCssMarkers(page));
  await expect.poll(() => localCssMarkers(page).then((m) => m.fontSheetState), { timeout: 10000 }).toBe('applied');
  await expect.poll(() => localCssMarkers(page).then((m) => m.fontMarker), { timeout: 10000 }).toBe('applied');
  const promoted = await localCssMarkers(page);
  expect(promoted.fontSheetMedia).toBe('all');
  expectLocalCssApplied(promoted);
  expectClean(errors.pageErrors, errors.consoleErrors);
});

test('B · an 8s font delay keeps the whole app styled while the sheet is pending', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.route(FONT_URL, (route) => serveFonts(route, 8000));
  const errors = await bootStash(page, 'light');

  await page.waitForTimeout(2500);
  const pending = await localCssMarkers(page);
  expectLocalCssApplied(pending);
  expect(pending.fontSheetState).toBe('pending');
  expect(pending.fontSheetMedia).toBe('print');
  expect(pending.fontMarker, 'stub CSS must not be applied yet').toBe('');
  await page.screenshot({ path: `${evidenceDir}/w1-pending-390-light-${test.info().project.name}.png`, fullPage: false });

  // Primary UI stays operable while the font request is in flight.
  await page.getByRole('button', { name: /新增 Prompt$/ }).click();
  const editor = page.getByRole('dialog', { name: '新增 Prompt' });
  await expect(editor).toBeVisible();
  await editor.getByLabel('Markdown 原文').fill('# typed while pending');
  await page.getByRole('button', { name: '取消', exact: true }).click();

  await expect.poll(() => localCssMarkers(page).then((m) => m.fontSheetState), { timeout: 12000 }).toBe('applied');
  // WebKit lets the promoted sheet into the cascade a beat after `load` fires.
  await expect.poll(() => localCssMarkers(page).then((m) => m.fontMarker), { timeout: 12000 }).toBe('applied');
  const after = await localCssMarkers(page);
  expectLocalCssApplied(after);
  expectClean(errors.pageErrors, errors.consoleErrors);
});

test('C · an aborted font request falls back without blocking local CSS', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.route(FONT_URL, (route) => route.abort('failed'));
  const errors = await bootStash(page, 'dark');

  await expect.poll(() => localCssMarkers(page).then((m) => m.fontSheetState), { timeout: 8000 }).toBe('failed');
  const markers = await localCssMarkers(page);
  expectLocalCssApplied(markers);
  expect(markers.fontMarker).toBe('');
  // The failed node is dropped, so nothing can be promoted later.
  expect(markers.fontSheetCount).toBe(0);
  await page.getByRole('button', { name: '開啟 Prompt：Visual Prompt' }).click();
  await expect(page.getByRole('dialog', { name: 'Visual Prompt' })).toBeVisible();
  expectClean(errors.pageErrors, errors.consoleErrors);
});

test('D · an unreachable CDN (permanently pending) never blocks local CSS', async ({ page }) => {
  test.setTimeout(90000);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.route(FONT_URL, () => { /* never settle: CDN black hole */ });
  const errors = await bootStash(page, 'light');

  const early = await localCssMarkers(page);
  expectLocalCssApplied(early);
  expect(early.fontSheetState).toBe('pending');

  await page.getByRole('button', { name: '開啟 Prompt：Visual Prompt' }).click();
  await expect(page.getByRole('dialog', { name: 'Visual Prompt' })).toBeVisible();
  await page.screenshot({ path: `${evidenceDir}/w1-hang-390-light-${test.info().project.name}.png`, fullPage: false });
  await page.getByRole('button', { name: '关闭 Prompt 详情' }).click();
  await expect(page.getByRole('dialog', { name: 'Visual Prompt' })).toHaveCount(0);

  // Bounded wait: the pending sheet is dropped instead of being held forever.
  await expect.poll(() => localCssMarkers(page).then((m) => m.fontSheetState), { timeout: 20000, interval: 1000 }).toBe('timeout');
  const final = await localCssMarkers(page);
  expectLocalCssApplied(final);
  expect(final.fontSheetCount).toBe(0);
  expectClean(errors.pageErrors, errors.consoleErrors);
});

test('F · with fonts unavailable the system fallback stack stays readable', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.route(FONT_URL, (route) => route.abort('failed'));
  const errors = await bootStash(page, 'light');
  await page.waitForTimeout(500);

  const typography = await page.evaluate(() => {
    const heading = document.querySelector<HTMLElement>('.stash-header h1');
    const body = document.querySelector<HTMLElement>('.prompt-search input');
    const cs = heading ? getComputedStyle(heading) : null;
    return {
      headingFont: cs ? cs.fontFamily : null,
      headingSize: cs ? parseFloat(cs.fontSize) : 0,
      bodyFont: body ? getComputedStyle(body).fontFamily : null,
      text: heading ? heading.innerText : null,
      box: heading ? heading.getBoundingClientRect().height : 0,
    };
  });
  expect(typography.text).toBe('Rune Stash');
  expect(typography.headingSize).toBeGreaterThanOrEqual(20);
  expect(typography.box).toBeGreaterThan(10);
  // The heading slot is owned by the user-configurable Typography stack; what matters
  // for W1 is that it still resolves to a real CJK family plus a generic fallback.
  expect(typography.headingFont).toMatch(/Noto Sans TC|PingFang TC|Hiragino Sans TC/);
  expect(typography.headingFont).toContain('sans-serif');
  expect(typography.bodyFont).toContain('sans-serif');
  expectLocalCssApplied(await localCssMarkers(page));
  expectClean(errors.pageErrors, errors.consoleErrors);
});

test('G · reload and SPA re-entry never duplicate the font sheet', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.route(FONT_URL, (route) => serveFonts(route, 300));
  const errors = await bootStash(page, 'light');

  const counts: number[] = [(await localCssMarkers(page)).fontSheetCount];
  await page.reload();
  await prepareInteractiveApp(page);
  await page.getByRole('tab', { name: 'Prompt', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Prompt Library' })).toBeVisible();
  counts.push((await localCssMarkers(page)).fontSheetCount);

  await page.getByRole('tab', { name: '顏文字', exact: true }).click();
  await page.getByRole('tab', { name: 'Prompt', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Prompt Library' })).toBeVisible();
  counts.push((await localCssMarkers(page)).fontSheetCount);

  expect(counts).toEqual([1, 1, 1]);
  expectLocalCssApplied(await localCssMarkers(page));
  expectClean(errors.pageErrors, errors.consoleErrors);
});

test('H · light/dark × shell viewports keep global, dock and stash CSS applied', async ({ page }) => {
  const cases = [
    { width: 360, height: 800, theme: 'light' as const },
    { width: 390, height: 844, theme: 'dark' as const },
    { width: 430, height: 932, theme: 'light' as const },
    { width: 1440, height: 900, theme: 'dark' as const },
  ];
  await page.route(FONT_URL, (route) => serveFonts(route, 1500));
  for (const entry of cases) {
    await page.setViewportSize({ width: entry.width, height: entry.height });
    const errors = await bootStash(page, entry.theme);
    const pending = await localCssMarkers(page);
    expectLocalCssApplied(pending);
    const shell = await page.evaluate(() => {
      const app = document.getElementById('app');
      return app ? Math.round(app.getBoundingClientRect().width) : 0;
    });
    expect(shell).toBeLessThanOrEqual(561);
    await page.screenshot({
      path: `${evidenceDir}/w1-styled-${entry.width}x${entry.height}-${entry.theme}-${test.info().project.name}.png`,
      fullPage: false,
    });
    expectClean(errors.pageErrors, errors.consoleErrors);
  }
});
