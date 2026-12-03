import { isOngoingPeriod, listOngoingPeriods, type PeriodRecord } from '@/utils/periodStorage';
import { buildCycleStudio } from '@/features/calendar/cycleStudioModel';

const DAY_MS = 86_400_000;
const MIN_INTERVAL = 14;
const MAX_INTERVAL = 60;
const MAX_INTERVAL_SPREAD = 7;

/**
 * Civil-day serial identical to cycleStudioModel's private dayNumber.
 * Kept local so the official predictor file is not modified this stage.
 */
export function seleneDayNumber(key: string): number {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(key)) return NaN;
  const time = Date.parse(`${key}T00:00:00Z`);
  return Number.isFinite(time) && new Date(time).toISOString().slice(0, 10) === key ? time / DAY_MS : NaN;
}

function median(values: number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  return Math.round((sorted[Math.floor((sorted.length - 1) / 2)] + sorted[Math.floor(sorted.length / 2)]) / 2);
}

/** Inclusive span in civil days. Same-day is 1. Invalid or inverted bounds return null. */
export function inclusiveDaySpan(startDate: string, endDate: string): number | null {
  const start = seleneDayNumber(startDate);
  const end = seleneDayNumber(endDate);
  if (!Number.isFinite(start) || !Number.isFinite(end) || end < start) return null;
  return end - start + 1;
}

export type SeleneOngoingMetric =
  | { kind: 'ongoing'; days: number }
  | { kind: 'none' };

export type SeleneCompletedDurationMetric =
  | { kind: 'available'; days: number }
  | { kind: 'none' };

export type SeleneReferenceIntervalMetric =
  | {
      kind: 'available';
      typicalDays: number;
      shortestDays: number;
      longestDays: number;
      intervalCount: number;
      validStartCount: number;
    }
  | { kind: 'insufficient' }
  | { kind: 'irregular' };

export type SeleneOverviewMetrics = {
  ongoing: SeleneOngoingMetric;
  lastCompleted: SeleneCompletedDurationMetric;
  referenceInterval: SeleneReferenceIntervalMetric;
  recordCount: number;
  multipleOngoing: boolean;
};

export type SeleneMetricCopy = {
  label: string;
  value: string;
  detail: string;
  empty: boolean;
};

function canAnchorInterval(record: PeriodRecord): boolean {
  return record.flowLevel !== '無' && record.flowLevel !== '點滴';
}

/**
 * Reference interval uses the same qualification as buildCycleStudio:
 * last 7 anchored periods, start-to-start intervals, 14–60 days, spread ≤ 7,
 * 「無／點滴」cannot anchor, at least two intervals. Typical is the median.
 * Official status is read from buildCycleStudio so this helper cannot invent a second forecast.
 */
function referenceIntervalFromOfficialModel(
  records: readonly PeriodRecord[],
  today: string,
): SeleneReferenceIntervalMetric {
  const studio = buildCycleStudio(records, today);
  if (studio.status === 'insufficient') return { kind: 'insufficient' };
  if (studio.status === 'irregular') return { kind: 'irregular' };

  const now = seleneDayNumber(today);
  if (!Number.isFinite(now)) return { kind: 'insufficient' };

  const periods: { start: number; end: number }[] = [];
  const ordered = [...records].sort((a, b) => a.startDate.localeCompare(b.startDate));
  for (const record of ordered) {
    const start = seleneDayNumber(record.startDate);
    if (!Number.isFinite(start) || start > now || !canAnchorInterval(record)) continue;
    const rawEnd = isOngoingPeriod(record) ? now : seleneDayNumber(record.endDate ?? '');
    if (!Number.isFinite(rawEnd) || start > rawEnd) continue;
    const end = Math.min(rawEnd, now);
    const last = periods.at(-1);
    if (last && start <= last.end + 1) last.end = Math.max(last.end, end);
    else periods.push({ start, end });
  }
  const recent = periods.slice(-7);
  const intervals = recent.slice(1).map((period, i) => period.start - recent[i].start);
  if (intervals.length < 2) return { kind: 'insufficient' };
  const shortestDays = Math.min(...intervals);
  const longestDays = Math.max(...intervals);
  const irregular = shortestDays < MIN_INTERVAL || longestDays > MAX_INTERVAL || longestDays - shortestDays > MAX_INTERVAL_SPREAD;
  if (irregular) return { kind: 'irregular' };
  return {
    kind: 'available',
    typicalDays: median(intervals),
    shortestDays,
    longestDays,
    intervalCount: intervals.length,
    validStartCount: recent.length,
  };
}

