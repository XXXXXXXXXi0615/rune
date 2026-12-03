import { afterEach, describe, expect, it } from 'vitest';
import {
  CHARACTER_DM_BACKUP_KEY,
  CHARACTER_DM_STORAGE_KEY,
  CHARACTER_DM_VERSION,
  appendThreadMessage,
  emptyCharacterDms,
  findThreadForPair,
  listOrphanedThreads,
  listThreadsForGroup,
  listThreadsForViewer,
  loadCharacterDms,
  markThreadRead,
  openOrCreateThread,
  pairKey,
  parentGroupLabel,
  parseCharacterDms,
  refreshCharacterDmsFromStorage,
  resolveParentGroupPresence,
  saveCharacterDms,
  setThreadSpeaker,
  sortPair,
  threadIdFor,
  unreadCountForThread,
} from '@/features/characterDm/characterDmStorage';

afterEach(() => {
  localStorage.removeItem(CHARACTER_DM_STORAGE_KEY);
  localStorage.removeItem(CHARACTER_DM_BACKUP_KEY);
  refreshCharacterDmsFromStorage();
});

describe('parseCharacterDms', () => {
  it('returns empty state for missing or invalid payloads', () => {
    expect(parseCharacterDms(null)).toEqual(emptyCharacterDms());
    expect(parseCharacterDms('nope')).toEqual(emptyCharacterDms());
    expect(parseCharacterDms({ version: 1 })).toEqual(emptyCharacterDms());
    expect(parseCharacterDms({ threads: 'x' })).toEqual(emptyCharacterDms());
  });

  it('salvages valid threads and drops malformed ones, including unknown versions', () => {
    const parsed = parseCharacterDms({
      version: 99,
      threads: [
        {
          id: 'dm:g:a::b',
          parentGroupId: 'g',
          parentGroupTitle: '劇場',
          participantIds: ['b', 'a'],
          currentSpeakerId: 'a',
          messages: [
            { id: 'm1', senderId: 'a', content: 'hi', time: '2026-11-13T00:00:00.000Z' },
            { id: 'bad', senderId: 'zzz', content: 'drop me', time: '2026-11-13T00:00:00.000Z' },
            { senderId: 'a', content: 'no id' },
          ],
          createdAt: 1,
          updatedAt: 2,
        },
        { id: 'broken' },
        {
          id: 'dup',
          parentGroupId: 'g',
          participantIds: ['a', 'b'],
          currentSpeakerId: 'b',
          messages: [],
          createdAt: 3,
          updatedAt: 3,
        },
      ],
    });
    expect(parsed.version).toBe(CHARACTER_DM_VERSION);
    expect(parsed.threads).toHaveLength(1);
    expect(parsed.threads[0].participantIds).toEqual(['a', 'b']);
    expect(parsed.threads[0].messages).toEqual([
      { id: 'm1', senderId: 'a', content: 'hi', time: '2026-11-13T00:00:00.000Z' },
    ]);
    expect(parsed.threads[0].readCursors).toEqual({
      a: { lastReadMessageId: 'm1', readAt: 0 },
      b: { lastReadMessageId: 'm1', readAt: 0 },
    });
  });
});

describe('loadCharacterDms / saveCharacterDms', () => {
  it('round-trips a thread and is tolerant of garbage', () => {
    const thread = openOrCreateThread({ parentGroupId: 'grp-1', parentGroupTitle: '小劇場', targetId: 'role-a', speakerId: 'self' });
    expect(thread.participantIds).toEqual(sortPair('role-a', 'self'));
    expect(loadCharacterDms().threads).toHaveLength(1);

    const again = openOrCreateThread({ parentGroupId: 'grp-1', parentGroupTitle: '小劇場', targetId: 'self', speakerId: 'role-a' });
    expect(again.id).toBe(thread.id);
    expect(loadCharacterDms().threads).toHaveLength(1);

    localStorage.setItem(CHARACTER_DM_STORAGE_KEY, '{not-json');
    expect(refreshCharacterDmsFromStorage()).toEqual(emptyCharacterDms());

    expect(saveCharacterDms({
      version: CHARACTER_DM_VERSION,
      threads: [{ ...thread, messages: [{ id: 'm', senderId: 'self', content: 'ok', time: '2026-01-01T00:00:00.000Z' }] }],
    })).toBe(true);
    expect(loadCharacterDms().threads[0].messages[0].content).toBe('ok');
  });

  it('appends messages and switches speaker only within the pair', () => {
    const thread = openOrCreateThread({ parentGroupId: 'g', targetId: 'a', speakerId: 'b' });
    const after = appendThreadMessage(thread.id, 'b', '  第一句  ');
    expect(after?.messages).toHaveLength(1);
    expect(after?.messages[0].content).toBe('第一句');
    expect(appendThreadMessage(thread.id, 'a', '回你')).toMatchObject({ currentSpeakerId: 'a' });
    expect(appendThreadMessage(thread.id, 'c', '外人')).toBeUndefined();
    expect(setThreadSpeaker(thread.id, 'b')?.currentSpeakerId).toBe('b');
    expect(setThreadSpeaker(thread.id, 'nope')).toBeUndefined();
    expect(findThreadForPair(loadCharacterDms(), 'g', 'b', 'a')?.messages).toHaveLength(2);
  });
});

