export const CALENDAR_WIDGET_LAYOUT_VERSION = 1 as const;

export type CalendarWidgetId =
  | 'calendar-today'
  | 'calendar-upcoming-anniversary'
  | 'calendar-month-summary';

export type CalendarWidgetSize = '1x1' | '2x1' | '2x2';

export interface CalendarWidgetPlacement {
  id: CalendarWidgetId;
  order: number;
  size: CalendarWidgetSize;
  visible: boolean;
}

export interface CalendarWidgetLayout {
  version: typeof CALENDAR_WIDGET_LAYOUT_VERSION;
  widgets: CalendarWidgetPlacement[];
}

export interface PackedCalendarWidget extends CalendarWidgetPlacement {
  column: number;
  row: number;
  columnSpan: 1 | 2;
  rowSpan: 1 | 2;
}

export const CALENDAR_WIDGET_IDS: readonly CalendarWidgetId[] = [
  'calendar-today',
  'calendar-upcoming-anniversary',
  'calendar-month-summary',
];

export const CALENDAR_WIDGET_LABELS: Readonly<Record<CalendarWidgetId, string>> = {
  'calendar-today': '今日日期',
  'calendar-upcoming-anniversary': '即將到來的紀念日',
  'calendar-month-summary': '本月重要日期摘要',
};

