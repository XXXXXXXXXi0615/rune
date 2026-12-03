import { useMemo } from 'react';
import { useAppStore } from '@/store/useAppStore';
import { getNextHoliday, type NextHoliday } from '@/features/calendar/holiday/adapter';
import { getHolidayYear } from '@/features/calendar/holiday/provider';
import { getHolidayIdentityForDate } from '@/features/calendar/holiday/holidayDayIdentity';
import type { HolidayRegion } from '@/features/calendar/holiday/types';

/** Relative distance uses the selected day; today is an explicit date identity. */
export function holidayCountdownCopy(daysUntil: number, holidayDate: string, todayKey: string): string {
  if (holidayDate === todayKey) return '今天';
  if (daysUntil === 0) return '所選日期';
  if (daysUntil === 1) return '所選日期後 1 天';
  return `所選日期後 ${daysUntil} 天`;
}

/** Query only reviewed data, including the following year when available. */
export function selectUpcomingHoliday(region: HolidayRegion | null, selectedDate: string): NextHoliday | null {
  if (!region || !/^\d{4}-\d{2}-\d{2}$/.test(selectedDate)) return null;
  const year = Number(selectedDate.slice(0, 4));
  const occurrences = [year, year + 1].flatMap((value) => {
    const result = getHolidayYear(region, value);
    return result.status === 'ready' ? result.occurrences : [];
  });
  return getNextHoliday(selectedDate, region, occurrences);
}

/** Current holidays are already named by the selected-day header. */
export function isSameHolidaySpan(region: HolidayRegion | null, selectedDate: string, next: NextHoliday): boolean {
  if (!region) return false;
  if (selectedDate === next.occurrence.dateKey) return true;
  const result = getHolidayYear(region, Number(selectedDate.slice(0, 4)));
  const range = getHolidayIdentityForDate(result.occurrences, selectedDate).dayOffRange;
  return Boolean(range && range.from <= next.occurrence.dateKey && next.occurrence.dateKey <= range.to);
}

export function HolidayCountdownSection({ selectedDate, todayKey }: { selectedDate: string; todayKey: string }) {
  const holidayRegion = useAppStore((state) => state.holidayRegion);
  const next = useMemo(() => selectUpcomingHoliday(holidayRegion, selectedDate), [holidayRegion, selectedDate]);
  if (!next || isSameHolidaySpan(holidayRegion, selectedDate, next)) return null;
  return (
    <section className="calendar-holiday-countdown" data-testid="holiday-countdown" aria-label="下一個節假日">
      <h3 className="calendar-holiday-countdown-title">下一個節假日</h3>
      <article className="calendar-holiday-countdown-card" data-holiday-id={next.occurrence.id} data-days-until={next.daysUntil}>
        <div className="calendar-holiday-countdown-head">
          <strong>{next.occurrence.name}</strong>
          <span className="calendar-holiday-countdown-badge">法定休假</span>
        </div>
        <p className="calendar-holiday-countdown-meta">
          <time dateTime={next.occurrence.dateKey}>{next.occurrence.dateKey.replaceAll('-', '.')}</time>
          <span data-testid="holiday-countdown-days">{holidayCountdownCopy(next.daysUntil, next.occurrence.dateKey, todayKey)}</span>
        </p>
      </article>
    </section>
  );
}
