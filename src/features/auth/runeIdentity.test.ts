/**
 * S1A — local identity primitives (generator / normalization / verifier seam).
 *
 * Covers: Access Key format + entropy source, normalized input, PBKDF2 verifier,
 * legacy SHA-256 compatibility and persisted-metadata validation.
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { webcrypto } from 'node:crypto';
import { hashPassword } from '@/utils/auth';
import {
  RUNE_ACCESS_KEY_ALPHABET,
  RUNE_ACCESS_KEY_BODY_LENGTH,
  createLegacyRuneLocalIdentity,
  createRuneLocalIdentity,
  generateRuneAccessKey,
  generateRuneAccountId,
  normalizeRuneAccessKey,
  normalizeRuneLocalIdentity,
  verifyRuneCredential,
} from './runeIdentity';
import type { AuthState } from '@/types';

/* jsdom does not implement SubtleCrypto; borrow Node's WebCrypto for PBKDF2. */
if (!globalThis.crypto?.subtle) {
  Object.defineProperty(globalThis, 'crypto', { value: webcrypto, configurable: true, writable: true });
}

afterEach(() => { vi.restoreAllMocks(); });

const KEY_PATTERN = /^RUNE-[0-9A-HJKMNP-TV-Z]{5}-[0-9A-HJKMNP-TV-Z]{5}-[0-9A-HJKMNP-TV-Z]{5}-[0-9A-HJKMNP-TV-Z]{5}$/;
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function authSlice(patch: Partial<AuthState> = {}): AuthState {
  return {
    authEnabled: true,
    username: 'QA',
    passwordHash: '',
    isUnlocked: false,
    accessString: '',
    onboardingComplete: true,
    legacyOnboarded: false,
    ...patch,
  };
}

describe('Access Key format (A)', () => {
  it('generates RUNE-XXXXX-XXXXX-XXXXX-XXXXX from the Crockford alphabet', () => {
    for (let index = 0; index < 25; index += 1) {
      const key = generateRuneAccessKey();
      expect(key).toMatch(KEY_PATTERN);
      const body = key.slice('RUNE-'.length).replace(/-/g, '');
      expect(body).toHaveLength(RUNE_ACCESS_KEY_BODY_LENGTH);
      for (const character of body) expect(RUNE_ACCESS_KEY_ALPHABET).toContain(character);
      expect(body).not.toMatch(/[ILOU]/);
    }
  });

  it('is canonical under its own normalization and distinct across a batch', () => {
    const keys = new Set(Array.from({ length: 32 }, () => generateRuneAccessKey()));
    expect(keys.size).toBe(32);
    for (const key of keys) expect(normalizeRuneAccessKey(key)).toBe(key);
  });
});

describe('entropy source (B)', () => {
  it('never calls Math.random', () => {
    const spy = vi.spyOn(Math, 'random');
    for (let index = 0; index < 50; index += 1) generateRuneAccessKey();
    expect(spy).not.toHaveBeenCalled();
  });

  it('source uses crypto.getRandomValues and never Math.random', () => {
    const source = readFileSync('src/features/auth/runeIdentity.ts', 'utf8');
    expect(source).toContain('crypto.getRandomValues');
    expect(source).not.toMatch(/Math\.random/);
  });
});

describe('normalized input (C)', () => {
  const canonical = 'RUNE-01234-56789-ABCDE-FGHJK';

  it('accepts lowercase, hyphens, spaces, optional prefix and aliases', () => {
    expect(normalizeRuneAccessKey(canonical.toLowerCase())).toBe(canonical);
    expect(normalizeRuneAccessKey('rune 01234 56789 abcde fghjk')).toBe(canonical);
    expect(normalizeRuneAccessKey('01234-56789-ABCDE-FGHJK')).toBe(canonical);
    expect(normalizeRuneAccessKey('RUNE-OI234-56789-ABCDE-FGHJK')).toBe(canonical);
    expect(normalizeRuneAccessKey('RUNEOI23456789ABCDEFGHJK')).toBe(canonical);
  });

  it('rejects wrong length, reserved symbols and non-strings', () => {
    expect(normalizeRuneAccessKey('RUNE-01234-56789-ABCDE')).toBeNull();
    expect(normalizeRuneAccessKey('RUNE-01234-56789-ABCDE-FGHJU')).toBeNull();
    expect(normalizeRuneAccessKey('')).toBeNull();
    expect(normalizeRuneAccessKey('!!!')).toBeNull();
    expect(normalizeRuneAccessKey(undefined)).toBeNull();
    expect(normalizeRuneAccessKey(42)).toBeNull();
  });
});