const DEFAULT_SIZES: Readonly<Record<CalendarWidgetId, CalendarWidgetSize>> = {
  'calendar-today': '1x1',
  'calendar-upcoming-anniversary': '1x1',
  'calendar-month-summary': '2x1',
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

function isWidgetId(value: unknown): value is CalendarWidgetId {
  return typeof value === 'string' && CALENDAR_WIDGET_IDS.includes(value as CalendarWidgetId);
}

function isWidgetSize(value: unknown): value is CalendarWidgetSize {
  return value === '1x1' || value === '2x1' || value === '2x2';
}

export function createDefaultCalendarWidgetLayout(): CalendarWidgetLayout {
  return {
    version: CALENDAR_WIDGET_LAYOUT_VERSION,
    widgets: CALENDAR_WIDGET_IDS.map((id, order) => ({
      id,
      order,
      size: DEFAULT_SIZES[id],
      visible: true,
    })),
  };
}

export function normalizeCalendarWidgetLayout(value: unknown): CalendarWidgetLayout {
  if (!isRecord(value) || !Array.isArray(value.widgets)) return createDefaultCalendarWidgetLayout();
  const seen = new Set<CalendarWidgetId>();
  const widgets = value.widgets
    .filter(isRecord)
    .sort((a, b) => Number(a.order) - Number(b.order))
    .flatMap((candidate) => {
      if (!isWidgetId(candidate.id) || seen.has(candidate.id)) return [];
      seen.add(candidate.id);
      return [{
        id: candidate.id,
        order: 0,
        size: isWidgetSize(candidate.size) ? candidate.size : DEFAULT_SIZES[candidate.id],
        visible: candidate.visible !== false,
      } satisfies CalendarWidgetPlacement];
    });

  for (const id of CALENDAR_WIDGET_IDS) {
    if (!seen.has(id)) widgets.push({ id, order: 0, size: DEFAULT_SIZES[id], visible: true });
  }

  return {
    version: CALENDAR_WIDGET_LAYOUT_VERSION,
    widgets: widgets.map((widget, order) => ({ ...widget, order })),
  };
}

export function cloneCalendarWidgetLayout(layout: CalendarWidgetLayout): CalendarWidgetLayout {
  return { version: CALENDAR_WIDGET_LAYOUT_VERSION, widgets: layout.widgets.map((widget) => ({ ...widget })) };
}

export function calendarWidgetLayoutsEqual(a: CalendarWidgetLayout, b: CalendarWidgetLayout): boolean {
  return a.widgets.length === b.widgets.length && a.widgets.every((widget, index) => {
    const other = b.widgets[index];
    return other?.id === widget.id
      && other.order === widget.order
      && other.size === widget.size
      && other.visible === widget.visible;
  });
}

export function reorderCalendarWidgets(
  layout: CalendarWidgetLayout,
  id: CalendarWidgetId,
  targetIndex: number,
): CalendarWidgetLayout {
  const currentIndex = layout.widgets.findIndex((widget) => widget.id === id);
  if (currentIndex < 0) return layout;
  const next = layout.widgets.slice();
  const [widget] = next.splice(currentIndex, 1);
  next.splice(Math.max(0, Math.min(targetIndex, next.length)), 0, widget);
  return { ...layout, widgets: next.map((candidate, order) => ({ ...candidate, order })) };
}

export function moveCalendarWidget(
  layout: CalendarWidgetLayout,
  id: CalendarWidgetId,
  direction: -1 | 1,
): CalendarWidgetLayout {
  const visible = layout.widgets.filter((widget) => widget.visible);
  const index = visible.findIndex((widget) => widget.id === id);
  const target = index + direction;
  if (index < 0 || target < 0 || target >= visible.length) return layout;
  const visibleIds = visible.map((widget) => widget.id);
  [visibleIds[index], visibleIds[target]] = [visibleIds[target], visibleIds[index]];
  let cursor = 0;
  const visibleSet = new Set(visibleIds);
  return {
    ...layout,
    widgets: layout.widgets
      .map((widget) => visibleSet.has(widget.id)
        ? layout.widgets.find((candidate) => candidate.id === visibleIds[cursor++]) ?? widget
        : widget)
      .map((widget, order) => ({ ...widget, order })),
  };
}

export function setCalendarWidgetSize(
  layout: CalendarWidgetLayout,
  id: CalendarWidgetId,
  size: CalendarWidgetSize,
): CalendarWidgetLayout {
  return {
    ...layout,
    widgets: layout.widgets.map((widget) => widget.id === id ? { ...widget, size } : widget),
  };
}

export function setCalendarWidgetVisible(
  layout: CalendarWidgetLayout,
  id: CalendarWidgetId,
  visible: boolean,
): CalendarWidgetLayout {
  return {
    ...layout,
    widgets: layout.widgets.map((widget) => widget.id === id ? { ...widget, visible } : widget),
  };
}

function spans(size: CalendarWidgetSize): { columns: 1 | 2; rows: 1 | 2 } {
  if (size === '1x1') return { columns: 1, rows: 1 };
  if (size === '2x2') return { columns: 2, rows: 2 };
  return { columns: 2, rows: 1 };
}

/** Stable two-column row-major packing. Coordinates are derived and never persisted. */
export function packCalendarWidgets(widgets: CalendarWidgetPlacement[]): PackedCalendarWidget[] {
  const occupied: boolean[][] = [];
  const isFree = (row: number, column: number, columnSpan: number, rowSpan: number) => {
    if (column + columnSpan > 2) return false;
    for (let y = row; y < row + rowSpan; y += 1) {
      for (let x = column; x < column + columnSpan; x += 1) {
        if (occupied[y]?.[x]) return false;
      }
    }
    return true;
  };
  const occupy = (row: number, column: number, columnSpan: number, rowSpan: number) => {
    for (let y = row; y < row + rowSpan; y += 1) {
      occupied[y] ??= [];
      for (let x = column; x < column + columnSpan; x += 1) occupied[y][x] = true;
    }
  };

  return widgets.filter((widget) => widget.visible).sort((a, b) => a.order - b.order).map((widget) => {
    const span = spans(widget.size);
    for (let row = 0; ; row += 1) {
      for (let column = 0; column < 2; column += 1) {
        if (!isFree(row, column, span.columns, span.rows)) continue;
        occupy(row, column, span.columns, span.rows);
        return { ...widget, column: column + 1, row: row + 1, columnSpan: span.columns, rowSpan: span.rows };
      }
    }
  });
}
