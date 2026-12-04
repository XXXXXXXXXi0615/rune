// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { MomentsCover } from '@/components/chat/moments/MomentsCover';
import { CURRENT_USER_MOMENT_AUTHOR_ID, type MomentPost } from '@/features/moments/domain';
import { useMomentsStore } from '@/features/moments/store';
import { useAppStore } from '@/store/useAppStore';
import { useCompanionBoardStore } from '@/store/useCompanionBoardStore';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let root: Root | null = null;
let host: HTMLDivElement | null = null;

function post(partial: Partial<MomentPost> & { id: string; authorId: MomentPost['authorId'] }): MomentPost {
  return {
    createdAt: Date.parse('2026-12-02T12:00:00+08:00'),
    text: '內容',
    media: [],
    visibility: 'everyone',
    likedBy: [],
    commentIds: [],
    ...partial,
  };
}

function mount() {
  host = document.createElement('div');
  host.id = 'app';
  document.body.appendChild(host);
  root = createRoot(host);
  act(() => { root!.render(createElement(MomentsCover)); });
  return host;
}

describe('MomentsCover profile header', () => {
  beforeEach(() => {
    useAppStore.setState({
      profile: {
        ...useAppStore.getState().profile,
        displayName: '夜航',
        signature: '慢慢走，也不遲。',
        bio: '這行不該出現在簽名已存在時',
      },
    });
    useMomentsStore.setState({
      posts: [
        post({ id: 'mine', authorId: CURRENT_USER_MOMENT_AUTHOR_ID }),
        post({ id: 'theirs', authorId: 'agent:character-luna' }),
      ],
      comments: [],
      hydrated: true,
      loading: false,
      error: undefined,
    });
    useCompanionBoardStore.setState({ boardItems: [] });
  });

  afterEach(() => {
    act(() => root?.unmount());
    host?.remove();
    root = null;
    host = null;
    useMomentsStore.setState({ posts: [], comments: [], hydrated: false, loading: false, error: undefined });
    useCompanionBoardStore.setState({ boardItems: [] });
  });

  it('renders a compact profile and keeps guestbook actions without the leftover empty rail', () => {
    const el = mount();
    const profile = el.querySelector('[data-testid="moments-profile"]');
    expect(profile).not.toBeNull();
    expect(profile?.querySelector('.moments-profile-name')?.textContent).toBe('夜航');
    expect(profile?.querySelector('.moments-profile-bio')?.textContent).toBe('慢慢走，也不遲。');
    expect(profile?.querySelector('.moments-profile-meta')?.textContent).toBe('1 則動態');
    expect(el.textContent).not.toContain('Rune · 朋友圈');
    expect(el.textContent).not.toContain('還沒有留言。');
    expect(el.querySelector('.cover-memo-empty')).toBeNull();
    expect(el.querySelector('.moments-cover-bar')).toBeNull();
    expect(el.querySelector('[data-testid="moments-board-add"]')?.textContent).toBe('寫封面留言');
    expect(el.querySelector('[data-testid="moments-board-history"]')?.textContent).toBe('查看封面留言');
  });

  it('opens the existing guestbook history dialog from the compact control', () => {
    const el = mount();
    act(() => { el.querySelector<HTMLButtonElement>('[data-testid="moments-board-history"]')?.click(); });
    expect(document.body.textContent).toContain('全部留言');
    expect(document.body.textContent).toContain('還沒有留言。');
  });

  it('falls back to bio when there is no signature and counts only the owner posts', () => {
    useAppStore.setState({
      profile: { ...useAppStore.getState().profile, signature: '', bio: '今天也慢慢來。' },
    });
    useMomentsStore.setState({ posts: [], comments: [], hydrated: true, loading: false });
    const el = mount();
    expect(el.querySelector('.moments-profile-bio')?.textContent).toBe('今天也慢慢來。');
    expect(el.querySelector('.moments-profile-meta')?.textContent).toBe('還沒有動態');
  });

  it('keeps guestbook text actions and never renders the flip-card rail', () => {
    useCompanionBoardStore.setState({
      boardItems: [{
        id: 'memo-1',
        type: 'note',
        title: '散步備註',
        note: '橋下的反光可以再拍一張。',
        pinned: false,
        createdAt: Date.parse('2026-11-15T12:00:00+08:00'),
        updatedAt: Date.parse('2026-11-15T12:00:00+08:00'),
        order: 0,
      }],
    });
    const el = mount();
    expect(el.querySelector('[data-testid="moments-board-add"]')?.textContent).toBe('寫封面留言');
    expect(el.querySelector('[data-testid="moments-board-history"]')?.textContent).toBe('封面留言 1');
    expect(el.querySelector('.guestbook-card')).toBeNull();
    expect(el.querySelector('.cover-memo-area')).toBeNull();
    act(() => { el.querySelector<HTMLButtonElement>('[data-testid="moments-board-history"]')?.click(); });
    expect(document.body.textContent).toContain('全部留言');
    expect(document.body.textContent).toContain('散步備註');
  });
});
