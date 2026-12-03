/**
 * S1C — Recovery Identity Foundation: Kit format, ownership verification, plan.
 *
 * The Recovery Kit is metadata-only by design: these tests pin that it never
 * carries credential material and that a mismatched Kit fails closed.
 */
import { describe, expect, it } from 'vitest';
import {
  RUNE_RECOVERY_KIT_FORMAT,
  RUNE_RECOVERY_KIT_LIMITATIONS,
  RUNE_RECOVERY_KIT_VERSION,
  computeRuneIdentityFingerprint,
  createRuneRecoveryKit,
  describeRuneRecoveryPlan,
  isRuneAccessKeyConfirmationMatch,
  maskRuneAccountId,
  normalizeRuneRecoveryKit,
  parseRuneRecoveryKit,
  runeRecoveryKitFilename,
  serializeRuneRecoveryKit,
  verifyRuneRecoveryOwnership,
} from './runeRecovery';
import type { RuneLocalIdentity } from '@/types';

const LEGACY_IDENTITY: RuneLocalIdentity = {
  version: 1,
  profileId: '11111111-1111-4111-8111-111111111111',
  accountId: '22222222-2222-4222-8222-222222222222',
  verifierScheme: 'sha256-legacy',
  credentialVerifier: 'a'.repeat(64),
  credentialSalt: '',
  createdAt: '2026-09-30T14:25:11.402Z',
};

const PBKDF2_IDENTITY: RuneLocalIdentity = {
  ...LEGACY_IDENTITY,
  verifierScheme: 'pbkdf2-sha256-v1',
  credentialVerifier: 'verifier-base64',
  credentialSalt: 'salt-base64',
};

describe('Recovery Kit format (S1C §6)', () => {
  it('carries exactly the required minimal fields and no credential material', () => {
    const kit = createRuneRecoveryKit(LEGACY_IDENTITY, { sequence: 1, issuedAt: '2026-10-01T00:00:00.000Z' });

    expect(kit.format).toBe(RUNE_RECOVERY_KIT_FORMAT);
    expect(kit.version).toBe(RUNE_RECOVERY_KIT_VERSION);
    expect(kit.accountId).toBe(LEGACY_IDENTITY.accountId);
    expect(kit.profileId).toBe(LEGACY_IDENTITY.profileId);
    expect(kit.verifierScheme).toBe('sha256-legacy');
    expect(kit.createdAt).toBe(LEGACY_IDENTITY.createdAt);
    expect(kit.recovery).toEqual({
      issuedAt: '2026-10-01T00:00:00.000Z',
      reason: 'access-key-recovery',
      sequence: 1,
      fingerprint: computeRuneIdentityFingerprint(LEGACY_IDENTITY),
      limitations: RUNE_RECOVERY_KIT_LIMITATIONS,
    });

    /* No credential material anywhere in the serialized Kit. */
    const serialized = serializeRuneRecoveryKit(kit);
    expect(serialized).not.toContain(LEGACY_IDENTITY.credentialVerifier);
    expect(serialized).not.toContain('credentialVerifier');
    expect(serialized).not.toContain('credentialSalt');
    expect(serialized).not.toContain('passwordHash');
  });

  it('states its own limits so no surface can over-claim', () => {
    const kit = createRuneRecoveryKit(LEGACY_IDENTITY, { sequence: 1 });
    expect(kit.recovery.limitations).toMatch(/cannot unlock Rune/i);
    expect(kit.recovery.limitations).toMatch(/already deleted/i);
  });

  it('fingerprints public metadata stably and detects a different identity', () => {
    const base = computeRuneIdentityFingerprint(LEGACY_IDENTITY);
    expect(computeRuneIdentityFingerprint({ ...LEGACY_IDENTITY })).toBe(base);
    expect(computeRuneIdentityFingerprint({ ...LEGACY_IDENTITY, accountId: 'other' })).not.toBe(base);
    expect(computeRuneIdentityFingerprint({ ...LEGACY_IDENTITY, profileId: 'other' })).not.toBe(base);
    expect(base).toMatch(/^rvk-[0-9a-f]{8}$/);
  });

  it('round-trips through serialize/parse and rejects malformed kits', () => {
    const kit = createRuneRecoveryKit(PBKDF2_IDENTITY, { sequence: 2 });
    expect(parseRuneRecoveryKit(serializeRuneRecoveryKit(kit))).toEqual(kit);

    expect(normalizeRuneRecoveryKit(null)).toBeUndefined();
    expect(normalizeRuneRecoveryKit({})).toBeUndefined();
    expect(normalizeRuneRecoveryKit({ ...kit, format: 'other' })).toBeUndefined();
    expect(normalizeRuneRecoveryKit({ ...kit, version: 2 })).toBeUndefined();
    expect(normalizeRuneRecoveryKit({ ...kit, accountId: '' })).toBeUndefined();
    expect(normalizeRuneRecoveryKit({ ...kit, verifierScheme: 'md5' })).toBeUndefined();
    expect(normalizeRuneRecoveryKit({ ...kit, recovery: { ...kit.recovery, sequence: 0 } })).toBeUndefined();
    expect(normalizeRuneRecoveryKit({ ...kit, recovery: { ...kit.recovery, fingerprint: '' } })).toBeUndefined();
    expect(normalizeRuneRecoveryKit({ ...kit, recovery: undefined })).toBeUndefined();
    expect(parseRuneRecoveryKit('not json')).toBeUndefined();
  });
});

