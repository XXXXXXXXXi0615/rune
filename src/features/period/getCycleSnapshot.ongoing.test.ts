import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { getCycleDateProjection, getCycleSnapshot } from '@/features/period/getCycleSnapshot';
import { createPeriodRecord, savePeriodRecord, type PeriodRecord } from '@/utils/periodStorage';
import { localDateKey } from '@/utils/date';

const NOTE = 'SYNTHETIC_TEST_FIXTURE_ONLY';

function shift(days: number, from = localDateKey()): string {
  const [y, m, d] = from.split('-').map(Number);
  const date = new Date(y, m - 1, d + days);
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
}

function closed(id: string, start: string, end: string): PeriodRecord {
  return { id, startDate: start, endDate: end, symptoms: [], notes: NOTE, createdAt: 1, flowLevel: '中' };
}

beforeEach(() => { localStorage.clear(); });
afterEach(() => { localStorage.clear(); });

describe('getCycleSnapshot ongoing coverage', () => {
  it('does not invent a five-day ending for an ongoing record', () => {
    const today = localDateKey();
    const start = shift(-8, today);
    const ongoing = { ...createPeriodRecord(start, null, [], NOTE, 'calm', '平潮', '中'), id: 'fixture-snapshot-ongoing' };
    savePeriodRecord(ongoing);

    const dayEight = getCycleDateProjection(shift(7, start));
    expect(dayEight.actualPeriodDay).toBe(8);
    expect(dayEight.predictedPeriodDay).toBeNull();
    expect(dayEight.phase).toBe('menstruation');

    const tomorrow = getCycleDateProjection(shift(1, today));
    expect(tomorrow.actualPeriodDay).toBeNull();

    const snapshot = getCycleSnapshot();
    expect(snapshot.periodDay).toBe(9);
    expect(snapshot.status).toBe('menstruation');
    const trendToday = snapshot.trend.find((day) => day.date === today);
    const trendTomorrow = snapshot.trend.find((day) => day.date === shift(1, today));
    expect(trendToday?.phase).toBe('menstruation');
    expect(trendTomorrow?.phase).not.toBe('menstruation');
  });

  it('keeps completed same-day coverage unchanged', () => {
    const today = localDateKey();
    savePeriodRecord(closed('fixture-snapshot-closed', shift(-10, today), shift(-10, today)));
    const projection = getCycleDateProjection(shift(-10, today));
    expect(projection.actualPeriodDay).toBe(1);
    expect(getCycleDateProjection(shift(-9, today)).actualPeriodDay).toBeNull();
  });
});
