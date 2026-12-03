import { expect, test, type Page } from '@playwright/test';
import { mkdirSync } from 'node:fs';
import { collectErrors, expectClean, prepareInteractiveApp, unlockWithDefaults } from './helpers/unlock';

/**
 * Moonlit Room v0.1.2 — half-body portrait layer.
 *
 * Layout C reopen 2026-11-16: the portrait sits in the panel below the room,
 * to the left of the caption bar, and never covers the loft.
 * 2026-11-16: the circular header avatar is gone; the bust is taller than the caption.
 *
 * Scope: one approved dazed-pajamas portrait. The scene Rune, camera, artwork
 * and dialogue layout are re-checked by the updated v0.1 / v0.1.1 specs.
 */

const EVIDENCE = 'docs/reports/evidence/moonlit-room-v012';
const ROOM = '[data-testid="moonlit-room"]';
const RUNE = '[data-testid="moonlit-room-rune"]';
const DIALOGUE = '[data-testid="moonlit-room-dialogue"]';
const PORTRAIT = '[data-testid="moonlit-room-portrait"]';

async function openRoom(page: Page, width: number, height = 844) {
  await page.setViewportSize({ width, height });
  await unlockWithDefaults(page);
  // Google Fonts is unreachable in this sandbox; stub it so the strict console
  // assertion reports product errors only.
  await page.route(/fonts\.(googleapis|gstatic)\.com/, (route) =>
    route.fulfill({ status: 200, contentType: 'text/css', body: '' }));
  await page.goto('/');
  await prepareInteractiveApp(page);
  await page.getByTestId('home-map-entry').click();
  const room = page.locator(ROOM);
  await expect(room).toBeVisible();
  await expect(room).toHaveAttribute('data-art-state', 'ready', { timeout: 15000 });
  await expect.poll(async () => page.locator('.moonlit-room__stage').evaluate((el) => {
    const node = el as HTMLElement;
    const rect = node.getBoundingClientRect();
    return Math.abs(rect.width - node.offsetWidth) < 0.75 && Math.abs(rect.height - node.offsetHeight) < 0.75;
  })).toBe(true);
  return room;
}

async function openDialogue(page: Page) {
  await page.locator(RUNE).click();
  await expect(page.locator(DIALOGUE)).toBeVisible();
  await expect(page.locator(DIALOGUE)).toHaveCSS('opacity', '1');
}

async function layout(page: Page) {
  return page.evaluate(() => {
    const PORTRAIT_SELECTOR = '[data-testid="moonlit-room-portrait"]';
    const DIALOGUE_SELECTOR = '[data-testid="moonlit-room-dialogue"]';
    const RUNE_SELECTOR = '[data-testid="moonlit-room-rune"]';
    const box = (selector: string) => {
      const element = document.querySelector(selector);
      if (!element) return null;
      const rect = element.getBoundingClientRect();
      return {
        x: Math.round(rect.x), y: Math.round(rect.y),
        w: Math.round(rect.width), h: Math.round(rect.height),
        right: Math.round(rect.right), bottom: Math.round(rect.bottom),
      };
    };
    const overlap = (a: ReturnType<typeof box>, b: ReturnType<typeof box>) =>
      a && b
        ? Math.max(0, Math.min(a.right, b.right) - Math.max(a.x, b.x)) *
          Math.max(0, Math.min(a.bottom, b.bottom) - Math.max(a.y, b.y))
        : 0;
    const portraitElement = document.querySelector(PORTRAIT_SELECTOR);
    const image = portraitElement?.querySelector('img');
    const style = portraitElement ? getComputedStyle(portraitElement) : null;
    const stage = box('.moonlit-room__stage');
    const portrait = box(PORTRAIT_SELECTOR);
    const dialogue = box(DIALOGUE_SELECTOR);
    const line = box('[data-testid="moonlit-room-line"]');
    const options = box('.moonlit-room__options');
    const rune = box(RUNE_SELECTOR);
    const topAt = (x: number, y: number) => {
      const element = document.elementFromPoint(x, y);
      return element ? {
        tag: element.tagName,
        testId: element.getAttribute('data-testid'),
        inPortrait: Boolean(element.closest(PORTRAIT_SELECTOR)),
        inDialogue: Boolean(element.closest(DIALOGUE_SELECTOR)),
        inOptions: Boolean(element.closest('.moonlit-room__options')),
        inRune: Boolean(element.closest(RUNE_SELECTOR)),
      } : null;
    };
    return {
      stage, portrait, dialogue, line, options, rune,
      dataOpen: portraitElement?.getAttribute('data-open') ?? null,
      dataState: portraitElement?.getAttribute('data-portrait-state') ?? null,
      dataAsset: portraitElement?.getAttribute('data-portrait-asset') ?? null,
      opacity: style?.opacity ?? null,
      visibility: style?.visibility ?? null,
      pointerEvents: style?.pointerEvents ?? null,
      transitionDuration: style?.transitionDuration ?? null,
      transitionProperty: style?.transitionProperty ?? null,
      aspect: portrait ? +(portrait.w / portrait.h).toFixed(3) : null,
      natural: image instanceof HTMLImageElement ? `${image.naturalWidth}x${image.naturalHeight}` : null,
      complete: image instanceof HTMLImageElement ? image.complete : null,
      imageBox: image ? (() => {
        const rect = image.getBoundingClientRect();
        return { w: Math.round(rect.width), h: Math.round(rect.height), aspect: +(rect.width / rect.height).toFixed(3) };
      })() : null,
      rightRatio: portrait && stage ? +((portrait.right - stage.x) / stage.w).toFixed(3) : null,
      bottomGap: portrait && stage ? Math.round(stage.bottom - portrait.bottom) : null,
      overlapDialogue: overlap(portrait, dialogue),
      overlapOptions: overlap(portrait, options),
      overlapRune: overlap(portrait, rune),
      overflowX: document.documentElement.scrollWidth - document.documentElement.clientWidth,
      topOfLine: line ? topAt(line.x + line.w / 2, line.y + line.h / 2) : null,
      topOfOption: options ? topAt(options.x + options.w - 20, options.y + options.h / 2) : null,
      topOfRune: rune ? topAt(rune.x + rune.w / 2, rune.y + rune.h / 2) : null,
      // Sample inside the layer but away from the clipped left edge.
      topOfPortrait: portrait ? topAt(portrait.right - portrait.w * 0.2, portrait.y + portrait.h * 0.2) : null,
    };
  });
}

