import { describe, expect, it } from 'vitest';
import { buildCycleStudio, cycleDateKey } from '@/features/calendar/cycleStudioModel';
import type { PeriodRecord } from '@/utils/periodStorage';

function record(id: string, startDate: string, endDate: string | null, flowLevel = '中'): PeriodRecord {
  return { id, startDate, endDate, flowLevel, createdAt: 0, symptoms: [], notes: 'SYNTHETIC_TEST_FIXTURE_ONLY' };
}

const closed = [
  record('a', '2026-08-20', '2026-08-24'),
  record('b', '2026-09-17', '2026-09-21'),
  record('c', '2026-10-15', '2026-10-19'),
];

describe('buildCycleStudio ongoing records', () => {
  it('does not include an ongoing interval in completed duration estimates', () => {
    const withOngoing = buildCycleStudio([
      ...closed,
      record('ongoing', '2026-11-10', null),
    ], '2026-11-17');
    expect(withOngoing.status).toBe('estimate');
    const nextPeriod = withOngoing.ranges.find((range) => range.phase === 'menstruation');
    // Predicted menstruation length stays the completed median (5 days),
    // not the still-open interval from 2026-11-10 through today.
    expect(nextPeriod).toBeTruthy();
    expect(nextPeriod!.end - nextPeriod!.start + 1).toBe(5);
    expect(withOngoing.marks('2026-11-17', false)[0]?.label).toBe('進行中 · 第 8 天');
    expect(withOngoing.marks('2026-11-18', false)).toEqual([]);
  });

  it('treats start=end completed records as ended, not ongoing', () => {
    const studio = buildCycleStudio([record('same', '2026-11-17', '2026-11-17')], '2026-11-17');
    expect(studio.marks('2026-11-17', false)[0]?.label).toBe('經期紀錄 · 第 1 天');
  });

  it('does not paint an ongoing record onto future days used for estimates', () => {
    const studio = buildCycleStudio([...closed, record('ongoing', '2026-11-10', null)], '2026-11-17');
    expect(studio.marks('2026-11-20', true).some((mark) => mark.actual)).toBe(false);
    if (studio.next) expect(cycleDateKey(studio.next.start) >= '2026-11-18').toBe(true);
  });
});
