import { formatDateStr } from '@/calendar/core';

export function CalendarTodayWidget({ now }: { now: Date }) {
  const dateKey = formatDateStr(now);
  const weekday = now.toLocaleDateString('zh-TW', { weekday: 'long' });
  const month = now.toLocaleDateString('zh-TW', { year: 'numeric', month: 'long' });
  return <div className="calendar-widget-content calendar-widget-today" data-testid="calendar-widget-today">
    <span className="calendar-widget-kicker">TODAY</span>
    <strong>{now.getDate()}</strong>
    <div><span>{weekday}</span><time dateTime={dateKey}>{month}</time></div>
  </div>;
}
