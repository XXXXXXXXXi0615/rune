import { expect, test, type Page } from '@playwright/test';
import { mkdirSync } from 'node:fs';
import { collectErrors, expectClean, prepareInteractiveApp, unlockWithDefaults } from './helpers/unlock';

/**
 * Moonlit Room v0.1.1 — Galgame dialogue refinement.
 *
 * Layout C reopen 2026-11-16: the caption bar and options sit below the
 * loft-aspect stage, not over it.
 *
 * Scope: the dialogue presentation only. Camera, artwork, actor anchoring and
 * the world-map rollback stay on their v0.1 contract and are re-checked by
 * `moonlit-room-v01.spec.ts`, which must keep passing unchanged.
 */

const EVIDENCE = 'docs/reports/evidence/moonlit-room-v011';
const ROOM = '[data-testid="moonlit-room"]';
const RUNE = '[data-testid="moonlit-room-rune"]';
const DIALOGUE = '[data-testid="moonlit-room-dialogue"]';
const LINE = '[data-testid="moonlit-room-line"]';
const OPTIONS = '.moonlit-room__options';

const LONG_LINE =
  '今晚的月光剛好落在鋼琴蓋上，灰塵在光裡慢慢浮起來，像有人把一整天的雜音都收進了這個房間。你可以什麼都不說，也可以把還沒做完的事一件一件放下來；沙發那一側的毯子是乾淨的，水壺還溫著，窗外的城市會亮到很晚。要是累了就先坐著，我在這裡，不會走。';

async function openRoom(page: Page, width: number, height = 844) {
  await page.setViewportSize({ width, height });
  await unlockWithDefaults(page);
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
  await page.locator(RUNE).click();
  await expect(page.locator(DIALOGUE)).toBeVisible();
  // Let mr-rise settle before measuring.
  await expect(page.locator(DIALOGUE)).toHaveCSS('opacity', '1');
  return room;
}

async function layout(page: Page) {
  return page.evaluate(() => {
    // Selectors must be inline: this callback runs in the page realm and does
    // not close over module-scope constants.
    const RUNE_SELECTOR = '[data-testid="moonlit-room-rune"]';
    const DIALOGUE_SELECTOR = '[data-testid="moonlit-room-dialogue"]';
    const LINE_SELECTOR = '[data-testid="moonlit-room-line"]';
    const OPTIONS_SELECTOR = '.moonlit-room__options';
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
    const line = document.querySelector(LINE_SELECTOR) as HTMLElement | null;
    const buttons = [...document.querySelectorAll(`${OPTIONS_SELECTOR} button`)] as HTMLButtonElement[];
    return {
      stage: box('.moonlit-room__stage'),
      rune: box(RUNE_SELECTOR),
      dialogue: box(DIALOGUE_SELECTOR),
      options: box(OPTIONS_SELECTOR),
      name: box('.moonlit-room__name'),
      avatar: box('.moonlit-room__avatar'),
      line: box(LINE_SELECTOR),
      portraitCount: document.querySelectorAll('.moonlit-room__portrait').length,
      avatarCount: document.querySelectorAll('.moonlit-room__avatar').length,
      overlapRuneDialogue: overlap(box(RUNE_SELECTOR), box(DIALOGUE_SELECTOR)),
      overlapRuneOptions: overlap(box(RUNE_SELECTOR), box(OPTIONS_SELECTOR)),
      overflowX: document.documentElement.scrollWidth - document.documentElement.clientWidth,
      optionsButtons: buttons.map((button) => {
        const rect = button.getBoundingClientRect();
        return {
          label: button.textContent?.trim() ?? '',
          x: Math.round(rect.x), right: Math.round(rect.right),
          w: Math.round(rect.width), h: Math.round(rect.height),
        };
      }),
      lineStyle: line ? {
        overflowY: getComputedStyle(line).overflowY,
        scrollHeight: line.scrollHeight,
        clientHeight: line.clientHeight,
        scrollTop: line.scrollTop,
        textLength: line.textContent?.length ?? 0,
      } : null,
    };
  });
}

test.beforeAll(() => { mkdirSync(EVIDENCE, { recursive: true }); });

