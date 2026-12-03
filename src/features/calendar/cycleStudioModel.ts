import { isOngoingPeriod, type PeriodRecord } from '@/utils/periodStorage';

export const CYCLE_PHASES = [
  { id: 'menstruation', label: '月經期' },
  { id: 'follicular', label: '卵泡期' },
  { id: 'ovulation', label: '排卵窗口' },
  { id: 'luteal', label: '黃體期' },
] as const;

export type StudioPhase = typeof CYCLE_PHASES[number]['id'];
export type CycleMark = { phase: StudioPhase; label: string; actual?: boolean };
type DayRange = { start: number; end: number };
type PhaseRange = DayRange & { phase: StudioPhase };

const DAY_MS = 86_400_000;
const MIN_INTERVAL = 14;
const MAX_INTERVAL = 60;
const MAX_INTERVAL_SPREAD = 7;

function dayNumber(key: string): number {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(key)) return NaN;
  const time = Date.parse(`${key}T00:00:00Z`);
  return Number.isFinite(time) && new Date(time).toISOString().slice(0, 10) === key ? time / DAY_MS : NaN;
}

export function cycleDateKey(day: number): string {
  return new Date(day * DAY_MS).toISOString().slice(0, 10);
}

function median(values: number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  return Math.round((sorted[Math.floor((sorted.length - 1) / 2)] + sorted[Math.floor(sorted.length / 2)]) / 2);
}

export function buildCycleStudio(records: readonly PeriodRecord[], today: string) {
  const now = dayNumber(today);
  type Recorded = { start: number; end: number; record: PeriodRecord; ongoing: boolean };
  const recorded: Recorded[] = [];
  for (const record of records) {
    const start = dayNumber(record.startDate);
    if (!Number.isFinite(start)) continue;
    if (isOngoingPeriod(record)) {
      if (start <= now) recorded.push({ start, end: now, record, ongoing: true });
      continue;
    }
    const end = dayNumber(record.endDate ?? '');
    if (start <= end) recorded.push({ start, end, record, ongoing: false });
  }
  recorded.sort((a, b) => a.start - b.start || a.end - b.end);

  // Explicitly no flow or spotting alone is still a record, but cannot anchor a period.
  const periods: DayRange[] = [];
  for (const entry of recorded) {
    if (!(entry.start <= now) || entry.record.flowLevel === '無' || entry.record.flowLevel === '點滴') continue;
    const last = periods.at(-1);
    const end = Math.min(entry.end, now);
    if (last && entry.start <= last.end + 1) last.end = Math.max(last.end, end);
    else periods.push({ start: entry.start, end });
  }
  const recent = periods.slice(-7);
  const intervals = recent.slice(1).map((period, i) => period.start - recent[i].start);
  const latest = recent.at(-1);
  const shortest = Math.min(...intervals);
  const longest = Math.max(...intervals);
  const irregular = shortest < MIN_INTERVAL || longest > MAX_INTERVAL || longest - shortest > MAX_INTERVAL_SPREAD;
  const ranges: PhaseRange[] = [];
  let next: DayRange | undefined;
  let status: 'insufficient' | 'irregular' | 'overdue' | 'estimate' = 'insufficient';

  if (latest && intervals.length >= 2) {
    if (irregular) status = 'irregular';
    else {
      const typical = median(intervals);
      const earliestStart = latest.start + Math.min(shortest, typical - 2);
      const latestStart = latest.start + Math.max(longest, typical + 2);
      if (now > latestStart || latest.end >= latestStart) status = 'overdue';
      else {
        status = 'estimate';
        next = { start: Math.max(earliestStart, latest.end + 1), end: latestStart };
        // A date-only approximation. The range widens with variation in recent cycles.
        const ovulationStart = Math.max(latest.start + 1, earliestStart - 14 - 2);
        const ovulationEnd = Math.max(ovulationStart, latestStart - 14 + 2);
        const projectedStart = Math.max(latest.start + typical, latest.end + 1);
        const duration = median(recent.filter(period => period.end < now).map(period => period.end - period.start + 1));
        ranges.push(
          { phase: 'follicular', start: latest.start, end: ovulationStart - 1 },
          { phase: 'ovulation', start: ovulationStart, end: ovulationEnd },
          { phase: 'luteal', start: ovulationEnd + 1, end: projectedStart - 1 },
          { phase: 'menstruation', start: projectedStart, end: projectedStart + duration - 1 },
        );
      }
    }
  }

  return {
    status,
    next,
    ranges: ranges.filter(range => range.start <= range.end),
    records: recorded.map(entry => entry.record).reverse(),
    marks(date: string, showPredictions: boolean): CycleMark[] {
      const day = dayNumber(date);
      if (!Number.isFinite(day)) return [];
      const actual = recorded.find(entry => entry.start <= day && entry.end >= day);
      const marks: CycleMark[] = [];
      if (actual) {
        const hasFlow = actual.record.flowLevel !== '無' && actual.record.flowLevel !== '點滴';
        const dayIndex = day - actual.start + 1;
        const label = actual.ongoing
          ? (hasFlow ? `進行中 · 第 ${dayIndex} 天` : '進行中的週期紀錄')
          : hasFlow ? `經期紀錄 · 第 ${dayIndex} 天` : '週期紀錄';
        marks.push({ phase: 'menstruation', label, actual: true });
      }
      if (showPredictions) {
        for (const range of ranges) {
          if (day < range.start || day > range.end || (actual && range.phase === 'menstruation')) continue;
          const phase = CYCLE_PHASES.find(item => item.id === range.phase)!;
          marks.push({ phase: range.phase, label: `預估${phase.label}` });
        }
        const upcomingPeriod = ranges.find(range => range.phase === 'menstruation');
        if (upcomingPeriod && day >= upcomingPeriod.start && day <= upcomingPeriod.end) {
          marks.push({ phase: 'follicular', label: '預估卵泡期' });
        }
      }
      return marks;
    },
  };
}

export type CycleStudio = ReturnType<typeof buildCycleStudio>;
