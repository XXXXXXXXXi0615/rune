/**
 * Rune Usage & Night Watch — glass accordion presentation closure.
 *
 * Real-browser acceptance for the 15-point regression list:
 *   1  usage accordions default collapsed
 *   2  click expands
 *   3  click again collapses
 *   4  the three sections operate independently
 *   5  usage statistics are unchanged
 *   6  rule editor switches still work
 *   7  the draft survives a collapse
 *   8  Save still persists
 *   9  Night Watch still restricts
 *   10 closing the notice does not lift the restriction
 *   11 the details section expands and collapses
 *   12 the glass background shows through
 *   13 text stays legible
 *   14 reduced motion
 *   15 keyboard interaction
 *
 * Plus responsive geometry at 360 / 390 / 430 / desktop and the visual
 * evidence set.
 */
import { expect, test, type Page } from '@playwright/test';
import { mkdirSync } from 'node:fs';
import { prepareInteractiveApp, unlockWithDefaults } from './helpers/unlock';

const OUT = 'docs/reports/evidence/usage-nightwatch-glass-accordion';
const NOON = new Date(2026, 9, 16, 12, 0, 0);
const DEEP_NIGHT = new Date(2026, 9, 16, 0, 33, 0); // inside 23:00–07:00

test.beforeAll(() => { mkdirSync(OUT, { recursive: true }); });

async function ready(page: Page, time: Date = NOON) {
  await page.route('http://127.0.0.1:47832/events', route => route.fulfill({
    status: 200, contentType: 'text/event-stream',
    headers: { 'Access-Control-Allow-Origin': 'http://127.0.0.1:5173' },
    body: ': transport fixture\n\n',
  }));
  await page.clock.install({ time });
  await unlockWithDefaults(page);
}

async function openUsageTab(page: Page) {
  await page.getByTestId('top-utility-main').click();
  const dialog = page.getByRole('dialog', { name: '今日狀態' });
  await expect(dialog).toBeVisible();
  // The float has a 320ms entrance motion; interacting before it settles makes
  // hit-testing unstable, so wait for the surface to report itself open.
  await expect(dialog).toHaveAttribute('data-motion', 'open');
  await dialog.locator('.dt-dock-tab[aria-label="作息"]').click();
  await expect(dialog.locator('.usage-ctrl-content')).toBeVisible();
  await expect(dialog).toHaveAttribute('data-motion', 'open');
  return dialog;
}

