import { describe, expect, it } from 'vitest';
import type { Conversation } from '@/types';
import {
  matchesHistorySidebarFilter,
  visibleProjectConversations,
  HISTORY_PROJECT_PREVIEW_LIMIT,
  shouldShowHistoryProject,
  matchesBookmarkHistoryFilter,
} from './historySidebarFilter';

function conv(partial: Partial<Conversation> & { id: string }): Conversation {
  return {
    title: '對話',
    messages: [],
    createdAt: 1,
    updatedAt: 1,
    autoTitle: true,
    kind: 'direct',
    type: 'direct',
    ...partial,
  } as Conversation;
}

describe('matchesHistorySidebarFilter', () => {
  it('keeps every conversation when the filter is 全部', () => {
    expect(matchesHistorySidebarFilter(conv({ id: 'a', kind: 'group', unread: 0 }), 'all')).toBe(true);
    expect(matchesHistorySidebarFilter(conv({ id: 'b', unread: 2 }), 'all')).toBe(true);
  });

  it('treats non-group conversations as 私人', () => {
    expect(matchesHistorySidebarFilter(conv({ id: 'a', kind: 'direct' }), 'direct')).toBe(true);
    expect(matchesHistorySidebarFilter(conv({ id: 'b', kind: 'group' }), 'direct')).toBe(false);
  });

  it('keeps only group conversations for 群組', () => {
    expect(matchesHistorySidebarFilter(conv({ id: 'a', kind: 'group' }), 'group')).toBe(true);
    expect(matchesHistorySidebarFilter(conv({ id: 'b', kind: 'direct' }), 'group')).toBe(false);
  });

  it('keeps only conversations with unread > 0 for 未讀', () => {
    expect(matchesHistorySidebarFilter(conv({ id: 'a', unread: 3 }), 'unread')).toBe(true);
    expect(matchesHistorySidebarFilter(conv({ id: 'b', unread: 0 }), 'unread')).toBe(false);
    expect(matchesHistorySidebarFilter(conv({ id: 'c' }), 'unread')).toBe(false);
  });
});

describe('visibleProjectConversations', () => {
  it(`shows only the first ${3} items until revealed`, () => {
    const items = [1, 2, 3, 4, 5];
    expect(visibleProjectConversations(items, false)).toEqual([1, 2, 3]);
    expect(visibleProjectConversations(items, true)).toEqual(items);
    expect(HISTORY_PROJECT_PREVIEW_LIMIT).toBe(3);
    expect(visibleProjectConversations([1, 2], false)).toEqual([1, 2]);
  });
});

describe('shouldShowHistoryProject', () => {
  it('keeps empty projects only when the filter is 全部', () => {
    expect(shouldShowHistoryProject(0, 'all')).toBe(true);
    expect(shouldShowHistoryProject(0, 'group')).toBe(false);
    expect(shouldShowHistoryProject(0, 'direct')).toBe(false);
    expect(shouldShowHistoryProject(0, 'unread')).toBe(false);
    expect(shouldShowHistoryProject(2, 'group')).toBe(true);
  });
});

describe('matchesBookmarkHistoryFilter', () => {
  it('shows every bookmark when the filter is 全部, including a missing conversation', () => {
    expect(matchesBookmarkHistoryFilter(undefined, 'all')).toBe(true);
    expect(matchesBookmarkHistoryFilter(conv({ id: 'a', kind: 'group' }), 'all')).toBe(true);
  });

  it('hides a bookmark whose conversation is missing or does not match an active filter', () => {
    expect(matchesBookmarkHistoryFilter(undefined, 'group')).toBe(false);
    expect(matchesBookmarkHistoryFilter(conv({ id: 'a', kind: 'group' }), 'group')).toBe(true);
    expect(matchesBookmarkHistoryFilter(conv({ id: 'b', kind: 'direct' }), 'group')).toBe(false);
    expect(matchesBookmarkHistoryFilter(conv({ id: 'c', unread: 2 }), 'unread')).toBe(true);
    expect(matchesBookmarkHistoryFilter(conv({ id: 'd', unread: 0 }), 'unread')).toBe(false);
  });
});
