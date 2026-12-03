import { beforeEach, expect, it } from 'vitest';
import { useAppStore } from '@/store/useAppStore';
import { addUserCalendarNote, updateUserCalendarNote, deleteUserCalendarNote } from './calendarNotes';
beforeEach(() => useAppStore.setState({ calendarNotes: [] }));
it('retains user note CRUD, identity and soft deletion independently of canvas', () => {
  const note = addUserCalendarNote('2026-10-08', ' 保留 ');
  expect(note).toMatchObject({ author: 'user', dateKey: '2026-10-08', content: '保留' });
  expect(updateUserCalendarNote(note.id, ' 更新 ')).toBe(true);
  expect(useAppStore.getState().calendarNotes![0]).toMatchObject({ id: note.id, content: '更新', createdAt: note.createdAt });
  expect(deleteUserCalendarNote(note.id)).toBe(true);
  expect(useAppStore.getState().calendarNotes![0].deletedAt).toBeTruthy();
  expect(useAppStore.getState().calendarNotes).toHaveLength(1);
});
it('preserves ownership and rejects modifying agent notes', () => {
  const note = addUserCalendarNote('2026-10-08', 'owner');
  useAppStore.setState({ calendarNotes: [{ ...note, author: 'lunaris' }] });
  expect(updateUserCalendarNote(note.id, 'wrong')).toBe(false);
  expect(deleteUserCalendarNote(note.id)).toBe(false);
  expect(useAppStore.getState().calendarNotes![0].content).toBe('owner');
});
