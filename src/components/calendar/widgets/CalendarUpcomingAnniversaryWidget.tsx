import type { AnniversaryProjection } from '@/features/anniversary/anniversaryProjection';

export function CalendarUpcomingAnniversaryWidget({
  projection,
  onOpen,
}: {
  projection: AnniversaryProjection | null;
  onOpen: (date: string) => void;
}) {
  if (!projection || !projection.nextOccurrenceDate || projection.daysUntilNext == null) {
    return <div className="calendar-widget-content calendar-widget-empty" data-testid="calendar-widget-upcoming">
      <span className="calendar-widget-kicker">NEXT</span>
      <strong>尚無即將到來的紀念日</strong>
      <small>只顯示日期與重複規則已確認的項目</small>
    </div>;
  }

  const timing = projection.daysUntilNext === 0 ? '就是今天' : `${projection.daysUntilNext} 天後`;
  return <button
    type="button"
    className="calendar-widget-content calendar-widget-upcoming"
    data-testid="calendar-widget-upcoming"
    onClick={() => onOpen(projection.nextOccurrenceDate!)}
    aria-label={`查看 ${projection.title || '未命名重要日期'}，${timing}`}
  >
    <span className="calendar-widget-kicker">UPCOMING</span>
    <strong>{projection.title || '未命名重要日期'}</strong>
    <span className="calendar-widget-metric">{timing}</span>
    <time dateTime={projection.nextOccurrenceDate}>{projection.nextOccurrenceDate}</time>
  </button>;
}
