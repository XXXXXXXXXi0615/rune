import { parseLocalDateKey, toLocalDateString } from '@/utils/date';
import type { CheckInRecord } from '@/features/tideclock/types';

export interface HeatmapDay {
  dateKey: string;
  date: Date;
  column: number;
  row: number;
}

/** Year-anchored seven-day columns: always 53 columns, including leap years.
 * No UTC date parsing, fixed-duration arithmetic or persisted projection. */
export function buildCheckInYear(year: number): HeatmapDay[] {
  if (!Number.isInteger(year) || year < 1900 || year > 9999) return [];
  const days: HeatmapDay[] = [];
  const cursor = new Date(year, 0, 1);
  while (cursor.getFullYear() === year) {
    const index = days.length;
    days.push({ dateKey: toLocalDateString(cursor), date: new Date(cursor), column: Math.floor(index / 7), row: index % 7 });
    cursor.setDate(cursor.getDate() + 1);
  }
  return days;
}

/** Ephemeral lookup of references to the canonical records, not a second history. */
export function indexCheckInRecords(records: readonly CheckInRecord[]): ReadonlyMap<string, CheckInRecord> {
  const index = new Map<string, CheckInRecord>();
  for (const record of records) {
    if (record.kind === 'clock_in' && !index.has(record.date)) index.set(record.date, record);
  }
  return index;
}

export function checkInHeatmapStatus(dateKey: string, todayKey: string, record?: CheckInRecord) {
  if (dateKey > todayKey) return { kind: 'future' as const, label: '尚未到來', reported: false };
  const reported = record?.status === 'completed' || record?.status === 'late';
  if (reported) return { kind: 'reported' as const, label: record?.status === 'late' ? '已簽到 · 遲到' : '已簽到', reported: true };
  return { kind: 'empty' as const, label: '當日沒有簽到紀錄', reported: false };
}

/** Only the real clockInAt is a check-in timestamp. Never invent it from createdAt. */
export function checkInHistoryTime(record?: CheckInRecord): string | null {
  if (!record?.clockInAt || Number.isNaN(new Date(record.clockInAt).getTime())) return null;
  return new Date(record.clockInAt).toLocaleTimeString('zh-TW', { hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23' });
}

export function heatmapDateLabel(dateKey: string): string {
  const date = parseLocalDateKey(dateKey);
  return Number.isNaN(+date) ? dateKey : date.toLocaleDateString('zh-TW', { year: 'numeric', month: 'long', day: 'numeric', weekday: 'long' });
}

export function heatmapKeyboardIndex(index: number, key: string, count: number, control = false): number {
  const target = key === 'ArrowLeft' ? index - 7 : key === 'ArrowRight' ? index + 7
    : key === 'ArrowUp' ? index - 1 : key === 'ArrowDown' ? index + 1
    : key === 'Home' ? control ? 0 : index - index % 7
    : key === 'End' ? control ? count - 1 : index + 6 - index % 7 : index;
  return Math.max(0, Math.min(count - 1, target));
}

export type CellState = 'done' | 'missed' | 'upcoming' | 'beforeStart' | 'today';
export const isReported = (record?: CheckInRecord) => record?.status === 'completed' || record?.status === 'late';
/** First actual check-in, excluding synthetic missed records and clock-outs. */
export function checkInStartDate(records: readonly CheckInRecord[]): string | null {
  return records.filter(r => r.kind === 'clock_in' && isReported(r)).map(r => r.date).sort()[0] ?? null;
}
/** Today is an overlay: consumers retain done/missed fill independently of its gold ring.
 * No history means no visible dates, including today. All keys use local calendar dates. */
export function getCellState(date: string, today: string, start: string | null, record?: CheckInRecord): CellState {
  if (!start || date < start) return 'beforeStart';
  if (date === today) return 'today';
  if (date > today) return 'upcoming';
  return isReported(record) ? 'done' : 'missed';
}
export function buildCheckInMonth(year: number, month: number, weekStart: 0 | 1): (string | null)[] {
  const first = new Date(year, month, 1);
  const lead = (first.getDay() - weekStart + 7) % 7;
  const count = new Date(year, month + 1, 0).getDate();
  return Array.from({ length: Math.ceil((lead + count) / 7) * 7 }, (_, i) =>
    i < lead || i >= lead + count ? null : toLocalDateString(new Date(year, month, i - lead + 1)));
}
/** Same preference key and Monday fallback as CalendarPage; never writes preferences. */
export function readCheckInWeekStart(): 0 | 1 {
  try { return JSON.parse(localStorage.getItem('lunartide-calendar-display-v1') || '{}')?.weekStart === 0 ? 0 : 1; }
  catch { return 1; }
}
