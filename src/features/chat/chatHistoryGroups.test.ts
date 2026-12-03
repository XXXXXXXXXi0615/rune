import { describe, expect, it } from 'vitest';
import { groupHistoryConversations, historyBucket } from './chatHistoryGroups';

const NOW = Date.parse('2026-11-30T10:00:00+08:00');

function item(id: string, ts: number, pinned = false) {
  return { id, updatedAt: ts, lastMessageAt: ts, pinned };
}

describe('historyBucket', () => {
  it('groups local today, yesterday and earlier', () => {
    expect(historyBucket(Date.parse('2026-11-30T00:00:00+08:00'), NOW)).toBe('today');
    expect(historyBucket(Date.parse('2026-11-30T23:59:59+08:00'), NOW)).toBe('today');
    expect(historyBucket(Date.parse('2026-11-29T23:59:59+08:00'), NOW)).toBe('yesterday');
    expect(historyBucket(Date.parse('2026-11-29T00:00:00+08:00'), NOW)).toBe('yesterday');
    expect(historyBucket(Date.parse('2026-11-28T23:59:59+08:00'), NOW)).toBe('earlier');
  });
});

describe('groupHistoryConversations', () => {
  it('puts pinned first, then date groups, newest first inside each group', () => {
    const pinnedOld = item('pin', Date.parse('2026-11-01T12:00:00+08:00'), true);
    const todayNew = item('t2', Date.parse('2026-11-30T09:00:00+08:00'));
    const todayOld = item('t1', Date.parse('2026-11-30T08:00:00+08:00'));
    const yesterday = item('y', Date.parse('2026-11-29T18:00:00+08:00'));
    const earlier = item('e', Date.parse('2026-10-01T18:00:00+08:00'));
    const groups = groupHistoryConversations([todayOld, earlier, pinnedOld, yesterday, todayNew], NOW);
    expect(groups.map((group) => group.id)).toEqual(['pinned', 'today', 'yesterday', 'earlier']);
    expect(groups[0].items.map((row) => row.id)).toEqual(['pin']);
    expect(groups[1].items.map((row) => row.id)).toEqual(['t2', 't1']);
    expect(groups[2].label).toBe('昨天');
    expect(groups[3].label).toBe('更早');
  });

  it('omits empty buckets', () => {
    const groups = groupHistoryConversations([item('t', Date.parse('2026-11-30T09:00:00+08:00'))], NOW);
    expect(groups).toHaveLength(1);
    expect(groups[0].id).toBe('today');
  });
});
