import { beforeEach, describe, expect, it, vi } from 'vitest';
import { getQuestDateKey, useQuestStore } from '@/store/useQuestStore';
import { toLocalDateString } from '@/utils/date';

describe('Chat message Quest association', () => {
  beforeEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
    localStorage.clear();
    useQuestStore.setState({ quests: [], questMigrationVersion: 0, mainQuestByDate: {} });
  });

  it('reuses a stable Quest through unlink and relink without deleting Calendar data', () => {
    const store = useQuestStore.getState();
    const first = store.ensureChatMessageQuest('conversation-a', 'message-a', '整理房間');
    expect(store.ensureChatMessageQuest('conversation-a', 'message-a', '整理房間')).toBe(first);
    expect(store.unlinkChatMessageQuest('conversation-a', 'message-a')).toBe(true);
    expect(useQuestStore.getState().quests.find((quest) => quest.id === first)?.chatMessageDetached).toBe(true);
    expect(store.ensureChatMessageQuest('conversation-a', 'message-a', '整理房間')).toBe(first);
    expect(useQuestStore.getState().quests).toHaveLength(1);
    const other = store.ensureChatMessageQuest('conversation-b', 'message-b', '整理房間');
    expect(other).not.toBe(first);
  });

  it('uses the local calendar date near midnight', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 8, 30, 0, 1));
    const id = useQuestStore.getState().ensureChatMessageQuest('conversation', 'midnight', '跨午夜');
    const quest = useQuestStore.getState().quests.find((item) => item.id === id);
    expect(quest && getQuestDateKey(quest)).toBe(toLocalDateString());
    expect(toLocalDateString()).toBe('2026-09-30');
  });

  it('does not claim success or duplicate a task when durability cannot be verified', () => {
    const store = useQuestStore.getState();
    const read = vi.spyOn(localStorage, 'getItem').mockImplementation(() => { throw new Error('storage unavailable'); });
    expect(() => store.ensureChatMessageQuest('conversation', 'message', '整理房間')).toThrow();
    expect(useQuestStore.getState().quests).toHaveLength(0);
    read.mockRestore();
    const id = store.ensureChatMessageQuest('conversation', 'message', '整理房間');
    expect(store.ensureChatMessageQuest('conversation', 'message', '整理房間')).toBe(id);
    expect(useQuestStore.getState().quests).toHaveLength(1);
  });

  it('never reconstructs a missing Quest until the user explicitly creates it again', () => {
    const store = useQuestStore.getState();
    const first = store.ensureChatMessageQuest('conversation', 'message', '整理房間');
    store.deleteQuest(first);
    expect(useQuestStore.getState().quests).toHaveLength(0);
    const replacement = store.ensureChatMessageQuest('conversation', 'message', '整理房間');
    expect(replacement).not.toBe(first);
  });
});
