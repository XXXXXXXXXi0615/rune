// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { MemoryRouter, Route, useLocation, useNavigate } from 'react-router-dom';
import { MomentsOverlayHost } from '@/features/moments/module/MomentsOverlayHost';
import { MomentsUnderlayRoutes } from '@/features/moments/module/MomentsUnderlayRoutes';
import { useMomentsOpenLink } from '@/features/moments/module/momentsRoute';
import { CURRENT_USER_MOMENT_AUTHOR_ID, type MomentPost } from '@/features/moments/domain';
import { useMomentsStore } from '@/features/moments/store';
import { MomentPostCard } from '@/components/chat/moments/MomentPostCard';
import { MomentsCover } from '@/components/chat/moments/MomentsCover';
import { AVATAR_FRAME_APPLY_KEY, refreshAvatarFrameApplyFromStorage } from '@/features/stash/avatarFrameApply';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let root: Root | null = null;
let host: HTMLDivElement | null = null;
let nav: ReturnType<typeof useNavigate> | null = null;
let currentPath = '';

function post(id: string, text = '內容'): MomentPost {
  return { id, authorId: CURRENT_USER_MOMENT_AUTHOR_ID, createdAt: Date.parse('2026-12-02T12:00:00+08:00'), text, media: [], visibility: 'everyone', likedBy: [], commentIds: [] };
}

function Probe() {
  const location = useLocation();
  nav = useNavigate();
  currentPath = location.pathname;
  return createElement('output', { 'data-testid': 'path' }, location.pathname);
}

function OpenButton() {
  const link = useMomentsOpenLink();
  const navigate = useNavigate();
  return createElement('button', { type: 'button', 'data-testid': 'open', onClick: (event: React.MouseEvent<HTMLButtonElement>) => { link.onClick(event); navigate(link.to, { state: link.state }); } }, 'open');
}

function mount(initial: string[] = ['/chat/abc'], width = 390) {
  Object.defineProperty(window, 'innerWidth', { value: width, configurable: true, writable: true });
  host = document.createElement('div');
  host.id = 'app';
  document.body.appendChild(host);
  root = createRoot(host);
  act(() => {
    root!.render(
      createElement(MemoryRouter, { initialEntries: initial, initialIndex: initial.length - 1 },
        createElement(Probe),
        createElement(MomentsUnderlayRoutes, null,
          createElement(Route, { path: '/chat', element: createElement('div', { 'data-testid': 'underlay', 'data-page': 'chat-home' }, createElement(OpenButton)) }),
          createElement(Route, { path: '/chat/:id', element: createElement('div', { 'data-testid': 'underlay', 'data-page': 'conversation' }, createElement(OpenButton)) }),
        ),
        createElement(MomentsOverlayHost),
      ),
    );
  });
  return host;
}

const wait = (ms: number) => act(async () => { await new Promise((resolve) => setTimeout(resolve, ms)); });
const q = <T extends Element = HTMLElement>(selector: string) => document.querySelector<T>(selector);
const click = (el: Element | null) => act(() => { (el as HTMLElement).click(); });
const key = (k: string, init: KeyboardEventInit = {}) => act(() => { document.dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true, ...init })); });

