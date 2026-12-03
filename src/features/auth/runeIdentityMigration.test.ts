/**
 * S1A — legacy migration + persistence behaviour (AuthState / lunartide_data).
 *
 * Covers: additive backfill on hydration, no forced logout, credential stability
 * across rehydrates, no plaintext Access Key for new identities, preserved legacy
 * `accessString`, and hydrate compatibility for the persisted schema.
 */
import { beforeEach, describe, expect, it } from 'vitest';
import { webcrypto } from 'node:crypto';
import { useAppStore } from '@/store/useAppStore';
import { STORAGE_KEY, createDefaultStore, normalizeStore } from '@/store/storage';
import { hashPassword } from '@/utils/auth';
import { generateRuneAccessKey, generateRuneAccountId, verifyRuneCredential } from '@/features/auth/runeIdentity';
import { createRuneRecoveryKit, serializeRuneRecoveryKit } from '@/features/auth/runeRecovery';
import type { AuthState, RuneLocalIdentity } from '@/types';

/* jsdom does not implement SubtleCrypto; borrow Node's WebCrypto for PBKDF2. */
if (!globalThis.crypto?.subtle) {
  Object.defineProperty(globalThis, 'crypto', { value: webcrypto, configurable: true, writable: true });
}

const LEGACY_PASSWORD = 'moon1234';
const LEGACY_ACCESS_STRING = 'LegacyAccessString1234';
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function authSlice(patch: Partial<AuthState> = {}): AuthState {
  return {
    authEnabled: true,
    username: 'QA',
    passwordHash: '',
    isUnlocked: false,
    accessString: '',
    onboardingComplete: false,
    legacyOnboarded: false,
    ...patch,
  };
}

function seedStore(auth: AuthState) {
  localStorage.setItem(STORAGE_KEY, JSON.stringify({ state: { auth, userName: 'shuri' }, version: 3 }));
}

beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
  useAppStore.setState({ ...createDefaultStore(), aiTyping: false });
});

describe('legacy migration (F, G)', () => {
  it('backfills sha256-legacy metadata without forcing logout and keeps the credential verifiable', async () => {
    const hash = await hashPassword(LEGACY_PASSWORD);
    sessionStorage.setItem('lunartide_session', 'true');
    seedStore(authSlice({ passwordHash: hash, accessString: LEGACY_ACCESS_STRING, onboardingComplete: true }));

    await useAppStore.persist.rehydrate();
    const auth = useAppStore.getState().auth;

    expect(auth.isUnlocked).toBe(true);
    expect(sessionStorage.getItem('lunartide_session')).toBe('true');
    expect(auth.passwordHash).toBe(hash);
    expect(auth.onboardingComplete).toBe(true);
    expect(auth.localIdentity?.verifierScheme).toBe('sha256-legacy');
    expect(auth.localIdentity?.credentialVerifier).toBe(hash);
    expect(auth.localIdentity?.credentialSalt).toBe('');
    expect(auth.localIdentity?.accountId).toMatch(UUID_PATTERN);
    expect(auth.localIdentity?.profileId).toMatch(UUID_PATTERN);
    expect(await verifyRuneCredential(LEGACY_PASSWORD, auth)).toBe(true);
    expect(await verifyRuneCredential('wrong', auth)).toBe(false);
  });

  it('mints once: the accountId is stable and later rehydrates do not change auth', async () => {
    const hash = await hashPassword(LEGACY_PASSWORD);
    seedStore(authSlice({ passwordHash: hash, onboardingComplete: true }));

    await useAppStore.persist.rehydrate();
    const first = useAppStore.getState().auth.localIdentity;
    expect(first).toBeTruthy();
    const firstAuthJson = JSON.stringify(useAppStore.getState().auth);
    expect(localStorage.getItem(STORAGE_KEY) ?? '').toContain('"localIdentity"');

    await useAppStore.persist.rehydrate();
    const second = useAppStore.getState().auth.localIdentity;
    expect(second?.accountId).toBe(first?.accountId);
    expect(second?.profileId).toBe(first?.profileId);
    expect(JSON.stringify(useAppStore.getState().auth)).toBe(firstAuthJson);

    // explicit re-run of the backfill is a no-op too
    useAppStore.getState().ensureRuneLocalIdentity();
    expect(JSON.stringify(useAppStore.getState().auth)).toBe(firstAuthJson);
  });

  it('does not mint for stores without a credential', async () => {
    seedStore(authSlice({ username: '', passwordHash: '', onboardingComplete: false }));
    await useAppStore.persist.rehydrate();
    expect(useAppStore.getState().auth.localIdentity).toBeUndefined();
  });
});