test.beforeAll(() => { mkdirSync(EVIDENCE, { recursive: true }); });

test.describe('Moonlit Room v0.1.2 portrait', () => {
  test('the portrait fades in with the dialogue and leaves with it', async ({ page }) => {
    const errors = collectErrors(page);
    await openRoom(page, 390);
    const closed = await layout(page);
    expect(closed.dataOpen).toBe('false');
    expect(closed.opacity).toBe('0');
    expect(closed.visibility).toBe('hidden');
    expect(closed.pointerEvents).toBe('none');

    await openDialogue(page);
    await page.waitForTimeout(420);
    const open = await layout(page);
    expect(open.dataOpen).toBe('true');
    expect(open.opacity).toBe('1');
    expect(open.visibility).toBe('visible');
    expect(open.dataAsset).toBe('dazed-pajamas');
    expect(open.natural).toBe('1199x1312');
    expect(open.complete).toBe(true);
    await page.screenshot({ path: `${EVIDENCE}/spec-390-portrait-open.png` });

    await page.keyboard.press('Escape');
    await expect(page.locator(DIALOGUE)).toHaveCount(0);
    await page.waitForTimeout(420);
    const after = await layout(page);
    expect(after.dataOpen).toBe('false');
    expect(after.opacity).toBe('0');
    expect(after.visibility).toBe('hidden');
    expectClean(errors.pageErrors, errors.consoleErrors);
  });

  // One viewport per test: re-using a page across four viewport switches leaves
  // Chromium with a stale composited layer, which makes the screenshot lie
  // while layout and hit-testing stay correct. A fresh page per width keeps the
  // evidence honest.
  for (const [width, height] of [[360, 844], [390, 844], [430, 932], [1440, 900]] as const) {
    test(`portrait sits below the room and clear of Rune at ${width}`, async ({ page, browserName }) => {
      const errors = collectErrors(page);
      await openRoom(page, width, height);
      await openDialogue(page);
      await page.waitForTimeout(600);
      const layoutNow = await layout(page);
      // The painted bitmap keeps the 1199:1312 aspect; the slot may be narrower
      // so the figure can stand taller than the caption without crushing it.
      expect(layoutNow.imageBox?.aspect).toBeGreaterThan(0.90);
      expect(layoutNow.imageBox?.aspect).toBeLessThan(0.93);
      // Layout C: the bust sits in the panel under the room, left of the caption.
      expect(layoutNow.portrait!.x).toBeGreaterThanOrEqual(layoutNow.stage!.x - 1);
      expect(layoutNow.portrait!.right).toBeLessThanOrEqual(layoutNow.stage!.right + 1);
      expect(layoutNow.rightRatio!).toBeLessThanOrEqual(0.78);
      expect(layoutNow.portrait!.y, `portrait is below the stage at ${width}`).toBeGreaterThanOrEqual(layoutNow.stage!.bottom - 2);
      expect(layoutNow.portrait!.y).toBeGreaterThanOrEqual(layoutNow.rune!.y + layoutNow.rune!.h * 0.54);
      expect(layoutNow.overflowX).toBeLessThanOrEqual(0);
      expect(layoutNow.portrait!.h).toBeGreaterThanOrEqual(150);
      expect(layoutNow.portrait!.w, `bust keeps a visible width at ${width}`).toBeGreaterThanOrEqual(140);
      await page.screenshot({ path: `${EVIDENCE}/${browserName}-${width}-portrait-spec.png` });
      expectClean(errors.pageErrors, errors.consoleErrors);
    });
  }

  test('the portrait sits beside the caption bar and never eats the line or options', async ({ page }) => {
    const errors = collectErrors(page);
    await openRoom(page, 390);
    await openDialogue(page);
    await page.waitForTimeout(420);
    const layoutNow = await layout(page);

    // Lower half tucks behind the bar: geometric overlap is intended, but the
    // bar paints above it and receives the pointer.
    // Layout C: portrait and caption sit side by side under the room.
    expect(layoutNow.topOfLine?.inDialogue).toBe(true);
    expect(layoutNow.topOfOption?.inOptions).toBe(true);
    expect(layoutNow.topOfLine?.inPortrait).toBe(false);
    expect(layoutNow.topOfOption?.inPortrait).toBe(false);

    // The layer itself never receives pointer events.
    expect(layoutNow.pointerEvents).toBe('none');
    expect(layoutNow.topOfPortrait?.inPortrait).toBe(false);

    // Options keep their own layer above the bar (whatever the overlap, the
    // chip itself is the paint target).
    expect(layoutNow.topOfOption?.tag).toBeTruthy();
    expectClean(errors.pageErrors, errors.consoleErrors);
  });

  test('the scene Rune and the camera stay interactive while the portrait is open', async ({ page }) => {
    const errors = collectErrors(page);
    const room = await openRoom(page, 390);
    const before = await layout(page);
    expect(before.topOfRune?.inRune).toBe(true);

    await openDialogue(page);
    await page.waitForTimeout(420);
    const layoutNow = await layout(page);
    expect(layoutNow.topOfRune?.inRune, 'Rune hit point must not be covered').toBe(true);

    // Close, zoom so the camera can pan, drag, then reopen from the pixel Rune.
    await page.keyboard.press('Escape');
    await expect(page.locator(DIALOGUE)).toHaveCount(0);
    await page.getByRole('button', { name: '放大場景' }).click();
    const stage = layoutNow.stage!;
    const beforeRune = (await layout(page)).rune!.x;
    // Drag from open floor on the left; the centre now belongs to furniture hotspots.
    await page.mouse.move(stage.x + stage.w * 0.25, stage.y + stage.h * 0.60);
    await page.mouse.down();
    await page.mouse.move(stage.x + stage.w * 0.25 - 90, stage.y + stage.h * 0.60, { steps: 8 });
    await page.mouse.up();
    await expect.poll(async () => (await layout(page)).rune!.x).not.toBe(beforeRune);

    await page.locator(RUNE).click();
    await expect(page.locator(DIALOGUE)).toBeVisible();
    await expect(page.locator(PORTRAIT)).toHaveAttribute('data-open', 'true');
    expectClean(errors.pageErrors, errors.consoleErrors);
  });

  test('neutral, talking and headpat share the approved asset honestly', async ({ page }) => {
    const errors = collectErrors(page);
    await openRoom(page, 390);
    await openDialogue(page);
    await page.waitForTimeout(700); // gesture settles back to idle → neutral
    const neutral = await layout(page);
    expect(neutral.dataState).toBe('neutral');
    expect(neutral.dataAsset).toBe('dazed-pajamas');

    const dialogue = page.locator(DIALOGUE);
    await dialogue.getByRole('button', { name: '聊聊天' }).click();
    await expect(page.locator(PORTRAIT)).toHaveAttribute('data-portrait-state', 'talking');
    await expect(page.locator(PORTRAIT)).toHaveAttribute('data-portrait-asset', 'dazed-pajamas');

    await dialogue.getByRole('button', { name: '摸摸頭' }).click();
    await expect(page.locator(PORTRAIT)).toHaveAttribute('data-portrait-state', 'headpat');
    await expect(page.locator(PORTRAIT)).toHaveAttribute('data-portrait-asset', 'dazed-pajamas');
    // Same bitmap: no fake expression art is claimed.
    const headpat = await layout(page);
    expect(headpat.natural).toBe(neutral.natural);
    expect(headpat.dataAsset).toBe('dazed-pajamas');
    expectClean(errors.pageErrors, errors.consoleErrors);
  });

  test('reduced motion snaps the portrait in and out', async ({ page, browserName }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    if (browserName === 'chromium') {
      const client = await page.context().newCDPSession(page);
      await client.send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-transparency', value: 'reduce' }] });
    }
    const errors = collectErrors(page);
    await openRoom(page, 390);
    await openDialogue(page);
    const style = await layout(page);
    // No fade: the layer switches instantly.
    expect(style.transitionProperty === 'none' || style.transitionDuration === '0s').toBe(true);
    expect(style.opacity).toBe('1');
    expect(style.visibility).toBe('visible');
    await page.keyboard.press('Escape');
    await page.waitForTimeout(60);
    const closed = await layout(page);
    expect(closed.opacity).toBe('0');
    expect(closed.visibility).toBe('hidden');
    await page.screenshot({ path: `${EVIDENCE}/${browserName}-390-portrait-reduced-spec.png` });
    expectClean(errors.pageErrors, errors.consoleErrors);
  });
});
