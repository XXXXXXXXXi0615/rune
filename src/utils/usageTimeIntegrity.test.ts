import { describe, it, expect } from 'vitest';
import { splitUsageInterval, splitSessionAcrossMidnight, projectUsageRecords } from './usageSplit';
import { parseLocalDateKey, toLocalDateString } from './date';
import { projectTrace } from '@/features/tidewatch/traceProjection';
const ms = 60_000;
function check(start: Date, end: Date) {
  const parts = splitUsageInterval(+start, +end);
  expect(parts.reduce((n, p) => n + p.endedAt - p.startedAt, 0)).toBe(+end - +start);
  for (const [i, p] of parts.entries()) {
    expect(p.endedAt).toBeGreaterThan(p.startedAt);
    expect(p.dateKey).toBe(toLocalDateString(new Date(p.startedAt)));
    if (i) expect(p.startedAt).toBe(parts[i - 1].endedAt);
  }
  return parts;
}
describe(`Usage time integrity (${process.env.TZ})`, () => {
  it('named local dates remain local, including negative offsets', () => {
    expect(toLocalDateString(parseLocalDateKey('2026-03-08'))).toBe('2026-03-08');
    expect(parseLocalDateKey('2026-03-08').getHours()).toBe(0);
  });
  it('same day and 23:50 to 00:20 conserve exact elapsed time', () => {
    expect(check(new Date(2026, 7, 10, 10), new Date(2026, 7, 10, 10, 30))).toHaveLength(1);
    expect(check(new Date(2026, 7, 10, 23, 50), new Date(2026, 7, 11, 0, 20))
      .map(p => [p.dateKey, (p.endedAt - p.startedAt) / ms])).toEqual([['2026-08-10', 10], ['2026-08-11', 20]]);
  });
  it.each([[2, 8, 23], [10, 1, 25]])('DST month %i day %i has actual elapsed hours', (month, day, usHours) => {
    const start = new Date(2026, month, day - 1, 23, 50);
    const end = new Date(2026, month, day + 1, 0, 20);
    const parts = check(start, end);
    expect(parts).toHaveLength(3);
    const hours = /America\//.test(process.env.TZ ?? '') ? usHours : 24;
    expect(parts.map(p => (p.endedAt - p.startedAt) / ms)).toEqual([10, hours * 60, 20]);
  });
  it('multi-day sessions are bucketed for every day', () => {
    expect(check(new Date(2026, 7, 10, 23, 50), new Date(2026, 7, 13, 0, 20))).toHaveLength(4);
  });
  it('zero, reversed and invalid intervals produce no duration', () => {
    for (const [start, end] of [[1, 1], [2, 1], [NaN, 2], [1, Infinity]]) {
      expect(splitUsageInterval(start, end)).toEqual([]);
    }
  });
  it('read projection, TRACE and finalization agree without source mutation or invented ids', () => {
    const start = +new Date(2026, 7, 10, 23, 50), end = +new Date(2026, 7, 11, 0, 20);
    const session = Object.freeze({ id: 'active', moduleId: 'chat' as const, startedAt: start, dateKey: '2026-08-10' });
    const records = [{ dateKey: '2026-08-10', moduleDurationsMs: { home: ms }, totalDurationMs: ms }];
    const before = JSON.stringify(records);
    const projected = projectUsageRecords(records, session, end);
    expect(projected.map(r => r.totalDurationMs)).toEqual([11 * ms, 20 * ms]);
    expect(projected[0].moduleDurationsMs.chat).toBe(10 * ms);
    const trace = projectTrace({ events: [], aggregates: [], legacyCount: 0 }, records, session, new Date(end));
    expect(trace.today.usage).toBe(20 * ms);
    expect(trace.range(7).at(-2)?.usage).toBe(11 * ms);
    const closed = splitSessionAcrossMidnight([], session, start, end);
    expect(closed.map(p => p.endedAt! - p.startedAt)).toEqual([10 * ms, 20 * ms]);
    expect(JSON.stringify(records)).toBe(before);
    expect(session).not.toHaveProperty('endedAt');
  });
});
