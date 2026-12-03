export const CHARACTER_DM_STORAGE_KEY = 'rune.characterDMs.v1';
export const CHARACTER_DM_BACKUP_KEY = 'rune.characterDMs.v1.backup';
export const CHARACTER_DM_VERSION = 2 as const;

export interface CharacterDmReadCursor {
  lastReadMessageId: string | null;
  /** `0` means a migration baseline, not a claimed real reading time. */
  readAt: number;
}

export interface CharacterDmMessage {
  id: string;
  senderId: string;
  content: string;
  time: string;
}

export interface CharacterDmThread {
  id: string;
  parentGroupId: string;
  parentGroupTitle: string;
  participantIds: [string, string];
  currentSpeakerId: string;
  messages: CharacterDmMessage[];
  readCursors: Record<string, CharacterDmReadCursor>;
  createdAt: number;
  updatedAt: number;
}

export interface CharacterDmState {
  version: typeof CHARACTER_DM_VERSION;
  threads: CharacterDmThread[];
}

export type ParentGroupPresence = 'active' | 'deleted' | 'missing';

export interface ParentGroupRef {
  id: string;
  title?: string;
  customTitle?: string;
  deletedAt?: number;
}

export function emptyCharacterDms(): CharacterDmState {
  return { version: CHARACTER_DM_VERSION, threads: [] };
}

export function sortPair(a: string, b: string): [string, string] {
  return a < b ? [a, b] : [b, a];
}

export function pairKey(a: string, b: string): string {
  const [left, right] = sortPair(a, b);
  return `${left}::${right}`;
}

export function threadIdFor(parentGroupId: string, a: string, b: string): string {
  return `dm:${parentGroupId}:${pairKey(a, b)}`;
}

function isNonEmptyString(value: unknown): value is string {
  return typeof value === 'string' && value.length > 0;
}

function isFiniteNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value);
}

export function sanitizeMessage(input: unknown, participantIds: readonly string[]): CharacterDmMessage | null {
  if (!input || typeof input !== 'object') return null;
  const raw = input as Record<string, unknown>;
  if (!isNonEmptyString(raw.id) || !isNonEmptyString(raw.senderId) || typeof raw.content !== 'string') return null;
  if (!participantIds.includes(raw.senderId)) return null;
  const time = isNonEmptyString(raw.time) && !Number.isNaN(Date.parse(raw.time))
    ? raw.time
    : new Date(0).toISOString();
  return { id: raw.id, senderId: raw.senderId, content: raw.content, time };
}

export function sanitizeThread(input: unknown): CharacterDmThread | null {
  if (!input || typeof input !== 'object') return null;
  const raw = input as Record<string, unknown>;
  if (!isNonEmptyString(raw.id) || !isNonEmptyString(raw.parentGroupId)) return null;
  const ids = Array.isArray(raw.participantIds)
    ? raw.participantIds.filter((id): id is string => isNonEmptyString(id))
    : [];
  const unique = Array.from(new Set(ids));
  if (unique.length !== 2) return null;
  const participantIds = sortPair(unique[0], unique[1]);
  const messages = Array.isArray(raw.messages)
    ? raw.messages.map((item) => sanitizeMessage(item, participantIds)).filter((item): item is CharacterDmMessage => Boolean(item))
    : [];
  const createdAt = isFiniteNumber(raw.createdAt) ? raw.createdAt : 0;
  const updatedAt = isFiniteNumber(raw.updatedAt) ? raw.updatedAt : createdAt;
  const currentSpeakerId = participantIds.includes(String(raw.currentSpeakerId))
    ? String(raw.currentSpeakerId)
    : participantIds[0];
  const parentGroupTitle = typeof raw.parentGroupTitle === 'string' ? raw.parentGroupTitle : '';
  const lastMessageId = messages[messages.length - 1]?.id ?? null;
  const rawCursors = raw.readCursors && typeof raw.readCursors === 'object'
    ? raw.readCursors as Record<string, unknown>
    : null;
  const isLegacy = raw.version !== CHARACTER_DM_VERSION && !rawCursors;
  const readCursors = Object.fromEntries(participantIds.map((participantId) => {
    const candidate = rawCursors?.[participantId];
    if (candidate && typeof candidate === 'object') {
      const cursor = candidate as Record<string, unknown>;
      const messageId = cursor.lastReadMessageId === null || (
        isNonEmptyString(cursor.lastReadMessageId)
        && messages.some((message) => message.id === cursor.lastReadMessageId)
      ) ? cursor.lastReadMessageId as string | null : null;
      return [participantId, {
        lastReadMessageId: messageId,
        readAt: isFiniteNumber(cursor.readAt) && cursor.readAt >= 0 ? cursor.readAt : 0,
      }];
    }
    return [participantId, {
      lastReadMessageId: isLegacy ? lastMessageId : null,
      readAt: 0,
    }];
  }));
  return {
    id: raw.id,
    parentGroupId: raw.parentGroupId,
    parentGroupTitle,
    participantIds,
    currentSpeakerId,
    messages,
    readCursors,
    createdAt,
    updatedAt,
  };
}

