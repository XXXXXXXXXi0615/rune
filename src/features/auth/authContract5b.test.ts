import { beforeEach, describe, expect, it } from 'vitest';
import { webcrypto } from 'node:crypto';
import { useAppStore } from '@/store/useAppStore';
import { useUsageStore } from '@/store/useUsageStore';
import { createDefaultStore, normalizeStore, STORAGE_KEY } from '@/store/storage';
import { generateRuneAccessKey, verifyRuneCredential } from './runeIdentity';
import { hashPassword } from '@/utils/auth';
import { requiresRuneAuthGate, runeAuthPhase } from './authContract';
import { runeAuthPreservingStorage } from './authStorage';
import { useActivityLedgerStore } from '@/features/tidewatch/activityLedgerStore';
import { initialBoundary } from '@/features/usage/usageBoundary';

if (!globalThis.crypto?.subtle) Object.defineProperty(globalThis, 'crypto', { value: webcrypto, configurable: true });
beforeEach(() => {
  localStorage.clear(); sessionStorage.clear();
  useAppStore.setState({ ...createDefaultStore(), aiTyping: false });
});
async function establish() {
  const key = generateRuneAccessKey();
  await useAppStore.getState().establishRuneLocalIdentity({ username: 'QA', accessKey: key });
  return key;
}

