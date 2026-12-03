import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type PointerEvent as ReactPointerEvent,
} from 'react';
import type { AnniversaryProjection } from '@/features/anniversary/anniversaryProjection';
import {
  CALENDAR_WIDGET_LABELS,
  calendarWidgetLayoutsEqual,
  cloneCalendarWidgetLayout,
  createDefaultCalendarWidgetLayout,
  moveCalendarWidget,
  packCalendarWidgets,
  reorderCalendarWidgets,
  setCalendarWidgetSize,
  type CalendarWidgetId,
  type CalendarWidgetLayout,
  type CalendarWidgetSize,
} from '@/features/calendar/calendarWidgetLayout';
import { useCalendarWidgetLayoutStore } from '@/features/calendar/useCalendarWidgetLayoutStore';
import { CalendarTodayWidget } from './widgets/CalendarTodayWidget';
import { CalendarUpcomingAnniversaryWidget } from './widgets/CalendarUpcomingAnniversaryWidget';
import { CalendarMonthSummaryWidget, resolveCalendarMonthOccurrences } from './widgets/CalendarMonthSummaryWidget';
import './CalendarWidgetArea.css';

const HOLD_MS = 560;
const HOLD_MOVE_TOLERANCE = 9;
const BLOCKED_HOLD_SELECTOR = 'button,a,input,select,textarea,summary,[role="button"],[data-calendar-widget-no-hold]';
const SIZE_OPTIONS: Array<{ value: CalendarWidgetSize; label: string }> = [
  { value: '1x1', label: '1×1' },
  { value: '2x1', label: '2×1' },
  { value: '2x2', label: '2×2' },
];

interface DragSession {
  id: CalendarWidgetId;
  pointerId: number;
  snapshot: CalendarWidgetLayout;
}

