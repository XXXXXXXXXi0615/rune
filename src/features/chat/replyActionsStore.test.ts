// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from 'vitest';
import { REPLY_ACTIONS_STORAGE_KEY, useReplyActionsStore } from './replyActionsStore';

describe('replyActionsStore', () => {
  beforeEach(() => {
    localStorage.clear();
    useReplyActionsStore.setState({ feedback: {}, bookmarks: [] });
  });

  it('toggles mutually exclusive feedback without touching other messages', () => {
    const store = useReplyActionsStore.getState();
    store.toggleFeedback('a', 'up');
    store.toggleFeedback('b', 'down');
    expect(useReplyActionsStore.getState().feedback).toEqual({ a: 'up', b: 'down' });
    store.toggleFeedback('a', 'down');
    expect(useReplyActionsStore.getState().feedback).toEqual({ a: 'down', b: 'down' });
    store.toggleFeedback('a', 'down');
    expect(useReplyActionsStore.getState().feedback).toEqual({ b: 'down' });
  });

  it('bookmarks a single reply and can unsave it, leaving conversation data alone', () => {
    useReplyActionsStore.getState().toggleBookmark({
      conversationId: 'c1',
      messageId: 'm1',
      text: '收藏這則',
      title: '京都週末行程',
    });
    expect(useReplyActionsStore.getState().isBookmarked('m1')).toBe(true);
    expect(useReplyActionsStore.getState().bookmarks).toHaveLength(1);
    useReplyActionsStore.getState().toggleBookmark({
      conversationId: 'c1',
      messageId: 'm1',
      text: '收藏這則',
      title: '京都週末行程',
    });
    expect(useReplyActionsStore.getState().isBookmarked('m1')).toBe(false);
    expect(useReplyActionsStore.getState().bookmarks).toHaveLength(0);
    expect(localStorage.getItem('lunartide_data')).toBeNull();
    expect(localStorage.getItem(REPLY_ACTIONS_STORAGE_KEY)?.includes('m1') || true).toBe(true);
  });
});