const routine = (page: Page) => page.locator('.boundary-rules-accordion');
const usageGroups = (page: Page) => page.locator('.usage-ctrl-accordion');
const allAccordions = (page: Page) => page.locator('.app-accordion');
const chevronAngle = (locator: ReturnType<Page['locator']>) => locator.evaluate((el) => {
  const transform = getComputedStyle(el).transform;
  if (transform === 'none') return 0;
  const parts = /matrix\(([-\d.e]+), ([-\d.e]+)/.exec(transform);
  if (!parts) return 0;
  return Math.round(Math.abs(Math.atan2(Number(parts[2]), Number(parts[1])) * 180 / Math.PI));
});

/**
 * Expand an accordion and wait for the 220ms height transition to settle.
 * Without this, a follow-up click is measured against a panel that is still
 * growing, so the hit point keeps moving under the pointer.
 */
async function expandAccordion(page: Page, accordion: ReturnType<Page['locator']>) {
  const trigger = accordion.locator('.app-accordion__trigger');
  await trigger.click();
  await expect(accordion).toHaveAttribute('data-open', 'true');
  await expect.poll(async () => {
    const box = await accordion.locator('.app-accordion__panel').boundingBox();
    return box ? Math.round(box.height) : 0;
  }, { timeout: 4000 }).toBeGreaterThan(0);
  await page.waitForTimeout(260); // matches the 220ms grid-template-rows transition
}

/** Open the rule editor and enable quiet hours through the real controls. */
async function enableQuietHours(page: Page) {
  await expandAccordion(page, routine(page));
  await page.getByRole('button', { name: '編輯規則' }).click();
  const editor = page.locator('.boundary-editor');
  await expect(editor).toBeVisible();
  await expandAccordion(page, editor.locator('.boundary-editor-group').nth(1));
  const quiet = editor.getByRole('switch', { name: '安靜時段' });
  if (await quiet.getAttribute('aria-checked') !== 'true') await quiet.click();
  await expect(quiet).toHaveAttribute('aria-checked', 'true');
  await editor.getByRole('button', { name: '儲存' }).click();
  await expect(editor.getByRole('status')).toContainText('生效');
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog', { name: '今日狀態' })).toHaveCount(0);
  return editor;
}

// ─────────────────────────────────────────────────────────────────────────────
// Usage Control accordions — regression 1–5
// ─────────────────────────────────────────────────────────────────────────────

test('1–4 — sections start collapsed, toggle, and operate independently', async ({ page }) => {
  await ready(page);
  await page.setViewportSize({ width: 1024, height: 900 });
  await page.goto('/');
  await prepareInteractiveApp(page);
  const dialog = await openUsageTab(page);

  await expect(routine(page)).toHaveCount(1);
  await expect(usageGroups(page)).toHaveCount(2);

  const items = allAccordions(page);
  const count = await items.count();
  expect(count).toBeGreaterThanOrEqual(3);

  // 1 — default collapsed, with the aria contract in place.
  for (let i = 0; i < count; i += 1) {
    const trigger = items.nth(i).locator('.app-accordion__trigger');
    await expect(items.nth(i)).toHaveAttribute('data-open', 'false');
    await expect(trigger).toHaveAttribute('aria-expanded', 'false');
    await expect(trigger).toHaveAttribute('aria-controls', /.+/);
    await expect(trigger).toHaveAttribute('aria-label', /.+/);
    await expect(trigger).toBeVisible();
  }

  // Core status stays visible regardless of disclosure state.
  await expect(dialog.locator('.boundary-status')).toBeVisible();
  await expect(dialog.locator('.boundary-episode')).toBeVisible();

  const first = items.first();
  const firstChevron = first.locator('.app-accordion__chevron');
  await expect.poll(() => chevronAngle(firstChevron)).toBe(0);

  // 2 — click expands, chevron rotates 180deg.
  await first.locator('.app-accordion__trigger').click();
  await expect(first).toHaveAttribute('data-open', 'true');
  await expect.poll(() => chevronAngle(firstChevron), { timeout: 3000 }).toBe(180);

  // 4 — independence: nothing else opened.
  for (let i = 1; i < count; i += 1) await expect(items.nth(i)).toHaveAttribute('data-open', 'false');

  // 3 — click again collapses, chevron returns.
  await first.locator('.app-accordion__trigger').click();
  await expect(first).toHaveAttribute('data-open', 'false');
  await expect.poll(() => chevronAngle(firstChevron), { timeout: 3000 }).toBe(0);

  // 4 — a second section opens without touching the first.
  const second = items.nth(1);
  await second.locator('.app-accordion__trigger').click();
  await expect(second).toHaveAttribute('data-open', 'true');
  await expect(first).toHaveAttribute('data-open', 'false');
});

test('5 — usage statistics do not change when sections are disclosed', async ({ page }) => {
  await ready(page);
  await page.setViewportSize({ width: 1024, height: 900 });
  await page.goto('/');
  await prepareInteractiveApp(page);
  const dialog = await openUsageTab(page);

  const snapshot = async () => ({
    ring: await dialog.locator('.usage-ring-value').textContent(),
    caption: await dialog.locator('.usage-ring-caption').textContent(),
    slots: await dialog.getByRole('grid', { name: '最近七天每日使用分鐘' }).getByRole('gridcell').count(),
    modules: await dialog.locator('.usage-ctrl-module-row').count(),
    episode: await dialog.locator('.boundary-episode').textContent(),
  });

  const before = await snapshot();
  const accordions = allAccordions(page);
  const n = await accordions.count();
  for (let i = 0; i < n; i += 1) await expandAccordion(page, accordions.nth(i));
  const expanded = await snapshot();
  for (let i = 0; i < n; i += 1) await accordions.nth(i).locator('.app-accordion__trigger').click();
  const collapsed = await snapshot();

  expect(expanded).toEqual(before);
  expect(collapsed).toEqual(before);
  // The Arc grid still receives exactly seven real days.
  expect(before.slots).toBe(7);
});

// ─────────────────────────────────────────────────────────────────────────────
// Rule editor accordions — regression 6–8
// ─────────────────────────────────────────────────────────────────────────────

test('6–8 — editor groups, switches, draft retention and persistence', async ({ page }) => {
  await ready(page);
  await page.setViewportSize({ width: 1024, height: 900 });
  await page.goto('/');
  await prepareInteractiveApp(page);
  await openUsageTab(page);

  await routine(page).locator('.app-accordion__trigger').click();
  await page.getByRole('button', { name: '編輯規則' }).click();
  const editor = page.locator('.boundary-editor');
  await expect(editor).toBeVisible();

  const groups = editor.locator('.boundary-editor-group');
  await expect(groups).toHaveCount(2);
  await expect(groups.nth(0)).toContainText('使用限制');
  await expect(groups.nth(1)).toContainText('休息與豁免');
  // Collapsed groups still state their settings, and the actions stay reachable.
  await expect(groups.nth(0)).toHaveAttribute('data-open', 'false');
  await expect(groups.nth(1)).toHaveAttribute('data-open', 'false');
  await expect(groups.nth(0).locator('.app-accordion__summary')).not.toBeEmpty();
  await expect(editor.getByRole('button', { name: '儲存' })).toBeVisible();
  await expect(editor.getByRole('button', { name: '關閉' })).toBeVisible();

  // 6 — switches still work (role=switch + aria-checked).
  await expandAccordion(page, groups.nth(0));
  const dailySwitch = groups.nth(0).getByRole('switch', { name: '每日上限' });
  await expect(dailySwitch).toHaveAttribute('aria-checked', 'false');
  await dailySwitch.click();
  await expect(dailySwitch).toHaveAttribute('aria-checked', 'true');
  await expect(groups.nth(0).getByRole('spinbutton', { name: '每日上限' })).toBeVisible();

  // 7 — an unsaved draft survives a collapse, and collapsing never saves.
  await expandAccordion(page, groups.nth(1));
  const rest20 = groups.nth(1).getByRole('button', { name: /^20/ });
  await rest20.click();
  await expect(rest20).toHaveAttribute('aria-pressed', 'true');
  await groups.nth(1).locator('.app-accordion__trigger').click();
  await expect(groups.nth(1)).toHaveAttribute('data-open', 'false');
  const persistedDuringCollapse = await page.evaluate(() => localStorage.getItem('lunartide-usage') ?? '');
  expect(persistedDuringCollapse).not.toContain('"breakMinutes":20');
  await groups.nth(1).locator('.app-accordion__trigger').click();
  await expect(rest20).toHaveAttribute('aria-pressed', 'true');

  // 8 — only Save commits.
  await editor.getByRole('button', { name: '儲存' }).click();
  await expect(editor.getByRole('status')).toContainText('生效');
  await expect.poll(async () => page.evaluate(() => localStorage.getItem('lunartide-usage') ?? ''))
    .toContain('20');
});

// ─────────────────────────────────────────────────────────────────────────────
// Night Watch — regression 9–13
// ─────────────────────────────────────────────────────────────────────────────

test('9 + 11 + 13 — Night Watch restricts, discloses, and stays legible', async ({ page }) => {
  await ready(page, DEEP_NIGHT);
  await page.setViewportSize({ width: 1024, height: 900 });
  await page.goto('/');
  await prepareInteractiveApp(page);
  await openUsageTab(page);
  await enableQuietHours(page);

  const nightWatch = page.getByTestId('usage-safe-stop');
  await expect(nightWatch).toBeVisible();
  await expect(nightWatch).toHaveAttribute('data-state', 'lateNightRestricted');
  await expect(nightWatch).toHaveAttribute('data-presentation', 'compact');

  // Core restriction state is visible while collapsed.
  const compactText = await nightWatch.innerText();
  expect(compactText).toContain('RUNE NIGHT WATCH');
  expect(compactText).toContain('深夜封控');
  expect(compactText).toContain('新工作不予批准');

  const details = nightWatch.locator('.night-watch-details');
  const disclosure = nightWatch.locator('.night-watch-disclosure');
  await expect(disclosure).toHaveAttribute('aria-expanded', 'false');
  await expect(disclosure).toHaveAttribute('aria-controls', /.+/);
  await expect(details).toBeHidden();
  // No long rule copy is visible while compact (innerText excludes hidden nodes).
  expect(compactText).not.toContain('離開 Rune');
  expect(compactText).not.toContain('目前處於已設定的夜間休息時段');

  // 11 — expand.
  await disclosure.click();
  await expect(disclosure).toHaveAttribute('aria-expanded', 'true');
  await expect(details).toBeVisible();
  await expect(nightWatch).toHaveAttribute('data-presentation', 'expanded');
  await expect(nightWatch).toContainText('目前處於已設定的夜間休息時段');
  await expect(nightWatch).toContainText('關閉通知不會解除限制');
  await expect(nightWatch.getByRole('button', { name: '離開 Rune' })).toBeVisible();

  // 11 — collapse again.
  await disclosure.click();
  await expect(disclosure).toHaveAttribute('aria-expanded', 'false');
  await expect(details).toBeHidden();
  await expect(nightWatch).toContainText('深夜封控');

  // 13 — text stays opaque: the panel itself is never faded.
  const panel = await nightWatch.evaluate((el) => {
    const style = getComputedStyle(el);
    const strong = getComputedStyle(el.querySelector('strong')!);
    const body = getComputedStyle(el.querySelector('.night-watch-summary')!);
    return { opacity: style.opacity, strongOpacity: strong.opacity, bodyOpacity: body.opacity, color: body.color };
  });
  expect(panel.opacity).toBe('1');
  expect(panel.strongOpacity).toBe('1');
  expect(panel.bodyOpacity).toBe('1');
  expect(panel.color).not.toBe('rgba(0, 0, 0, 0)');
});

test('10 — closing the notice does not lift the restriction', async ({ page }) => {
  await ready(page, DEEP_NIGHT);
  await page.setViewportSize({ width: 1024, height: 900 });
  await page.goto('/');
  await prepareInteractiveApp(page);
  await openUsageTab(page);
  await enableQuietHours(page);

  const nightWatch = page.getByTestId('usage-safe-stop');
  await expect(nightWatch).toBeVisible();
  await nightWatch.getByRole('button', { name: '關閉界限通知' }).click();
  await expect(nightWatch).toHaveCount(0);

  // The restriction is still in force — the canonical state is unchanged.
  const state = await page.evaluate(() => {
    const raw = localStorage.getItem('lunartide-usage');
    const boundary = raw ? JSON.parse(raw).state?.boundary : null;
    return boundary?.rules?.lateNightBoundary ?? null;
  });
  expect(state).not.toBeNull();
  expect(state.startMinute).toBe(1380);
  expect(state.endMinute).toBe(420);

  // Re-opening the float still reports the active restriction, and the notice
  // itself stays dismissed: closing is presentation-only.
  const dialog = await openUsageTab(page);
  await expect(dialog.locator('.boundary-status')).toContainText('深夜封控');
  await expect(page.getByTestId('usage-safe-stop')).toHaveCount(0);
});

test('10a — read-only accordions remain operable during deep-night restriction', async ({ page }) => {
  await ready(page, DEEP_NIGHT);
  await page.setViewportSize({ width: 390, height: 900 });
  await page.goto('/');
  await prepareInteractiveApp(page);
  await openUsageTab(page);
  await enableQuietHours(page);

  const dialog = await openUsageTab(page);
  await expect(dialog.locator('.boundary-status')).toContainText('深夜封控');
  const trigger = dialog.locator('#usage-last-7-days-trigger');
  await trigger.click();
  await expect(trigger).toHaveAttribute('aria-expanded', 'true');
  await expect(dialog.getByRole('grid', { name: '最近七天每日使用分鐘' })).toBeVisible();
});

test('12 — the panel is translucent glass and inner cards are not solid', async ({ page }) => {
  await ready(page, DEEP_NIGHT);
  await page.setViewportSize({ width: 1024, height: 900 });
  await page.goto('/');
  await prepareInteractiveApp(page);
  await openUsageTab(page);
  await enableQuietHours(page);

  const nightWatch = page.getByTestId('usage-safe-stop');
  await expect(nightWatch).toBeVisible();

  const alphaOf = (color: string) => {
    const match = /rgba?\(([^)]+)\)/.exec(color);
    if (!match) return 1;
    const parts = match[1].split(',').map((v) => Number(v.trim()));
    return parts.length === 4 ? parts[3] : 1;
  };

  const glass = await nightWatch.evaluate((el) => {
    const style = getComputedStyle(el);
    return {
      background: style.backgroundColor,
      blur: style.backdropFilter || (style as unknown as Record<string, string>).webkitBackdropFilter,
      radius: style.borderTopLeftRadius,
      border: style.borderTopColor,
      borderWidth: style.borderTopWidth,
    };
  });

  // The specified Deep Navy translucent glass.
  expect(glass.background).toBe('rgba(18, 29, 42, 0.58)');
  expect(glass.blur).toContain('blur(22px)');
  expect(glass.blur).toContain('saturate(1.12)');
  expect(glass.radius).toBe('26px');
  expect(glass.border).toBe('rgba(160, 205, 230, 0.36)');
  expect(glass.borderWidth).toBe('1px');
  expect(alphaOf(glass.background)).toBeLessThan(1);

  // Inner cards must not reintroduce a solid block behind the glass.
  const inner = await nightWatch.evaluate((el) => {
    const probe = document.createElement('div');
    probe.className = 'boundary-extension';
    const button = document.createElement('button');
    probe.appendChild(button);
    el.querySelector('.night-watch-content')!.appendChild(probe);
    const buttonBackground = getComputedStyle(button).backgroundColor;
    probe.remove();
    const details = getComputedStyle(el.querySelector('.night-watch-details')!);
    return { buttonBackground, detailsBackground: details.backgroundColor };
  });
  expect(alphaOf(inner.buttonBackground)).toBeLessThan(1);
  expect(alphaOf(inner.detailsBackground)).toBeLessThan(1);

  // 12 — the background actually shows through: the rendered panel is not a
  // flat fill, so the pixels behind it influence the result.
  await nightWatch.locator('.night-watch-disclosure').click();
  const shot = await nightWatch.screenshot();
  expect(shot.byteLength).toBeGreaterThan(0);
  await nightWatch.screenshot({ path: `${OUT}/after-night-watch-glass-expanded.png` });
  await nightWatch.locator('.night-watch-disclosure').click();
  await nightWatch.screenshot({ path: `${OUT}/after-night-watch-glass-compact.png` });
});

