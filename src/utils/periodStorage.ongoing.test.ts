import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  PeriodRecordConflictError,
  PeriodRecordValidationError,
  canonicalizePeriodRecord,
  createPeriodRecord,
  isOngoingPeriod,
  listOngoingPeriods,
  loadPeriodRecords,
  periodCoversDate,
  periodDisplayRange,
  savePeriodRecord,
  validatePeriodBounds,
  type PeriodRecord,
} from '@/utils/periodStorage';

const KEY = 'lunartide_period_records_v1';
const NOTE = 'SYNTHETIC_TEST_FIXTURE_ONLY';

function closed(id: string, startDate: string, endDate: string): PeriodRecord {
  return { id, startDate, endDate, symptoms: [], notes: NOTE, createdAt: 1, flowLevel: '中', _schemaVersion: 1 };
}

beforeEach(() => { localStorage.clear(); });
afterEach(() => { localStorage.clear(); });

describe('periodStorage ongoing compatibility', () => {
  it('keeps old completed records, including same-day starts, unchanged on load and resave', () => {
    const sameDay = closed('fixture-closed-same', '2026-08-01', '2026-08-01');
    const ranged = closed('fixture-closed-range', '2026-09-01', '2026-09-05');
    const raw = JSON.stringify([sameDay, ranged]);
    localStorage.setItem(KEY, raw);

    const loaded = loadPeriodRecords();
    expect(loaded.map((record) => ({ id: record.id, startDate: record.startDate, endDate: record.endDate }))).toEqual([
      { id: 'fixture-closed-same', startDate: '2026-08-01', endDate: '2026-08-01' },
      { id: 'fixture-closed-range', startDate: '2026-09-01', endDate: '2026-09-05' },
    ]);
    expect(isOngoingPeriod(loaded[0])).toBe(false);
    expect(isOngoingPeriod(loaded[1])).toBe(false);

    savePeriodRecord(loaded[0]);
    savePeriodRecord(loaded[1]);
    const stored = JSON.parse(localStorage.getItem(KEY) || '[]') as PeriodRecord[];
    expect(stored.find((record) => record.id === 'fixture-closed-same')?.endDate).toBe('2026-08-01');
    expect(stored.find((record) => record.id === 'fixture-closed-range')?.endDate).toBe('2026-09-05');
    expect(stored.every((record) => record.notes === NOTE)).toBe(true);
  });

  it('round-trips a null endDate as ongoing and does not treat start=end as ongoing', () => {
    const ongoing = createPeriodRecord('2026-11-10', null, [], NOTE, 'calm', '平潮', '中');
    expect(ongoing.endDate).toBeNull();
    savePeriodRecord(ongoing);
    const loaded = loadPeriodRecords();
    expect(loaded).toHaveLength(1);
    expect(loaded[0].endDate).toBeNull();
    expect(isOngoingPeriod(loaded[0])).toBe(true);
    expect(JSON.parse(localStorage.getItem(KEY) || '[]')[0].endDate).toBeNull();

    const omitted = canonicalizePeriodRecord({ ...closed('fixture-omitted', '2026-07-01', '2026-07-01'), endDate: undefined });
    expect(omitted.endDate).toBeNull();
    expect(isOngoingPeriod({ endDate: '2026-07-01' })).toBe(false);
  });

  it('loads omitted or empty endDate as ongoing without inferring a completed one-day record', () => {
    localStorage.setItem(KEY, JSON.stringify([
      { id: 'fixture-empty-end', startDate: '2026-11-01', endDate: '', symptoms: [], notes: NOTE, createdAt: 1 },
      { id: 'fixture-missing-end', startDate: '2026-10-01', symptoms: [], notes: NOTE, createdAt: 2 },
    ]));
    const loaded = loadPeriodRecords();
    expect(loaded.map((record) => record.endDate)).toEqual([null, null]);
    expect(listOngoingPeriods(loaded)).toHaveLength(2);
  });

  it('rejects invalid shapes and end dates before start, without deleting existing records', () => {
    const existing = closed('fixture-keep', '2026-08-01', '2026-08-05');
    localStorage.setItem(KEY, JSON.stringify([existing]));
    expect(validatePeriodBounds('2026-11-02', '2026-11-01')).toBe('結束日期不能早於開始日期');
    expect(validatePeriodBounds('not-a-date', null)).toBe('開始日期無效');
    expect(() => savePeriodRecord({ ...existing, id: 'fixture-bad', endDate: '2026-07-31' })).toThrow(PeriodRecordValidationError);
    expect(() => savePeriodRecord({ ...existing, id: 'fixture-bad-start', startDate: '11/01' })).toThrow(PeriodRecordValidationError);
    expect(loadPeriodRecords().map((record) => record.id)).toEqual(['fixture-keep']);
  });

  it('does not silently delete multiple already-stored ongoing records, but blocks a new duplicate', () => {
    const first = createPeriodRecord('2026-11-01', null, [], NOTE);
    first.id = 'fixture-ongoing-a';
    const second = createPeriodRecord('2026-11-05', null, [], NOTE);
    second.id = 'fixture-ongoing-b';
    localStorage.setItem(KEY, JSON.stringify([first, second]));
    const loaded = loadPeriodRecords();
    expect(listOngoingPeriods(loaded).map((record) => record.id)).toEqual(['fixture-ongoing-a', 'fixture-ongoing-b']);

    const third = createPeriodRecord('2026-11-10', null, [], NOTE);
    third.id = 'fixture-ongoing-c';
    expect(() => savePeriodRecord(third)).toThrow(PeriodRecordConflictError);
    expect(loadPeriodRecords().map((record) => record.id)).toEqual(['fixture-ongoing-a', 'fixture-ongoing-b']);
  });

  it('covers ongoing dates from start through today only, never future days', () => {
    const record = { ...createPeriodRecord('2026-11-10', null, [], NOTE), id: 'fixture-cover' };
    expect(periodCoversDate(record, '2026-11-10', '2026-11-17')).toBe(true);
    expect(periodCoversDate(record, '2026-11-17', '2026-11-17')).toBe(true);
    expect(periodCoversDate(record, '2026-11-18', '2026-11-17')).toBe(false);
    expect(periodCoversDate(record, '2026-11-09', '2026-11-17')).toBe(false);
    expect(periodDisplayRange(record)).toBe('進行中 · 開始於 2026-11-10');
    expect(periodDisplayRange(closed('x', '2026-08-01', '2026-08-01'))).toBe('2026-08-01');
  });
});
