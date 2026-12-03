import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import {
  CALENDAR_WIDGET_LAYOUT_VERSION,
  createDefaultCalendarWidgetLayout,
  normalizeCalendarWidgetLayout,
  type CalendarWidgetLayout,
} from './calendarWidgetLayout';

export const CALENDAR_WIDGET_LAYOUT_STORAGE_KEY = 'lunartide-calendar-widget-layout-v1';

interface CalendarWidgetLayoutStore extends CalendarWidgetLayout {
  commitLayout: (draft: CalendarWidgetLayout) => void;
}

export const useCalendarWidgetLayoutStore = create<CalendarWidgetLayoutStore>()(
  persist(
    (set) => ({
      ...createDefaultCalendarWidgetLayout(),
      commitLayout: (draft) => set(normalizeCalendarWidgetLayout(draft)),
    }),
    {
      name: CALENDAR_WIDGET_LAYOUT_STORAGE_KEY,
      version: CALENDAR_WIDGET_LAYOUT_VERSION,
      partialize: (state) => ({ version: state.version, widgets: state.widgets }),
      merge: (persisted, current) => ({ ...current, ...normalizeCalendarWidgetLayout(persisted) }),
      migrate: (persisted) => normalizeCalendarWidgetLayout(persisted),
    },
  ),
);