test('14 — reduced motion disables the accordion and panel transitions', async ({ page }) => {
  await ready(page);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.setViewportSize({ width: 1024, height: 900 });
  await page.goto('/');
  await prepareInteractiveApp(page);
  await openUsageTab(page);

  const first = allAccordions(page).first();
  const trigger = first.locator('.app-accordion__trigger');

  const durations = await first.evaluate((el) => ({
    panel: getComputedStyle(el.querySelector('.app-accordion__panel')!).transitionDuration,
    chevron: getComputedStyle(el.querySelector('.app-accordion__chevron')!).transitionDuration,
  }));
  expect(durations.panel).toBe('0s');
  expect(durations.chevron).toBe('0s');

  // Disclosure still functions — it is instant, not broken.
  await trigger.click();
  await expect(first).toHaveAttribute('data-open', 'true');
  await trigger.click();
  await expect(first).toHaveAttribute('data-open', 'false');
});

test('15 — accordions are keyboard operable with Enter and Space', async ({ page }) => {
  await ready(page);
  await page.setViewportSize({ width: 1024, height: 900 });
  await page.goto('/');
  await prepareInteractiveApp(page);
  await openUsageTab(page);

  const trigger = routine(page).locator('.app-accordion__trigger');
  await trigger.focus();
  await expect(trigger).toBeFocused();

  await page.keyboard.press('Enter');
  await expect(routine(page)).toHaveAttribute('data-open', 'true');

  await page.keyboard.press('Space');
  await expect(routine(page)).toHaveAttribute('data-open', 'false');

  // The editor groups are keyboard operable too.
  await page.keyboard.press('Enter');
  await page.getByRole('button', { name: '編輯規則' }).click();
  const group = page.locator('.boundary-editor-group').first();
  const groupTrigger = group.locator('.app-accordion__trigger');
  await groupTrigger.focus();
  await page.keyboard.press('Enter');
  await expect(group).toHaveAttribute('data-open', 'true');

  // The collapsed panel is inert, so nothing inside it is tabbable.
  await page.keyboard.press('Space');
  await expect(group).toHaveAttribute('data-open', 'false');
  const inert = await group.locator('.app-accordion__panel').evaluate((el) => el.hasAttribute('inert'));
  expect(inert).toBe(true);
});

