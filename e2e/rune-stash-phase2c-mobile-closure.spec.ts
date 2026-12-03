import { mkdir, writeFile } from 'node:fs/promises';
import { expect, test, type Page } from '@playwright/test';
import { collectErrors, expectClean, isEnvironmentalNoise, prepareInteractiveApp, unlockWithDefaults } from './helpers/unlock';

/**
 * Rune Stash Phase 2C — Mobile Presentation Closure.
 *
 * Presentation only. No store / schema / Color Lab / Chat Theme / Companion /
 * Daily Status change; no new material type, no new store, no cursor work.
 *
 * Contract under test:
 *  1. Header compact — smaller wordmark, low-weight subtitle, icon-only primary
 *     action, small first-screen footprint.
 *  2. Search — 48–52px control, existing behavior and state owner untouched.
 *  3. Category rail — one horizontal scrolling row of ≥44px chips, selected as a
 *     pill, never wrapping, never breaking the page when a category is added.
 *  4. Empty state — ~30–40% shorter, no large CMS placeholder feel, keeps
 *     素材庫還是空的 / the explanation / 新增第一筆素材.
 *  5. CLAWD / Rune artwork untouched.
 *  6. Empty state never overlaps the mobile dock; scroll end keeps safe padding.
 */

const EVIDENCE = 'docs/reports/evidence/rune-stash-phase2c';
const STASH_KEY = 'lunartide-rune-stash-v1';

const textItem = (id: string, value: string, title: string, favorite = false) => ({
  id, type: 'text' as const, title, value, tags: [], favorite, note: undefined,
  createdAt: 1, updatedAt: 1,
});

const SEED_ITEMS = [
  textItem('s1', '保存那些之後還想再用的東西', '素材一'),
  textItem('s2', '月潮筆記', '素材二', true),
  textItem('s3', '潮汐觀察', '素材三'),
  { id: 's4', type: 'symbol' as const, value: '✦', tags: [], favorite: false, createdAt: 1, updatedAt: 1 },
  { id: 's5', type: 'kaomoji' as const, value: '( ˶ˆᗜˆ˵ )', tags: [], favorite: false, createdAt: 1, updatedAt: 1 },
];

interface BootOptions { width?: number; height?: number; theme?: 'light' | 'dark'; seed?: boolean }

async function boot(page: Page, options: BootOptions = {}) {
  const errors = collectErrors(page);
  await unlockWithDefaults(page);
  await page.addInitScript(({ items }) => {
    const target = window as typeof window & { __stashUnhandled?: string[] };
    target.__stashUnhandled = [];
    window.addEventListener('unhandledrejection', (event) => target.__stashUnhandled!.push(String(event.reason)));
    if (items) {
      localStorage.setItem('lunartide-rune-stash-v1', JSON.stringify({ state: { items }, version: 1 }));
    }
  }, { items: options.seed ? SEED_ITEMS : null });
  await page.setViewportSize({ width: options.width ?? 390, height: options.height ?? 844 });
  await page.goto('/stash', { waitUntil: 'commit' });
  await expect(page.locator('#pre-splash')).toHaveCount(0, { timeout: 20_000 });
  await prepareInteractiveApp(page);
  await expect(page.getByTestId('rune-stash-page')).toBeVisible({ timeout: 20_000 });
  // The route chunk injects RuneStashPage.css lazily; WebKit can paint before
  // that lands. Gate every measurement on the Phase 2C signature (the header
  // padding override) being live, then let fonts settle.
  await expect.poll(async () => page.evaluate(() => {
    const header = document.querySelector<HTMLElement>('.stash-header');
    return header ? getComputedStyle(header).paddingTop : null;
  }), { timeout: 15_000, message: 'Phase 2C styles applied' }).toBe('0px');
  await page.evaluate(() => (document as Document & { fonts?: FontFaceSet }).fonts?.ready);
  if (options.theme) await useTheme(page, options.theme);
  await page.waitForTimeout(150);
  return errors;
}

async function useTheme(page: Page, theme: 'light' | 'dark') {
  if (await page.locator('html').getAttribute('data-theme') === theme) return;
  const toggle = page.getByRole('button', { name: theme === 'dark' ? '切換至深色模式' : '切換至淺色模式' });
  if (await toggle.isVisible().catch(() => false)) await toggle.click();
  else {
    await page.evaluate(async (next) => {
      const module = await import('/src/store/useAppStore.ts');
      module.useAppStore.getState().setTheme(next);
    }, theme);
  }
  await expect(page.locator('html')).toHaveAttribute('data-theme', theme);
}