describe('v1 to v2 read cursor migration', () => {
  const legacyPayload = () => JSON.stringify({
    version: 1,
    threads: [{
      id: 'dm:g:a::b',
      parentGroupId: 'g',
      parentGroupTitle: '合成群聊',
      participantIds: ['a', 'b'],
      currentSpeakerId: 'a',
      messages: [
        { id: 'm1', senderId: 'a', content: '第一則', time: '2026-11-12T00:00:00.000Z' },
        { id: 'm2', senderId: 'b', content: '第二則', time: '2026-11-12T00:01:00.000Z' },
      ],
      createdAt: 10,
      updatedAt: 20,
    }],
  });

  it('keeps every message, establishes a neutral baseline, and preserves the original payload as rollback data', () => {
    const legacy = legacyPayload();
    localStorage.setItem(CHARACTER_DM_STORAGE_KEY, legacy);

    const migrated = refreshCharacterDmsFromStorage();
    expect(migrated.version).toBe(CHARACTER_DM_VERSION);
    expect(migrated.threads[0].messages.map((message) => message.id)).toEqual(['m1', 'm2']);
    expect(migrated.threads[0].readCursors).toEqual({
      a: { lastReadMessageId: 'm2', readAt: 0 },
      b: { lastReadMessageId: 'm2', readAt: 0 },
    });
    expect(localStorage.getItem(CHARACTER_DM_BACKUP_KEY)).toBeNull();

    markThreadRead('dm:g:a::b', 'a', 1234);
    expect(localStorage.getItem(CHARACTER_DM_BACKUP_KEY)).toBe(legacy);
    expect(JSON.parse(localStorage.getItem(CHARACTER_DM_STORAGE_KEY) || '{}').version).toBe(CHARACTER_DM_VERSION);
    expect(loadCharacterDms().threads[0].readCursors.a).toEqual({ lastReadMessageId: 'm2', readAt: 1234 });
  });

  it('keeps exactly one rollback copy across later writes and never creates one from a v2 payload', () => {
    const legacy = legacyPayload();
    localStorage.setItem(CHARACTER_DM_STORAGE_KEY, legacy);
    refreshCharacterDmsFromStorage();

    markThreadRead('dm:g:a::b', 'a', 11);
    markThreadRead('dm:g:a::b', 'b', 22);
    appendThreadMessage('dm:g:a::b', 'a', '第三則');
    expect(localStorage.getItem(CHARACTER_DM_BACKUP_KEY)).toBe(legacy);

    // A clean v2 lifecycle must not manufacture a rollback payload.
    localStorage.removeItem(CHARACTER_DM_STORAGE_KEY);
    localStorage.removeItem(CHARACTER_DM_BACKUP_KEY);
    refreshCharacterDmsFromStorage();
    const created = openOrCreateThread({ parentGroupId: 'fresh', targetId: 'a', speakerId: 'b' });
    appendThreadMessage(created.id, 'b', '全新訊息');
    expect(localStorage.getItem(CHARACTER_DM_BACKUP_KEY)).toBeNull();
  });
});

