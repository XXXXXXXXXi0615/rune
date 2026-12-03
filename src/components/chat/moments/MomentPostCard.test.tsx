// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { MemoryRouter } from 'react-router-dom';
import { MomentPostCard } from './MomentPostCard';
import { CURRENT_USER_MOMENT_AUTHOR_ID, type MomentComment, type MomentPost } from '@/features/moments/domain';
import { useAppStore } from '@/store/useAppStore';
import { useCharacterStore } from '@/store/useCharacterStore';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let root: Root | null = null;
let host: HTMLDivElement | null = null;

function mount(node: React.ReactNode) {
  host = document.createElement('div');
  document.body.appendChild(host);
  root = createRoot(host);
  act(() => { root!.render(createElement(MemoryRouter, null, node)); });
  return host;
}

function post(partial: Partial<MomentPost> = {}): MomentPost {
  return {
    id: 'post-1',
    authorId: CURRENT_USER_MOMENT_AUTHOR_ID,
    createdAt: Date.parse('2026-12-01T12:00:00+08:00'),
    text: '把散步路線記下來。',
    media: [],
    visibility: 'everyone',
    likedBy: [CURRENT_USER_MOMENT_AUTHOR_ID, 'agent:character-luna', 'agent:character-selene'],
    commentIds: ['c1', 'c2'],
    ...partial,
  };
}

function comments(): MomentComment[] {
  return [
    { id: 'c1', postId: 'post-1', authorId: 'agent:character-luna', text: '傍晚那段很好。', createdAt: Date.parse('2026-12-01T13:00:00+08:00') },
    { id: 'c2', postId: 'post-1', authorId: CURRENT_USER_MOMENT_AUTHOR_ID, parentCommentId: 'c1', replyToAuthorId: 'agent:character-luna', text: '明天再補。', createdAt: Date.parse('2026-12-01T14:00:00+08:00') },
  ];
}

const handlers = {
  onLike: vi.fn(),
  onComment: vi.fn(),
  onReply: vi.fn(),
  onDeletePost: vi.fn(),
  onEditPost: vi.fn(),
  onDeleteComment: vi.fn(),
};

describe('MomentPostCard', () => {
  beforeEach(() => {
    Object.values(handlers).forEach((fn) => fn.mockReset());
    useCharacterStore.setState({
      characters: [
        { id: 'character-luna', name: 'Luna', subtitle: '', description: '', greeting: '', personality: '', speakingStyle: '', relationship: '', scenario: '', folderId: 'core', tags: [], capabilities: [], systemPrompt: '', isBuiltIn: false, isArchived: false, createdAt: 1, updatedAt: 1 },
        { id: 'character-selene', name: 'Selene', subtitle: '', description: '', greeting: '', personality: '', speakingStyle: '', relationship: '', scenario: '', folderId: 'core', tags: [], capabilities: [], systemPrompt: '', isBuiltIn: false, isArchived: false, createdAt: 1, updatedAt: 1 },
      ],
    } as never);
    useAppStore.setState({
      userName: '夜航',
      profile: { ...useAppStore.getState().profile, displayName: '夜航' },
      partner: { ...useAppStore.getState().partner, displayName: '月潮', name: '月潮' },
    });
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: { writeText: vi.fn().mockResolvedValue(undefined) },
    });
  });

  afterEach(() => {
    act(() => root?.unmount());
    host?.remove();
    root = null;
    host = null;
  });

  it('lists distinct liked-by names and keeps comments collapsed', () => {
    const el = mount(createElement(MomentPostCard, { post: post(), comments: comments(), ...handlers }));
    expect(el.querySelector('[data-testid="moment-liked-by"]')?.textContent).toContain('夜航、Luna、Selene');
    expect(el.querySelector('[data-testid="moment-comments-toggle"]')?.textContent).toBe('查看 2 則留言');
    expect(el.querySelector('[data-comment-id="c1"]')).toBeNull();
    act(() => { (el.querySelector('[data-testid="moment-comments-toggle"]') as HTMLButtonElement).click(); });
    expect(el.querySelector('[data-comment-id="c1"]')?.textContent).toContain('Luna');
    expect(el.querySelector('[data-testid="moment-comments-collapse"]')).not.toBeNull();
  });

  it('shows copy, edit and delete on the owner menu', () => {
    const el = mount(createElement(MomentPostCard, { post: post(), comments: comments(), ...handlers }));
    act(() => { (el.querySelector('[data-testid="moment-post-menu"]') as HTMLButtonElement).click(); });
    expect(el.querySelector('[data-testid="moment-post-copy"]')).not.toBeNull();
    expect(el.querySelector('[data-testid="moment-post-edit"]')).not.toBeNull();
    expect(el.querySelector('[data-testid="moment-post-delete"]')).not.toBeNull();
  });

  it('only offers copy on someone else\'s post menu', () => {
    const el = mount(createElement(MomentPostCard, { post: post({ authorId: 'agent:character-luna' }), comments: comments(), ...handlers }));
    act(() => { (el.querySelector('[data-testid="moment-post-menu"]') as HTMLButtonElement).click(); });
    expect(el.querySelector('[data-testid="moment-post-copy"]')).not.toBeNull();
    expect(el.querySelector('[data-testid="moment-post-edit"]')).toBeNull();
    expect(el.querySelector('[data-testid="moment-post-delete"]')).toBeNull();
  });
});
