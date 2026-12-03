import type { CalendarEvent as LegacyEvent } from '@/types';
import { localDateKey, parseLocalDateKey } from '@/utils/date';

export type CalendarCategory = { id: string; name: string; colorToken: string };
export const CALENDAR_CATEGORIES: CalendarCategory[] = [
  { id: 'default', name: '個人', colorToken: '--accent' },
  { id: 'work', name: '工作', colorToken: '--teal' },
  { id: 'family', name: '生活', colorToken: '--amber' },
];
export type RepeatRule = 'daily' | 'weekdays' | 'weekly' | 'monthly' | 'yearly';
export type CalendarEvent = Omit<LegacyEvent, 'repeat'> & {
  start: number; end: number; allDay: boolean; calendarId: string;
  reminders: number[]; location?: string; notes?: string; repeat?: RepeatRule | 'none'; isPrivate?: boolean;
};
export function dayStart(value: string | number | Date): Date {
  const d = typeof value === 'string' ? parseLocalDateKey(value) : new Date(value);
  d.setHours(0, 0, 0, 0); return d;
}
export function addDays(value: Date | number, count: number): Date {
  const d = new Date(value); d.setDate(d.getDate() + count); return d;
}
export function weekDates(value: string, weekStart: 0 | 1 = 1): string[] {
  const d = dayStart(value); d.setDate(d.getDate() - (d.getDay() - weekStart + 7) % 7);
  return Array.from({ length: 7 }, (_, i) => localDateKey(addDays(d, i)));
}
export function isToday(value: string, now: Date = new Date()): boolean { return value === localDateKey(now); }
export function minuteOfDay(value: number): number { const d = new Date(value); return d.getHours() * 60 + d.getMinutes(); }
export function atMinute(date: string, minute: number): number { const d = dayStart(date); d.setMinutes(minute); return +d; }
export function timeLabel(value: number): string { return new Date(value).toLocaleTimeString('zh-TW', { hour: '2-digit', minute: '2-digit', hour12: false, hourCycle: 'h23' }); }
export function normalizeTimelineEvent(input: LegacyEvent): CalendarEvent {
  const allDay = input.allDay ?? (input.isAllDay || !input.startTime && !input.startsAt);
  const legacyStart = input.startsAt ? Date.parse(input.startsAt) : atMinute(input.date, allDay ? 0 : Number(input.startTime?.slice(0, 2) || 0) * 60 + Number(input.startTime?.slice(3) || 0));
  const start = Number.isFinite(input.start) ? input.start! : legacyStart;
  let end = Number.isFinite(input.end) ? input.end! : input.endsAt ? Date.parse(input.endsAt) : input.endTime
    ? atMinute(input.endDate || input.date, Number(input.endTime.slice(0, 2)) * 60 + Number(input.endTime.slice(3)))
    : allDay ? +addDays(dayStart(input.endDate || input.date), 1) : start + 3600000;
  if (!(end > start)) end = allDay ? +addDays(dayStart(start), 1) : start + 3600000;
  return { ...input, start, end, allDay, calendarId: input.calendarId || 'default', reminders: input.reminders || [], notes: input.notes ?? input.note ?? input.description };
}
/** Write both representations at the single canonical commit seam. */
export function compatibleEvent(input: CalendarEvent): CalendarEvent {
  const start = input.start, end = Math.max(input.end, start + 60000);
  return { ...input, start, end, date: localDateKey(new Date(start)), endDate: localDateKey(new Date(input.allDay ? end - 1 : end)),
    isAllDay: input.allDay, startTime: input.allDay ? undefined : timeLabel(start), endTime: input.allDay ? undefined : timeLabel(end),
    startsAt: new Date(start).toISOString(), endsAt: new Date(end).toISOString(), note: input.notes, description: input.notes || '' };
}
/** Start edits keep duration; all-day duration counts calendar dates across DST. */
export function shiftEventStart(event: CalendarEvent, start: number): CalendarEvent {
  const ordinal=(value:number)=>{const d=new Date(value);return Date.UTC(d.getFullYear(),d.getMonth(),d.getDate())/86400000;};
  return {...event,start,end:event.allDay?+addDays(dayStart(start),Math.max(1,ordinal(event.end)-ordinal(event.start))):start+event.end-event.start};
}
export function applyTimelinePatch(previous: LegacyEvent, patch: Partial<LegacyEvent>): CalendarEvent {
  const candidate={...previous,...patch};
  const legacyStart=['date','startTime','startsAt'].some(key=>key in patch) && patch.start==null;
  const legacyEnd=['endDate','endTime','endsAt'].some(key=>key in patch) && patch.end==null;
  if(patch.isAllDay!=null && patch.allDay==null)candidate.allDay=patch.isAllDay;
  if(legacyStart){candidate.start=undefined;candidate.startsAt=patch.startsAt;}
  if(legacyEnd){candidate.end=undefined;candidate.endsAt=patch.endsAt;}
  const normalized=normalizeTimelineEvent(candidate);
  return legacyStart&&!legacyEnd&&patch.end==null?{...normalized,end:shiftEventStart({...normalizeTimelineEvent(previous),allDay:normalized.allDay},normalized.start).end}:normalized;
}
export interface Occurrence { event: CalendarEvent; start: number; end: number; key: string }
/** Expand only the visible interval, preserving local wall time and original monthly day. */
export function occurrences(events: readonly LegacyEvent[], from: number, to: number): Occurrence[] {
  const result: Occurrence[] = [];
  for (const raw of events) {
    if (raw.deletedAt) continue;
    const e = normalizeTimelineEvent(raw);
    if (!Number.isFinite(e.start) || !Number.isFinite(e.end)) continue;
    const push = (start: number, end: number) => { if (start < to && end > from) result.push({ event: e, start, end, key: `${e.id}:${start}` }); };
    if (!e.repeat || e.repeat === 'none') { push(e.start, e.end); continue; }
    const origin = new Date(e.start), originEnd = new Date(e.end);
    const span = Math.max(1, Math.ceil((+dayStart(e.end) - +dayStart(e.start)) / 86400000) + 1);
    let d = dayStart(Math.max(e.start, +addDays(dayStart(from), -span)));
    for (; +d < to; d = addDays(d, 1)) {
      const monthDelta = (d.getFullYear() - origin.getFullYear()) * 12 + d.getMonth() - origin.getMonth();
      const ordinal = (date: Date) => Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()) / 86400000;
      const delta = ordinal(d) - ordinal(origin);
      const matches = e.repeat === 'daily' || e.repeat === 'weekdays' && d.getDay() > 0 && d.getDay() < 6
        || e.repeat === 'weekly' && delta % 7 === 0
        || e.repeat === 'monthly' && monthDelta >= 0 && d.getDate() === origin.getDate()
        || e.repeat === 'yearly' && d.getMonth() === origin.getMonth() && d.getDate() === origin.getDate();
      if (!matches) continue;
      const start = new Date(d); start.setHours(origin.getHours(), origin.getMinutes(), origin.getSeconds(), origin.getMilliseconds());
      const end = e.allDay ? addDays(start, Math.round(ordinal(originEnd) - ordinal(origin))) : new Date(+start + e.end - e.start);
      push(+start, +end);
    }
  }
  return result;
}
export interface EventSlice extends Occurrence { top: number; minutes: number; column: number; columns: number }
export function layoutDay(items: readonly Occurrence[], date: string): EventSlice[] {
  const from = +dayStart(date), to = +addDays(dayStart(date), 1);
  const slices: EventSlice[] = items.filter(o => !o.event.allDay && o.start < to && o.end > from)
    .map(o => ({ ...o, top: o.start < from ? 0 : minuteOfDay(o.start), minutes: (o.end >= to ? 1440 : minuteOfDay(o.end)) - (o.start < from ? 0 : minuteOfDay(o.start)), column: 0, columns: 1 }))
    .sort((a, b) => a.top - b.top || b.minutes - a.minutes);
  let group: EventSlice[] = [], groupEnd = -1;
  const finish = () => { const width = Math.max(1, ...group.map(s => s.column + 1)); group.forEach(s => { s.columns = width; }); group = []; };
  for (const s of slices) {
    if (s.top >= groupEnd) finish();
    const used = new Set(group.filter(other => other.top + Math.max(other.minutes, 26) > s.top).map(other => other.column));
    while (used.has(s.column)) s.column++;
    group.push(s); groupEnd = Math.max(groupEnd, s.top + Math.max(s.minutes, 26));
  }
  finish(); return slices;
}
