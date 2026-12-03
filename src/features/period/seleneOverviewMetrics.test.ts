import { describe, expect, it } from 'vitest';
import type { PeriodRecord } from '@/utils/periodStorage';
import { buildCycleStudio } from '@/features/calendar/cycleStudioModel';
import {
  buildSeleneOverviewMetrics,
  formatSeleneOverviewCopy,
  inclusiveDaySpan,
  seleneAccessibleMetricValue,
} from './seleneOverviewMetrics';

function record(partial: Partial<PeriodRecord> & Pick<PeriodRecord, 'id' | 'startDate'>): PeriodRecord {
  return {
    endDate: partial.endDate ?? partial.startDate,
    symptoms: [],
    notes: '',
    createdAt: 0,
    flowLevel: '中',
    ...partial,
  };
}

const HISTORY = [
  record({ id: 'a', startDate: '2026-10-20', endDate: '2026-10-24' }),
  record({ id: 'b', startDate: '2026-11-17', endDate: '2026-11-21' }),
  record({ id: 'c', startDate: '2026-12-15', endDate: '2026-12-19' }),
];

describe('inclusiveDaySpan', () => {
  it('counts a same-day record as 1', () => {
    expect(inclusiveDaySpan('2026-08-01', '2026-08-01')).toBe(1);
  });

  it('includes both endpoints', () => {
    expect(inclusiveDaySpan('2026-10-20', '2026-10-24')).toBe(5);
  });

  it('returns null for malformed or inverted bounds', () => {
    expect(inclusiveDaySpan('not-a-date', '2026-10-24')).toBeNull();
    expect(inclusiveDaySpan('2026-10-24', '2026-10-20')).toBeNull();
    expect(inclusiveDaySpan('2026-02-30', '2026-03-01')).toBeNull();
  });
});