describe('Moments floating window', () => {
  beforeEach(() => {
    useMomentsStore.setState({ posts: [post('p1', '第一則'), post('p2', '第二則')], comments: [], hydrated: true, loading: false, error: undefined });
  });
  afterEach(() => {
    act(() => root?.unmount());
    host?.remove();
    root = null; host = null; nav = null;
    localStorage.removeItem(AVATAR_FRAME_APPLY_KEY);
    refreshAvatarFrameApplyFromStorage();
    useMomentsStore.setState({ posts: [], comments: [], hydrated: false, loading: false, error: undefined });
  });

  it('stays closed on ordinary pages', () => {
    mount(['/chat']);
    expect(q('[data-testid="moments-overlay"]')).toBeNull();
    expect(q('[data-testid="underlay"]')?.getAttribute('data-page')).toBe('chat-home');
  });

  it('opens as an aria-modal dialog over chat home on a bare deep link, with no sidebar or hamburger', () => {
    mount(['/chat/moments']);
    const dialog = q('[data-testid="moments-modal"]');
    expect(dialog?.getAttribute('role')).toBe('dialog');
    expect(dialog?.getAttribute('aria-modal')).toBe('true');
    expect(dialog?.getAttribute('aria-label')).toBe('朋友圈');
    expect(q('[data-testid="underlay"]')?.getAttribute('data-page')).toBe('chat-home');
    expect(q('[data-testid="chat-history-menu"]')).toBeNull();
    expect(q('.chat-moments-menu')).toBeNull();
    expect(q('.chat-moments-page-header')).toBeNull();
    expect(q('#chat-history-sidebar')).toBeNull();
    expect(dialog?.textContent).toContain('第一則');
    expect(document.activeElement).toBe(dialog);
  });

  it('renders ghost cover controls (compose, camera, close) and no cover-remove X', () => {
    mount(['/chat/moments']);
    const actions = q('[data-testid="moments-cover-actions"]');
    const labels = Array.from(actions?.querySelectorAll('button') ?? []).map((b) => b.getAttribute('aria-label'));
    expect(labels).toEqual(['發一條動態', '更換封面', '關閉朋友圈']);
    expect(q('.cover-action-btn--remove')).toBeNull();
    expect(q('[data-testid="moments-cover-title"]')?.textContent).toBe('朋友圈');
  });

  it('keeps the page the user came from underneath and returns focus to the trigger on close', async () => {
    mount(['/chat/abc']);
    const trigger = q<HTMLButtonElement>('[data-testid="open"]')!;
    act(() => trigger.focus());
    click(trigger);
    expect(currentPath).toBe('/chat/moments');
    expect(q('[data-testid="moments-modal"]')).not.toBeNull();
    expect(q('[data-testid="underlay"]')?.getAttribute('data-page')).toBe('conversation');
    click(q('[data-testid="moments-close"]'));
    expect(currentPath).toBe('/chat/abc');
    expect(q('[data-testid="moments-overlay"]')?.getAttribute('data-state')).toBe('closing');
    await wait(260);
    expect(q('[data-testid="moments-overlay"]')).toBeNull();
    expect(document.activeElement).toBe(trigger);
  });

  it('closes on Escape, on a scrim click, and on browser Back, but not on a click inside the panel', async () => {
    mount(['/chat/abc']);
    click(q('[data-testid="open"]'));
    key('Escape');
    expect(currentPath).toBe('/chat/abc');
    await wait(260);
    expect(q('[data-testid="moments-overlay"]')).toBeNull();

    click(q('[data-testid="open"]'));
    click(q('[data-testid="moments-modal"]'));
    expect(currentPath).toBe('/chat/moments');
    click(q('[data-testid="moments-overlay-scrim"]'));
    expect(currentPath).toBe('/chat/abc');
    await wait(260);

    click(q('[data-testid="open"]'));
    expect(currentPath).toBe('/chat/moments');
    act(() => { nav!(-1); });
    expect(currentPath).toBe('/chat/abc');
    await wait(260);
    expect(q('[data-testid="moments-overlay"]')).toBeNull();
  });

  it('desktop tier adds a refresh control (no pull gesture there)', () => {
    mount(['/chat/moments'], 1280);
    expect(q('[data-testid="moments-overlay"]')?.getAttribute('data-tier')).toBe('desktop');
    expect(q('[data-testid="moments-cover-actions"] [data-testid="moments-refresh-entry"]')).not.toBeNull();
  });

  it('a bare deep link closes to chat home', () => {
    mount(['/chat/moments']);
    click(q('[data-testid="moments-close"]'));
    expect(currentPath).toBe('/chat');
  });

  it('leaves Escape to a nested modal and to an open popup', () => {
    mount(['/chat/moments']);
    const nested = document.createElement('div');
    nested.setAttribute('aria-modal', 'true');
    document.body.appendChild(nested);
    key('Escape');
    expect(currentPath).toBe('/chat/moments');
    nested.remove();
    key('Escape');
    expect(currentPath).toBe('/chat');
  });

  it('traps Tab inside the panel', () => {
    mount(['/chat/moments']);
    const panel = q('[data-testid="moments-modal"]')!;
    const buttons = Array.from(panel.querySelectorAll<HTMLElement>('button:not(:disabled), a[href]')).filter((el) => !el.closest('[inert]'));
    const last = buttons[buttons.length - 1];
    act(() => last.focus());
    key('Tab');
    expect(panel.contains(document.activeElement)).toBe(true);
    expect(document.activeElement).toBe(buttons[0]);
    key('Tab', { shiftKey: true });
    expect(document.activeElement).toBe(last);
  });

  it('swaps the cover controls for a compact sticky header after scrolling past the cover', () => {
    mount(['/chat/moments']);
    expect(q('[data-testid="moments-compact-header"]')).toBeNull();
    const scroller = q('[data-testid="moments-scroll"]')!;
    act(() => { scroller.scrollTop = 400; scroller.dispatchEvent(new Event('scroll')); });
    const header = q('[data-testid="moments-compact-header"]');
    expect(header?.textContent).toContain('朋友圈');
    expect(header?.querySelector('[data-testid="moments-close-compact"]')).not.toBeNull();
    click(header!.querySelector('[data-testid="moments-close-compact"]'));
    expect(currentPath).toBe('/chat');
  });

  it('opens a post inside the window; Back returns to the list and close pops the whole window', async () => {
    mount(['/chat/abc']);
    click(q('[data-testid="open"]'));
    click(q('.moment-detail-link'));
    expect(currentPath).toMatch(/^\/chat\/moments\/p/);
    expect(q('[data-testid="moment-detail-page"]')).not.toBeNull();
    expect(q('[data-testid="moments-scroll"]')).not.toBeNull();
    click(q('[data-testid="moment-detail-back"]'));
    expect(currentPath).toBe('/chat/moments');
    await wait(10);
    click(q('.moment-detail-link'));
    click(q('[data-testid="moments-close-detail"]'));
    expect(currentPath).toBe('/chat/abc');
  });

  it('frames only the cover avatar; post avatars stay plain and the gold ring drops when framed', () => {
    localStorage.setItem(AVATAR_FRAME_APPLY_KEY, JSON.stringify({
      version: 1, updatedAt: '2026-11-17T03:00:00.000Z',
      frames: { 'builtin:lightning': { id: 'builtin:lightning', kind: 'builtin', name: 'f', opening: { maskX: 50, maskY: 48, maskRX: 32, maskRY: 33 } } },
      assignments: { user: 'builtin:lightning', characters: {} },
    }));
    refreshAvatarFrameApplyFromStorage();
    const el = document.createElement('div');
    document.body.appendChild(el);
    const r = createRoot(el);
    act(() => {
      r.render(createElement(MemoryRouter, null,
        createElement(MomentsCover),
        createElement(MomentPostCard, { post: post('p9'), comments: [], onLike: () => undefined, onComment: () => undefined, onReply: () => undefined, onDeletePost: () => undefined, onDeleteComment: () => undefined }),
      ));
    });
    expect(el.querySelector('[data-testid="moments-cover-identity"]')?.getAttribute('data-framed')).toBe('true');
    expect(el.querySelector('[data-testid="moments-cover-identity"] img[src*="frame"], [data-testid="moments-cover-identity"] [class*="framed"]')).not.toBeNull();
    expect(el.querySelector('.moment-post-header img[src*="frame"], .moment-post-header [class*="framed"]')).toBeNull();
    act(() => r.unmount());
    el.remove();
  });
});
