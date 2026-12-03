import { useAppStore } from '@/store/useAppStore';
import { isLocalDateKey, toLocalDateString } from '@/utils/date';
import { isCanonicalDailyLog, lookupDailyLog } from './dailyLog';

export interface DailyLogText { title?: string; content: string }
export type DailyLogMutationResult = { status: 'created' | 'updated'; id: string }
  | { status: 'invalid-date' | 'invalid-content' | 'not-today' | 'future-date' | 'not-canonical' | 'already-exists' | 'restore-required'; id?: string };
const validText = (text: DailyLogText) => typeof text?.content === 'string' && (text.title === undefined || typeof text.title === 'string');

/** No await between canonical lookup and creation; no independent store or draft owner. */
export function createDailyLog(localDate: string, text: DailyLogText): DailyLogMutationResult {
  if (!isLocalDateKey(localDate)) return { status: 'invalid-date' };
  if (localDate !== toLocalDateString()) return { status: 'not-today' };
  if (!validText(text)) return { status: 'invalid-content' };
  const store = useAppStore.getState();
  const found = lookupDailyLog(store.journalWorkspaceEntries, localDate);
  if (found.status === 'active') return { status: 'already-exists', id: found.primary.id };
  if (found.status === 'restore-required') return { status: 'restore-required', id: found.primary.id };
  const id = store.addJournalWorkspaceEntry({
    purpose: 'daily-log', kind: 'diary', author: 'user', origin: 'user', source: 'manual',
    aiAccess: 'private', access: 'private', occurredOn: localDate,
    title: text.title, content: text.content, tags: [], attachments: [],
    favorite: false, pinned: false, archived: false,
  });
  return { status: 'created', id };
}

/** Only the selected primary's authored text can change; identity/date fields are never forwarded. */
export function updateDailyLog(id: string, text: DailyLogText): DailyLogMutationResult {
  const store = useAppStore.getState();
  const entry = store.journalWorkspaceEntries.find(item => item.id === id);
  if (!entry || !isCanonicalDailyLog(entry)) return { status: 'not-canonical' };
  if (!isLocalDateKey(entry.occurredOn)) return { status: 'invalid-date' };
  if (entry.occurredOn > toLocalDateString()) return { status: 'future-date' };
  const found = lookupDailyLog(store.journalWorkspaceEntries, entry.occurredOn);
  if (found.status === 'restore-required') return { status: 'restore-required', id: found.primary.id };
  if (found.status !== 'active' || found.primary.id !== id) return { status: 'not-canonical' };
  if (!validText(text)) return { status: 'invalid-content' };
  store.updateJournalWorkspaceEntry(id, { content: text.content, ...(text.title !== undefined ? { title: text.title } : {}) });
  return { status: 'updated', id };
}
