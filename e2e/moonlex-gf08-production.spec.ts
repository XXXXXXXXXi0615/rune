import { test, expect, type Page } from '@playwright/test';
import { mkdirSync, writeFileSync } from 'node:fs';
import { unlockWithDefaults, prepareInteractiveApp } from './helpers/unlock';

const OUT = 'docs/reports/evidence/moonlex-gf08-production';
const REFINEMENT_OUT = 'docs/reports/evidence/moonlex-drag-card-stack';
const KEY = 'lunartide-moonlex-v1';
const entries = Array.from({ length: 8 }, (_, index) => ({
  id: `gf08-${index}`,
  language: index % 2 ? 'ja' : 'en',
  term: index % 2 ? `合成詞${index}` : `synthetic-${index}`,
  reading: index % 2 ? `ごうせい${index}` : undefined,
  phonetic: index % 2 ? undefined : `/synthetic-${index}/`,
  meanings: [`合成測試詞義 ${index}`],
  example: `Synthetic example ${index}.`,
  exampleTranslation: `合成測試例句 ${index}。`,
  tags: ['synthetic'], difficulty: 2, mastery: index < 3 ? 'new' : 'learning',
  favorite: index === 1 || index === 2, notes: '', source: { type: 'manual' },
  createdAt: 1700000000000 + index, updatedAt: 1700000000000 + index,
}));
const fixture = JSON.stringify({ version: 2, state: { schemaVersion: 2, entries, practiceRecords: [], selectedEntryId: null, languageFilter: 'all', practiceDifficulty: 2 } });

/**
 * External webfonts are not part of the product contract and the test runner has
 * no guaranteed network. Stub the two Google Fonts hosts deterministically
 * (empty CSS / empty font body) instead of filtering console errors by text, so
 * the error assertion below stays strict: any real application error fails.
 */
async function stubExternalFonts(page: Page) {
  await page.route('**://fonts.googleapis.com/**', route => route.fulfill({ status: 200, contentType: 'text/css', body: '' }));
  await page.route('**://fonts.gstatic.com/**', route => route.fulfill({ status: 200, contentType: 'font/woff2', body: '' }));
}

async function boot(page: Page, width: number, height: number, theme: 'light' | 'dark') {
  await stubExternalFonts(page);
  await unlockWithDefaults(page);
  await page.addInitScript(({ key, raw }) => {
    if (localStorage.getItem(key) === null) localStorage.setItem(key, raw);
  }, { key: KEY, raw: fixture });
  await page.setViewportSize({ width, height });
  await page.goto('/moonlex');
  await prepareInteractiveApp(page);
  // Unified folders: the legacy collage has no daily entry any more, so GF-08 drives it
  // through its compat deep link. No drag, hit-region or geometry assertion is relaxed.
  await page.goto('/moonlex?view=collage');
  await prepareInteractiveApp(page);
  await expect(page.locator('.mlx-collage .mlx-folder')).toHaveCount(6);
  await collageSettled(page);
  const current = await page.locator('html').getAttribute('data-theme');
  if (current !== theme) await page.getByRole('button', { name: theme === 'light' ? '切換至淺色模式' : '切換至深色模式' }).click();
}

/**
 * The collage flies its folders in on mount (~360ms). Measure and drag only
 * once all six boxes are identical across two consecutive frames.
 */
async function collageSettled(page: Page) {
  await expect.poll(async () => page.evaluate(async () => {
    const read = () => [...document.querySelectorAll<HTMLElement>('.mlx-folder')].map(el => {
      const r = el.getBoundingClientRect();
      return [r.left, r.top, r.right, r.bottom].map(v => Math.round(v * 2) / 2).join(',');
    }).join('|');
    const first = read();
    await new Promise<void>(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve())));
    return read() === first ? 'stable' : 'moving';
  }), { timeout: 15_000 }).toBe('stable');
}

/**
 * Layout can still move after `data-mode="review"` (visualViewport settle, dock
 * resize). Measure only once the box is identical across two consecutive
 * animation frames — an observable condition, not a fixed sleep.
 */