export function parseCharacterDms(raw: unknown): CharacterDmState {
  if (!raw || typeof raw !== 'object') return emptyCharacterDms();
  const data = raw as { version?: unknown; threads?: unknown };
  if (!Array.isArray(data.threads)) return emptyCharacterDms();
  // Tolerant: salvage valid threads even if the version field is missing or unexpected.
  const seen = new Set<string>();
  const threads: CharacterDmThread[] = [];
  for (const item of data.threads) {
    const thread = sanitizeThread(item);
    if (!thread) continue;
    const key = `${thread.parentGroupId}:${pairKey(thread.participantIds[0], thread.participantIds[1])}`;
    if (seen.has(key) || seen.has(thread.id)) continue;
    seen.add(key);
    seen.add(thread.id);
    threads.push(thread);
  }
  return { version: CHARACTER_DM_VERSION, threads };
}

export function loadCharacterDms(): CharacterDmState {
  try {
    const text = localStorage.getItem(CHARACTER_DM_STORAGE_KEY);
    if (!text) return emptyCharacterDms();
    return parseCharacterDms(JSON.parse(text));
  } catch {
    return emptyCharacterDms();
  }
}

export function saveCharacterDms(state: CharacterDmState): boolean {
  try {
    const safe = parseCharacterDms(state);
    backupLegacyPayload();
    localStorage.setItem(CHARACTER_DM_STORAGE_KEY, JSON.stringify(safe));
    cache = safe;
    emit();
    return true;
  } catch {
    return false;
  }
}

function backupLegacyPayload() {
  if (localStorage.getItem(CHARACTER_DM_BACKUP_KEY)) return;
  const existing = localStorage.getItem(CHARACTER_DM_STORAGE_KEY);
  if (!existing) return;
  try {
    const parsed = JSON.parse(existing) as { version?: unknown };
    if (parsed?.version === CHARACTER_DM_VERSION) return;
    localStorage.setItem(CHARACTER_DM_BACKUP_KEY, existing);
  } catch {
    /* Invalid payloads are never promoted into the migration backup. */
  }
}

let cache: CharacterDmState | null = null;
const listeners = new Set<() => void>();

function emit() {
  listeners.forEach((listener) => listener());
}

export function getCharacterDmSnapshot(): CharacterDmState {
  if (!cache) cache = loadCharacterDms();
  return cache;
}