describe('new identity (I)', () => {
  it('creates a pbkdf2 identity and persists no plaintext Access Key', async () => {
    const accessKey = generateRuneAccessKey();
    const accountId = generateRuneAccountId();
    await useAppStore.getState().establishRuneLocalIdentity({ username: 'shuri', accessKey, accountId });

    const auth = useAppStore.getState().auth;
    expect(auth.authEnabled).toBe(true);
    expect(auth.onboardingComplete).toBe(true);
    expect(auth.isUnlocked).toBe(true);
    expect(auth.accessString).toBe('');
    expect(auth.localIdentity?.verifierScheme).toBe('pbkdf2-sha256-v1');
    expect(auth.localIdentity?.accountId).toBe(accountId);
    expect(auth.localIdentity?.credentialSalt.length).toBeGreaterThan(0);
    expect(auth.passwordHash).toBe(auth.localIdentity?.credentialVerifier);
    expect(sessionStorage.getItem('lunartide_session')).toBe('true');

    const raw = localStorage.getItem(STORAGE_KEY) ?? '';
    expect(raw.length).toBeGreaterThan(0);
    expect(raw).not.toContain(accessKey);
    expect(raw).not.toContain(accessKey.replace(/-/g, ''));

    expect(await verifyRuneCredential(accessKey, auth)).toBe(true);
    expect(await verifyRuneCredential(generateRuneAccessKey(), auth)).toBe(false);

    await useAppStore.persist.rehydrate();
    const reloaded = useAppStore.getState().auth;
    expect(reloaded.accessString).toBe('');
    expect(reloaded.isUnlocked).toBe(true);
    expect(reloaded.localIdentity).toEqual(auth.localIdentity);
  }, 20000);

  it('mints an Account ID when the caller does not provide one (S1A path unchanged)', async () => {
    await useAppStore.getState().establishRuneLocalIdentity({ username: 'shuri', accessKey: generateRuneAccessKey() });
    expect(useAppStore.getState().auth.localIdentity?.accountId).toMatch(UUID_PATTERN);
  }, 20000);
});

describe('legacy plaintext preservation (J)', () => {
  it('keeps the legacy accessString byte-identical through hydrate and backfill', async () => {
    const hash = await hashPassword(LEGACY_PASSWORD);
    seedStore(authSlice({ passwordHash: hash, accessString: LEGACY_ACCESS_STRING, onboardingComplete: true }));

    await useAppStore.persist.rehydrate();
    const auth = useAppStore.getState().auth;
    expect(auth.accessString).toBe(LEGACY_ACCESS_STRING);
    expect(localStorage.getItem(STORAGE_KEY) ?? '').toContain(LEGACY_ACCESS_STRING);
  });
});

describe('hydrate compatibility (K)', () => {
  it('hydrates legacy auth and preserves valid identity metadata', () => {
    const legacy = normalizeStore({ auth: authSlice({ passwordHash: 'abc', accessString: LEGACY_ACCESS_STRING, onboardingComplete: true }) });
    expect(legacy.auth.passwordHash).toBe('abc');
    expect(legacy.auth.accessString).toBe(LEGACY_ACCESS_STRING);
    expect(legacy.auth.localIdentity).toBeUndefined();

    const identity: RuneLocalIdentity = {
      version: 1,
      profileId: 'p',
      accountId: 'a',
      verifierScheme: 'sha256-legacy',
      credentialVerifier: 'abc',
      credentialSalt: '',
      createdAt: '2026-09-30T00:00:00.000Z',
    };
    const withIdentity = normalizeStore({ auth: authSlice({ passwordHash: 'abc', localIdentity: identity }) });
    expect(withIdentity.auth.localIdentity).toEqual(identity);

    const malformed = normalizeStore({ auth: authSlice({ passwordHash: 'abc', localIdentity: { ...identity, version: 9 } as unknown as RuneLocalIdentity }) });
    expect(malformed.auth.localIdentity).toBeUndefined();
  });

  it('derives legacyOnboarded from the verifier scheme', () => {
    const legacy = normalizeStore({ auth: authSlice({ passwordHash: 'abc' }) });
    expect(legacy.auth.legacyOnboarded).toBe(true);

    const pbkdf2: RuneLocalIdentity = {
      version: 1,
      profileId: 'p',
      accountId: 'a',
      verifierScheme: 'pbkdf2-sha256-v1',
      credentialVerifier: btoa('v'.repeat(32)),
      credentialSalt: btoa('s'.repeat(16)),
      createdAt: '2026-09-30T00:00:00.000Z',
    };
    const modern = normalizeStore({ auth: authSlice({ passwordHash: 'verifier', localIdentity: pbkdf2 }) });
    expect(modern.auth.legacyOnboarded).toBe(false);
  });
});