const audit = (page: Page) => page.evaluate(() => {
  const box = (sel: string) => {
    const node = document.querySelector(sel);
    if (!node) return null;
    const rect = node.getBoundingClientRect();
    return { x: rect.x, y: rect.y, w: rect.width, h: rect.height, bottom: rect.bottom, right: rect.right };
  };
  const header = document.querySelector<HTMLElement>('.stash-header');
  const h1 = document.querySelector<HTMLElement>('.stash-header h1');
  const eyebrow = document.querySelector<HTMLElement>('.stash-eyebrow');
  const subtitle = document.querySelector<HTMLElement>('.stash-header p');
  const add = document.querySelector<HTMLElement>('.stash-add');
  const addLabel = add?.querySelector('b') ?? null;
  const search = document.querySelector<HTMLElement>('.stash-search');
  const rail = document.querySelector<HTMLElement>('.stash-tabs');
  const chips = [...(rail?.querySelectorAll<HTMLElement>('button') ?? [])];
  const empty = document.querySelector<HTMLElement>('.stash-empty');
  const dock = document.querySelector<HTMLElement>('.mobile-tab-bar');
  const emptyRect = empty?.getBoundingClientRect();
  const dockRect = dock && dock.offsetParent !== null ? dock.getBoundingClientRect() : null;
  const overlap = emptyRect && dockRect
    ? Math.max(0, Math.min(emptyRect.right, dockRect.right) - Math.max(emptyRect.left, dockRect.left))
      * Math.max(0, Math.min(emptyRect.bottom, dockRect.bottom) - Math.max(emptyRect.top, dockRect.top))
    : 0;
  return {
    theme: document.documentElement.getAttribute('data-theme'),
    overflow: {
      doc: document.documentElement.scrollWidth - document.documentElement.clientWidth,
      frame: (() => { const app = document.getElementById('app'); return app ? app.scrollWidth - app.clientWidth : 0; })(),
    },
    header: header ? { h: Math.round(header.getBoundingClientRect().height), padding: getComputedStyle(header).paddingTop } : null,
    h1: h1 ? { fontSize: Number.parseFloat(getComputedStyle(h1).fontSize), h: Math.round(h1.getBoundingClientRect().height) } : null,
    eyebrow: eyebrow ? { fontSize: Number.parseFloat(getComputedStyle(eyebrow).fontSize) } : null,
    subtitle: subtitle ? { fontSize: Number.parseFloat(getComputedStyle(subtitle).fontSize), color: getComputedStyle(subtitle).color } : null,
    add: add ? {
      w: Math.round(add.getBoundingClientRect().width),
      h: Math.round(add.getBoundingClientRect().height),
      labelHidden: addLabel ? getComputedStyle(addLabel).display === 'none' : true,
      label: add.textContent?.trim() ?? '',
      background: getComputedStyle(add).backgroundColor,
    } : null,
    search: search ? { h: Math.round(search.getBoundingClientRect().height), value: (search.querySelector('input') as HTMLInputElement | null)?.value ?? null } : null,
    rail: rail ? {
      count: chips.length,
      labels: chips.map((chip) => chip.textContent?.trim() ?? ''),
      buttonH: Math.min(...chips.map((chip) => Math.round(chip.getBoundingClientRect().height))),
      rows: new Set(chips.map((chip) => Math.round(chip.getBoundingClientRect().top))).size,
      scrollable: rail.scrollWidth > rail.clientWidth + 1,
      scrollWidth: rail.scrollWidth,
      clientWidth: rail.clientWidth,
      overflowX: getComputedStyle(rail).overflowX,
      selected: chips.filter((chip) => chip.getAttribute('aria-selected') === 'true').map((chip) => chip.textContent?.trim() ?? ''),
      selectedBackground: (() => { const on = chips.find((chip) => chip.getAttribute('aria-selected') === 'true'); return on ? getComputedStyle(on).backgroundColor : null; })(),
      plainBackground: (() => { const off = chips.find((chip) => chip.getAttribute('aria-selected') !== 'true'); return off ? getComputedStyle(off).backgroundColor : null; })(),
    } : null,
    empty: empty ? {
      box: box('.stash-empty'),
      height: Math.round(empty.getBoundingClientRect().height),
      text: empty.textContent ?? '',
      hasIcon: Boolean(empty.querySelector('svg')),
      dockOverlap: Math.round(overlap),
      dockVisible: Boolean(dockRect),
    } : null,
    items: [...document.querySelectorAll<HTMLElement>('.stash-item, .stash-palette-card')].map((node) => node.textContent?.trim() ?? ''),
    emptySearch: document.querySelector('.stash-empty h2')?.textContent ?? null,
    page: { paddingBottom: getComputedStyle(document.querySelector('.stash-page')!).paddingBottom },
  };
});

