import type { JournalEntry } from '@/types';
import { isLocalDateKey } from '@/utils/date';
import { isCanonicalDailyLog, lookupDailyLog } from './dailyLog';

export interface DailyLogLibraryRow {
  id: string;
  date: string;
  content: string;
  archived: boolean;
  duplicates: boolean;
  entry: JournalEntry;
}

export interface DailyLogLibraryProjection {
  rows: DailyLogLibraryRow[];
  anomalyCount: number;
}

/** Read-only projection. It never repairs, copies or persists Journal data. */
export function projectDailyLogLibrary(
  entries: readonly JournalEntry[],
  today: string,
): DailyLogLibraryProjection {
  const dates = new Set<string>();
  let anomalyCount = 0;

  for (const entry of entries) {
    if (!isCanonicalDailyLog(entry)) continue;
    if (!isLocalDateKey(entry.occurredOn)) {
      anomalyCount += 1;
      continue;
    }
    dates.add(entry.occurredOn);
  }

  const rows: DailyLogLibraryRow[] = [];
  for (const date of dates) {
    const found = lookupDailyLog(entries, date);
    if (found.status !== 'active') continue;
    if (date > today) {
      anomalyCount += found.candidates.length;
      continue;
    }
    rows.push({
      id: found.primary.id,
      date,
      content: found.primary.content,
      archived: found.primary.archived,
      duplicates: found.duplicates,
      entry: found.primary,
    });
  }

  rows.sort((a, b) => b.date.localeCompare(a.date) || a.id.localeCompare(b.id));
  return { rows, anomalyCount };
}
