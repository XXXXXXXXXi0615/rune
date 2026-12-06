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
  });

  afterEach(() => {
    act(() => root?.unmount());
    host?.remove();
    root = null;
    host = null;
    useMomentsStore.setState({ posts: [], comments: [], hydrated: false, loading: false, error: undefined });
    useCompanionBoardStore.setState({ boardItems: [] });
  });

  it('overlays the display name on the cover and drops the info block under it', () => {
    const el = mount();
    const name = el.querySelector('[data-testid="moments-cover-name"]');
    expect(name).not.toBeNull();
    expect(name?.textContent).toBe('夜航');
    expect(el.querySelector('.moments-cover-hero')?.contains(name)).toBe(true);
    expect(el.querySelector('[data-testid="moments-profile"]')).toBeNull();
    expect(el.querySelector('.moments-profile-bio')).toBeNull();
    expect(el.querySelector('.moments-profile-meta')).toBeNull();
    expect(el.textContent).not.toContain('慢慢走，也不遲。');
    expect(el.textContent).not.toContain('這行不該出現在簽名已存在時');
    expect(el.textContent).not.toContain('1 則動態');
    expect(el.textContent).not.toContain('還沒有動態');
    expect(el.textContent).not.toContain('寫封面留言');
    expect(el.textContent).not.toContain('封面留言');
    expect(el.textContent).not.toContain('Rune · 朋友圈');
    expect(el.querySelector('[data-testid="moments-board-add"]')).toBeNull();
    expect(el.querySelector('[data-testid="moments-board-history"]')).toBeNull();
    expect(el.querySelector('.cover-memo')).toBeNull();
    expect(el.querySelector('.guestbook-card')).toBeNull();
    expect(el.querySelector('.moments-cover-bar')).toBeNull();
    expect(el.querySelector('[data-testid="moments-cover-identity"]')).not.toBeNull();
    expect(el.querySelector('.cover-action-btn[aria-label="更換封面"]')).not.toBeNull();
  });

  it('keeps stored cover-comment data even though the entry points are gone', () => {
    const el = mount();
    expect(el.querySelector('[data-testid="moments-board-add"]')).toBeNull();
    expect(useCompanionBoardStore.getState().boardItems).toHaveLength(1);
    expect(useCompanionBoardStore.getState().boardItems[0]?.title).toBe('散步備註');
    expect(useAppStore.getState().profile.signature).toBe('慢慢走，也不遲。');
  });

  it('still hides the leftover empty rail when there are no posts or memos', () => {
    useAppStore.setState({
      profile: { ...useAppStore.getState().profile, signature: '', bio: '今天也慢慢來。' },
    });
    useMomentsStore.setState({ posts: [], comments: [], hydrated: true, loading: false });
    useCompanionBoardStore.setState({ boardItems: [] });
    const el = mount();
    expect(el.querySelector('[data-testid="moments-cover-name"]')?.textContent).toBe('夜航');
    expect(el.textContent).not.toContain('今天也慢慢來。');
    expect(el.textContent).not.toContain('還沒有動態');
    expect(el.querySelector('.cover-memo-empty')).toBeNull();
  });
});
