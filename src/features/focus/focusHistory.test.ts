import { describe, expect, it } from 'vitest';
import type { FocusSessionEntry } from '@/types';
import { focusHistoryTime, projectFocusHistory, selectTimelineRows, type ActivityTimelineRow } from './focusHistory';

function entry(patch: Partial<FocusSessionEntry> = {}): FocusSessionEntry {
  return { id: 'old-completed', date: '2026-10-01', startTime: new Date(2026, 9, 1, 23, 50).getTime(),
    endTime: new Date(2026, 9, 2, 0, 30).getTime(), actualFocusMinutes: 12, plannedFocusMinutes: 25,
    plannedRounds: 1, roundsCompleted: 1, interruptions: 0, status: 'completed', ...patch };
}
const dayStart = new Date(2026, 10, 25).getTime();
const activities: ActivityTimelineRow[] = [
  { id: 'user-open', ts: dayStart + 60000, actor: 'user', label: 'open' },
  { id: 'agent-tool', ts: dayStart + 120000, actor: 'agent', label: 'tool' },
  { id: 'yesterday', ts: dayStart - 1, actor: 'user', label: 'yesterday' },
];

describe('canonical focus history read projection', () => {
  it('keeps old and interrupted records, deduplicates by session identity without changing input', () => {
    const done = Object.freeze(entry({ sessionId: 'session-done' }));
    const stopped = Object.freeze(entry({ id: 'stopped', status: 'interrupted', actualFocusMinutes: 0.5 }));
    const input = Object.freeze([done, { ...done, id: 'duplicate-wrapper' }, stopped]);
    const before = JSON.stringify(input); const rows = projectFocusHistory(input);
    expect(rows.map(row => row.id)).toEqual(['session-done', 'stopped']);
    expect(rows[1].session.status).toBe('interrupted'); expect(rows[1].actualMinutes).toBe(0.5);
    expect(JSON.stringify(input)).toBe(before);
  });
  it('uses stored active minutes, not wall-clock span, planned length or completed rounds', () => {
    const [row] = projectFocusHistory([entry({ actualFocusMinutes: 12, plannedFocusMinutes: 99, roundsCompleted: 0 })]);
    expect(row.actualMinutes).toBe(12); expect(row.endTime! - row.ts).toBe(40 * 60000);
  });
  it('preserves a recorded zero and never repairs the unrelated settlement duration', () => {
    expect(projectFocusHistory([entry({ actualFocusMinutes: 0 })])[0].actualMinutes).toBe(0);
  });
  it('marks unavailable legacy end times honestly instead of inventing an end from active minutes', () => {
    expect(projectFocusHistory([entry({ endTime: 0 })])[0].endTime).toBeNull();
    expect(projectFocusHistory([entry({ endTime: Number.NaN })])[0].endTime).toBeNull();
  });
  it('formats local dates on both sides of midnight rather than persisted completion date', () => {
    const [row] = projectFocusHistory([entry({ date: '2026-10-02' })]);
    expect(focusHistoryTime(row.ts)).toBe('2026-10-01 23:50');
    expect(focusHistoryTime(row.endTime!)).toBe('2026-10-02 00:30');
  });
  it('sorts all-date focus and today generic activity newest first, with stable actor filters', () => {
    const history = projectFocusHistory([entry(), entry({ id: 'recent', startTime: dayStart + 90000, endTime: dayStart + 180000 })]);
    const rows = (filter: 'all' | 'focus' | 'user' | 'agent') => selectTimelineRows({ activities, history, filter, dayStart });
    expect(rows('all').map(row => row.id)).toEqual(['agent-tool', 'recent', 'user-open', 'old-completed']);
    expect(rows('focus').map(row => row.id)).toEqual(['recent', 'old-completed']);
    expect(rows('user').map(row => row.id)).toEqual(['recent', 'user-open', 'old-completed']);
    expect(rows('agent').map(row => row.id)).toEqual(['agent-tool']);
  });
  it('keeps focus history across day/week boundaries and includes generic activity at midnight only', () => {
    const history = projectFocusHistory([entry()]);
    expect(selectTimelineRows({ activities: [{ ...activities[0], ts: dayStart }], history, dayStart, filter: 'all' })).toHaveLength(2);
    expect(selectTimelineRows({ activities, history, dayStart: dayStart + 86400000, filter: 'all' }).map(row => row.id)).toEqual(['old-completed']);
  });
  it('does not impose the generic 30-row retention/display cap on focus records', () => {
    const history = projectFocusHistory(Array.from({ length: 45 }, (_, i) => entry({ id: String(i) })));
    expect(selectTimelineRows({ activities, history, dayStart, filter: 'focus' })).toHaveLength(45);
  });
  it('handles empty history without creating a record', () => {
    expect(projectFocusHistory([])).toEqual([]);
    expect(selectTimelineRows({ activities: [], history: [], dayStart, filter: 'focus' })).toEqual([]);
  });
});