/**
 * S1C — Recovery Identity Foundation.
 *
 * A legacy (`sha256-legacy`) user who no longer holds the exact Access String
 * must be able to rotate to a new PBKDF2 Access Key without losing the profile.
 */
describe('credential recovery (S1C)', () => {
  /* Synthetic legacy credential (20 symbols, legacy mixed-case alphabet). */
  const LEGACY_ACCESS = 'kQmtZvbWgnDcRjrKvHbT';
  const NEW_ACCESS = 'RUNE-01234-56789-ABCDE-FGHJK';

  function persistedState(): Record<string, unknown> {
    return JSON.parse(localStorage.getItem(STORAGE_KEY) ?? '{}').state ?? {};
  }

  function nonAuthState(): Record<string, unknown> {
    const { auth: _auth, ...rest } = persistedState();
    return rest;
  }

  async function seedLegacyProfile() {
    const hash = await hashPassword(LEGACY_ACCESS);
    sessionStorage.setItem('lunartide_session', 'true');
    /* Seed a realistic profile: legacy credential + unrelated Rune data. */
    localStorage.setItem(STORAGE_KEY, JSON.stringify({
      state: {
        auth: authSlice({ passwordHash: hash, accessString: LEGACY_ACCESS, onboardingComplete: true }),
        userName: 'shuri',
        conversations: [{ id: 'c1', title: 'keep me', messages: [] }],
        calendarEvents: [{ id: 'e1', title: 'keep me too' }],
        todoItems: [{ id: 't1', title: 'keep me three' }],
      },
      version: 3,
    }));
    await useAppStore.persist.rehydrate();
    return useAppStore.getState().auth.localIdentity!;
  }

  it('refuses to run without explicit user confirmation and mutates nothing', async () => {
    await seedLegacyProfile();
    const before = localStorage.getItem(STORAGE_KEY);

    const outcome = await useAppStore.getState().recoverRuneIdentity({
      accessKey: NEW_ACCESS,
      userConfirmed: false,
    });

    expect(outcome).toEqual({ ok: false, reason: 'confirmation-required' });
    expect(localStorage.getItem(STORAGE_KEY)).toBe(before);
  });

  it('refuses when there is no local identity to recover', async () => {
    seedStore(authSlice({ username: '', passwordHash: '', onboardingComplete: false }));
    await useAppStore.persist.rehydrate();

    const outcome = await useAppStore.getState().recoverRuneIdentity({ accessKey: NEW_ACCESS, userConfirmed: true });
    expect(outcome).toEqual({ ok: false, reason: 'identity-missing' });
  });

  it('fails closed when the supplied Recovery Kit belongs to another identity', async () => {
    await seedLegacyProfile();
    const before = localStorage.getItem(STORAGE_KEY);
    const foreignKit = createRuneRecoveryKit(
      { version: 1, profileId: 'p-other', accountId: 'a-other', verifierScheme: 'sha256-legacy', credentialVerifier: 'x', credentialSalt: '', createdAt: '2000-01-01T00:00:00.000Z' },
      { sequence: 1 },
    );

    const outcome = await useAppStore.getState().recoverRuneIdentity({
      accessKey: NEW_ACCESS,
      kit: foreignKit,
      userConfirmed: true,
    });

    expect(outcome).toEqual({ ok: false, reason: 'ownership-mismatch' });
    expect(localStorage.getItem(STORAGE_KEY)).toBe(before);
  });

  it('rejects a non-canonical Access Key without touching the profile', async () => {
    await seedLegacyProfile();
    const before = localStorage.getItem(STORAGE_KEY);

    const outcome = await useAppStore.getState().recoverRuneIdentity({ accessKey: 'not-a-key', userConfirmed: true });

    expect(outcome).toEqual({ ok: false, reason: 'invalid-access-key' });
    expect(localStorage.getItem(STORAGE_KEY)).toBe(before);
  }, 20000);

  it('rotates the credential to PBKDF2 while preserving accountId, profileId and all other data', async () => {
    const identity = await seedLegacyProfile();
    const nonAuthBefore = nonAuthState();

    const outcome = await useAppStore.getState().recoverRuneIdentity({ accessKey: NEW_ACCESS, userConfirmed: true });
    expect(outcome.ok).toBe(true);

    const auth = useAppStore.getState().auth;
    /* §2 — identity preserved, credential rotated. */
    expect(auth.localIdentity?.accountId).toBe(identity.accountId);
    expect(auth.localIdentity?.profileId).toBe(identity.profileId);
    expect(auth.localIdentity?.verifierScheme).toBe('pbkdf2-sha256-v1');
    expect(auth.localIdentity?.credentialSalt.length).toBeGreaterThan(0);
    expect(auth.passwordHash).toBe(auth.localIdentity?.credentialVerifier);
    expect(auth.onboardingComplete).toBe(true);
    expect(auth.legacyOnboarded).toBe(false);

    /* §5 — unrelated Rune data untouched. */
    expect(nonAuthState()).toEqual(nonAuthBefore);

    /* §3 — the plaintext legacy credential is retired. */
    expect(auth.accessString).toBe('');

    /* §4 — recovery commits a credential but does not grant access. */
    expect(auth.isUnlocked).toBe(false);
    expect(sessionStorage.getItem('lunartide_session')).toBeNull();
    expect(sessionStorage.getItem('lunartide_auth_unlocked')).toBeNull();

    /* §5 — no plaintext new Access Key anywhere in persistence. */
    const raw = localStorage.getItem(STORAGE_KEY) ?? '';
    expect(raw).not.toContain(NEW_ACCESS);
    expect(raw).not.toContain(NEW_ACCESS.replace(/-/g, '').replace(/^RUNE/, ''));
    expect(raw).not.toContain(LEGACY_ACCESS);

    /* new credential unlocks; the retired one does not. */
    expect(await verifyRuneCredential(NEW_ACCESS, auth)).toBe(true);
    expect(await verifyRuneCredential(NEW_ACCESS.toLowerCase(), auth)).toBe(true);
    expect(await verifyRuneCredential(LEGACY_ACCESS, auth)).toBe(false);
    expect(await verifyRuneCredential(generateRuneAccessKey(), auth)).toBe(false);
  }, 20000);

  it('archives the retired verifier as metadata only and survives reload', async () => {
    const identity = await seedLegacyProfile();
    const retiredHash = identity.credentialVerifier;

    const outcome = await useAppStore.getState().recoverRuneIdentity({ accessKey: NEW_ACCESS, userConfirmed: true });
    expect(outcome.ok).toBe(true);
    if (!outcome.ok) return;

    /* §6 — the Kit describes the recovered identity and stays non-secret. */
    expect(outcome.kit.accountId).toBe(identity.accountId);
    expect(outcome.kit.profileId).toBe(identity.profileId);
    expect(outcome.kit.verifierScheme).toBe('pbkdf2-sha256-v1');
    expect(outcome.kit.recovery.sequence).toBe(1);
    expect(outcome.unlocked).toBe(false);

    const newVerifier = useAppStore.getState().auth.localIdentity?.credentialVerifier ?? '';
    expect(newVerifier).not.toBe(retiredHash);
    const serializedKit = serializeRuneRecoveryKit(outcome.kit);
    expect(serializedKit).not.toContain(newVerifier);
    expect(serializedKit).not.toContain(retiredHash);
    expect(serializedKit).not.toContain(NEW_ACCESS);

    const history = useAppStore.getState().auth.identityHistory;
    expect(history).toHaveLength(1);
    expect(history?.[0]).toMatchObject({
      reason: 'access-key-recovery',
      verifierScheme: 'sha256-legacy',
      credentialVerifier: retiredHash,
      credentialSalt: '',
      accountId: identity.accountId,
      profileId: identity.profileId,
      createdAt: identity.createdAt,
    });
    expect(history?.[0].archivedAt).toBeTruthy();

    /* §5 — reload keeps the recovered identity and the archive. */
    const recovered = useAppStore.getState().auth.localIdentity;
    await useAppStore.persist.rehydrate();
    const reloaded = useAppStore.getState().auth;
    expect(reloaded.localIdentity).toEqual(recovered);
    expect(reloaded.identityHistory).toEqual(history);
    expect(reloaded.accessString).toBe('');
    expect(await verifyRuneCredential(NEW_ACCESS, reloaded)).toBe(true);
  }, 20000);

  it('is never invoked automatically (no recovery on hydration or backfill)', async () => {
    await seedLegacyProfile();
    const before = JSON.stringify(useAppStore.getState().auth);

    await useAppStore.persist.rehydrate();
    useAppStore.getState().ensureRuneLocalIdentity();
    useAppStore.getState().migrateLegacyWorldBook();

    expect(JSON.stringify(useAppStore.getState().auth)).toBe(before);
    expect(useAppStore.getState().auth.localIdentity?.verifierScheme).toBe('sha256-legacy');
    expect(useAppStore.getState().auth.identityHistory).toBeUndefined();
  });
});
