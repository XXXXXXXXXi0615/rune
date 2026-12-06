// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { ChatMomentsOrb, MomentsIcon, shouldShowMomentsOrb } from '@/components/chat/ChatMomentsOrb';
import { MOMENTS_ORB_STORAGE_KEY } from '@/components/chat/momentsOrbPlacement';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let root: Root | null = null;
let host: HTMLDivElement | null = null;

afterEach(() => {
  act(() => root?.unmount());
  host?.remove();
  root = null;
  host = null;
  window.localStorage.clear();
  vi.restoreAllMocks();
});

function mediaQuery(reduce: boolean) {
  return (query: string) => ({
    matches: reduce && query.includes('reduce'), media: query, onchange: null,
    addEventListener: () => {}, removeEventListener: () => {}, addListener: () => {}, removeListener: () => {}, dispatchEvent: () => false,
  }) as unknown as MediaQueryList;
}

function rect(left: number, top: number, width: number, height: number): DOMRect {
  return { left, top, width, height, right: left + width, bottom: top + height, x: left, y: top, toJSON() { return {}; } } as DOMRect;
}

/** Mounts the orb inside the same pane / header / composer-shell structure ChatPage renders. */
function mountInPane(layout: 'phone' | 'desktop' = 'phone', geometry = { pane: rect(0, 0, 390, 844), header: rect(12, 20, 366, 56), shell: rect(12, 740, 366, 90) }) {
  host = document.createElement('div');
  document.body.appendChild(host);
  root = createRoot(host);
  const geo = { ...geometry };
  vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function mocked(this: Element) {
    if (this.classList.contains('cw-main')) return geo.pane;
    if (this.classList.contains('cw-pill-header')) return geo.header;
    if (this.classList.contains('chat-composer-shell')) return geo.shell;
    if (this.classList.contains('chat-moments-orb-anchor')) {
      const m = /translate3d\((-?[\d.]+)px, (-?[\d.]+)px/.exec((this as HTMLElement).style.transform);
      return rect(geo.shell.left + Number(m?.[1] ?? 0), geo.shell.top + Number(m?.[2] ?? 0), 48, 48);
    }
    return rect(0, 0, 0, 0);
  });
  act(() => {
    root!.render(createElement(MemoryRouter, { initialEntries: ['/chat'] },
      createElement(Routes, null,
        createElement(Route, {
          path: '/chat',
          element: createElement('div', { className: 'cw-main' },
            createElement('header', { className: 'cw-pill-header' }),
            createElement('div', { className: 'chat-composer-shell' }, createElement(ChatMomentsOrb, { layout })),
          ),
        }),
        createElement(Route, { path: '/chat/moments', element: createElement('div', { 'data-testid': 'moments-page' }) }),
      ),
    ));
  });
  const anchor = host.querySelector('[data-testid="chat-moments-orb-anchor"]') as HTMLDivElement;
  const orb = host.querySelector('[data-testid="chat-moments-orb"]') as HTMLAnchorElement;
  return { anchor, orb, geo };
}

function pointer(target: Element, type: 'pointerdown' | 'pointermove' | 'pointerup' | 'pointercancel', x: number, y: number) {
  const event = new MouseEvent(type, { bubbles: true, cancelable: true, clientX: x, clientY: y, button: 0 });
  Object.assign(event, { pointerId: 1, pointerType: 'touch' });
  act(() => { target.dispatchEvent(event); });
}

