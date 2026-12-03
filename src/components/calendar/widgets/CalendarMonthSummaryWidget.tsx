import type { AnniversaryProjection } from '@/features/anniversary/anniversaryProjection';
import { anniversaryOccursOnDate } from '@/components/calendar/anniversaryPanelModel';

export interface CalendarMonthOccurrence {
  date: string;
  projection: AnniversaryProjection;
}

export function resolveCalendarMonthOccurrences(
  projections: readonly AnniversaryProjection[],
  monthKey: string,
): CalendarMonthOccurrence[] {
  const match = /^(\d{4})-(\d{2})$/.exec(monthKey);
  if (!match) return [];
  const year = Number(match[1]);
  const month = Number(match[2]);
  const days = new Date(year, month, 0).getDate();
  const occurrences: CalendarMonthOccurrence[] = [];
  for (let day = 1; day <= days; day += 1) {
    const date = `${monthKey}-${String(day).padStart(2, '0')}`;
    for (const projection of projections) {
      if (projection.kind === 'unknown' || projection.calculability === 'invalid') continue;
      if (anniversaryOccursOnDate(projection, date)) occurrences.push({ date, projection });
    }
  }
  return occurrences;
}

export function CalendarMonthSummaryWidget({
  monthKey,
  occurrences,
  onOpen,
}: {
  monthKey: string;
  occurrences: CalendarMonthOccurrence[];
  onOpen: (date: string) => void;
}) {
  const monthLabel = `${Number(monthKey.slice(5, 7))} 月`;
  if (occurrences.length === 0) {
    return <div className="calendar-widget-content calendar-widget-empty calendar-widget-month" data-testid="calendar-widget-month-summary">
      <span className="calendar-widget-kicker">{monthLabel.toUpperCase()} SUMMARY</span>
      <strong>本月尚無已確認的重要日期</strong>
      <small>資料缺失或規則未確認的項目不會被計為 0</small>
    </div>;
  }

  return <div className="calendar-widget-content calendar-widget-month" data-testid="calendar-widget-month-summary">
    <div className="calendar-widget-month__head">
      <span><span className="calendar-widget-kicker">{monthLabel.toUpperCase()} SUMMARY</span><strong>{occurrences.length} 個重要日期</strong></span>
      <span className="calendar-widget-metric">{occurrences.length}</span>
    </div>
    <div className="calendar-widget-month__items">
      {occurrences.slice(0, 3).map(({ date, projection }) => <button type="button" key={`${projection.projectionId}:${date}`} onClick={() => onOpen(date)}>
        <time dateTime={date}>{date.slice(5).replace('-', '.')}</time>
        <span>{projection.title || '未命名重要日期'}</span>
      </button>)}
      {occurrences.length > 3 && <small>另有 {occurrences.length - 3} 項</small>}
    </div>
  </div>;
}