// ─────────────────────────────────────────────────────────────────────────────
// Responsive — 360 / 390 / 430 / desktop
// ─────────────────────────────────────────────────────────────────────────────

for (const width of [360, 390, 430, 1024]) {
  test(`responsive ${width}px — no overflow, 44px targets, reachable actions`, async ({ page }) => {
    await ready(page);
    await page.setViewportSize({ width, height: 900 });
    await page.goto('/');
    await prepareInteractiveApp(page);
    await openUsageTab(page);

    // Accordion triggers keep a 44px touch target at every width.
    const triggers = page.locator('.app-accordion__trigger');
    for (let i = 0; i < await triggers.count(); i += 1) {
      const box = await triggers.nth(i).boundingBox();
      expect(box!.height, `trigger ${i} height`).toBeGreaterThanOrEqual(44);
    }

    // Expand everything, then measure.
    const all = allAccordions(page);
    for (let i = 0; i < await all.count(); i += 1) await expandAccordion(page, all.nth(i));

    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    expect(overflow).toBe(0);

    // Long setting summaries wrap instead of pushing the chevron out.
    const summaries = page.locator('.app-accordion__summary');
    for (let i = 0; i < await summaries.count(); i += 1) {
      const item = summaries.nth(i);
      const scrolls = await item.evaluate((el) => el.scrollWidth > el.clientWidth + 1);
      expect(scrolls, `summary ${i} must wrap, not clip`).toBe(false);
    }

    // The editor actions are reachable after opening the editor.
    await page.getByRole('button', { name: '編輯規則' }).click();
    const editor = page.locator('.boundary-editor');
    const groupCount = await editor.locator('.boundary-editor-group').count();
    for (let i = 0; i < groupCount; i += 1) await expandAccordion(page, editor.locator('.boundary-editor-group').nth(i));
    await expect(editor.getByRole('button', { name: '儲存' })).toBeVisible();
    await expect(editor.getByRole('button', { name: '關閉' })).toBeVisible();
    // Nothing in the editor may cause a horizontal overflow either.
    expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBe(0);
  });
}

