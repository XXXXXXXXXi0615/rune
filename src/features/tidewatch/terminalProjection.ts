import type { UsageSession } from '@/types/usage';
import { toLocalDateString } from '@/utils/date';

const HOUR = 3_600_000;

export function activityByHour(sessions: UsageSession[], start: number, now: number) {
  const hours = Array<number>(24).fill(0);
  const daily = new Map<string, { first: number; last: number }>();
  let observed = false;

  for (const session of sessions) {
    const end = Math.min(now, session.endedAt ?? now);
    let cursor = Math.max(session.startedAt, start);
    while (cursor < end) {
      const date = new Date(cursor);
      const key = toLocalDateString(date);
      const offset = date.getMinutes() * 60_000 + date.getSeconds() * 1000 + date.getMilliseconds();
      const boundary = Math.min(end, cursor + HOUR - offset);
      hours[date.getHours()] += boundary - cursor;
      const day = daily.get(key);
      daily.set(key, { first: Math.min(day?.first ?? cursor, cursor), last: Math.max(day?.last ?? boundary, boundary) });
      observed = true;
      cursor = boundary;
    }
  }
  return { hours, daily, observed };
}
