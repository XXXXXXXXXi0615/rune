// @vitest-environment jsdom
import { act, useRef, type ReactElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { MomentPost } from '@/features/moments/domain';

const loadMoments = vi.fn();
vi.mock('@/features/moments/repository', () => ({
  loadMoments: () => loadMoments(),
  removeMomentComment: vi.fn(), removeMomentPost: vi.fn(), saveMomentComment: vi.fn(), saveMomentPost: vi.fn(),
}));

import { useMomentsStore } from '@/features/moments/store';
import { MomentsNewPostsPill, MomentsPullIndicator, MomentsRefreshButton, useMomentsFeedRefresh } from './MomentsFeedRefresh';

const post = (id: string, authorId = 'agent:luna'): MomentPost => ({
  id, authorId, createdAt: 1, text: id, media: [], visibility: 'everyone', likedBy: [], commentIds: [],
} as MomentPost);

function Harness({ touch = true }: { touch?: boolean }) {
  const ref = useRef<HTMLDivElement | null>(null);
  const state = useMomentsFeedRefresh(ref, touch);
  return (
    <div ref={ref} data-testid="anchor">
      <MomentsPullIndicator travel={state.travel} phase={state.phase} />
      <MomentsNewPostsPill count={state.newCount} onReveal={state.revealNew} />
    </div>
  );
}

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
let root: Root | null = null;
let host: HTMLDivElement | null = null;
function render(ui: ReactElement) {
  host = document.createElement('div');
  document.body.appendChild(host);
  root = createRoot(host);
  act(() => root!.render(ui));
  return { rerender: (next: ReactElement) => act(() => root!.render(next)) };
}
const byTestId = (id: string) => document.querySelector(`[data-testid="${id}"]`) as HTMLElement;
const screen = {
  getByTestId: (id: string) => { const el = byTestId(id); if (!el) throw new Error(`missing ${id}`); return el; },
  queryByTestId: byTestId,
  getByText: (text: string) => { const el = [...document.querySelectorAll('span,button')].find((n) => n.textContent === text); if (!el) throw new Error(`missing ${text}`); return el; },
};
function touch(node: Element, type: string, clientY?: number) {
  const event = new Event(type, { bubbles: true, cancelable: true });
  Object.defineProperty(event, 'touches', { value: clientY === undefined ? [] : [{ clientY }] });
  act(() => { node.dispatchEvent(event); });
}
const fireEvent = {
  touchStart: (n: Element, i: { touches: { clientY: number }[] }) => touch(n, 'touchstart', i.touches[0].clientY),
  touchMove: (n: Element, i: { touches: { clientY: number }[] }) => touch(n, 'touchmove', i.touches[0].clientY),
  touchEnd: (n: Element) => touch(n, 'touchend'),
  click: (n: Element) => act(() => { (n as HTMLElement).click(); }),
};
afterEach(() => { act(() => root?.unmount()); host?.remove(); root = null; host = null; });

describe('moments feed refresh', () => {
  beforeEach(() => {
    loadMoments.mockReset();
    window.scrollTo = vi.fn() as never;
    Object.defineProperty(window, 'scrollY', { configurable: true, value: 0, writable: true });
    useMomentsStore.setState({ posts: [post('a')], comments: [], hydrated: true, loading: false, refreshing: false, error: undefined });
  });

  it('store refresh re-reads the repository and toggles refreshing', async () => {
    let resolve!: (value: unknown) => void;
    loadMoments.mockReturnValue(new Promise((r) => { resolve = r; }));
    const pending = useMomentsStore.getState().refresh();
    expect(useMomentsStore.getState().refreshing).toBe(true);
    resolve({ posts: [post('b'), post('a')], comments: [] });
    await pending;
    expect(useMomentsStore.getState().refreshing).toBe(false);
    expect(useMomentsStore.getState().posts.map((p) => p.id)).toEqual(['b', 'a']);
  });

  it('refresh failure keeps posts and surfaces the error', async () => {
    loadMoments.mockRejectedValue(new Error('IDB down'));
    await useMomentsStore.getState().refresh();
    expect(useMomentsStore.getState().posts.map((p) => p.id)).toEqual(['a']);
    expect(useMomentsStore.getState().error).toBe('IDB down');
  });

  it('pulling past the threshold and releasing triggers refresh', async () => {
    loadMoments.mockResolvedValue({ posts: [post('a')], comments: [] });
    render(<Harness />);
    const anchor = screen.getByTestId('anchor');
    fireEvent.touchStart(anchor, { touches: [{ clientY: 100 }] });
    fireEvent.touchMove(anchor, { touches: [{ clientY: 130 }] });
    expect(screen.getByTestId('moments-pull-indicator').dataset.phase).toBe('pulling');
    expect(screen.getByText('下拉更新')).toBeTruthy();
    fireEvent.touchMove(anchor, { touches: [{ clientY: 320 }] });
    expect(screen.getByText('放開更新')).toBeTruthy();
    fireEvent.touchEnd(anchor);
    await act(async () => { await Promise.resolve(); });
    expect(loadMoments).toHaveBeenCalledTimes(1);
  });

  it('a short pull does not refresh', () => {
    render(<Harness />);
    const anchor = screen.getByTestId('anchor');
    fireEvent.touchStart(anchor, { touches: [{ clientY: 100 }] });
    fireEvent.touchMove(anchor, { touches: [{ clientY: 120 }] });
    fireEvent.touchEnd(anchor);
    expect(loadMoments).not.toHaveBeenCalled();
    expect(screen.getByTestId('moments-pull-indicator').dataset.phase).toBe('idle');
  });

  it('shows the pill for posts arriving while scrolled down, ignores own posts, and reveal clears it', () => {
    render(<Harness />);
    act(() => { (window as { scrollY: number }).scrollY = 900; window.dispatchEvent(new Event('scroll')); });
    act(() => { useMomentsStore.setState({ posts: [post('own', 'user:self'), post('n2'), post('n1'), post('a')] }); });
    const ownIsUser = useMomentsStore.getState().posts[0].authorId;
    expect(ownIsUser).toBe('user:self');
    const pill = screen.getByTestId('moments-new-posts-pill');
    expect(pill.textContent).toContain('有 2 則新貼文');
    fireEvent.click(pill);
    expect(window.scrollTo).toHaveBeenCalled();
    expect(screen.queryByTestId('moments-new-posts-pill')).toBeNull();
  });

  it('wide refresh button is disabled while refreshing', () => {
    const onRefresh = vi.fn();
    const { rerender } = render(<MomentsRefreshButton refreshing={false} onRefresh={onRefresh} />);
    fireEvent.click(screen.getByTestId('moments-refresh-entry'));
    expect(onRefresh).toHaveBeenCalledTimes(1);
    rerender(<MomentsRefreshButton refreshing onRefresh={onRefresh} />);
    expect((screen.getByTestId('moments-refresh-entry') as HTMLButtonElement).disabled).toBe(true);
  });
});