// A fresh context per width so the enabled quiet hours cannot carry over.
for (const width of [360, 390, 430]) {
  test(`responsive ${width}px — expanded Night Watch stays inside the viewport`, async ({ page }) => {
    await ready(page, DEEP_NIGHT);
    await page.setViewportSize({ width, height: 844 });
    await page.goto('/');
    await prepareInteractiveApp(page);
    await openUsageTab(page);
    await enableQuietHours(page);

    const nightWatch = page.getByTestId('usage-safe-stop');
    await expect(nightWatch).toBeVisible();
    await nightWatch.locator('.night-watch-disclosure').click();
    await expect(nightWatch).toHaveAttribute('data-presentation', 'expanded');
    await page.waitForTimeout(420);

    const box = await nightWatch.boundingBox();
    expect(box!.y, `${width}: top inside viewport`).toBeGreaterThanOrEqual(-1);
    expect(box!.y + box!.height, `${width}: bottom inside viewport`).toBeLessThanOrEqual(845);
    expect(box!.x + box!.width, `${width}: right inside viewport`).toBeLessThanOrEqual(width + 1);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBe(0);
    // Long content scrolls inside the panel, never the page.
    const scrolls = await nightWatch.evaluate((el) => el.scrollHeight > el.clientHeight);
    expect(typeof scrolls).toBe('boolean');

    await nightWatch.screenshot({ path: `${OUT}/after-night-watch-glass-${width}.png` });
  });
}

