import { STORAGE_KEY } from '@/store/storage';
import { lookupDailyLog } from './dailyLog';

/** Read back the existing persist envelope; never introduces a storage owner. */
export function dailyLogIsDurable(id: string, date: string, content: string): boolean {
  try {
    const envelope = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? 'null');
    if (!envelope || envelope.version !== 3 || !Array.isArray(envelope.state?.journalWorkspaceEntries)) return false;
    const found = lookupDailyLog(envelope.state.journalWorkspaceEntries, date);
    return found.status === 'active' && found.primary.id === id && found.primary.content === content;
  } catch { return false; }
}