describe('read progress durability', () => {
  it('re-reads the same cursors from storage after a cold reload', () => {
    const created = openOrCreateThread({ parentGroupId: 'g', targetId: 'a', speakerId: 'b' });
    appendThreadMessage(created.id, 'b', '未讀一');
    appendThreadMessage(created.id, 'b', '未讀二');
    markThreadRead(created.id, 'a', 4242);
    appendThreadMessage(created.id, 'a', 'a 的回覆');
    const before = loadCharacterDms();

    // A reload drops the module cache and re-parses localStorage.
    const after = refreshCharacterDmsFromStorage();
    expect(after).toEqual(before);
    expect(after.threads[0].readCursors).toEqual({
      a: { lastReadMessageId: after.threads[0].messages[1].id, readAt: 4242 },
      b: { lastReadMessageId: null, readAt: 0 },
    });
    // a opened the thread and then wrote the last message: own text is not unread.
    expect(unreadCountForThread(after.threads[0], 'a')).toBe(0);
    // b never opened it: only a's reply is unread, b's own two are not.
    expect(unreadCountForThread(after.threads[0], 'b')).toBe(1);
  });

  it('reports zero unread for a viewer outside the pair', () => {
    const created = openOrCreateThread({ parentGroupId: 'g', targetId: 'a', speakerId: 'b' });
    appendThreadMessage(created.id, 'b', '只屬於 a 與 b');
    const thread = loadCharacterDms().threads[0];
    expect(unreadCountForThread(thread, 'c')).toBe(0);
    expect(listThreadsForViewer(loadCharacterDms(), 'g', 'c')).toEqual([]);
  });
});

describe('viewer-scoped unread state', () => {
  it('keeps participant cursors independent and never counts the viewer own messages', () => {
    const created = openOrCreateThread({ parentGroupId: 'g', targetId: 'a', speakerId: 'b' });
    appendThreadMessage(created.id, 'b', 'b 自己的訊息');
    let thread = loadCharacterDms().threads[0];
    expect(unreadCountForThread(thread, 'a')).toBe(1);
    expect(unreadCountForThread(thread, 'b')).toBe(0);

    markThreadRead(thread.id, 'a', 100);
    appendThreadMessage(thread.id, 'a', 'a 回覆');
    thread = loadCharacterDms().threads[0];
    expect(unreadCountForThread(thread, 'a')).toBe(0);
    expect(unreadCountForThread(thread, 'b')).toBe(1);

    appendThreadMessage(thread.id, 'b', 'b 再傳一則');
    thread = loadCharacterDms().threads[0];
    expect(unreadCountForThread(thread, 'a')).toBe(1);
    expect(unreadCountForThread(thread, 'b')).toBe(1);
    expect(thread.readCursors.a.readAt).toBe(100);
    expect(thread.readCursors.b.readAt).toBe(0);
  });

  it('filters by both parent group and the selected viewing identity', () => {
    openOrCreateThread({ parentGroupId: 'g-1', targetId: 'a', speakerId: 'self' });
    openOrCreateThread({ parentGroupId: 'g-1', targetId: 'a', speakerId: 'b' });
    openOrCreateThread({ parentGroupId: 'g-2', targetId: 'b', speakerId: 'self' });
    const state = loadCharacterDms();
    expect(listThreadsForViewer(state, 'g-1', 'self').map((thread) => thread.id)).toEqual([
      threadIdFor('g-1', 'a', 'self'),
    ]);
    expect(listThreadsForViewer(state, 'g-1', 'b').map((thread) => thread.id)).toEqual([
      threadIdFor('g-1', 'a', 'b'),
    ]);
  });
});

describe('group presence and lists', () => {
  it('marks deleted or missing parents and lists orphans separately', () => {
    expect(pairKey('b', 'a')).toBe('a::b');
    expect(threadIdFor('g', 'b', 'a')).toBe('dm:g:a::b');
    openOrCreateThread({ parentGroupId: 'alive', targetId: 'a', speakerId: 'b' });
    openOrCreateThread({ parentGroupId: 'gone', parentGroupTitle: '舊群', targetId: 'a', speakerId: 'c' });
    openOrCreateThread({ parentGroupId: 'trashed', parentGroupTitle: '已刪', targetId: 'a', speakerId: 'd' });
    const groups = [
      { id: 'alive', title: '還在' },
      { id: 'trashed', title: '已刪', deletedAt: 99 },
    ];
    const state = loadCharacterDms();
    expect(listThreadsForGroup(state, 'alive')).toHaveLength(1);
    expect(resolveParentGroupPresence('alive', groups)).toBe('active');
    expect(resolveParentGroupPresence('trashed', groups)).toBe('deleted');
    expect(resolveParentGroupPresence('gone', groups)).toBe('missing');
    expect(parentGroupLabel('deleted')).toBe('群已刪除');
    expect(parentGroupLabel('missing')).toBe('群已刪除');
    expect(parentGroupLabel('active')).toBeNull();
    const orphans = listOrphanedThreads(state, groups);
    expect(orphans.map((thread) => thread.parentGroupId).sort()).toEqual(['gone', 'trashed']);
  });
});