describe('5B canonical auth', () => {
  it('only verification unlocks; lock preserves all non-auth domains and clears reload session', async () => {
    const key = await establish();
    useAppStore.getState().lockAuth();
    const { auth: _auth, ...before } = useAppStore.getState();
    const usage = JSON.stringify(useUsageStore.getState());
    expect(runeAuthPhase(useAppStore.getState().auth)).toBe('locked');
    expect(await useAppStore.getState().unlockAuth(generateRuneAccessKey())).toBe(false);
    expect(await useAppStore.getState().unlockAuth(key)).toBe(true);
    await useAppStore.persist.rehydrate();
    expect(requiresRuneAuthGate(useAppStore.getState().auth)).toBe(false);
    useAppStore.getState().lockAuth();
    expect(sessionStorage.getItem('lunartide_session')).toBeNull();
    expect(sessionStorage.getItem('lunartide_auth_unlocked')).toBeNull();
    await useAppStore.persist.rehydrate();
    expect(requiresRuneAuthGate(useAppStore.getState().auth)).toBe(true);
    const { auth: _afterAuth, ...after } = useAppStore.getState();
    // Rehydration normalizes unrelated compatibility aliases; lock itself does not.
    useAppStore.setState(before);
    const snapshot = useAppStore.getState();
    useAppStore.getState().lockAuth();
    const { auth: _locked, ...locked } = useAppStore.getState();
    const { auth: _snapshot, ...data } = snapshot;
    expect(locked).toEqual(data);
    expect(after.userName).toBe(before.userName);
    expect(JSON.stringify(useUsageStore.getState())).toBe(usage);
  });

  it('legacy disabled auth is explicit compatibility, not a locked or verified identity', () => {
    const auth = { ...createDefaultStore().auth, authEnabled: false };
    expect(runeAuthPhase(auth)).toBe('legacy-disabled');
    expect(requiresRuneAuthGate(auth)).toBe(false);
    expect(requiresRuneAuthGate({ ...auth, quarantine: { reason: 'corrupt', payload: null } })).toBe(true);
  });

  it('preserves even short legacy plaintext bytes until explicit rotation', () => {
    const auth = { ...createDefaultStore().auth, accessString: crypto.randomUUID().slice(0, 8) };
    expect(normalizeStore({ auth }).auth.accessString === auth.accessString).toBe(true);
  });

  it('retired creation actions cannot create passwords or plaintext credentials', () => {
    const before = useAppStore.getState().auth;
    useAppStore.getState().setupAuth('QA', 'not-a-verifier');
    useAppStore.getState().establishRuneAccess({ username: 'QA', passwordHash: 'not-a-verifier', accessString: 'not-a-credential' });
    expect(useAppStore.getState().auth).toBe(before);
  });

  it('explicit legacy migration verifies first, rotates the single owner and invalidates legacy verification', async () => {
    const legacy = crypto.randomUUID();
    const hash = await hashPassword(legacy);
    useAppStore.setState({ auth: { ...useAppStore.getState().auth, username: 'QA', passwordHash: hash, onboardingComplete: true } });
    useAppStore.getState().ensureRuneLocalIdentity();
    const identity = useAppStore.getState().auth.localIdentity!;
    const key = generateRuneAccessKey();
    expect(await useAppStore.getState().migrateLegacyAuth({ legacyCredential: legacy, accessKey: key, userConfirmed: false })).toBe(false);
    expect(await useAppStore.getState().migrateLegacyAuth({ legacyCredential: crypto.randomUUID(), accessKey: key, userConfirmed: true })).toBe(false);
    expect(await useAppStore.getState().migrateLegacyAuth({ legacyCredential: legacy, accessKey: key, userConfirmed: true })).toBe(true);
    const auth = useAppStore.getState().auth;
    expect(auth.localIdentity?.accountId).toBe(identity.accountId);
    expect(auth.localIdentity?.verifierScheme).toBe('pbkdf2-sha256-v1');
    expect(auth.isUnlocked).toBe(false);
    expect(auth.recovering).toBe(false);
    expect(await verifyRuneCredential(legacy, auth)).toBe(false);
    expect(await useAppStore.getState().unlockAuth(key)).toBe(true);
    expect(localStorage.getItem(STORAGE_KEY)?.includes(key)).toBe(false);
    expect(localStorage.getItem(STORAGE_KEY)?.includes(legacy)).toBe(false);
  });

  it('local recovery clears transient state and previous session; does not touch Boundary', async () => {
    const old = await establish(); const key = generateRuneAccessKey();
    const { auth: _beforeAuth, ...contentBefore } = useAppStore.getState();
    const ledgerBefore = JSON.stringify(useActivityLedgerStore.getState());
    const usageBefore = JSON.stringify(useUsageStore.getState());
    const storageBefore = localStorage.getItem('lunartide-usage');
    const pending = useAppStore.getState().recoverRuneIdentity({ accessKey: key, userConfirmed: true });
    expect(runeAuthPhase(useAppStore.getState().auth)).toBe('recovering');
    expect(requiresRuneAuthGate(useAppStore.getState().auth)).toBe(true);
    expect((await pending).ok).toBe(true);
    expect(await verifyRuneCredential(old, useAppStore.getState().auth)).toBe(false);
    expect(await useAppStore.getState().unlockAuth(key)).toBe(true);
    useUsageStore.getState().grantPasswordBypass();
    expect(JSON.stringify(useUsageStore.getState())).toBe(usageBefore);
    expect(JSON.stringify(useActivityLedgerStore.getState())).toBe(ledgerBefore);
    expect(localStorage.getItem('lunartide-usage')).toBe(storageBefore);
    const { auth: _afterAuth, ...contentAfter } = useAppStore.getState();
    expect(contentAfter).toEqual(contentBefore);
  });

  it('login and recovery preserve restrictive rules, break, pending relaxation, quotas and history', async () => {
    const key = await establish();
    const now = Date.now();
    const boundary = initialBoundary(now);
    boundary.rules.dailyLimitMinutes = 1;
    boundary.rules.continuousLimitMinutes = 1;
    boundary.rules.lateNightBoundary = { startMinute: 0, endMinute: 1439 };
    boundary.breakState = { required: true, startedAt: now, until: now + 900000 };
    boundary.pendingRuleChange = { rules: { ...boundary.rules, dailyLimitMinutes: 120 }, requestedAt: now, effectiveLocalDate: '2099-01-01' };
    const dailyRecords = [{ dateKey: boundary.clock.localDate, totalDurationMs: 120000, moduleDurationsMs: { home: 120000 } }];
    useUsageStore.setState({ boundary, dailyRecords });
    const before = JSON.stringify(useUsageStore.getState());
    useAppStore.getState().lockAuth();
    expect(await useAppStore.getState().unlockAuth(key)).toBe(true);
    const newKey = generateRuneAccessKey();
    expect((await useAppStore.getState().recoverRuneIdentity({ accessKey: newKey, userConfirmed: true })).ok).toBe(true);
    expect(await useAppStore.getState().unlockAuth(newKey)).toBe(true);
    useUsageStore.getState().grantPasswordBypass();
    expect(JSON.stringify(useUsageStore.getState())).toBe(before);
    expect(useUsageStore.getState().passwordBypassExpiresAt).toBe(0);
  });

  it('stale recovery cannot overwrite a newer canonical identity snapshot', async () => {
    const oldKey = await establish();
    const pending = useAppStore.getState().recoverRuneIdentity({ accessKey: generateRuneAccessKey(), userConfirmed: true });
    const concurrent = await useAppStore.getState().recoverRuneIdentity({ accessKey: generateRuneAccessKey(), userConfirmed: true });
    expect(concurrent.ok).toBe(false);
    const newer = { ...useAppStore.getState().auth, recovering: false, isUnlocked: false,
      localIdentity: { ...useAppStore.getState().auth.localIdentity!, accountId: crypto.randomUUID() } };
    useAppStore.setState({ auth: newer });
    const result = await pending;
    expect(result.ok).toBe(false);
    expect(useAppStore.getState().auth).toBe(newer);
    expect(await verifyRuneCredential(oldKey, newer)).toBe(true);
  });

  it('lock cancels an in-flight verify without stale unlock', async () => {
    const key = await establish(); useAppStore.getState().lockAuth();
    const pending = useAppStore.getState().unlockAuth(key);
    useAppStore.getState().lockAuth();
    expect(await pending).toBe(false);
    expect(useAppStore.getState().auth.isUnlocked).toBe(false);
  });

  it.each([null, 9, 'unknown', [], { username: 42 }, { passwordHash: 'bad' }, {
    username: 'QA', passwordHash: 'a'.repeat(64), localIdentity: { version: 99, verifierScheme: 'future' },
  }])('preserves malformed/unsupported auth, fails closed, and never backfills over it', async (payload) => {
    if (payload === null) payload = 'malformed'; // null is the supported missing-auth fallback.
    const normalized = normalizeStore({ auth: payload as never }).auth;
    expect(normalized.quarantine).toBeTruthy();
    expect(requiresRuneAuthGate(normalized)).toBe(true);
    expect(normalizeStore({ auth: normalized }).auth).toEqual(normalized);
    useAppStore.setState({ auth: normalized });
    useAppStore.getState().ensureRuneLocalIdentity(); useAppStore.getState().resetAuth();
    expect(useAppStore.getState().auth).toBe(normalized);
    expect(await useAppStore.getState().unlockAuth(crypto.randomUUID())).toBe(false);
    expect((await useAppStore.getState().recoverRuneIdentity({ accessKey: generateRuneAccessKey(), userConfirmed: true })).ok).toBe(false);
  });

  it.each(['{broken', JSON.stringify({ version: 999, state: { auth: { future: true } } })])('unreadable/future persistence is not overwritten by hydration or background writes', async (raw) => {
    localStorage.setItem(STORAGE_KEY, raw);
    await useAppStore.persist.rehydrate();
    expect(requiresRuneAuthGate(useAppStore.getState().auth)).toBe(true);
    useAppStore.getState().setTheme('dark');
    runeAuthPreservingStorage.removeItem(STORAGE_KEY);
    expect(localStorage.getItem(STORAGE_KEY) === raw).toBe(true);
  });
});
