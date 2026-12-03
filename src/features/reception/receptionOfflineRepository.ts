import type {
  ReceptionLocalMessage,
  ReceptionLocalSession,
  ReceptionOfflineState,
  ReceptionPasscodeRecord,
} from './receptionTypes';

export const RECEPTION_STORAGE_KEY = 'rune-moon-gate-reception-v1';
export const RECEPTION_LOCAL_STATUS = '僅保存在此裝置 · 尚未送達';
const PASSCODE_ITERATIONS = 310_000;

const EMPTY_STATE: ReceptionOfflineState = {
  version: 1,
  passcode: null,
  activeSessionId: null,
  sessions: [],
};

function encode(bytes: Uint8Array): string {
  return btoa(String.fromCharCode(...bytes));
}

function decode(value: string): Uint8Array {
  return Uint8Array.from(atob(value), character => character.charCodeAt(0));
}

async function derive(passcode: string, salt: Uint8Array, iterations: number): Promise<Uint8Array> {
  const material = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(passcode),
    'PBKDF2',
    false,
    ['deriveBits'],
  );
  const bits = await crypto.subtle.deriveBits(
    { name: 'PBKDF2', hash: 'SHA-256', salt: salt as BufferSource, iterations },
    material,
    256,
  );
  return new Uint8Array(bits);
}

function isState(candidate: unknown): candidate is ReceptionOfflineState {
  if (!candidate || typeof candidate !== 'object') return false;
  const state = candidate as Partial<ReceptionOfflineState>;
  return state.version === 1
    && (state.passcode === null || typeof state.passcode === 'object')
    && (state.activeSessionId === null || typeof state.activeSessionId === 'string')
    && Array.isArray(state.sessions);
}

export function readReceptionState(): ReceptionOfflineState {
  try {
    const raw = localStorage.getItem(RECEPTION_STORAGE_KEY);
    if (!raw) return structuredClone(EMPTY_STATE);
    const parsed: unknown = JSON.parse(raw);
    return isState(parsed) ? parsed : structuredClone(EMPTY_STATE);
  } catch {
    return structuredClone(EMPTY_STATE);
  }
}

function writeReceptionState(state: ReceptionOfflineState): void {
  localStorage.setItem(RECEPTION_STORAGE_KEY, JSON.stringify(state));
}

export function isReceptionPasscodeInitialized(): boolean {
  return readReceptionState().passcode !== null;
}

export async function initializeReceptionPasscode(
  passcode: string,
  ownerAuthorized: boolean,
): Promise<void> {
  if (!ownerAuthorized) throw new Error('OWNER_AUTHORIZATION_REQUIRED');
  if (passcode.length < 8 || passcode.length > 128) throw new Error('INVALID_PASSCODE_LENGTH');
  const current = readReceptionState();
  if (current.passcode) throw new Error('PASSCODE_ALREADY_INITIALIZED');
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const verifier = await derive(passcode, salt, PASSCODE_ITERATIONS);
  const record: ReceptionPasscodeRecord = {
    algorithm: 'pbkdf2-sha256-v1',
    salt: encode(salt),
    verifier: encode(verifier),
    iterations: PASSCODE_ITERATIONS,
    createdAt: Date.now(),
  };
  writeReceptionState({ ...current, passcode: record });
}

export async function verifyReceptionPasscode(passcode: string): Promise<boolean> {
  const record = readReceptionState().passcode;
  if (!record || record.algorithm !== 'pbkdf2-sha256-v1') return false;
  const expected = decode(record.verifier);
  const actual = await derive(passcode, decode(record.salt), record.iterations);
  if (expected.length !== actual.length) return false;
  let difference = 0;
  for (let index = 0; index < expected.length; index += 1) difference |= expected[index] ^ actual[index];
  return difference === 0;
}

export function ensureReceptionSession(): ReceptionLocalSession {
  const state = readReceptionState();
  const existing = state.sessions.find(session => session.id === state.activeSessionId && !session.endedAt);
  if (existing) return existing;
  const session: ReceptionLocalSession = {
    id: crypto.randomUUID(),
    createdAt: Date.now(),
    messages: [],
  };
  writeReceptionState({
    ...state,
    activeSessionId: session.id,
    sessions: [...state.sessions, session],
  });
  return session;
}

export function appendReceptionMessage(content: string): ReceptionLocalSession {
  const state = readReceptionState();
  const session = state.sessions.find(item => item.id === state.activeSessionId && !item.endedAt);
  if (!session) throw new Error('NO_ACTIVE_RECEPTION_SESSION');
  const message: ReceptionLocalMessage = {
    id: crypto.randomUUID(),
    content,
    createdAt: Date.now(),
    status: 'local-unsent',
  };
  const nextSession = { ...session, messages: [...session.messages, message] };
  writeReceptionState({
    ...state,
    sessions: state.sessions.map(item => item.id === session.id ? nextSession : item),
  });
  return nextSession;
}

export function endReceptionSession(): void {
  const state = readReceptionState();
  if (!state.activeSessionId) return;
  const endedAt = Date.now();
  writeReceptionState({
    ...state,
    activeSessionId: null,
    sessions: state.sessions.map(session => (
      session.id === state.activeSessionId ? { ...session, endedAt } : session
    )),
  });
}

export function clearReceptionSession(sessionId: string): void {
  const state = readReceptionState();
  writeReceptionState({
    ...state,
    activeSessionId: state.activeSessionId === sessionId ? null : state.activeSessionId,
    sessions: state.sessions.filter(session => session.id !== sessionId),
  });
}