describe('ownership verification (S1C §2)', () => {
  it('accepts device-only ownership when no Kit is supplied, and always demands confirmation', () => {
    const ownership = verifyRuneRecoveryOwnership({ localIdentity: LEGACY_IDENTITY });
    expect(ownership.identityIntact).toBe(true);
    expect(ownership.method).toBe('device-only');
    expect(ownership.kitMatches).toBeNull();
    expect(ownership.verified).toBe(true);
    expect(ownership.requiresExplicitConfirmation).toBe(true);
    expect(ownership.mismatches).toEqual([]);
  });

  it('accepts a Kit that matches the live identity', () => {
    const kit = createRuneRecoveryKit(LEGACY_IDENTITY, { sequence: 1 });
    const ownership = verifyRuneRecoveryOwnership({ localIdentity: LEGACY_IDENTITY }, kit);
    expect(ownership.method).toBe('recovery-kit');
    expect(ownership.kitMatches).toBe(true);
    expect(ownership.verified).toBe(true);
  });

  it('fails closed for a Kit that belongs to another identity', () => {
    const other = createRuneRecoveryKit({ ...LEGACY_IDENTITY, accountId: 'someone-else' }, { sequence: 1 });
    const ownership = verifyRuneRecoveryOwnership({ localIdentity: LEGACY_IDENTITY }, other);
    expect(ownership.verified).toBe(false);
    expect(ownership.kitMatches).toBe(false);
    expect(ownership.mismatches).toContain('accountId');
    expect(ownership.mismatches).toContain('fingerprint');
  });

  it('reports every disagreeing signal', () => {
    const kit = createRuneRecoveryKit(LEGACY_IDENTITY, { sequence: 1 });
    const drifted = {
      ...kit,
      profileId: 'other-profile',
      verifierScheme: 'pbkdf2-sha256-v1' as const,
      createdAt: '1999-01-01T00:00:00.000Z',
    };
    const ownership = verifyRuneRecoveryOwnership({ localIdentity: LEGACY_IDENTITY }, drifted);
    expect(ownership.verified).toBe(false);
    expect(ownership.mismatches).toEqual(
      expect.arrayContaining(['profileId', 'verifierScheme', 'createdAt']),
    );
  });

  it('rejects a missing or malformed local identity', () => {
    for (const auth of [null, undefined, {}, { localIdentity: undefined }]) {
      const ownership = verifyRuneRecoveryOwnership(auth as never);
      expect(ownership.identityIntact).toBe(false);
      expect(ownership.verified).toBe(false);
      expect(ownership.mismatches).toEqual(['local-identity-missing-or-malformed']);
    }
    const malformed = verifyRuneRecoveryOwnership({
      localIdentity: { ...LEGACY_IDENTITY, credentialVerifier: '' },
    });
    expect(malformed.verified).toBe(false);
  });
});

describe('recovery UI helpers', () => {
  const KEY = 'RUNE-01234-56789-ABCDE-FGHJK';

  it('masks the Account ID to the same short imprint as the login gate', () => {
    expect(maskRuneAccountId('22222222-2222-4222-8222-222222222222')).toBe('22222222');
    expect(maskRuneAccountId('')).toBe('');
  });

  it('accepts a re-typed key in any canonical spelling', () => {
    expect(isRuneAccessKeyConfirmationMatch(KEY, KEY)).toBe(true);
    expect(isRuneAccessKeyConfirmationMatch(KEY.toLowerCase(), KEY)).toBe(true);
    expect(isRuneAccessKeyConfirmationMatch(KEY.replace(/-/g, ''), KEY)).toBe(true);
    expect(isRuneAccessKeyConfirmationMatch(` ${KEY} `, KEY)).toBe(true);
  });

  it('builds a stable, date-stamped export filename', () => {
    const kit = createRuneRecoveryKit(LEGACY_IDENTITY, { sequence: 1 });
    expect(runeRecoveryKitFilename(kit, new Date(2026, 9, 1))).toBe('rune-recovery-kit-22222222-2026-10-01.json');
    expect(runeRecoveryKitFilename(kit, new Date(2026, 0, 9))).toBe('rune-recovery-kit-22222222-2026-01-09.json');
    expect(runeRecoveryKitFilename(kit)).toMatch(/^rune-recovery-kit-22222222-\d{4}-\d{2}-\d{2}\.json$/);
  });

  it('rejects a different, partial, empty or malformed key', () => {
    expect(isRuneAccessKeyConfirmationMatch('RUNE-01234-56789-ABCDE-FGHJZ', KEY)).toBe(false);
    expect(isRuneAccessKeyConfirmationMatch('RUNE-01234-56789-ABCDE', KEY)).toBe(false);
    expect(isRuneAccessKeyConfirmationMatch('', KEY)).toBe(false);
    expect(isRuneAccessKeyConfirmationMatch('!!!', KEY)).toBe(false);
  });
});

describe('recovery plan (S1C §1/§2/§3)', () => {
  it('declares what is preserved, rotated, retired and archived', () => {
    const plan = describeRuneRecoveryPlan('sha256-legacy');
    expect(plan.from).toBe('sha256-legacy');
    expect(plan.to).toBe('pbkdf2-sha256-v1');
    expect(plan.preserved).toEqual(expect.arrayContaining(['accountId', 'profileId', 'username']));
    expect(plan.preserved.join(' ')).toMatch(/conversations/);
    expect(plan.rotated).toEqual(expect.arrayContaining(['passwordHash', 'localIdentity.credentialVerifier']));
    expect(plan.retired).toEqual(['accessString (plaintext legacy credential)']);
    expect(plan.archived.join(' ')).toMatch(/hash only/);
  });

  it('defaults to the legacy scheme being recovered', () => {
    expect(describeRuneRecoveryPlan().from).toBe('sha256-legacy');
  });
});