function latestCompletedDuration(records: readonly PeriodRecord[]): SeleneCompletedDurationMetric {
  let best: { start: string; days: number } | null = null;
  for (const record of records) {
    if (isOngoingPeriod(record) || !record.endDate) continue;
    const days = inclusiveDaySpan(record.startDate, record.endDate);
    if (days == null) continue;
    if (!best || record.startDate > best.start || (record.startDate === best.start && days > best.days)) {
      best = { start: record.startDate, days };
    }
  }
  return best ? { kind: 'available', days: best.days } : { kind: 'none' };
}

export function buildSeleneOverviewMetrics(input: {
  records: readonly PeriodRecord[];
  today: string;
}): SeleneOverviewMetrics {
  const ongoingList = listOngoingPeriods(input.records);
  const current = ongoingList[0];
  let ongoing: SeleneOngoingMetric = { kind: 'none' };
  if (current) {
    const days = inclusiveDaySpan(current.startDate, input.today);
    if (days != null) ongoing = { kind: 'ongoing', days };
  }
  return {
    ongoing,
    lastCompleted: latestCompletedDuration(input.records),
    referenceInterval: referenceIntervalFromOfficialModel(input.records, input.today),
    recordCount: input.records.length,
    multipleOngoing: ongoingList.length > 1,
  };
}

export function formatSeleneOverviewCopy(metrics: SeleneOverviewMetrics): {
  ongoing: SeleneMetricCopy;
  lastCompleted: SeleneMetricCopy;
  referenceInterval: SeleneMetricCopy;
  recordCount: SeleneMetricCopy;
} {
  const ongoing: SeleneMetricCopy = metrics.ongoing.kind === 'ongoing'
    ? { label: '進行中天數', value: `第 ${metrics.ongoing.days} 天`, detail: '含開始當天', empty: false }
    : { label: '進行中天數', value: '暫無進行中', detail: '', empty: true };

  const lastCompleted: SeleneMetricCopy = metrics.lastCompleted.kind === 'available'
    ? { label: '最近已結束', value: `${metrics.lastCompleted.days} 天`, detail: '含首尾日', empty: false }
    : { label: '最近已結束', value: '尚無已結束紀錄', detail: '', empty: true };

  let referenceInterval: SeleneMetricCopy;
  if (metrics.referenceInterval.kind === 'available') {
    const item = metrics.referenceInterval;
    const range = item.shortestDays === item.longestDays
      ? `${item.typicalDays} 天`
      : `最短 ${item.shortestDays}–最長 ${item.longestDays} 天`;
    referenceInterval = {
      label: '參考間隔',
      value: `${item.typicalDays} 天`,
      detail: `${range} · ${item.intervalCount} 次間隔`,
      empty: false,
    };
  } else if (metrics.referenceInterval.kind === 'irregular') {
    referenceInterval = { label: '參考間隔', value: '節奏不穩定', detail: '暫不顯示參考間隔', empty: true };
  } else {
    referenceInterval = { label: '參考間隔', value: '樣本不足', detail: '有效開始次數還不夠', empty: true };
  }

  return {
    ongoing,
    lastCompleted,
    referenceInterval,
    recordCount: {
      label: '紀錄筆數',
      value: `${metrics.recordCount} 筆`,
      detail: '已保存的紀錄',
      empty: false,
    },
  };
}

/** Visible and accessible text when the page privacy mask is on. Secrets stay out of the DOM. */
export function selenePrivacyText(value: string, privacy: boolean): string {
  return privacy ? '已隱藏' : value;
}

/** @deprecated Use selenePrivacyText; kept as an alias for earlier tests. */
export const seleneAccessibleMetricValue = selenePrivacyText;