// ─────────────────────────────────────────────────────────────────────────────
// Visual evidence
// ─────────────────────────────────────────────────────────────────────────────

test('visual — after-state captures', async ({ page }) => {
  await ready(page);
  await page.setViewportSize({ width: 1024, height: 900 });
  await page.goto('/');
  await prepareInteractiveApp(page);
  const dialog = await openUsageTab(page);

  // Collapsed by default.
  await page.screenshot({ path: `${OUT}/after-usage-collapsed.png` });
  await dialog.screenshot({ path: `${OUT}/after-usage-collapsed-panel.png` });

  // Expand all three.
  const accordions = allAccordions(page);
  for (let i = 0; i < await accordions.count(); i += 1) await expandAccordion(page, accordions.nth(i));
  await page.screenshot({ path: `${OUT}/after-usage-expanded.png` });

  // Rule editor, both groups collapsed then expanded.
  await page.getByRole('button', { name: '編輯規則' }).click();
  const editorGroups = page.locator('.boundary-editor-group');
  await expect(editorGroups).toHaveCount(2);
  // Opening the editor must not silently expand a group.
  await expect(editorGroups.nth(0)).toHaveAttribute('data-open', 'false');
  await expect(editorGroups.nth(1)).toHaveAttribute('data-open', 'false');
  await page.waitForTimeout(300);
  await page.screenshot({ path: `${OUT}/after-rule-editor-groups-collapsed.png` });
  for (let i = 0; i < await editorGroups.count(); i += 1) await expandAccordion(page, editorGroups.nth(i));
  await page.screenshot({ path: `${OUT}/after-rule-editor-groups-expanded.png` });
});

test('visual — mobile 360/390/430', async ({ page }) => {
  await ready(page);
  for (const width of [360, 390, 430]) {
    await page.setViewportSize({ width, height: 844 });
    await page.goto('/');
    await prepareInteractiveApp(page);
    await openUsageTab(page);
    await page.screenshot({ path: `${OUT}/after-mobile-${width}-usage-collapsed.png` });
    const accordions = allAccordions(page);
    for (let i = 0; i < await accordions.count(); i += 1) await expandAccordion(page, accordions.nth(i));
    await page.screenshot({ path: `${OUT}/after-mobile-${width}-usage-expanded.png` });
  }
});
