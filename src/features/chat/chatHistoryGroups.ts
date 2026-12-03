export type HistoryGroupId = 'pinned' | 'today' | 'yesterday' | 'earlier';

export const HISTORY_GROUP_LABELS: Record<HistoryGroupId, string> = {
  pinned: '釘選',
  today: '今天',
  yesterday: '昨天',
  earlier: '更早',
};

export type HistoryConversationLike = {
  pinned?: boolean;
  lastMessageAt?: number;
  updatedAt: number;
};

export function historyBucket(ts: number, now = Date.now()): Exclude<HistoryGroupId, 'pinned'> {
  const date = new Date(now);
  const startToday = new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime();
  const startYesterday = startToday - 86_400_000;
  if (ts >= startToday) return 'today';
  if (ts >= startYesterday) return 'yesterday';
  return 'earlier';
}

export function conversationHistoryTime(item: HistoryConversationLike): number {
  return item.lastMessageAt || item.updatedAt;
}

export function groupHistoryConversations<T extends HistoryConversationLike>(
  items: T[],
  now = Date.now(),
): { id: HistoryGroupId; label: string; items: T[] }[] {
  const byTime = (a: T, b: T) => conversationHistoryTime(b) - conversationHistoryTime(a);
  const pinned = items.filter((item) => item.pinned).sort(byTime);
  const buckets: Record<Exclude<HistoryGroupId, 'pinned'>, T[]> = {
    today: [],
    yesterday: [],
    earlier: [],
  };
  for (const item of items.filter((entry) => !entry.pinned).sort(byTime)) {
    buckets[historyBucket(conversationHistoryTime(item), now)].push(item);
  }
  const groups: { id: HistoryGroupId; label: string; items: T[] }[] = [];
  if (pinned.length) groups.push({ id: 'pinned', label: HISTORY_GROUP_LABELS.pinned, items: pinned });
  for (const id of ['today', 'yesterday', 'earlier'] as const) {
    if (buckets[id].length) groups.push({ id, label: HISTORY_GROUP_LABELS[id], items: buckets[id] });
  }
  return groups;
}