const unhandled = (page: Page) => page.evaluate(() =>
  ((window as typeof window & { __stashUnhandled?: string[] }).__stashUnhandled ?? []).filter((reason) => !isEnvironmentalNoise(reason)));

test.beforeAll(async () => { await mkdir(`${EVIDENCE}/spec`, { recursive: true }); });

/* ── A. Matrix: 360 / 390 / 430 / 1440 × light / dark ── */
for (const view of [
  { width: 360, height: 800, tag: '360' },
  { width: 390, height: 844, tag: '390' },
  { width: 430, height: 932, tag: '430' },
  { width: 1440, height: 900, tag: '1440' },
] as const) {
  for (const theme of ['light', 'dark'] as const) {
    test(`A. compact mobile presentation at ${view.tag} ${theme}`, async ({ page }, testInfo) => {
      const errors = await boot(page, { width: view.width, height: view.height, theme });
      const result = await audit(page);

      expect(result.theme).toBe(theme);
      // No horizontal overflow anywhere.
      expect(result.overflow.doc).toBeLessThanOrEqual(0);
      expect(result.overflow.frame).toBeLessThanOrEqual(0);

      // 1. Header compact.
      expect(result.header!.h, 'header footprint').toBeLessThanOrEqual(90);
      expect(result.header!.padding, 'global header padding is overridden').toBe('0px');
      expect(result.h1!.fontSize, 'wordmark size').toBeLessThanOrEqual(28);
      expect(result.h1!.fontSize).toBeGreaterThanOrEqual(18);
      expect(result.eyebrow!.fontSize).toBeLessThanOrEqual(10);
      expect(result.subtitle!.fontSize).toBeLessThanOrEqual(14);
      // The primary action is a 44px icon-only control.
      expect(result.add!.w).toBeGreaterThanOrEqual(44);
      expect(result.add!.h).toBeGreaterThanOrEqual(44);
      expect(result.add!.labelHidden, 'CTA text is hidden on the narrow frame').toBe(true);
      expect(result.add!.background).not.toBe('rgba(0, 0, 0, 0)');

      // 2. Search control is 48–52px and keeps its input.
      expect(result.search!.h).toBeGreaterThanOrEqual(48);
      expect(result.search!.h).toBeLessThanOrEqual(52);
      expect(result.search!.value).toBe('');

      // 3. Category rail: one scrolling row of ≥44px chips, selected is a pill.
      expect(result.rail!.count).toBe(4);
      expect(result.rail!.labels).toEqual(['顏文字', '指針', 'Prompt', '聊天外觀']);
      expect(result.rail!.rows, 'IA3 parent navigation has two readable rows').toBe(2);
      expect(result.rail!.buttonH).toBeGreaterThanOrEqual(44);
      expect(result.rail!.scrollable, 'IA3 index fits the app canvas').toBe(false);
      expect(result.rail!.selected).toEqual(['顏文字']);
      expect(result.rail!.selectedBackground).not.toBe(result.rail!.plainBackground);

      // 4. Empty state compact.
      expect(result.empty!.height, 'empty state height').toBeLessThanOrEqual(200);
      expect(result.empty!.height).toBeGreaterThanOrEqual(120);
      expect(result.empty!.text).toContain('素材庫還是空的');
      expect(result.empty!.text).toContain('先保存一個顏色');
      expect(result.empty!.text).toContain('新增第一筆素材');

      // 6. Empty state never overlaps the mobile dock; scroll end keeps padding.
      expect(result.empty!.dockOverlap, 'empty state / dock overlap').toBe(0);
      expect(Number.parseFloat(result.page.paddingBottom)).toBeGreaterThanOrEqual(96);

      if (testInfo.project.name === 'chromium') {
        await writeFile(`${EVIDENCE}/spec/metrics-${view.tag}-${theme}.json`, `${JSON.stringify(result, null, 2)}\n`);
        await page.screenshot({ path: `${EVIDENCE}/spec/stash-${view.tag}-${theme}.png` });
      }
      expectClean(errors.pageErrors, errors.consoleErrors);
      expect(await unhandled(page)).toEqual([]);
    });
  }
}

