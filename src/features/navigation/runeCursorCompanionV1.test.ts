/**
 * Rune Cursor Companion V1 — 單元測試。
 *
 * 覆蓋兩件在瀏覽器裡難以穩定斷言的事：
 *  1. 偏好 store 的預設值、持久化 key，以及與指針 pack store 的**互不干涉**。
 *  2. 跟隨幾何（固定可見間隙、app frame 內翻面／夾限）、可見內容判定與文字輸入語境判定。
 * 真實的滑鼠跟隨、隱藏、reduced motion 行為由 `e2e/rune-cursor-companion-v1.spec.ts` 驗證。
 */
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  DEFAULT_RUNE_COMPANION_HEIGHT,
  RUNE_COMPANION_FRAME,
  RUNE_COMPANION_OFFSET,
  RUNE_COMPANION_ORIGINAL_URL,
  RUNE_COMPANION_SPRITE_SRCSET,
  RUNE_COMPANION_SPRITE_URL,
  companionRenderedSize,
  companionTarget,
  isPointerWithinBounds,
  isTextEntryElement,
  supportsRuneCursorCompanion,
} from '../cursor/runeCursorCompanionGeometry';
import {
  RUNE_CURSOR_COMPANION_STORAGE_KEY,
  useRuneCursorCompanionStore,
} from '../cursor/useRuneCursorCompanionStore';
import { RUNE_CURSOR_STORAGE_KEY, useRuneCursorStore } from '../cursor/useRuneCursorStore';

const APP_BOUNDS = { left: 0, top: 0, right: 430, bottom: 900 };

describe('Rune cursor companion — supplied sprite', () => {
  it('uses the owner-supplied RuneCursorCompanionIdle asset, never the Rune Room atlas', () => {
    expect(RUNE_COMPANION_SPRITE_URL).toContain('assets/cursor-companion/rune/RuneCursorCompanionIdle.runtime-1x.png');
    expect(RUNE_COMPANION_ORIGINAL_URL).toContain('assets/cursor-companion/rune/RuneCursorCompanionIdle.png');
    expect(RUNE_COMPANION_SPRITE_SRCSET).toContain('RuneCursorCompanionIdle.runtime-2x.png 2x');
    expect(RUNE_COMPANION_SPRITE_SRCSET).toContain('RuneCursorCompanionIdle.runtime-3x.png 3x');
    expect(RUNE_COMPANION_SPRITE_URL).not.toContain('rune-world');
    expect(RUNE_COMPANION_SPRITE_SRCSET).not.toContain('rune-world');
  });

  it('is a single static idle frame in V1', () => {
    expect(RUNE_COMPANION_FRAME).toEqual({ id: 'idle' });
  });
});

describe('Rune cursor companion — sprite geometry', () => {
  it('derives the rendered box from the cropped 712×1082 visible source', () => {
    const size = companionRenderedSize(DEFAULT_RUNE_COMPANION_HEIGHT);
    expect(DEFAULT_RUNE_COMPANION_HEIGHT).toBe(52);
    expect(size.height).toBe(52);
    expect(size.width).toBeCloseTo((52 * 712) / 1082, 6);
  });

  it('places the companion at pointer + fixed offset when there is room', () => {
    const size = companionRenderedSize(52);
    expect(companionTarget({ x: 100, y: 200 }, size)).toEqual({
      x: 100 + RUNE_COMPANION_OFFSET.x,
      y: 200 + RUNE_COMPANION_OFFSET.y,
    });
  });

  it('flips to the other side of the pointer near the app frame edge', () => {
    const size = companionRenderedSize(52);
    const rightEdge = companionTarget({ x: 400, y: 300 }, size, APP_BOUNDS);
    // 右邊放不下：精靈右緣留在指針左側，固定間隙不變。
    expect(rightEdge.x + size.width).toBeCloseTo(400 - RUNE_COMPANION_OFFSET.x, 6);
    expect(rightEdge.y).toBe(300 + RUNE_COMPANION_OFFSET.y);

    const bottomEdge = companionTarget({ x: 200, y: 880 }, size, APP_BOUNDS);
    expect(bottomEdge.y + size.height).toBeCloseTo(880 - RUNE_COMPANION_OFFSET.y, 6);
  });

  it('clamps inside the app frame and never leaves a negative gap', () => {
    const size = companionRenderedSize(52);
    const target = companionTarget({ x: 10, y: 10 }, size, APP_BOUNDS);
    expect(target.x).toBeGreaterThanOrEqual(APP_BOUNDS.left);
    expect(target.y).toBeGreaterThanOrEqual(APP_BOUNDS.top);
    expect(target.x + size.width).toBeLessThanOrEqual(APP_BOUNDS.right);
    expect(target.y + size.height).toBeLessThanOrEqual(APP_BOUNDS.bottom);
  });

  it('detects pointer points inside the app frame with exclusive right/bottom edges', () => {
    expect(isPointerWithinBounds({ x: 0, y: 0 }, APP_BOUNDS)).toBe(true);
    expect(isPointerWithinBounds({ x: 429, y: 899 }, APP_BOUNDS)).toBe(true);
    expect(isPointerWithinBounds({ x: 430, y: 400 }, APP_BOUNDS)).toBe(false);
    expect(isPointerWithinBounds({ x: 200, y: 900 }, APP_BOUNDS)).toBe(false);
    expect(isPointerWithinBounds({ x: -1, y: 400 }, APP_BOUNDS)).toBe(false);
  });
});

