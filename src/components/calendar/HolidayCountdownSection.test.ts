import { beforeEach, describe, expect, it } from 'vitest';
import { holidayCountdownCopy, selectUpcomingHoliday, isSameHolidaySpan } from './HolidayCountdownSection';
import { useAppStore } from '@/store/useAppStore';

/**
 * Phase 3B-4 — upcoming holiday countdown contract.
 * Composes the frozen provider + getNextHoliday only: public day-offs, no
 * makeup workdays, no fallback/inference, no persistence.
 */

describe('Upcoming holiday countdown', () => {
  beforeEach(() => {
    useAppStore.setState({ holidayRegion: null, customEvents: [] });
    localStorage.removeItem('lunartide_data');
  });

  it('CN/2026 returns the correct next public day off', () => {
    const next = selectUpcomingHoliday('CN', '2026-09-22');
    expect(next?.occurrence).toMatchObject({ id: 'cn-2026-public-mid-autumn-09-25', name: '中秋节假期', kind: 'public_holiday', isDayOff: true });
    expect(next?.daysUntil).toBe(3);
  });

  it('labels today only by canonical date equality', () => {
    expect(holidayCountdownCopy(0, '2026-10-01', '2026-10-06')).toBe('所選日期');
    expect(holidayCountdownCopy(5, '2026-10-06', '2026-10-06')).toBe('今天');
    expect(holidayCountdownCopy(3, '2026-09-25', '2026-10-06')).toBe('所選日期後 3 天');
  });

  it.each(['2026-10-01', '2026-10-04', '2026-10-07'])('recognizes current holiday at %s', (date) => {
    const next = selectUpcomingHoliday('CN', date)!;
    expect(next.occurrence.dateKey).toBe(date);
    expect(isSameHolidaySpan('CN', date, next)).toBe(true);
  });

  it.each(['2026-10-08', '2026-10-12', '2026-12-31', '2027-01-01'])('never returns an expired holiday at %s', (date) => {
    expect(selectUpcomingHoliday('CN', date)).toBeNull();
  });

  it('queries across a month boundary', () => {
    expect(selectUpcomingHoliday('CN', '2026-09-30')?.occurrence.dateKey).toBe('2026-10-01');
  });

  it('queries reviewed next-year data across a year boundary', () => {
    expect(selectUpcomingHoliday('CN', '2025-12-31')?.occurrence.dateKey).toBe('2026-01-01');
  });

  it('excludes makeup workdays from the main countdown', () => {
    // 2026-09-20 is 国庆节调休补班 (isDayOff false) — the countdown skips it.
    const next = selectUpcomingHoliday('CN', '2026-09-19');
    expect(next?.occurrence.dateKey).toBe('2026-09-25');
    expect(next?.occurrence.kind).toBe('public_holiday');
    expect(next?.daysUntil).toBe(6);
    for (const today of ['2026-01-01', '2026-02-13', '2026-09-19', '2026-09-30']) {
      expect(selectUpcomingHoliday('CN', today)?.occurrence.kind).not.toBe('makeup_workday');
    }
  });

  it('hides quietly for a null region, an unsupported region and an unsupported year', () => {
    expect(selectUpcomingHoliday(null, '2026-09-22')).toBeNull();
    expect(selectUpcomingHoliday('TW', '2026-09-22')).toBeNull();
    expect(selectUpcomingHoliday('CN', '2027-01-05')).toBeNull();
    // Past the last 2026 day off there is no next occurrence in the dataset.
    expect(selectUpcomingHoliday('CN', '2026-12-26')).toBeNull();
  });

  it('writes nothing: no customEvents, no storage keys, no holiday records', () => {
    const events = [{ id: 'evt-keep', date: '2026-09-25', title: '保留事件' }];
    useAppStore.setState({ customEvents: events as never, holidayRegion: 'CN' });
    const keysBefore = Object.keys(localStorage).sort();
    for (let day = 1; day <= 28; day += 1) selectUpcomingHoliday('CN', `2026-09-${String(day).padStart(2, '0')}`);
    expect(useAppStore.getState().customEvents).toEqual(events);
    expect(Object.keys(localStorage).sort()).toEqual(keysBefore);
    expect(Object.keys(localStorage).some((key) => /holiday/i.test(key))).toBe(false);
    expect(localStorage.getItem('lunartide-countdown-v1')).toBeNull();
  });
});
