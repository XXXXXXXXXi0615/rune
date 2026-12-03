import { describe, expect, it } from 'vitest';
import type { PeriodRecord } from '@/utils/periodStorage';
import { buildCycleStudio, cycleDateKey } from './cycleStudioModel';

function record(startDate: string, endDate = startDate, flowLevel = '中'): PeriodRecord {
  return { id: startDate, startDate, endDate, flowLevel, createdAt: 0, symptoms: [], notes: '' };
}

const history = [
  record('2026-10-20', '2026-10-24'),
  record('2026-11-17', '2026-11-21'),
  record('2026-12-15', '2026-12-19'),
];

describe('Calendar Cycle Studio', () => {
  it('requires two observed intervals, keeping actual records visible', () => {
    const noRecords = buildCycleStudio([], '2026-12-17');
    expect(noRecords.status).toBe('insufficient');
    expect(noRecords.marks('2026-12-17', true)).toEqual([]);
    const studio = buildCycleStudio(history.slice(1), '2026-12-17');
    expect(studio.next).toBeUndefined();
    expect(studio.marks('2026-12-17', true)).toEqual([
      { phase: 'menstruation', label: '經期紀錄 · 第 3 天', actual: true },
    ]);
  });

  it('projects across years, supports overlap, and hides estimates independently', () => {
    const studio = buildCycleStudio(history, '2027-01-05');
    expect(studio.status).toBe('estimate');
    expect(cycleDateKey(studio.next!.start)).toBe('2027-01-10');
    expect(cycleDateKey(studio.next!.end)).toBe('2027-01-14');
    expect(studio.marks('2026-12-16', true).map(mark => [mark.phase, !!mark.actual])).toEqual([
      ['menstruation', true], ['follicular', false],
    ]);
    expect(studio.marks('2026-12-29', true)[0]?.phase).toBe('ovulation');
    expect(studio.marks('2027-01-05', true)[0]?.phase).toBe('luteal');
    expect(studio.marks('2027-01-12', true).map(mark => mark.phase)).toEqual(['menstruation', 'follicular']);
    expect(studio.marks('2026-12-16', false)).toHaveLength(1);
    expect(studio.marks('2027-01-12', false)).toEqual([]);
    expect(studio.marks('2027-02-31', true)).toEqual([]);
  });

  it('recalculates after correction and withholds irregular or stale forecasts', () => {
    const irregular = buildCycleStudio([...history.slice(0, 2), record('2026-12-23')], '2027-01-05');
    expect(irregular.status).toBe('irregular');
    expect(irregular.ranges).toEqual([]);
    expect(buildCycleStudio(history, '2027-01-15').status).toBe('overdue');
    const corrected = buildCycleStudio([...history.slice(0, 2), record('2026-12-18')], '2027-01-05');
    expect(cycleDateKey(corrected.next!.end)).toBe('2027-01-19');
  });

  it('uses civil dates across leap days and avoids duplicate, future, and spotting anchors', () => {
    const records = [record('2028-01-04'), record('2028-02-01'), record('2028-02-29')];
    const baseline = buildCycleStudio(records, '2028-03-15');
    const studio = buildCycleStudio([
      ...records,
      record('2028-02-30'),
      { ...record('2028-02-29'), id: 'duplicate' },
      record('2028-03-07', '2028-03-07', '點滴'),
      record('2028-03-20'),
    ], '2028-03-15');
    expect(studio.next).toEqual(baseline.next);
    expect(cycleDateKey(studio.next!.start)).toBe('2028-03-26');
    expect(studio.marks('2028-03-07', false)[0]?.label).toBe('週期紀錄');
  });
});