describe('Rune cursor companion — text-entry detection', () => {
  const mount = (html: string) => {
    document.body.innerHTML = html;
    return document.body.firstElementChild!;
  };

  it('treats real text fields and editable regions as text input', () => {
    expect(isTextEntryElement(mount('<input type="text">'))).toBe(true);
    expect(isTextEntryElement(mount('<input type="search">'))).toBe(true);
    expect(isTextEntryElement(mount('<input>'))).toBe(true);
    expect(isTextEntryElement(mount('<textarea></textarea>'))).toBe(true);
    expect(isTextEntryElement(mount('<div contenteditable="true"><span id="inner">x</span></div>').querySelector('#inner'))).toBe(true);
  });

  it('ignores non-text controls and the document background', () => {
    expect(isTextEntryElement(mount('<input type="checkbox">'))).toBe(false);
    expect(isTextEntryElement(mount('<input type="range">'))).toBe(false);
    expect(isTextEntryElement(mount('<button>go</button>'))).toBe(false);
    expect(isTextEntryElement(mount('<div contenteditable="false">x</div>'))).toBe(false);
    expect(isTextEntryElement(mount('<p>plain</p>'))).toBe(false);
    expect(isTextEntryElement(null)).toBe(false);
    expect(isTextEntryElement(document)).toBe(false);
  });
});

describe('Rune cursor companion — fine-pointer gating', () => {
  const original = window.matchMedia;
  afterEach(() => { window.matchMedia = original; });

  it('requires a fine pointer without coarse-hover emulation', () => {
    window.matchMedia = ((query: string) => ({ matches: query === '(pointer: fine)' })) as typeof window.matchMedia;
    expect(supportsRuneCursorCompanion()).toBe(true);

    window.matchMedia = (() => ({ matches: false })) as unknown as typeof window.matchMedia;
    expect(supportsRuneCursorCompanion()).toBe(false);
  });
});

describe('Rune cursor companion — preferences', () => {
  beforeEach(() => {
    useRuneCursorCompanionStore.setState({ enabled: false });
    useRuneCursorStore.setState({ installedPacks: {}, activePackId: 'builtin:rune-default' });
  });

  it('ships OFF by default on its own storage key', () => {
    expect(useRuneCursorCompanionStore.getState().enabled).toBe(false);
    expect(RUNE_CURSOR_COMPANION_STORAGE_KEY).toBe('lunartide-rune-cursor-companion-v1');
    // 兩份偏好必須各自獨立，否則開啟陪伴會連帶改動指針 pack。
    expect(RUNE_CURSOR_COMPANION_STORAGE_KEY).not.toBe(RUNE_CURSOR_STORAGE_KEY);
  });

  it('toggles through a single owner', () => {
    useRuneCursorCompanionStore.getState().setEnabled(true);
    expect(useRuneCursorCompanionStore.getState().enabled).toBe(true);
    useRuneCursorCompanionStore.getState().setEnabled(false);
    expect(useRuneCursorCompanionStore.getState().enabled).toBe(false);
  });

  it('never reads or writes the replacement cursor pack store', () => {
    useRuneCursorCompanionStore.getState().setEnabled(true);
    expect(useRuneCursorStore.getState().activePackId).toBe('builtin:rune-default');

    useRuneCursorStore.setState({ activePackId: 'pack:someone-else' });
    expect(useRuneCursorCompanionStore.getState().enabled).toBe(true);
  });

  it('persists the enabled flag under the companion key only', () => {
    localStorage.removeItem(RUNE_CURSOR_COMPANION_STORAGE_KEY);
    localStorage.removeItem(RUNE_CURSOR_STORAGE_KEY);

    useRuneCursorCompanionStore.getState().setEnabled(true);

    const stored = localStorage.getItem(RUNE_CURSOR_COMPANION_STORAGE_KEY);
    expect(stored).toBeTruthy();
    expect(JSON.parse(stored as string).state.enabled).toBe(true);
    // 指針 pack 的 key 不得被陪伴寫入。
    expect(localStorage.getItem(RUNE_CURSOR_STORAGE_KEY)).toBeNull();
  });
});
