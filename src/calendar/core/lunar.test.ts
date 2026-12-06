import { describe, expect, it } from 'vitest';
import { LUNAR_ENGINE_VERSION, lunarToSolarDate, solarToLunarDate } from './lunar';

// Official Hong Kong Observatory conversion-table fixtures:
// https://www.hko.gov.hk/tc/gts/time/conversion.htm
describe('canonical Gregorian / Chinese lunar conversion', () => {
  it.each([
    ['2026-02-17', 2026, 1, 1, false, '正月初一', '丙午'],
    ['2026-12-05', 2026, 10, 27, false, '十月廿七', '丙午'],
    ['2025-07-25', 2025, 6, 1, true, '閏六月初一', '乙巳'],
    ['2023-03-22', 2023, 2, 1, true, '閏二月初一', '癸卯'],
  ])('%s matches HKO lunar date', (solar, year, month, day, isLeapMonth, label, yearGanzhi) => {
    expect(solarToLunarDate(solar)).toMatchObject({ year, month, day, isLeapMonth, label, yearGanzhi, engineVersion: LUNAR_ENGINE_VERSION });
  });

  it('round-trips a leap-month date without collapsing it into the ordinary month', () => {
    expect(lunarToSolarDate({ year: 2025, month: 6, day: 1, isLeapMonth: true })).toBe('2025-07-25');
    expect(lunarToSolarDate({ year: 2025, month: 6, day: 1, isLeapMonth: false })).toBe('2025-06-25');
  });

  it('rejects an impossible Gregorian date instead of normalizing it', () => {
    expect(() => solarToLunarDate('2026-02-30')).toThrow(RangeError);
  });
});