test.describe('Moonlit Room v0.1.1 dialogue', () => {
  test('the caption bar sits below the loft-aspect stage at every width', async ({ page, browserName }) => {
    const errors = collectErrors(page);
    for (const [width, height] of [[360, 844], [390, 844], [430, 932], [1440, 900]] as const) {
      await openRoom(page, width, height);
      const layoutNow = await layout(page);
      const { stage, dialogue, name, line } = layoutNow;
      expect(stage && dialogue && name && line).toBeTruthy();
      if (!stage || !dialogue || !name || !line) continue;

      // Layout C: the bar lives under the room, not over it.
      expect(dialogue.y, `bar is below the stage at ${width}`).toBeGreaterThanOrEqual(stage.bottom - 2);
      expect(stage.right - dialogue.right, `right inset at ${width}`).toBeLessThanOrEqual(14);
      expect(dialogue.w, `bar has usable width at ${width}`).toBeGreaterThan(160);

      // Name plate sits above the horizontal paragraph.
      expect(name.bottom, `name above line at ${width}`).toBeLessThanOrEqual(line.y + 1);
      expect(line.w / dialogue.w, `line uses the bar width at ${width}`).toBeGreaterThan(0.7);

      // The circular header avatar is gone; the name plate remains.
      expect(layoutNow.avatarCount).toBe(0);
      expect(layoutNow.avatar).toBeNull();

      expect(layoutNow.overflowX, `overflow at ${width}`).toBeLessThanOrEqual(0);
      await page.screenshot({ path: `${EVIDENCE}/${browserName}-${width}-caption.png` });
    }
    expectClean(errors.pageErrors, errors.consoleErrors);
  });

  test('options float on their own rail and never cover Rune', async ({ page }) => {
    const errors = collectErrors(page);
    await openRoom(page, 390);
    const layoutNow = await layout(page);
    const { stage, rune, dialogue, options } = layoutNow;
    expect(stage && rune && dialogue && options).toBeTruthy();

    // Layout C: options sit inside the caption card, still never over Rune.
    expect(options!.y).toBeGreaterThanOrEqual(dialogue!.y - 1);
    expect(options!.bottom).toBeLessThanOrEqual(layoutNow.line!.y + 1);
    expect(layoutNow.overlapRuneDialogue).toBe(0);
    expect(layoutNow.overlapRuneOptions).toBe(0);
    expect(options!.x).toBeGreaterThanOrEqual(stage!.x);
    expect(options!.right).toBeLessThanOrEqual(stage!.right + 1);

    expect(layoutNow.optionsButtons.map((button) => button.label)).toEqual(['聊聊天', '摸摸頭', '先看看房間']);
    for (const button of layoutNow.optionsButtons) {
      expect(button.h, `${button.label} tap height`).toBeGreaterThanOrEqual(34);
    }
    expectClean(errors.pageErrors, errors.consoleErrors);
  });

  test('a long line scrolls inside the bar instead of growing over Rune', async ({ page, browserName }) => {
    const errors = collectErrors(page);
    await openRoom(page, 390);
    const before = await layout(page);

    await page.evaluate((text) => {
      const line = document.querySelector('[data-testid="moonlit-room-line"]');
      if (line) line.textContent = text;
    }, LONG_LINE);
    await page.waitForTimeout(120);
    const after = await layout(page);

    expect(after.lineStyle!.textLength).toBeGreaterThan(100);
    expect(after.lineStyle!.overflowY).toBe('auto');
    expect(after.lineStyle!.scrollHeight).toBeGreaterThan(after.lineStyle!.clientHeight + 8);
    // The bar may grow to its 4-line cap, never beyond it.
    expect(after.dialogue!.h).toBeLessThanOrEqual(280);
    expect(after.dialogue!.h).toBeGreaterThan(before.dialogue!.h);
    // Rune stays clear even with the longest accepted line.
    expect(after.overlapRuneDialogue).toBe(0);
    expect(after.overlapRuneOptions).toBe(0);

    // The region really scrolls (no clipped, unreachable text).
    const scrolled = await page.evaluate(() => {
      const line = document.querySelector('[data-testid="moonlit-room-line"]') as HTMLElement | null;
      if (!line) return -1;
      line.scrollTop = line.scrollHeight;
      return line.scrollTop;
    });
    expect(scrolled).toBeGreaterThan(0);

    await page.screenshot({ path: `${EVIDENCE}/${browserName}-390-longtext-spec.png` });
    // Injecting a long line can trigger a benign Chrome ResizeObserver warning
    // when the below-room panel relayouts; it is not a product error.
    const benign = /ResizeObserver loop completed with undelivered notifications/;
    expectClean(
      errors.pageErrors.filter((text) => !benign.test(text)),
      errors.consoleErrors.filter((text) => !benign.test(text)),
    );
  });

  test('chat, headpat, look-around, close and Escape keep working from the new bar', async ({ page }) => {
    const errors = collectErrors(page);
    const room = await openRoom(page, 390);
    const dialogue = page.locator(DIALOGUE);
    const line = page.locator(LINE);

    const greeting = await line.innerText();
    expect(greeting.length).toBeGreaterThan(6);

    await dialogue.getByRole('button', { name: '聊聊天' }).click();
    await expect(line).not.toHaveText(greeting);

    await dialogue.getByRole('button', { name: '摸摸頭' }).click();
    await expect(room).toHaveAttribute('data-mood', 'headpat');
    await expect(page.locator('.moonlit-room__sparkle')).toHaveCount(1);

    // Keyboard: the rail is reachable and activates with Enter.
    const chat = dialogue.getByRole('button', { name: '聊聊天' });
    await chat.focus();
    await expect(chat).toBeFocused();
    const beforeKeyboard = await line.innerText();
    await page.keyboard.press('Enter');
    await expect(line).not.toHaveText(beforeKeyboard);

    await dialogue.getByRole('button', { name: '先看看房間' }).click();
    await expect(dialogue).toHaveCount(0);
    await expect(page.locator(RUNE)).toBeFocused();

    await page.locator(RUNE).click();
    await expect(dialogue).toBeVisible();
    await dialogue.getByRole('button', { name: '結束對話' }).click();
    await expect(dialogue).toHaveCount(0);
    await expect(page.locator(RUNE)).toBeFocused();

    await page.locator(RUNE).click();
    await expect(dialogue).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(dialogue).toHaveCount(0);
    await expect(page.locator(ROOM)).toBeVisible();
    expectClean(errors.pageErrors, errors.consoleErrors);
  });

  test('reduced motion and transparency keep the bar opaque and still', async ({ page, browserName }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    if (browserName === 'chromium') {
      const client = await page.context().newCDPSession(page);
      await client.send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-transparency', value: 'reduce' }] });
    }
    const errors = collectErrors(page);
    await openRoom(page, 390);
    const style = await page.locator(DIALOGUE).evaluate((element) => {
      const computed = getComputedStyle(element);
      const chip = document.querySelector('.moonlit-room__options button');
      return {
        animation: computed.animationName,
        background: computed.backgroundColor,
        filter: computed.backdropFilter,
        chipBackground: chip ? getComputedStyle(chip).backgroundColor : null,
      };
    });
    expect(style.animation).toBe('none');
    if (browserName === 'chromium') {
      expect(style.background).toBe('rgb(26, 32, 56)');
      expect(style.filter === 'none' || style.filter === '').toBe(true);
      expect(style.chipBackground).toBe('rgb(26, 32, 56)');
    }
    await page.screenshot({ path: `${EVIDENCE}/${browserName}-390-reduced-spec.png` });
    expectClean(errors.pageErrors, errors.consoleErrors);
  });

  test('at 360 the option rail stacks vertically beside the portrait', async ({ page }) => {
    const errors = collectErrors(page);
    await openRoom(page, 360);
    const layoutNow = await layout(page);
    const { stage, dialogue, options } = layoutNow;
    expect(stage && dialogue && options).toBeTruthy();

    expect(options!.y).toBeGreaterThanOrEqual(dialogue!.y - 1);
    expect(options!.bottom).toBeLessThanOrEqual(layoutNow.line!.y + 1);
    for (const button of layoutNow.optionsButtons) {
      expect(button.x, `${button.label} left edge`).toBeGreaterThanOrEqual(stage!.x + 6);
      expect(button.right, `${button.label} right edge`).toBeLessThanOrEqual(stage!.right - 6);
      expect(button.h, `${button.label} tap height`).toBeGreaterThanOrEqual(30);
      expect(button.w, `${button.label} stays legible`).toBeGreaterThanOrEqual(60);
    }
    expect(layoutNow.optionsButtons).toHaveLength(3);
    // v0.1.2 final: a vertical rail — three rows, top to bottom, right-aligned.
    const rails = await page.locator(`${OPTIONS} button`).evaluateAll((buttons) =>
      buttons.map((button) => {
        const rect = button.getBoundingClientRect();
        return { y: Math.round(rect.y), right: Math.round(rect.right) };
      }));
    expect(rails).toHaveLength(3);
    expect(rails[1].y, 'second row below first').toBeGreaterThan(rails[0].y);
    expect(rails[2].y, 'third row below second').toBeGreaterThan(rails[1].y);
    expect(new Set(rails.map((rail) => rail.right)).size, 'chips share the right edge').toBe(1);
    // The line keeps its readable height; options never eat it.
    expect(layoutNow.line!.h).toBeGreaterThanOrEqual(34);
    expect(layoutNow.overlapRuneDialogue).toBe(0);
    expect(layoutNow.overlapRuneOptions).toBe(0);
    expectClean(errors.pageErrors, errors.consoleErrors);
  });
});