describe('PBKDF2 verifier (D)', () => {
  it('verifies the generated key and normalized variants, rejects others', async () => {
    const key = generateRuneAccessKey();
    const identity = await createRuneLocalIdentity(key);
    expect(identity.verifierScheme).toBe('pbkdf2-sha256-v1');
    expect(identity.version).toBe(1);
    expect(identity.credentialSalt.length).toBeGreaterThan(0);
    expect(identity.credentialVerifier.length).toBeGreaterThan(0);
    expect(identity.credentialVerifier).not.toBe(key);

    const auth = authSlice({ passwordHash: identity.credentialVerifier, localIdentity: identity });
    expect(await verifyRuneCredential(key, auth)).toBe(true);
    expect(await verifyRuneCredential(key.toLowerCase(), auth)).toBe(true);
    expect(await verifyRuneCredential(` ${key} `, auth)).toBe(true);
    expect(await verifyRuneCredential(generateRuneAccessKey(), auth)).toBe(false);
    expect(await verifyRuneCredential('not-a-key', auth)).toBe(false);
  }, 20000);

  it('throws for an invalid key instead of minting an unverifiable identity', async () => {
    await expect(createRuneLocalIdentity('not-a-key')).rejects.toThrow('Invalid Rune Access Key');
  });

  it('uses a caller-provided Account ID (S1B preview parity) and mints one when omitted', async () => {
    const key = generateRuneAccessKey();
    const accountId = generateRuneAccountId();
    const threaded = await createRuneLocalIdentity(key, accountId);
    expect(threaded.accountId).toBe(accountId);
    expect(threaded.profileId).toMatch(UUID_PATTERN);
    expect(await verifyRuneCredential(key, authSlice({ passwordHash: threaded.credentialVerifier, localIdentity: threaded }))).toBe(true);

    const minted = await createRuneLocalIdentity(key);
    expect(minted.accountId).toMatch(UUID_PATTERN);
    expect(minted.accountId).not.toBe(accountId);
  }, 20000);
});

describe('legacy SHA-256 compatibility (E)', () => {
  it('verifies the legacy passwordHash and rejects mismatches', async () => {
    const hash = await hashPassword('moon1234');
    const auth = authSlice({ passwordHash: hash });
    expect(await verifyRuneCredential('moon1234', auth)).toBe(true);
    expect(await verifyRuneCredential('wrong', auth)).toBe(false);
    expect(await verifyRuneCredential('', authSlice({ passwordHash: '' }))).toBe(false);
    expect(await verifyRuneCredential('moon1234', null)).toBe(false);
  });

  it('keeps legacy credentials working when identity metadata is attached', async () => {
    const hash = await hashPassword('moon1234');
    const identity = createLegacyRuneLocalIdentity(hash);
    expect(identity.verifierScheme).toBe('sha256-legacy');
    expect(identity.credentialVerifier).toBe(hash);
    expect(identity.credentialSalt).toBe('');
    const auth = authSlice({ passwordHash: hash, localIdentity: identity });
    expect(await verifyRuneCredential('moon1234', auth)).toBe(true);
    expect(await verifyRuneCredential('wrong', auth)).toBe(false);
  });
});

/**
 * S1B.2 — the pre-S1A Access String is a 20-symbol mixed-case secret, while the
 * S1B surface teaches a single normalized "Access Key" concept. The legacy branch
 * must keep the verbatim spelling working and additionally accept the benign
 * spellings a returning user can realistically produce.
 */