export function subscribeCharacterDms(listener: () => void): () => void {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

export function refreshCharacterDmsFromStorage(): CharacterDmState {
  cache = loadCharacterDms();
  emit();
  return cache;
}

function commit(next: CharacterDmState): CharacterDmState {
  const safe = parseCharacterDms(next);
  cache = safe;
  try {
    backupLegacyPayload();
    localStorage.setItem(CHARACTER_DM_STORAGE_KEY, JSON.stringify(safe));
  } catch {
    /* keep the in-memory snapshot even if storage is unavailable */
  }
  emit();
  return safe;
}

export function resolveParentGroupPresence(
  parentGroupId: string,
  groups: readonly ParentGroupRef[],
): ParentGroupPresence {
  const found = groups.find((group) => group.id === parentGroupId);
  if (!found) return 'missing';
  if (found.deletedAt) return 'deleted';
  return 'active';
}

export function parentGroupLabel(presence: ParentGroupPresence): string | null {
  return presence === 'active' ? null : '群已刪除';
}

export function groupDisplayTitle(group: ParentGroupRef | undefined, fallback = ''): string {
  return group?.customTitle?.trim() || group?.title?.trim() || fallback;
}

export function listThreadsForGroup(state: CharacterDmState, parentGroupId: string): CharacterDmThread[] {
  return state.threads
    .filter((thread) => thread.parentGroupId === parentGroupId)
    .sort((a, b) => b.updatedAt - a.updatedAt);
}

export function listThreadsForViewer(
  state: CharacterDmState,
  parentGroupId: string,
  viewerId: string,
): CharacterDmThread[] {
  return listThreadsForGroup(state, parentGroupId)
    .filter((thread) => thread.participantIds.includes(viewerId));
}

export function unreadCountForThread(thread: CharacterDmThread, viewerId: string): number {
  if (!thread.participantIds.includes(viewerId)) return 0;
  const cursor = thread.readCursors[viewerId];
  const cursorIndex = cursor?.lastReadMessageId
    ? thread.messages.findIndex((message) => message.id === cursor.lastReadMessageId)
    : -1;
  return thread.messages
    .slice(cursorIndex + 1)
    .filter((message) => message.senderId !== viewerId)
    .length;
}

export function listOrphanedThreads(state: CharacterDmState, groups: readonly ParentGroupRef[]): CharacterDmThread[] {
  return state.threads
    .filter((thread) => resolveParentGroupPresence(thread.parentGroupId, groups) !== 'active')
    .sort((a, b) => b.updatedAt - a.updatedAt);
}

export function findThread(state: CharacterDmState, threadId: string): CharacterDmThread | undefined {
  return state.threads.find((thread) => thread.id === threadId);
}

export function findThreadForPair(state: CharacterDmState, parentGroupId: string, a: string, b: string): CharacterDmThread | undefined {
  const key = pairKey(a, b);
  return state.threads.find((thread) => thread.parentGroupId === parentGroupId && pairKey(thread.participantIds[0], thread.participantIds[1]) === key);
}

export function openOrCreateThread(input: {
  parentGroupId: string;
  parentGroupTitle?: string;
  targetId: string;
  speakerId: string;
}): CharacterDmThread {
  if (!input.targetId || !input.speakerId || input.targetId === input.speakerId) {
    throw new Error('A character DM needs two different participants.');
  }
  const state = getCharacterDmSnapshot();
  const existing = findThreadForPair(state, input.parentGroupId, input.targetId, input.speakerId);
  const now = Date.now();
  if (existing) {
    const next: CharacterDmThread = {
      ...existing,
      currentSpeakerId: input.speakerId,
      parentGroupTitle: input.parentGroupTitle?.trim() || existing.parentGroupTitle,
      updatedAt: now,
    };
    commit({
      version: CHARACTER_DM_VERSION,
      threads: state.threads.map((thread) => thread.id === existing.id ? next : thread),
    });
    return next;
  }
  const participantIds = sortPair(input.targetId, input.speakerId);
  const created: CharacterDmThread = {
    id: threadIdFor(input.parentGroupId, input.targetId, input.speakerId),
    parentGroupId: input.parentGroupId,
    parentGroupTitle: input.parentGroupTitle?.trim() || '',
    participantIds,
    currentSpeakerId: input.speakerId,
    messages: [],
    readCursors: Object.fromEntries(participantIds.map((participantId) => [participantId, {
      lastReadMessageId: null,
      readAt: 0,
    }])),
    createdAt: now,
    updatedAt: now,
  };
  commit({ version: CHARACTER_DM_VERSION, threads: [created, ...state.threads] });
  return created;
}

export function markThreadRead(threadId: string, participantId: string, readAt = Date.now()): CharacterDmThread | undefined {
  const state = getCharacterDmSnapshot();
  const thread = findThread(state, threadId);
  if (!thread || !thread.participantIds.includes(participantId)) return undefined;
  const lastReadMessageId = thread.messages[thread.messages.length - 1]?.id ?? null;
  const current = thread.readCursors[participantId];
  if (current?.lastReadMessageId === lastReadMessageId && current.readAt > 0) return thread;
  const next: CharacterDmThread = {
    ...thread,
    readCursors: {
      ...thread.readCursors,
      [participantId]: { lastReadMessageId, readAt },
    },
  };
  commit({
    version: CHARACTER_DM_VERSION,
    threads: state.threads.map((item) => item.id === threadId ? next : item),
  });
  return next;
}

export function setThreadSpeaker(threadId: string, speakerId: string): CharacterDmThread | undefined {
  const state = getCharacterDmSnapshot();
  const thread = findThread(state, threadId);
  if (!thread || !thread.participantIds.includes(speakerId)) return undefined;
  const next = { ...thread, currentSpeakerId: speakerId, updatedAt: Date.now() };
  commit({
    version: CHARACTER_DM_VERSION,
    threads: state.threads.map((item) => item.id === threadId ? next : item),
  });
  return next;
}

export function appendThreadMessage(threadId: string, senderId: string, content: string): CharacterDmThread | undefined {
  const text = content.trim();
  if (!text) return findThread(getCharacterDmSnapshot(), threadId);
  const state = getCharacterDmSnapshot();
  const thread = findThread(state, threadId);
  if (!thread || !thread.participantIds.includes(senderId)) return undefined;
  const now = Date.now();
  const message: CharacterDmMessage = {
    id: `dmm-${now}-${Math.random().toString(36).slice(2, 8)}`,
    senderId,
    content: text,
    time: new Date(now).toISOString(),
  };
  const next: CharacterDmThread = {
    ...thread,
    currentSpeakerId: senderId,
    messages: [...thread.messages, message],
    updatedAt: now,
  };
  commit({
    version: CHARACTER_DM_VERSION,
    threads: [next, ...state.threads.filter((item) => item.id !== threadId)],
  });
  return next;
}

export function counterpartId(thread: CharacterDmThread, speakerId: string): string {
  return thread.participantIds[0] === speakerId ? thread.participantIds[1] : thread.participantIds[0];
}