async function settledBox(locator: import('@playwright/test').Locator) {
  let previous: { x: number; y: number; width: number; height: number } | null = null;
  for (let attempt = 0; attempt < 60; attempt++) {
    await locator.evaluate(() => new Promise<void>(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve()))));
    const box = await locator.evaluate(el => { const r = el.getBoundingClientRect(); return { x: r.x, y: r.y, width: r.width, height: r.height }; });
    if (previous && Math.abs(box.x - previous.x) < 0.5 && Math.abs(box.y - previous.y) < 0.5 && Math.abs(box.width - previous.width) < 0.5 && Math.abs(box.height - previous.height) < 0.5) return box;
    previous = box;
  }
  throw new Error('card layout never settled');
}

test.describe('GF-08 production collage', () => {
  test.beforeAll(() => { mkdirSync(OUT, { recursive: true }); mkdirSync(REFINEMENT_OUT, { recursive: true }); });

  for (const viewport of [
    { name: '360', width: 360, height: 800 },
    { name: '390', width: 390, height: 844 },
    { name: '430', width: 430, height: 932 },
    { name: 'desktop', width: 1280, height: 900 },
  ]) {
    test(`${viewport.name} shows a bounded six-folder collage`, async ({ page, browserName }) => {
      const errors: string[] = [];
      page.on('pageerror', error => errors.push(error.message));
      page.on('console', message => { if (message.type() === 'error') errors.push(`${message.text()} @ ${message.location().url}`); });
      await boot(page, viewport.width, viewport.height, 'dark');
      await expect(page.locator('.mlx-position-dots')).toHaveCount(0);
      await expect(page.locator('.mlx-folder[data-folder-id="all"]')).toHaveAttribute('aria-label', /8 個詞彙/);
      const geometry = await page.locator('.mlx-collage').evaluate((root) => {
        const stage = root.getBoundingClientRect();
        const folders = [...root.querySelectorAll<HTMLElement>('.mlx-folder')].map(folder => {
          const rect = folder.getBoundingClientRect();
          return { id: folder.dataset.folderId, left: rect.left, right: rect.right, top: rect.top, bottom: rect.bottom, z: Number(getComputedStyle(folder).zIndex) };
        });
        let overlaps = 0;
        for (let i = 0; i < folders.length; i++) for (let j = i + 1; j < folders.length; j++) {
          const a = folders[i]!, b = folders[j]!;
          if (Math.min(a.right, b.right) > Math.max(a.left, b.left) && Math.min(a.bottom, b.bottom) > Math.max(a.top, b.top)) overlaps++;
        }
        return { stage: { left: stage.left, right: stage.right, top: stage.top, bottom: stage.bottom }, folders, overlaps, overflow: document.documentElement.scrollWidth - innerWidth };
      });
      expect(geometry.folders).toHaveLength(6);
      expect(geometry.overlaps).toBeGreaterThanOrEqual(3);
      expect(geometry.overflow).toBeLessThanOrEqual(0);
      for (const folder of geometry.folders) {
        expect(folder.left).toBeGreaterThanOrEqual(geometry.stage.left - 1);
        expect(folder.right).toBeLessThanOrEqual(geometry.stage.right + 1);
        expect(folder.top).toBeGreaterThanOrEqual(geometry.stage.top - 1);
        expect(folder.bottom).toBeLessThanOrEqual(geometry.stage.bottom + 1);
      }
      await page.locator('[data-folder-id="all"]').hover();
      await expect.poll(() => page.locator('[data-folder-id="all"]').evaluate(element => Number(getComputedStyle(element).zIndex))).toBe(90);
      await page.screenshot({ path: `${OUT}/${browserName}-${viewport.name}-dark.png`, fullPage: false });
      writeFileSync(`${OUT}/${browserName}-${viewport.name}-runtime.json`, JSON.stringify({ consoleErrors: errors, overlaps: geometry.overlaps, overflow: geometry.overflow, folders: geometry.folders.length }, null, 2));
      expect(errors).toEqual([]);
    });
  }

  test('all six canonical folders open and return without click-through', async ({ page, browserName }) => {
    await boot(page, 390, 844, 'light');
    for (const id of ['today', 'starred', 'review', 'all', 'en', 'ja']) {
      const folder = page.locator(`[data-folder-id="${id}"]`);
      await folder.focus();
      await page.keyboard.press('Enter');
      await expect(page.locator('.s1-portal .s1-card')).toBeVisible();
      await page.locator('.s1-portal .mlx-back').click();
      await expect(page.locator('.s1-portal')).toHaveCount(0);
      await expect(folder).toBeFocused();
    }
    await page.screenshot({ path: `${OUT}/${browserName}-390-light.png`, fullPage: false });
  });

  test('favorite and practice writes stay on the canonical store across reload', async ({ page }) => {
    await boot(page, 390, 844, 'dark');
    const folder = page.locator('[data-folder-id="all"]');
    await folder.click();
    await expect(page.locator('.s1-study')).toHaveAttribute('data-mode', 'review');
    const hintClose = page.getByRole('button', { name: '關閉手勢提示' });
    await expect(hintClose).toBeVisible();
    await hintClose.click();
    const star = page.locator('.s1-portal .mlx-star');
    await expect(star).toHaveAttribute('aria-pressed', 'false');
    await star.click();
    await expect(star).toHaveAttribute('aria-pressed', 'true');
    await page.locator('.s1-portal .mlx-positive').click();
    await page.locator('.s1-portal .mlx-back').click();
    await expect.poll(() => page.evaluate(key => JSON.parse(localStorage.getItem(key)!).state.practiceRecords.length, KEY)).toBe(1);
    await page.goto('/moonlex?view=collage');
    await prepareInteractiveApp(page);
    await page.locator('[data-folder-id="all"]').click();
    await expect(page.locator('.s1-portal .mlx-star')).toHaveAttribute('aria-pressed', 'true');
  });

  test('all six folders move with real pointer input, stay openable, and reset', async ({ page, browserName }) => {
    await boot(page, 390, 844, 'dark');
    const ids = ['today', 'starred', 'review', 'all', 'en', 'ja'];
    const readOffset = (id: string) => page.locator(`[data-folder-id="${id}"]`).evaluate(el => ({
      x: Number.parseFloat((el as HTMLElement).style.getPropertyValue('--mlx-drag-x')) || 0,
      y: Number.parseFloat((el as HTMLElement).style.getPropertyValue('--mlx-drag-y')) || 0,
    }));
    const moved: Record<string, { x: number; y: number }> = {};
    const dragVectors: Record<string, { x: number; y: number }> = {
      today: { x: -28, y: -16 }, starred: { x: 28, y: -16 },
      review: { x: -28, y: 0 }, all: { x: 28, y: 0 },
      en: { x: -28, y: 16 }, ja: { x: 0, y: 28 },
    };

    // Real pointer input: no dispatchEvent shortcuts, so capture/hit-testing/clamping all run for real.
    // The collage intentionally overlaps, so start from a point actually owned by
    // this folder rather than assuming its geometric centre is on top.
    for (const [index, id] of ids.entries()) {
      if (index > 0) {
        await page.goto('/moonlex?view=collage');
        await prepareInteractiveApp(page);
        await expect(page.locator('.mlx-collage .mlx-folder')).toHaveCount(6);
        await collageSettled(page);
      }
      const folder = page.locator(`[data-folder-id="${id}"]`);
      const point = await folder.evaluate(el => {
        const rect = el.getBoundingClientRect();
        // Stay inside .mlx-folder-hit (inset 20% top / 6% sides / 7% bottom): an
        // edge-exact point is float-rounded out of the folder by WebKit's event
        // hit test even though elementFromPoint still reports it, and points
        // above the inset open nothing.
        for (let iy = 25; iy <= 75; iy += 5) for (let ix = 25; ix <= 75; ix += 5) {
          const x = rect.left + (rect.width * ix) / 100, y = rect.top + (rect.height * iy) / 100;
          const hit = document.elementFromPoint(x, y);
          if (hit && (hit === el || el.contains(hit))) return { x, y };
        }
        return null;
      });
      expect(point, `${id} has no pointer-owned point`).not.toBeNull();
      const { x: dx, y: dy } = dragVectors[id]!;
      await page.mouse.move(point!.x, point!.y);
      await expect.poll(() => folder.evaluate(element => Number(getComputedStyle(element).zIndex))).toBe(90);
      await page.mouse.down();
      await page.mouse.move(point!.x + dx, point!.y + dy, { steps: 10 });
      await page.mouse.up();
      const offset = await readOffset(id);
      expect(Math.hypot(offset.x, offset.y), `${id} must move beyond the drag threshold`).toBeGreaterThan(7);
      moved[id] = offset;
      // A drag must never be read as a tap.
      await expect(page.locator('.s1-portal')).toHaveCount(0);
      // Verify each folder from the same canonical layout. Accumulating six
      // offsets changes the later collision geometry and measures a different
      // condition from "can this folder be dragged?".
      if (index < ids.length - 1) {
        const reset = page.getByRole('button', { name: '恢復預設排列' });
        await reset.click();
        await expect(reset).toBeDisabled();
      }
    }
    await page.screenshot({ path: `${REFINEMENT_OUT}/${browserName}-390-dragged.png`, fullPage: false });
    writeFileSync(`${REFINEMENT_OUT}/${browserName}-390-drag.json`, JSON.stringify({ moved }, null, 2));
    await page.getByRole('button', { name: '恢復預設排列' }).click();

    // Every folder is still operable after being moved and overlapping its neighbours.
    for (const id of ids) {
      const folder = page.locator(`[data-folder-id="${id}"]`);
      await folder.focus();
      await page.keyboard.press('Enter');
      await expect(page.locator('.s1-portal .s1-card')).toBeVisible();
      await page.locator('.s1-portal .mlx-back').click();
      await expect(page.locator('.s1-portal')).toHaveCount(0);
    }

    // Deep overlap must leave the folder operable, whichever way the guard
    // resolves it: its own centre still hit-tests to itself and it opens.
    const corner = page.locator('[data-folder-id="ja"]');
    const cornerBox = (await corner.boundingBox())!;
    await page.mouse.move(cornerBox.x + cornerBox.width / 2, cornerBox.y + cornerBox.height / 2);
    await page.mouse.down();
    await page.mouse.move(cornerBox.x + cornerBox.width / 2 - 120, cornerBox.y + cornerBox.height / 2 + 160, { steps: 12 });
    await page.mouse.up();
    const usable = await corner.evaluate(el => {
      const rect = el.getBoundingClientRect();
      const hit = document.elementFromPoint(rect.left + rect.width / 2, rect.top + rect.height / 2);
      return hit === el || el.contains(hit);
    });
    expect(usable, 'an overlapping folder must stay hit-testable').toBe(true);
    await corner.focus();
    await page.keyboard.press('Enter');
    await expect(page.locator('.s1-portal .s1-card')).toBeVisible();
    await page.locator('.s1-portal .mlx-back').click();
    await expect(page.locator('.s1-portal')).toHaveCount(0);

    const reset = page.getByRole('button', { name: '恢復預設排列' });
    await expect(reset).toBeEnabled();
    await reset.click();
    await expect(reset).toBeDisabled();
    for (const id of ids) await expect.poll(() => readOffset(id)).toEqual({ x: 0, y: 0 });
    await page.locator('[data-folder-id="all"]').click();
    await expect(page.locator('.s1-portal .s1-card')).toBeVisible();
  });

  test('touch requires a long press before a folder moves', async ({ page }) => {
    await boot(page, 390, 844, 'dark');
    const folder = page.locator('[data-folder-id="today"]');
    const box = await folder.boundingBox();
    if (!box) throw new Error('Missing touch folder geometry');
    const x = box.x + box.width / 2, y = box.y + box.height / 2;
    const emitTouch = (type: 'pointerdown' | 'pointermove' | 'pointerup', pointerId: number, clientX: number, clientY: number) => folder.evaluate((el, event) => {
      el.dispatchEvent(new PointerEvent(event.type, {
        bubbles: true, cancelable: true, pointerId: event.pointerId,
        pointerType: 'touch', isPrimary: true, button: 0,
        buttons: event.type === 'pointerup' ? 0 : 1,
        clientX: event.clientX, clientY: event.clientY,
      }));
    }, { type, pointerId, clientX, clientY });
    await emitTouch('pointerdown', 71, x, y);
    await emitTouch('pointermove', 71, x + 10, y + 18);
    await expect(page.locator('.mlx-collage')).not.toHaveAttribute('data-dragging', 'today');
    await emitTouch('pointerup', 71, x + 10, y + 18);
    await emitTouch('pointerdown', 72, x, y);
    await page.waitForTimeout(380);
    await expect(page.locator('.mlx-collage')).toHaveAttribute('data-dragging', 'today');
    await emitTouch('pointermove', 72, x - 22, y - 12);
    await emitTouch('pointerup', 72, x - 22, y - 12);
    await expect(page.locator('.s1-portal')).toHaveCount(0);
    await expect(page.getByRole('button', { name: '恢復預設排列' })).toBeEnabled();
  });

  test('compact three-card deck exposes all eight words and details', async ({ page, browserName }) => {
    await boot(page, 390, 844, 'light');
    await page.locator('[data-folder-id="all"]').click();
    await expect(page.locator('.s1-study')).toHaveAttribute('data-mode','review');
    await expect(page.locator('.s1-review-summary')).toContainText('全部詞彙');
    await expect(page.locator('.s1-review-progress')).toContainText('1 / 8');
    const size = await settledBox(page.locator('.s1-card-area'));
    expect(size.width).toBeGreaterThanOrEqual(280); expect(size.width).toBeLessThanOrEqual(330);
    expect(size.height).toBeGreaterThanOrEqual(300); expect(size.height).toBeLessThanOrEqual(390);
    // Contract from reviewLayout(): width = min(wanted ≤ 330, height / 1.05).
    expect(size.height).toBeGreaterThanOrEqual(size.width * 1.05 - 1);
    const shell = await page.locator('.s1-review-shell').evaluate(el => el.getBoundingClientRect().toJSON());
    expect(size.x).toBeGreaterThanOrEqual(shell.x - 1);
    expect(size.x + size.width).toBeLessThanOrEqual(shell.x + shell.width + 1);
    await expect(page.locator('.s1-card-area .s1-ghost')).toHaveCount(2);
    // The stack must actually read as a stack: two ghosts behind the card, each
    // offset further down, and the card paints above both.
    const stack = await page.locator('.s1-card-area').evaluate(area => {
      const card = area.querySelector('.s1-card')!.getBoundingClientRect();
      const ghosts = [...area.querySelectorAll('.s1-ghost')].map(ghost => {
        const box = ghost.getBoundingClientRect();
        return { offsetY: box.top - card.top, opacity: Number(getComputedStyle(ghost).opacity), width: box.width };
      });
      return { card: { width: card.width, height: card.height }, ghosts, cardIsLast: area.lastElementChild?.classList.contains('s1-card') ?? false };
    });
    expect(stack.ghosts).toHaveLength(2);
    const offsets = stack.ghosts.map(ghost => ghost.offsetY).sort((a, b) => a - b);
    expect(offsets[0]).toBeGreaterThanOrEqual(4);
    expect(offsets[1]).toBeGreaterThan(offsets[0] + 3);
    for (const ghost of stack.ghosts) {
      expect(ghost.opacity).toBeGreaterThan(0.1);
      expect(ghost.width).toBeLessThanOrEqual(stack.card.width);
    }
    writeFileSync(`${REFINEMENT_OUT}/${browserName}-390-compact-stack.json`, JSON.stringify({ card: stack.card, ghosts: stack.ghosts }, null, 2));
    await page.screenshot({ path: `${REFINEMENT_OUT}/${browserName}-390-compact-stack.png`, fullPage: false });
    await page.getByRole('button', { name: '查看全部' }).click();
    await expect(page.locator('.s1-all-words li')).toHaveCount(8);
    await page.locator('.s1-all-words li').first().getByRole('button').click();
    await expect(page.locator('.s1-all-words article')).toContainText('合成測試詞義');
    await page.screenshot({ path: `${REFINEMENT_OUT}/${browserName}-390-all-words.png`, fullPage: false });
  });

  test('flip, swipe, speech, favourite and undo all stay on the canonical queue', async ({ page, browserName }) => {
    // Deterministic speech API: the assertion is "the product asked to speak this word",
    // not "the headless engine has a voice installed".
    await page.addInitScript(() => {
      const spoken: string[] = [];
      (window as unknown as { __spoken: string[] }).__spoken = spoken;
      class Utterance { text: string; lang = ''; voice: null = null; constructor(text: string) { this.text = text; } }
      Object.defineProperty(window, 'SpeechSynthesisUtterance', { value: Utterance, configurable: true });
      Object.defineProperty(window, 'speechSynthesis', {
        value: { speak: (u: { text: string }) => spoken.push(u.text), cancel: () => {}, getVoices: () => [] },
        configurable: true,
      });
    });
    await boot(page, 390, 844, 'light');
    await page.locator('[data-folder-id="all"]').click();
    await expect(page.locator('.s1-study')).toHaveAttribute('data-mode', 'review');
    const hint = page.getByRole('button', { name: '關閉手勢提示' });
    if (await hint.isVisible()) await hint.click();

    const progress = page.locator('.s1-review-progress');
    await expect(progress).toContainText('1 / 8');

    // Flip: a plain card tap turns it over, then back.
    const card = page.locator('.s1-card');
    const reviewState = page.locator('.s1-review-content');
    await card.click({ position: { x: 40, y: 40 } });
    await expect(page.locator('.s1-back')).toBeVisible();
    await expect(card).toHaveAttribute('aria-label', /背面/);
    // The flip is a two-phase animation; the card only accepts input again at "ready".
    await expect(reviewState).toHaveAttribute('data-review-state', 'ready');
    await card.click({ position: { x: 40, y: 40 } });
    await expect(page.locator('.s1-front')).toBeVisible();
    await expect(reviewState).toHaveAttribute('data-review-state', 'ready');

    // Speech: the 朗讀 action must reach the speech API for this word.
    await page.getByRole('button', { name: /^朗讀/ }).click();
    await expect.poll(() => page.evaluate(() => (window as unknown as { __spoken: string[] }).__spoken.length)).toBeGreaterThan(0);

    // Swipe right = 認識, which advances the canonical queue.
    const box = (await card.boundingBox())!;
    const cy = box.y + box.height / 2;
    await page.mouse.move(box.x + box.width / 2, cy);
    await page.mouse.down();
    await page.mouse.move(box.x + box.width / 2 + 150, cy, { steps: 12 });
    await page.mouse.up();
    await expect(progress).toContainText('2 / 8');

    // Undo puts the judgment back.
    await page.getByRole('button', { name: '撤回' }).click();
    await expect(progress).toContainText('1 / 8');

    // Favourite toggles through the canonical owner and survives a reload.
    const star = page.locator('.mlx-star');
    const pressed = await star.getAttribute('aria-pressed');
    await star.click();
    await expect(star).toHaveAttribute('aria-pressed', pressed === 'true' ? 'false' : 'true');
    await page.locator('.s1-portal .mlx-back').click();
    await expect(page.locator('.s1-portal')).toHaveCount(0);
    await page.screenshot({ path: `${REFINEMENT_OUT}/${browserName}-390-card-interactions.png`, fullPage: false });
  });

  test('an empty canonical folder opens an honest empty state', async ({ page }) => {
    const emptyFixture = JSON.stringify({ version: 2, state: { schemaVersion: 2, entries: entries.map(entry=>({...entry,favorite:false})), practiceRecords: [], selectedEntryId: null, languageFilter: 'all', practiceDifficulty: 2 } });
    await unlockWithDefaults(page);
    await page.addInitScript(({key,raw})=>localStorage.setItem(key,raw),{key:KEY,raw:emptyFixture});
    await page.setViewportSize({width:390,height:844});
    await page.goto('/moonlex?view=collage'); await prepareInteractiveApp(page);
    await page.locator('[data-folder-id="starred"]').click();
    await expect(page.locator('.s1-empty-folder')).toContainText('這個文件夾還沒有單詞');
    await page.locator('.s1-empty-folder').getByRole('button',{name:'查看全部'}).click();
    await expect(page.locator('.s1-empty-list')).toContainText('這個文件夾還沒有單詞');
  });

  test('reduced motion keeps opening, closing and keyboard wrap functional', async ({ page, browserName }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await boot(page, 430, 932, 'dark');
    const first = page.locator('[data-folder-id="today"]');
    const last = page.locator('[data-folder-id="ja"]');
    await first.focus();
    await page.keyboard.press('End');
    await expect(last).toBeFocused();
    await page.keyboard.press('ArrowRight');
    await expect(first).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(page.locator('.s1-portal .s1-card')).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(page.locator('.s1-portal')).toHaveCount(0);
    writeFileSync(`${OUT}/${browserName}-reduced-motion.json`, JSON.stringify({ reducedMotion: true, opened: true, closed: true, keyboardWrapped: true }, null, 2));
  });
});

