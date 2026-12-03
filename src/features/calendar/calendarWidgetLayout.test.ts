import { describe, expect, it } from 'vitest';
import {
  calendarWidgetLayoutsEqual,
  createDefaultCalendarWidgetLayout,
  normalizeCalendarWidgetLayout,
  packCalendarWidgets,
  reorderCalendarWidgets,
  setCalendarWidgetSize,
  setCalendarWidgetVisible,
} from './calendarWidgetLayout';

describe('calendar widget semantic layout', () => {
  it('creates the compact C2 default without pixel coordinates', () => {
    const layout = createDefaultCalendarWidgetLayout();
    expect(layout.widgets.map(({ id, size }) => [id, size])).toEqual([
      ['calendar-today', '1x1'],
      ['calendar-upcoming-anniversary', '1x1'],
      ['calendar-month-summary', '2x1'],
    ]);
    expect(JSON.stringify(layout)).not.toMatch(/"(?:x|y|w|h|date|title|event)"/);
  });

  it('normalizes duplicate, unknown and invalid metadata deterministically', () => {
    const layout = normalizeCalendarWidgetLayout({ widgets: [
      { id: 'calendar-month-summary', order: 9, size: '2x2', visible: false },
      { id: 'calendar-month-summary', order: 10, size: '1x1', visible: true },
      { id: 'unknown', order: 0, size: '1x1', visible: true },
    ] });
    expect(layout.widgets).toHaveLength(3);
    expect(layout.widgets[0]).toMatchObject({ id: 'calendar-month-summary', order: 0, size: '2x2', visible: false });
    expect(layout.widgets.map((widget) => widget.order)).toEqual([0, 1, 2]);
  });

  it('packs mixed sizes without collision', () => {
    let layout = createDefaultCalendarWidgetLayout();
    layout = setCalendarWidgetSize(layout, 'calendar-today', '2x2');
    const packed = packCalendarWidgets(layout.widgets);
    expect(packed.map(({ id, column, row, columnSpan, rowSpan }) => ({ id, column, row, columnSpan, rowSpan }))).toEqual([
      { id: 'calendar-today', column: 1, row: 1, columnSpan: 2, rowSpan: 2 },
      { id: 'calendar-upcoming-anniversary', column: 1, row: 3, columnSpan: 1, rowSpan: 1 },
      { id: 'calendar-month-summary', column: 1, row: 4, columnSpan: 2, rowSpan: 1 },
    ]);
  });

  it('reorders and hides only metadata', () => {
    const initial = createDefaultCalendarWidgetLayout();
    const reordered = reorderCalendarWidgets(initial, 'calendar-month-summary', 0);
    const hidden = setCalendarWidgetVisible(reordered, 'calendar-today', false);
    expect(hidden.widgets.map((widget) => widget.id)).toEqual(['calendar-month-summary', 'calendar-today', 'calendar-upcoming-anniversary']);
    expect(hidden.widgets.find((widget) => widget.id === 'calendar-today')?.visible).toBe(false);
    expect(calendarWidgetLayoutsEqual(initial, hidden)).toBe(false);
  });
});