describe('legacy input normalization (S1B.2)', () => {
  /* Synthetic mixed-case 20-symbol legacy credential (never a real user's key). */
  const legacy = 'kQmtZvbWgnDcRjrKvHbT';
  const prefixed = `RUNE-${legacy.replace(/(.{5})(?=.)/g, '$1-')}`;

  async function legacyAuth() {
    const hash = await hashPassword(legacy);
    return authSlice({ passwordHash: hash, localIdentity: createLegacyRuneLocalIdentity(hash) });
  }

  it('accepts the verbatim legacy Access String (pre-S1B behaviour preserved)', async () => {
    const auth = await legacyAuth();
    expect(await verifyRuneCredential(legacy, auth)).toBe(true);
  });

  it('accepts canonical spellings of the same legacy secret', async () => {
    const auth = await legacyAuth();
    expect(await verifyRuneCredential(` ${legacy} `, auth)).toBe(true);
    expect(await verifyRuneCredential(`${legacy}\n`, auth)).toBe(true);
    expect(await verifyRuneCredential(prefixed, auth)).toBe(true);
    expect(await verifyRuneCredential(`rune-${prefixed.slice('RUNE-'.length)}`, auth)).toBe(true);
  });

  it('recovers uniform case drift when the stored legacy secret is single-case', async () => {
    const lower = 'kqmtzvbwgndcrjrkvhbt';
    const hash = await hashPassword(lower);
    const auth = authSlice({ passwordHash: hash, localIdentity: createLegacyRuneLocalIdentity(hash) });
    expect(await verifyRuneCredential(lower, auth)).toBe(true);
    expect(await verifyRuneCredential(lower.toUpperCase(), auth)).toBe(true);
    expect(await verifyRuneCredential(`RUNE-${lower.toUpperCase().replace(/(.{5})(?=.)/g, '$1-')}`, auth)).toBe(true);
  });

  it('still rejects wrong and malformed credentials', async () => {
    const auth = await legacyAuth();
    expect(await verifyRuneCredential('kQmtZvbWgnDcRjrKvHbX', auth)).toBe(false);
    expect(await verifyRuneCredential(legacy.slice(0, 15), auth)).toBe(false);
    expect(await verifyRuneCredential('', auth)).toBe(false);
    expect(await verifyRuneCredential('   ', auth)).toBe(false);
    expect(await verifyRuneCredential(undefined as unknown as string, auth)).toBe(false);
  });

  /**
   * Deliberate limitation: a bare SHA-256 hash cannot be matched case-insensitively
   * without either storing a case-folded hash (a schema migration) or comparing
   * against the persisted plaintext. Both are out of S1B.2 scope, so mixed-case
   * credentials only accept the exact-case spelling.
   */
  it('documents the deliberate limitation: case folding cannot recover a mixed-case secret', async () => {
    const auth = await legacyAuth();
    expect(await verifyRuneCredential(legacy.toUpperCase(), auth)).toBe(false);
    expect(await verifyRuneCredential(legacy.toLowerCase(), auth)).toBe(false);
    const drifted = legacy.charAt(0).toUpperCase() + legacy.slice(1);
    expect(await verifyRuneCredential(drifted, auth)).toBe(false);
    /* …while the exact-case spelling keeps working. */
    expect(await verifyRuneCredential(legacy, auth)).toBe(true);
  });

  it('never mutates the verifier scheme of a legacy account', async () => {
    const auth = await legacyAuth();
    await verifyRuneCredential(legacy, auth);
    expect(auth.localIdentity?.verifierScheme).toBe('sha256-legacy');
    expect(auth.passwordHash).toBe(auth.localIdentity?.credentialVerifier);
  });
});

describe('persisted metadata validation (K-input)', () => {
  it('passes valid metadata through and drops malformed values', async () => {
    const identity = await createRuneLocalIdentity(generateRuneAccessKey());
    expect(normalizeRuneLocalIdentity(identity)).toEqual(identity);
    expect(normalizeRuneLocalIdentity({ ...identity, verifierScheme: 'md5' })).toBeUndefined();
    expect(normalizeRuneLocalIdentity({ ...identity, version: 2 })).toBeUndefined();
    expect(normalizeRuneLocalIdentity({ ...identity, accountId: '' })).toBeUndefined();
    expect(normalizeRuneLocalIdentity({ ...identity, credentialVerifier: '' })).toBeUndefined();
    expect(normalizeRuneLocalIdentity({ ...identity, credentialSalt: '' })).toBeUndefined();
    expect(normalizeRuneLocalIdentity({ ...identity, createdAt: '' })).toBeUndefined();
    expect(normalizeRuneLocalIdentity(null)).toBeUndefined();
    expect(normalizeRuneLocalIdentity('nope')).toBeUndefined();
  }, 20000);
});
