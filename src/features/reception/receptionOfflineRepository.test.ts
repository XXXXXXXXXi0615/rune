import { webcrypto } from 'node:crypto';
import { beforeEach, describe, expect, it } from 'vitest';
import {
  RECEPTION_LOCAL_STATUS,
  RECEPTION_STORAGE_KEY,
  appendReceptionMessage,
  clearReceptionSession,
  endReceptionSession,
  ensureReceptionSession,
  initializeReceptionPasscode,
  readReceptionState,
  verifyReceptionPasscode,
} from './receptionOfflineRepository';

if (!globalThis.crypto?.subtle) {
  Object.defineProperty(globalThis, 'crypto', { value: webcrypto, configurable: true, writable: true });
}

describe('Moon Gate offline reception repository', () => {
  beforeEach(() => localStorage.clear());

  it('rejects anonymous first-time passcode initialization', async () => {
    await expect(initializeReceptionPasscode('separate-passcode', false))
      .rejects.toThrow('OWNER_AUTHORIZATION_REQUIRED');
    expect(localStorage.getItem(RECEPTION_STORAGE_KEY)).toBeNull();
  });

  it('stores only a salted verifier and verifies the independent passcode', async () => {
    const privateData = '{"formal":"byte-for-byte"}';
    localStorage.setItem('lunartide_data', privateData);
    await initializeReceptionPasscode('separate-passcode', true);

    const raw = localStorage.getItem(RECEPTION_STORAGE_KEY) ?? '';
    expect(raw).not.toContain('separate-passcode');
    expect(readReceptionState().passcode).toMatchObject({ algorithm: 'pbkdf2-sha256-v1', iterations: 310_000 });
    await expect(verifyReceptionPasscode('separate-passcode')).resolves.toBe(true);
    await expect(verifyReceptionPasscode('wrong-passcode')).resolves.toBe(false);
    expect(localStorage.getItem('lunartide_data')).toBe(privateData);
  });

  it('persists local-unsent messages, ends sessions, and clears only the selected session', async () => {
    await initializeReceptionPasscode('separate-passcode', true);
    const first = ensureReceptionSession();
    const updated = appendReceptionMessage('<img src=x onerror=alert(1)>');
    expect(updated.messages).toHaveLength(1);
    expect(updated.messages[0]).toMatchObject({
      content: '<img src=x onerror=alert(1)>',
      status: 'local-unsent',
    });
    expect(RECEPTION_LOCAL_STATUS).toBe('僅保存在此裝置 · 尚未送達');

    endReceptionSession();
    expect(readReceptionState().activeSessionId).toBeNull();
    expect(readReceptionState().sessions.find(session => session.id === first.id)?.endedAt).toEqual(expect.any(Number));

    const second = ensureReceptionSession();
    expect(second.id).not.toBe(first.id);
    clearReceptionSession(second.id);
    expect(readReceptionState().sessions.map(session => session.id)).toEqual([first.id]);
    expect(readReceptionState().activeSessionId).toBeNull();
  });
});
