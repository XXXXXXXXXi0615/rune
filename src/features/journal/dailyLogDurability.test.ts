import { beforeEach, expect, it } from 'vitest';
import { useAppStore } from '@/store/useAppStore';
import { STORAGE_KEY, createDefaultStore } from '@/store/storage';
import { toLocalDateString } from '@/utils/date';
import { createDailyLog } from './dailyLogActions';
import { dailyLogIsDurable } from './dailyLogDurability';
beforeEach(() => { localStorage.clear(); useAppStore.setState({ ...createDefaultStore(), aiTyping: false }); });
it('confirms canonical persisted identity, date and body', () => { const date = toLocalDateString(); const result = createDailyLog(date, { content: 'private' }); if (result.status !== 'created') throw Error(result.status); expect(dailyLogIsDurable(result.id, date, 'private')).toBe(true); expect(dailyLogIsDurable(result.id, date, 'different')).toBe(false); expect(dailyLogIsDurable('other', date, 'private')).toBe(false); });
it('does not claim durability from in-memory success when bytes are absent, corrupt or future', () => { for (const raw of ['null', '{', JSON.stringify({ version: 99, state: {} })]) { localStorage.setItem(STORAGE_KEY, raw); expect(dailyLogIsDurable('x', toLocalDateString(), 'private')).toBe(false); } });
