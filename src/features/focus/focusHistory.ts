import type { FocusSessionEntry } from '@/types';
import type { TerminalActor } from '@/features/tidewatch/terminalEvents';
import { toLocalDateString } from '@/utils/date';

export type FocusTimelineFilter = 'all' | TerminalActor | 'focus';
export type ActivityTimelineRow = { id: string; ts: number; actor: TerminalActor; label: string };
export type FocusHistoryRow = {
  kind: 'focus';
  id: string;
  ts: number;
  actor: 'user';
  session: FocusSessionEntry;
  endTime: number | null;
  actualMinutes: number | null;
};
export type UnifiedTimelineRow = FocusHistoryRow | (ActivityTimelineRow & { kind: 'activity' });

/** Read-only projection of the existing authoritative log, never a second persisted ledger. */
export function projectFocusHistory(sessions: readonly FocusSessionEntry[]): FocusHistoryRow[] {
  const seen = new Set<string>();
  return sessions.flatMap(session => {
    const id = session.sessionId || session.id;
    if (!id || seen.has(id) || !Number.isFinite(new Date(session.startTime).getTime())) return [];
    seen.add(id);
    return [{
      kind: 'focus' as const, id, ts: session.startTime, actor: 'user' as const, session,
      endTime: Number.isFinite(new Date(session.endTime).getTime()) && session.endTime >= session.startTime
        ? session.endTime : null,
      actualMinutes: Number.isFinite(session.actualFocusMinutes) && session.actualFocusMinutes >= 0
        ? session.actualFocusMinutes : null,
    }];
  });
}

export function selectTimelineRows({ activities, history, filter, dayStart }: {
  activities: readonly ActivityTimelineRow[];
  history: readonly FocusHistoryRow[];
  filter: FocusTimelineFilter;
  dayStart: number;
}): UnifiedTimelineRow[] {
  const activityRows = filter === 'focus' ? [] : activities
    .filter(row => row.ts >= dayStart && (filter === 'all' || row.actor === filter))
    .sort((a, b) => b.ts - a.ts).slice(0, 30)
    .map(row => ({ ...row, kind: 'activity' as const }));
  const focusRows = filter === 'agent' ? [] : history;
  return [...activityRows, ...focusRows].sort((a, b) => b.ts - a.ts || a.id.localeCompare(b.id));
}

export function focusHistoryTime(timestamp: number): string {
  const date = new Date(timestamp);
  return `${toLocalDateString(date)} ${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}`;
}