export function CalendarWidgetArea({
  now,
  monthKey,
  projections,
  onOpenAnniversary,
}: {
  now: Date;
  monthKey: string;
  projections: readonly AnniversaryProjection[];
  onOpenAnniversary: (date: string) => void;
}) {
  const committedWidgets = useCalendarWidgetLayoutStore((state) => state.widgets);
  const commitLayout = useCalendarWidgetLayoutStore((state) => state.commitLayout);
  const canonical = useMemo<CalendarWidgetLayout>(() => ({ version: 1, widgets: committedWidgets }), [committedWidgets]);
  const [draft, setDraft] = useState<CalendarWidgetLayout | null>(null);
  const [draggingId, setDraggingId] = useState<CalendarWidgetId | null>(null);
  const [announcement, setAnnouncement] = useState('');
  const areaRef = useRef<HTMLElement>(null);
  const editButtonRef = useRef<HTMLButtonElement>(null);
  const resetButtonRef = useRef<HTMLButtonElement>(null);
  const holdRef = useRef<{ timer: number; x: number; y: number } | null>(null);
  const dragRef = useRef<DragSession | null>(null);
  const layout = draft ?? canonical;
  const editing = draft !== null;
  const dirty = Boolean(draft && !calendarWidgetLayoutsEqual(canonical, draft));
  const packed = useMemo(() => packCalendarWidgets(layout.widgets), [layout.widgets]);
  const upcoming = useMemo(() => projections
    .filter((projection) => projection.kind !== 'unknown'
      && projection.calculability !== 'invalid'
      && projection.nextOccurrenceDate !== null
      && projection.daysUntilNext !== null
      && projection.daysUntilNext >= 0)
    .sort((a, b) => (a.daysUntilNext ?? Number.MAX_SAFE_INTEGER) - (b.daysUntilNext ?? Number.MAX_SAFE_INTEGER))[0] ?? null, [projections]);
  const monthOccurrences = useMemo(() => resolveCalendarMonthOccurrences(projections, monthKey), [monthKey, projections]);

  const cancelHold = useCallback(() => {
    if (!holdRef.current) return;
    window.clearTimeout(holdRef.current.timer);
    holdRef.current = null;
  }, []);

  const enterEdit = useCallback(() => {
    cancelHold();
    setDraft(cloneCalendarWidgetLayout({ version: 1, widgets: useCalendarWidgetLayoutStore.getState().widgets }));
    requestAnimationFrame(() => resetButtonRef.current?.focus());
  }, [cancelHold]);

  const cancelDrag = useCallback(() => {
    const session = dragRef.current;
    if (!session) return;
    setDraft(cloneCalendarWidgetLayout(session.snapshot));
    dragRef.current = null;
    setDraggingId(null);
    setAnnouncement(`已取消移動${CALENDAR_WIDGET_LABELS[session.id]}`);
  }, []);

  useEffect(() => {
    const scrollOwner = document.querySelector<HTMLElement>('.app-main');
    const onScroll = () => cancelHold();
    scrollOwner?.addEventListener('scroll', onScroll, { passive: true });
    return () => scrollOwner?.removeEventListener('scroll', onScroll);
  }, [cancelHold]);

  useEffect(() => {
    if (!editing || !dirty) return;
    const beforeUnload = (event: BeforeUnloadEvent) => { event.preventDefault(); event.returnValue = ''; };
    window.addEventListener('beforeunload', beforeUnload);
    return () => window.removeEventListener('beforeunload', beforeUnload);
  }, [dirty, editing]);

  useEffect(() => {
    const cancel = () => cancelDrag();
    window.addEventListener('resize', cancel);
    return () => window.removeEventListener('resize', cancel);
  }, [cancelDrag]);

  useEffect(() => () => {
    cancelHold();
    dragRef.current = null;
  }, [cancelHold]);

  const onAreaPointerDown = (event: ReactPointerEvent<HTMLElement>) => {
    if (editing || !event.isPrimary) return;
    if (event.pointerType === 'mouse' && event.button !== 0) return;
    if (event.target instanceof Element && event.target.closest(BLOCKED_HOLD_SELECTOR)) return;
    cancelHold();
    const timer = window.setTimeout(() => { holdRef.current = null; enterEdit(); }, HOLD_MS);
    holdRef.current = { timer, x: event.clientX, y: event.clientY };
  };

  const onAreaPointerMove = (event: ReactPointerEvent<HTMLElement>) => {
    const hold = holdRef.current;
    if (!hold) return;
    if (!event.isPrimary || Math.hypot(event.clientX - hold.x, event.clientY - hold.y) > HOLD_MOVE_TOLERANCE) cancelHold();
  };

  const save = () => {
    if (draft && dirty) commitLayout(draft);
    setDraft(null);
    setDraggingId(null);
    requestAnimationFrame(() => editButtonRef.current?.focus());
  };

  const cancel = () => {
    dragRef.current = null;
    setDraggingId(null);
    setDraft(null);
    setAnnouncement('已取消未提交的版面變更');
    requestAnimationFrame(() => editButtonRef.current?.focus());
  };

  const move = (id: CalendarWidgetId, direction: -1 | 1) => {
    setDraft((current) => current ? moveCalendarWidget(current, id, direction) : current);
    const visible = layout.widgets.filter((widget) => widget.visible);
    const index = visible.findIndex((widget) => widget.id === id);
    const finalPosition = Math.max(0, Math.min(visible.length - 1, index + direction)) + 1;
    setAnnouncement(`${CALENDAR_WIDGET_LABELS[id]}已移至第 ${finalPosition} 位`);
  };

  const beginDrag = (event: ReactPointerEvent<HTMLButtonElement>, id: CalendarWidgetId) => {
    if (!draft || !event.isPrimary || (event.pointerType === 'mouse' && event.button !== 0)) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    dragRef.current = { id, pointerId: event.pointerId, snapshot: cloneCalendarWidgetLayout(draft) };
    setDraggingId(id);
  };

  const dragMove = (event: ReactPointerEvent<HTMLButtonElement>) => {
    const session = dragRef.current;
    if (!session || session.pointerId !== event.pointerId || !event.isPrimary) return;
    event.preventDefault();
    const target = document.elementFromPoint(event.clientX, event.clientY)?.closest<HTMLElement>('[data-calendar-widget-id]');
    const targetId = target?.dataset.calendarWidgetId as CalendarWidgetId | undefined;
    if (!targetId || targetId === session.id) return;
    setDraft((current) => {
      if (!current) return current;
      const targetIndex = current.widgets.findIndex((widget) => widget.id === targetId);
      return reorderCalendarWidgets(current, session.id, targetIndex);
    });
  };

  const endDrag = (event: ReactPointerEvent<HTMLButtonElement>) => {
    const session = dragRef.current;
    if (!session || session.pointerId !== event.pointerId) return;
    if (event.currentTarget.hasPointerCapture(event.pointerId)) event.currentTarget.releasePointerCapture(event.pointerId);
    dragRef.current = null;
    setDraggingId(null);
    setAnnouncement(`${CALENDAR_WIDGET_LABELS[session.id]}移動完成，尚未儲存`);
  };

  const renderWidget = (id: CalendarWidgetId) => {
    if (id === 'calendar-today') return <CalendarTodayWidget now={now} />;
    if (id === 'calendar-upcoming-anniversary') return <CalendarUpcomingAnniversaryWidget projection={upcoming} onOpen={onOpenAnniversary} />;
    return <CalendarMonthSummaryWidget monthKey={monthKey} occurrences={monthOccurrences} onOpen={onOpenAnniversary} />;
  };

  const onSizeKeyDown = (event: React.KeyboardEvent<HTMLDivElement>, id: CalendarWidgetId, current: CalendarWidgetSize) => {
    if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return;
    event.preventDefault();
    const currentIndex = SIZE_OPTIONS.findIndex((option) => option.value === current);
    const nextIndex = event.key === 'Home'
      ? 0
      : event.key === 'End'
        ? SIZE_OPTIONS.length - 1
        : (currentIndex + (event.key === 'ArrowRight' ? 1 : -1) + SIZE_OPTIONS.length) % SIZE_OPTIONS.length;
    const next = SIZE_OPTIONS[nextIndex];
    const group = event.currentTarget;
    setDraft((value) => value ? setCalendarWidgetSize(value, id, next.value) : value);
    requestAnimationFrame(() => group.querySelectorAll<HTMLButtonElement>('button')[nextIndex]?.focus());
  };

  return <section
    ref={areaRef}
    className={`calendar-widget-area${editing ? ' is-editing' : ''}`}
    aria-label="日曆小工具"
    data-testid="calendar-widget-area"
    onPointerDown={onAreaPointerDown}
    onPointerMove={onAreaPointerMove}
    onPointerUp={cancelHold}
    onPointerCancel={cancelHold}
  >
    <div className="calendar-widget-toolbar" data-calendar-widget-no-hold>
      <div><span>CALENDAR WIDGETS</span><strong>{editing ? '編輯日曆小工具' : '日曆摘要'}</strong></div>
      {editing ? <div className="calendar-widget-toolbar__actions">
        <button ref={resetButtonRef} type="button" onClick={() => setDraft(createDefaultCalendarWidgetLayout())}>恢復預設</button>
        <button type="button" onClick={cancel}>取消</button>
        <button type="button" className="is-primary" onClick={save}>完成</button>
      </div> : <button ref={editButtonRef} type="button" onClick={enterEdit} aria-label="編輯日曆小工具">編輯</button>}
    </div>
    <div className="calendar-widget-grid" data-testid="calendar-widget-grid">
      {packed.map((widget) => <article
        key={widget.id}
        className={`calendar-widget-card${draggingId === widget.id ? ' is-dragging' : ''}`}
        data-calendar-widget-id={widget.id}
        data-widget-size={widget.size}
        style={{
          '--widget-column': widget.column,
          '--widget-row': widget.row,
          '--widget-column-span': widget.columnSpan,
          '--widget-row-span': widget.rowSpan,
        } as CSSProperties}
      >
        {editing && <div className="calendar-widget-edit-controls" data-calendar-widget-no-hold>
          <button
            type="button"
            className="calendar-widget-drag-handle"
            aria-label={`拖動${CALENDAR_WIDGET_LABELS[widget.id]}`}
            onPointerDown={(event) => beginDrag(event, widget.id)}
            onPointerMove={dragMove}
            onPointerUp={endDrag}
            onPointerCancel={cancelDrag}
          ><span aria-hidden="true">⠿</span></button>
          <div className="calendar-widget-move-controls">
            <button type="button" onClick={() => move(widget.id, -1)} aria-label={`向前移動${CALENDAR_WIDGET_LABELS[widget.id]}`}>←</button>
            <button type="button" onClick={() => move(widget.id, 1)} aria-label={`向後移動${CALENDAR_WIDGET_LABELS[widget.id]}`}>→</button>
          </div>
          <div className="calendar-widget-size-control" role="group" aria-label={`${CALENDAR_WIDGET_LABELS[widget.id]}尺寸`} onKeyDown={(event) => onSizeKeyDown(event, widget.id, widget.size)}>
            {SIZE_OPTIONS.map((option) => <button
              key={option.value}
              type="button"
              className={widget.size === option.value ? 'is-selected' : ''}
              aria-pressed={widget.size === option.value}
              onClick={() => setDraft((current) => current ? setCalendarWidgetSize(current, widget.id, option.value) : current)}
            >{option.label}</button>)}
          </div>
        </div>}
        <div className="calendar-widget-card__body" aria-hidden={editing || undefined}>{renderWidget(widget.id)}</div>
      </article>)}
    </div>
    <span className="sr-only" aria-live="polite">{announcement}</span>
  </section>;
}