/**
 * Real touch input (hasTouch context + touchscreen.tap), not synthetic pointer
 * events: this is the only way to prove a tap still opens a folder.
 *
 * Order matters: the product swallows clicks for 500 ms after a drag ends (its
 * anti-click-through guard), so the tap is measured before any drag happens and
 * the post-overlap check uses the keyboard path.
 */
test.describe('GF-08 touch surface', () => {
  test.use({ hasTouch: true, viewport: { width: 390, height: 844 } });

  test('a tap opens the tapped folder, and every folder stays openable after overlap', async ({ page, browserName }) => {
    await boot(page, 390, 844, 'dark');
    const ids = ['today', 'starred', 'review', 'all', 'en', 'ja'];

    // 1. A real touch tap opens the folder under the finger.
    const today = page.locator('[data-folder-id="today"]');
    const label = (await today.getAttribute('aria-label'))!.split('，')[0]!;
    const point = await today.evaluate(el => {
      const rect = el.getBoundingClientRect();
      // Interior samples only; see the pointer-surface note above about the
      // 20%-top hit-inset boundary and WebKit's event rounding.
      for (let ix = 25; ix <= 75; ix += 5) for (let iy = 25; iy <= 75; iy += 5) {
        const x = rect.left + (rect.width * ix) / 100, y = rect.top + (rect.height * iy) / 100;
        const hit = document.elementFromPoint(x, y);
        if (hit && (hit === el || hit.contains(hit))) return { x, y };
      }
      return null;
    });
    expect(point, 'today has no tappable point').not.toBeNull();
    await page.touchscreen.tap(point!.x, point!.y);
    await expect(page.locator('.s1-portal .s1-card')).toBeVisible();
    await expect(page.locator('.s1-review-summary')).toContainText(label);
    // The card scales up from the folder and the rating row fades in; shoot only
    // when both report their settled state.
    await expect(page.locator('.s1-review-content')).toHaveAttribute('data-review-state', 'ready');
    await expect(page.locator('.s1-rating')).toHaveCSS('opacity', '1');
    await expect(page.getByRole('button', { name: /^不認識/ })).toBeVisible();
    await page.screenshot({ path: `${REFINEMENT_OUT}/${browserName}-390-touch-open.png`, fullPage: false });
    await page.locator('.s1-portal .mlx-back').click();
    await expect(page.locator('.s1-portal')).toHaveCount(0);

    // 2. Push two corners deeper into the pile with real pointer drags.
    for (const [id, dx, dy] of [['ja', -34, 26], ['today', 26, 20]] as const) {
      const folder = page.locator(`[data-folder-id="${id}"]`);
      const box = (await folder.boundingBox())!;
      await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
      await page.mouse.down();
      await page.mouse.move(box.x + box.width / 2 + dx, box.y + box.height / 2 + dy, { steps: 10 });
      await page.mouse.up();
      await expect(page.locator('.s1-portal')).toHaveCount(0);
    }

    // 3. Overlap is design, occlusion is not: every folder must still own a point
    //    that hit-tests to itself, otherwise it cannot be reached at all.
    const ownership = await page.evaluate(() => {
      const folders = [...document.querySelectorAll<HTMLElement>('.mlx-collage .mlx-folder')];
      return folders.map(folder => {
        const rect = folder.getBoundingClientRect();
        let points = 0;
        for (let ix = 0; ix < 7; ix++) for (let iy = 0; iy < 7; iy++) {
          const hit = document.elementFromPoint(rect.left + rect.width * (0.08 + ix * 0.14), rect.top + rect.height * (0.08 + iy * 0.14));
          if (hit && (hit === folder || folder.contains(hit))) points++;
        }
        return { id: folder.dataset.folderId, points };
      });
    });
    expect(ownership).toHaveLength(6);
    for (const folder of ownership) expect(folder.points, `${folder.id} needs an exclusively tappable area`).toBeGreaterThan(0);

    // 4. Every overlapped folder still opens from the keyboard.
    for (const id of ids) {
      await page.locator(`[data-folder-id="${id}"]`).focus();
      await page.keyboard.press('Enter');
      await expect(page.locator('.s1-portal .s1-card')).toBeVisible();
      await page.locator('.s1-portal .mlx-back').click();
      await expect(page.locator('.s1-portal')).toHaveCount(0);
    }
  });
});
