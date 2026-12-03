import { useAppStore } from '@/store/useAppStore';
import type { CalendarNote } from '@/types';

export function addUserCalendarNote(dateKey: string, content: string): CalendarNote {
  const now = new Date().toISOString();
  const note: CalendarNote = {
    id: crypto.randomUUID(),
    dateKey,
    content: content.trim(),
    author: 'user',
    createdAt: now,
    updatedAt: now,
    styleVariant: 'cream',
  };
  useAppStore.setState((state) => ({ calendarNotes: [...(state.calendarNotes || []), note] }));
  return note;
}

export function updateUserCalendarNote(id: string, content: string): boolean {
  const note = useAppStore.getState().calendarNotes?.find((entry) => entry.id === id && !entry.deletedAt);
  if (!note || note.author !== 'user' || !content.trim()) return false;
  useAppStore.setState((state) => ({
    calendarNotes: (state.calendarNotes || []).map((entry) => entry.id === id
      ? { ...entry, content: content.trim(), updatedAt: new Date().toISOString() }
      : entry),
  }));
  return true;
}

export function deleteUserCalendarNote(id: string): boolean {
  const note = useAppStore.getState().calendarNotes?.find((entry) => entry.id === id && !entry.deletedAt);
  if (!note || note.author !== 'user') return false;
  const now = new Date().toISOString();
  useAppStore.setState((state) => ({
    calendarNotes: (state.calendarNotes || []).map((entry) => entry.id === id
      ? { ...entry, deletedAt: now, updatedAt: now }
      : entry),
  }));
  return true;
}