function tx(anchor: HTMLElement) {
  const m = /translate3d\((-?[\d.]+)px, (-?[\d.]+)px/.exec(anchor.style.transform)!;
  return { x: Number(m[1]), y: Number(m[2]) };
}

describe('ChatMomentsOrb visibility', () => {
  it('shows on the narrow chat home regardless of sidebar collapse', () => {
    expect(shouldShowMomentsOrb(true, '/chat')).toBe(true);
    expect(shouldShowMomentsOrb(true, '/chat', false)).toBe(true);
    expect(shouldShowMomentsOrb(true, '/chat', true)).toBe(true);
    expect(shouldShowMomentsOrb(false, '/chat')).toBe(false);
    expect(shouldShowMomentsOrb(false, '/chat', false)).toBe(false);
    expect(shouldShowMomentsOrb(undefined, '/chat')).toBe(false);
    expect(shouldShowMomentsOrb(undefined, '/chat', true)).toBe(false);
    expect(shouldShowMomentsOrb(true, '/chat/abc')).toBe(false);
    expect(shouldShowMomentsOrb(true, '/chat/moments')).toBe(false);
    expect(shouldShowMomentsOrb(true, '/')).toBe(false);
  });

  it('shows on desktop chat home only when the history sidebar is collapsed', () => {
    expect(shouldShowMomentsOrb(false, '/chat', true)).toBe(true);
    expect(shouldShowMomentsOrb(false, '/chat', false)).toBe(false);
    expect(shouldShowMomentsOrb(false, '/chat')).toBe(false);
    expect(shouldShowMomentsOrb(false, '/chat/abc', true)).toBe(false);
    expect(shouldShowMomentsOrb(false, '/chat/moments', true)).toBe(false);
  });
});

describe('ChatMomentsOrb link', () => {
  it('is a labelled, focusable link to /chat/moments even without a measurable pane', () => {
    host = document.createElement('div');
    document.body.appendChild(host);
    root = createRoot(host);
    act(() => {
      root!.render(createElement(MemoryRouter, { initialEntries: ['/chat'] },
        createElement(Routes, null,
          createElement(Route, { path: '/chat', element: createElement(ChatMomentsOrb) }),
          createElement(Route, { path: '/chat/moments', element: createElement('div', { 'data-testid': 'moments-page' }) }),
        ),
      ));
    });
    const orb = host.querySelector('[data-testid="chat-moments-orb"]') as HTMLAnchorElement;
    expect(orb.getAttribute('aria-label')).toBe('朋友圈');
    expect(orb.getAttribute('href')).toBe('/chat/moments');
    expect(orb.tabIndex).toBe(0);
    expect(orb.textContent?.trim()).toBe('');
    expect(host.querySelector('[data-testid="chat-moments-orb-anchor"]')?.classList.contains('is-placed')).toBe(false);
    act(() => { orb.click(); });
    expect(host.querySelector('[data-testid="moments-page"]')).not.toBeNull();
  });

  it('fills the orb with a decorative avatar image, leaving the gold glyph for the rail and sidebar', () => {
    host = document.createElement('div');
    document.body.appendChild(host);
    root = createRoot(host);
    act(() => {
      root!.render(createElement(MemoryRouter, { initialEntries: ['/chat'] },
        createElement(ChatMomentsOrb),
      ));
    });
    const orb = host.querySelector('[data-testid="chat-moments-orb"]') as HTMLAnchorElement;
    const img = orb.querySelector('[data-testid="chat-moments-orb-avatar"]') as HTMLImageElement;
    expect(img).not.toBeNull();
    expect(img.getAttribute('alt')).toBe('');
    expect(img.draggable).toBe(false);
    expect(img.getAttribute('width')).toBe('48');
    expect(img.getAttribute('src') ?? '').toMatch(/moments-orb-avatar-96/);
    expect(img.getAttribute('srcset') ?? '').toMatch(/moments-orb-avatar-96/);
    expect(img.getAttribute('srcset') ?? '').toMatch(/moments-orb-avatar-144/);
    expect(orb.getAttribute('aria-label')).toBe('朋友圈');
    expect(orb.querySelector('[data-testid="moments-icon"]')).toBeNull();
  });

  it('draws the crescent-in-frames glyph with a thin currentColor stroke', () => {
    host = document.createElement('div');
    document.body.appendChild(host);
    root = createRoot(host);
    act(() => { root!.render(createElement(MomentsIcon, { size: 20 })); });
    const svg = host.querySelector('[data-testid="moments-icon"]')!;
    expect(svg.getAttribute('stroke')).toBe('currentColor');
    expect(svg.getAttribute('width')).toBe('20');
    expect(Number(svg.getAttribute('stroke-width'))).toBeLessThanOrEqual(1.6);
    expect(svg.querySelectorAll('path').length).toBe(2);
    expect(svg.querySelectorAll('rect').length).toBe(1);
  });
});

describe('ChatMomentsOrb drag', () => {
  beforeEach(() => {
    window.localStorage.clear();
    Object.defineProperty(window, 'matchMedia', { configurable: true, writable: true, value: vi.fn(mediaQuery(false)) });
  });

  it('rests on the right edge just above the composer by default', () => {
    const { anchor } = mountInPane();
    expect(anchor.classList.contains('is-placed')).toBe(true);
    // pane 390 wide, margin 8, size 48 -> x 334 ; shell.left 12 -> 322. y: composer 740 - 12 - 48 = 680 ; shell.top 740 -> -60
    expect(tx(anchor)).toEqual({ x: 322, y: -60 });
    expect(anchor.dataset.side).toBe('right');
  });

  it('a press that moves 6px or less is a tap and still navigates', () => {
    const { orb, anchor } = mountInPane();
    pointer(orb, 'pointerdown', 350, 700);
    pointer(orb, 'pointermove', 354, 703);
    pointer(orb, 'pointerup', 354, 703);
    expect(anchor.classList.contains('is-dragging')).toBe(false);
    act(() => { orb.click(); });
    expect(host!.querySelector('[data-testid="moments-page"]')).not.toBeNull();
    expect(window.localStorage.getItem(MOMENTS_ORB_STORAGE_KEY)).toBeNull();
  });

  it('a drag past the threshold follows the pointer, does not navigate, and snaps to the left edge', () => {
    const { orb, anchor } = mountInPane();
    pointer(orb, 'pointerdown', 358, 704);
    pointer(orb, 'pointermove', 300, 650);
    expect(anchor.classList.contains('is-dragging')).toBe(true);
    pointer(orb, 'pointermove', 40, 400);
    // clamped inside the pane: x >= 8 (-> 8 - 12 = -4 in shell space)
    expect(tx(anchor).x).toBeGreaterThanOrEqual(-4);
    pointer(orb, 'pointerup', 40, 400);
    expect(anchor.dataset.side).toBe('left');
    expect(tx(anchor).x).toBe(-4);
    // a click after a drag is swallowed
    act(() => { orb.click(); });
    expect(host!.querySelector('[data-testid="moments-page"]')).toBeNull();
    const stored = JSON.parse(window.localStorage.getItem(MOMENTS_ORB_STORAGE_KEY)!);
    expect(stored.v).toBe(1);
    expect(stored.phone.side).toBe('left');
    expect(stored.phone.y).toBeGreaterThan(0);
    expect(stored.phone.y).toBeLessThan(1);
    expect(stored.desktop).toBeUndefined();
  });

  it('never leaves the band between the header and the composer', () => {
    const { orb, anchor } = mountInPane();
    pointer(orb, 'pointerdown', 358, 704);
    pointer(orb, 'pointermove', 358, -400);
    // header bottom 76 + 10 = 86 ; shell.top 740 -> -654
    expect(tx(anchor).y).toBe(-654);
    pointer(orb, 'pointermove', 358, 5000);
    expect(tx(anchor).y).toBe(-60);
    pointer(orb, 'pointerup', 358, 5000);
  });

  it('uses the spring class on release, but is instant under reduced motion', () => {
    const first = mountInPane();
    pointer(first.orb, 'pointerdown', 358, 704);
    pointer(first.orb, 'pointermove', 100, 500);
    pointer(first.orb, 'pointerup', 100, 500);
    expect(first.anchor.classList.contains('is-snapping')).toBe(true);
    act(() => root?.unmount());
    host?.remove();
    window.localStorage.clear();
    Object.defineProperty(window, 'matchMedia', { configurable: true, writable: true, value: vi.fn(mediaQuery(true)) });
    const second = mountInPane();
    pointer(second.orb, 'pointerdown', 358, 704);
    pointer(second.orb, 'pointermove', 100, 500);
    pointer(second.orb, 'pointerup', 100, 500);
    expect(second.anchor.classList.contains('is-snapping')).toBe(false);
    expect(second.anchor.dataset.side).toBe('left');
  });

  it('restores the saved side and height, and recomputes on resize', () => {
    window.localStorage.setItem(MOMENTS_ORB_STORAGE_KEY, JSON.stringify({ v: 1, phone: { side: 'left', y: 0.5 } }));
    const { anchor, geo } = mountInPane();
    expect(anchor.dataset.side).toBe('left');
    const before = tx(anchor);
    expect(before.x).toBe(-4);
    // y = 86 + 0.5 * (680 - 86) = 383 -> 383 - 740
    expect(before.y).toBeCloseTo(383 - 740, 1);
    // Rotate / resize: narrower, shorter window with a taller composer.
    geo.pane = rect(0, 0, 360, 640);
    geo.shell = rect(12, 520, 336, 100);
    act(() => { window.dispatchEvent(new Event('resize')); });
    const after = tx(anchor);
    expect(after.x).toBe(-4);
    expect(after.y).toBeCloseTo((86 + 0.5 * ((520 - 12 - 48) - 86)) - 520, 1);
  });

  it('keeps phone and desktop placements apart', () => {
    window.localStorage.setItem(MOMENTS_ORB_STORAGE_KEY, JSON.stringify({ v: 1, phone: { side: 'left', y: 0.2 }, desktop: { side: 'right', y: 0.7 } }));
    const phone = mountInPane('phone');
    expect(phone.anchor.dataset.side).toBe('left');
    act(() => root?.unmount());
    host?.remove();
    const desktop = mountInPane('desktop', { pane: rect(340, 0, 1100, 900), header: rect(360, 20, 1060, 56), shell: rect(390, 800, 860, 90) });
    expect(desktop.anchor.dataset.side).toBe('right');
    // desktop margin 16 -> x = 1440 - 16 - 48 = 1376 ; shell.left 390
    expect(tx(desktop.anchor).x).toBe(1376 - 390);
  });

  it('cancelling a drag leaves the stored placement untouched', () => {
    const { orb, anchor } = mountInPane();
    pointer(orb, 'pointerdown', 358, 704);
    pointer(orb, 'pointermove', 100, 500);
    pointer(orb, 'pointercancel', 100, 500);
    expect(window.localStorage.getItem(MOMENTS_ORB_STORAGE_KEY)).toBeNull();
    expect(anchor.dataset.side).toBe('right');
    expect(tx(anchor)).toEqual({ x: 322, y: -60 });
  });
});