describe('buildSeleneOverviewMetrics', () => {
  it('shows empty labels, not zero days, when there are no records', () => {
    const metrics = buildSeleneOverviewMetrics({ records: [], today: '2026-12-17' });
    const copy = formatSeleneOverviewCopy(metrics);
    expect(metrics.recordCount).toBe(0);
    expect(metrics.ongoing).toEqual({ kind: 'none' });
    expect(metrics.lastCompleted).toEqual({ kind: 'none' });
    expect(metrics.referenceInterval).toEqual({ kind: 'insufficient' });
    expect(copy.ongoing.value).toBe('暫無進行中');
    expect(copy.lastCompleted.value).toBe('尚無已結束紀錄');
    expect(copy.referenceInterval.value).toBe('樣本不足');
    expect(copy.recordCount.value).toBe('0 筆');
    expect(copy.ongoing.value).not.toContain('0 天');
    expect(copy.ongoing.value).not.toContain('第 0');
  });

  it('treats one or two valid starts as insufficient for the reference interval', () => {
    const one = buildSeleneOverviewMetrics({
      records: [HISTORY[1]],
      today: '2026-12-17',
    });
    const two = buildSeleneOverviewMetrics({
      records: HISTORY.slice(1),
      today: '2026-12-17',
    });
    expect(buildCycleStudio([HISTORY[1]], '2026-12-17').status).toBe('insufficient');
    expect(buildCycleStudio(HISTORY.slice(1), '2026-12-17').status).toBe('insufficient');
    expect(one.referenceInterval.kind).toBe('insufficient');
    expect(two.referenceInterval.kind).toBe('insufficient');
    expect(two.lastCompleted).toEqual({ kind: 'available', days: 5 });
    expect(two.recordCount).toBe(2);
    expect(formatSeleneOverviewCopy(two).referenceInterval.value).toBe('樣本不足');
  });

  it('shows ongoing day count only for an open record, and does not use start-to-start as ongoing', () => {
    const ongoing = record({
      id: 'open',
      startDate: '2026-12-14',
      endDate: null,
    });
    const metrics = buildSeleneOverviewMetrics({
      records: [HISTORY[1], ongoing],
      today: '2026-12-17',
    });
    expect(metrics.ongoing).toEqual({ kind: 'ongoing', days: 4 });
    expect(formatSeleneOverviewCopy(metrics).ongoing.value).toBe('第 4 天');
    expect(metrics.lastCompleted).toEqual({ kind: 'available', days: 5 });
    expect(metrics.referenceInterval.kind).toBe('insufficient');
  });

  it('counts a same-day completed record as 1 day and not as ongoing', () => {
    const metrics = buildSeleneOverviewMetrics({
      records: [record({ id: 'same', startDate: '2026-08-01', endDate: '2026-08-01' })],
      today: '2026-08-10',
    });
    expect(metrics.ongoing.kind).toBe('none');
    expect(metrics.lastCompleted).toEqual({ kind: 'available', days: 1 });
    expect(formatSeleneOverviewCopy(metrics).lastCompleted.value).toBe('1 天');
  });

  it('excludes 無 and 點滴 from official interval anchors but still counts them as records', () => {
    const records = [
      ...HISTORY,
      record({ id: 'none', startDate: '2026-12-20', endDate: '2026-12-20', flowLevel: '無' }),
      record({ id: 'spot', startDate: '2026-12-22', endDate: '2026-12-22', flowLevel: '點滴' }),
    ];
    const today = '2027-01-05';
    expect(buildCycleStudio(HISTORY, today).status).toBe('estimate');
    expect(buildCycleStudio(records, today).status).toBe('estimate');
    const baseline = buildSeleneOverviewMetrics({ records: HISTORY, today });
    const withUnanchored = buildSeleneOverviewMetrics({ records, today });
    expect(baseline.referenceInterval).toEqual(withUnanchored.referenceInterval);
    expect(baseline.referenceInterval.kind).toBe('available');
    if (baseline.referenceInterval.kind === 'available' && withUnanchored.referenceInterval.kind === 'available') {
      expect(withUnanchored.referenceInterval.typicalDays).toBe(baseline.referenceInterval.typicalDays);
    }
    expect(withUnanchored.recordCount).toBe(5);
    expect(withUnanchored.lastCompleted).toEqual({ kind: 'available', days: 1 });
  });

  it('agrees with buildCycleStudio on insufficient, irregular, estimate, and overdue', () => {
    const cases: Array<{ records: PeriodRecord[]; today: string }> = [
      { records: [], today: '2026-12-17' },
      { records: HISTORY.slice(1), today: '2026-12-17' },
      { records: HISTORY, today: '2027-01-05' },
      { records: HISTORY, today: '2027-01-15' },
      { records: [...HISTORY.slice(0, 2), record({ id: 'irreg', startDate: '2026-12-23' })], today: '2027-01-05' },
    ];
    for (const item of cases) {
      const status = buildCycleStudio(item.records, item.today).status;
      const reference = buildSeleneOverviewMetrics(item).referenceInterval.kind;
      if (status === 'insufficient') expect(reference).toBe('insufficient');
      else if (status === 'irregular') expect(reference).toBe('irregular');
      else expect(reference).toBe('available');
    }
    const estimate = buildSeleneOverviewMetrics({ records: HISTORY, today: '2027-01-05' });
    expect(estimate.referenceInterval).toMatchObject({
      kind: 'available',
      typicalDays: 28,
      shortestDays: 28,
      longestDays: 28,
      intervalCount: 2,
      validStartCount: 3,
    });
    expect(formatSeleneOverviewCopy(estimate).referenceInterval.value).toBe('28 天');
    const irregular = buildSeleneOverviewMetrics({
      records: [...HISTORY.slice(0, 2), record({ id: 'irreg', startDate: '2026-12-23' })],
      today: '2027-01-05',
    });
    expect(formatSeleneOverviewCopy(irregular).referenceInterval.value).toBe('節奏不穩定');
  });

  it('flags imported multiple ongoing records without dropping or merging them', () => {
    const records = [
      record({ id: 'one', startDate: '2026-12-10', endDate: null }),
      record({ id: 'two', startDate: '2026-12-12', endDate: null }),
    ];
    const metrics = buildSeleneOverviewMetrics({ records, today: '2026-12-17' });
    expect(metrics.multipleOngoing).toBe(true);
    expect(metrics.recordCount).toBe(2);
    expect(metrics.ongoing).toEqual({ kind: 'ongoing', days: 8 });
    expect(metrics.lastCompleted.kind).toBe('none');
  });

  it('does not treat an unrecorded mood or flow as 平穩 or 無, and does not emit percents', () => {
    const records = [record({ id: 'plain', startDate: '2026-08-01', endDate: '2026-08-03' })];
    delete (records[0] as { mood?: unknown }).mood;
    records[0].flowLevel = undefined;
    const copy = formatSeleneOverviewCopy(buildSeleneOverviewMetrics({ records, today: '2026-08-10' }));
    const values = Object.values(copy).map(item => item.value);
    expect(values.join(' ')).not.toContain('%');
    expect(values).not.toContain('平穩');
    expect(values).not.toContain('無');
    expect(values.join(' ')).not.toContain('毫升');
    expect(copy.lastCompleted.value).toBe('3 天');
  });
});

describe('seleneAccessibleMetricValue', () => {
  it('replaces numeric copy for assistive text when privacy is on', () => {
    expect(seleneAccessibleMetricValue('第 4 天', false)).toBe('第 4 天');
    expect(seleneAccessibleMetricValue('第 4 天', true)).toBe('已隱藏');
    expect(seleneAccessibleMetricValue('28 天', true)).not.toContain('28');
  });
});