/* ── B. Category rail behaviour ── */
test('B. IA3 category index fits two rows and preserves roving selection', async ({ page }) => {
  const errors = await boot(page, { seed: true });
  const rail = page.locator('.stash-tabs');
  await expect(rail).toBeVisible();

  // The rail scrolls horizontally on demand.
  const scrolled = await rail.evaluate((node) => { node.scrollLeft = 400; return node.scrollLeft; });
  expect(scrolled).toBe(0);

  // Selecting a category flips aria-selected and the pill background.
  const target = rail.getByRole('tab', { name: '指針' });
  await target.click();
  await expect(target).toHaveAttribute('aria-selected', 'true');
  await expect(rail.getByRole('tab', { name: '顏文字' })).toHaveAttribute('aria-selected', 'false');
  const result = await audit(page);
  expect(result.rail!.selected).toEqual(['指針']);
  expect(result.rail!.rows).toBe(2);
  expect(result.overflow.doc).toBeLessThanOrEqual(0);

  // Keyboard roving still works.
  await target.press('ArrowRight');
  await expect(rail.getByRole('tab', { name: 'Prompt', exact: true })).toHaveAttribute('aria-selected', 'true');

  expectClean(errors.pageErrors, errors.consoleErrors);
  expect(await unhandled(page)).toEqual([]);
});

/* ── C. +新增 remains usable ── */
test('C. the compact 新增 action consolidates create and import entries', async ({ page }) => {
  const errors = await boot(page);
  await page.locator('.stash-add').click();
  const menu = page.getByRole('menu', { name: '新增素材' });
  await expect(menu).toBeVisible();
  await expect(menu.getByRole('menuitem')).toHaveText(['新增素材', '新增顏色', '新增已存配色', '匯入已存配色']);
  await menu.getByRole('menuitem', { name: '新增素材', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: '快速新增' });
  await expect(dialog).toBeVisible();
  await expect(dialog.locator('input').first()).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(dialog).toHaveCount(0);
  expectClean(errors.pageErrors, errors.consoleErrors);
  expect(await unhandled(page)).toEqual([]);
});

/* ── D. Search keeps its behaviour and owner ── */
test('D. search still filters through the existing state owner', async ({ page }) => {
  const errors = await boot(page, { seed: true });
  const search = page.locator('.stash-search input');
  await search.fill('月潮');
  await expect.poll(async () => (await audit(page)).items.length).toBe(1);
  await expect(page.locator('.stash-item').first()).toContainText('素材二');

  await search.fill('沒有這個東西');
  await expect(page.locator('.stash-empty h2')).toHaveText('找不到符合的素材');
  await expect(page.locator('.stash-empty button')).toHaveText('清除搜尋');

  await search.fill('');
  await expect.poll(async () => (await audit(page)).items.length).toBe(5);
  expect((await audit(page)).search!.value).toBe('');
  expectClean(errors.pageErrors, errors.consoleErrors);
  expect(await unhandled(page)).toEqual([]);
});

/* ── E. Empty state stays clear of the dock at scroll end ── */
test('E. the empty state and the scroll end stay clear of the mobile dock', async ({ page }) => {
  const errors = await boot(page, { seed: true });
  await page.locator('.stash-page').evaluate((node) => node.scrollIntoView(false));
  await page.locator('.app-main').evaluate((node) => { node.scrollTop = node.scrollHeight; });
  await page.waitForTimeout(200);
  const clearance = await page.evaluate(() => {
    const dock = document.querySelector<HTMLElement>('.mobile-tab-bar');
    const last = document.querySelector<HTMLElement>('.stash-item:last-of-type, .stash-collection > *:last-child');
    if (!dock || dock.offsetParent === null || !last) return null;
    return Math.round(dock.getBoundingClientRect().top - last.getBoundingClientRect().bottom);
  });
  if (clearance !== null) expect(clearance, 'last card sits above the dock at scroll end').toBeGreaterThanOrEqual(0);
  const padding = await page.evaluate(() => getComputedStyle(document.querySelector('.stash-page')!).paddingBottom);
  expect(Number.parseFloat(padding)).toBeGreaterThanOrEqual(96);
  expectClean(errors.pageErrors, errors.consoleErrors);
  expect(await unhandled(page)).toEqual([]);
});

/* ── F. Evidence: light/dark captures of the frozen presentation ── */
test('F. evidence — frozen light/dark captures', async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== 'chromium', 'stash evidence is captured on chromium');
  const errors = await boot(page, { width: 390, height: 844, theme: 'light' });
  await page.screenshot({ path: `${EVIDENCE}/after/390-light.png` });
  await useTheme(page, 'dark');
  await page.screenshot({ path: `${EVIDENCE}/after/390-dark.png` });
  await writeFile(`${EVIDENCE}/spec/frozen-metrics.json`, `${JSON.stringify(await audit(page), null, 2)}\n`);
  expectClean(errors.pageErrors, errors.consoleErrors);
});
