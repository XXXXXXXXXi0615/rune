import type { Conversation } from '@/types';

export type HistorySidebarFilter = 'all' | 'direct' | 'group' | 'unread';

export const HISTORY_SIDEBAR_FILTERS: { id: HistorySidebarFilter; label: string }[] = [
  { id: 'all', label: '全部' },
  { id: 'direct', label: '私人' },
  { id: 'group', label: '群組' },
  { id: 'unread', label: '未讀' },
];

export const HISTORY_PROJECT_PREVIEW_LIMIT = 3;

/** View-only filter for the history sidebar. Does not write conversation or project data. */
export function matchesHistorySidebarFilter(conversation: Conversation, filter: HistorySidebarFilter): boolean {
  if (filter === 'all') return true;
  if (filter === 'unread') return (conversation.unread || 0) > 0;
  if (filter === 'group') return conversation.kind === 'group' || conversation.type === 'group';
  return conversation.kind !== 'group' && conversation.type !== 'group';
}

export function shouldShowHistoryProject(matchCount: number, filter: HistorySidebarFilter): boolean {
  return filter === 'all' || matchCount > 0;
}

export function matchesBookmarkHistoryFilter(
  conversation: Pick<Conversation, 'kind' | 'type' | 'unread'> | undefined,
  filter: HistorySidebarFilter,
): boolean {
  if (filter === 'all') return true;
  if (!conversation) return false;
  return matchesHistorySidebarFilter(conversation as Conversation, filter);
}

export function visibleProjectConversations<T>(items: T[], revealed: boolean, limit = HISTORY_PROJECT_PREVIEW_LIMIT): T[] {
  if (revealed || items.length <= limit) return items;
  return items.slice(0, limit);
}
