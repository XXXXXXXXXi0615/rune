import type { JournalEntry } from '@/types';
import { isLocalDateKey } from '@/utils/date';

export function isCanonicalDailyLog(entry: JournalEntry): boolean {
  return entry.purpose === 'daily-log' && entry.author === 'user' && entry.origin === 'user'
    && entry.kind === 'diary' && entry.source === 'manual'
    && entry.aiAccess === 'private' && entry.access === 'private';
}

export type DailyLogLookup =
  | { status: 'invalid-date' }
  | { status: 'missing'; duplicates: false }
  | { status: 'active' | 'restore-required'; primary: JournalEntry; candidates: JournalEntry[]; duplicates: boolean };

/** Identity includes archived records. Tombstones never authorize automatic recreation. */
export function lookupDailyLog(entries: readonly JournalEntry[], localDate: string): DailyLogLookup {
  if (!isLocalDateKey(localDate)) return { status: 'invalid-date' };
  const matching = entries.filter(entry => isCanonicalDailyLog(entry) && entry.occurredOn === localDate);
  const active = matching.filter(entry => entry.deletedAt === undefined);
  const candidates = (active.length ? active : matching).slice().sort((a, b) => {
    const timeA = Date.parse(a.createdAt), timeB = Date.parse(b.createdAt);
    const time = (Number.isFinite(timeA) ? timeA : Infinity) - (Number.isFinite(timeB) ? timeB : Infinity);
    return time || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);
  });
  if (!candidates.length) return { status: 'missing', duplicates: false };
  return { status: active.length ? 'active' : 'restore-required', primary: candidates[0], candidates, duplicates: candidates.length > 1 };
}

/** Private Daily Logs are not offered by the existing ordinary call-context picker. */
export function isOrdinaryShareableJournal(entry: JournalEntry): boolean {
  return !entry.archived && !(entry.purpose === 'daily-log' && (entry.access === 'private' || entry.aiAccess === 'private'));
}
