/**
 * Rune Auth Simplification S1C — Recovery Identity Foundation.
 *
 * Headless foundation for credential recovery: it answers the S1C brief without
 * touching the login surface (Recovery UI is a later round).
 *
 *   1. upgrade a `sha256-legacy` identity to a new PBKDF2 Access Key,
 *   2. verify local identity ownership, mint a human-readable Access Key, commit
 *      a new verifier, preserve `accountId` / `profileId` / all user data,
 *   3. retire the old credential while archiving **metadata only**,
 *   4. require an explicit, user-confirmed action — never automatic,
 *   5. leave no plaintext Access Key in persistence,
 *   6. emit a minimal Recovery Kit.
 *
 * The Recovery Kit is deliberately **non-secret**: it carries identity metadata
 * only, so it can identify which identity is being recovered but can never
 * unlock Rune on its own, and it cannot restore data the browser has deleted.
 */
import type { AuthState, RuneLocalIdentity } from '@/types';
import { localDateKey } from '@/utils/date';
import { normalizeRuneAccessKey } from './runeIdentity';

export const RUNE_RECOVERY_KIT_FORMAT = 'rune-recovery-kit';
export const RUNE_RECOVERY_KIT_VERSION = 1;

/** How many superseded identities are kept in the archive (most recent last). */
export const RUNE_IDENTITY_HISTORY_LIMIT = 5;

/**
 * Scope statement shipped inside every Kit, so no surface can over-claim what a
 * Recovery Kit does.
 */
export const RUNE_RECOVERY_KIT_LIMITATIONS =
  'A Recovery Kit identifies a Rune identity. It is not a credential, it cannot unlock Rune, and it cannot restore conversations, Calendar, Stash or assets that the browser has already deleted.';

export type RuneRecoveryReason = 'access-key-recovery';

export interface RuneRecoveryKitRecovery {
  /** When this Kit was issued. */
  issuedAt: string;
  reason: RuneRecoveryReason;
  /** 1-based count of recoveries completed for this identity. */
  sequence: number;
  /** Correlation digest binding the Kit to the identity it describes. */
  fingerprint: string;
  /** Scope statement — the Kit is metadata, not a credential. */
  limitations: string;
}

/** Minimal Recovery Kit — identity metadata only, never credential material. */
export interface RuneRecoveryKit {
  format: typeof RUNE_RECOVERY_KIT_FORMAT;
  version: typeof RUNE_RECOVERY_KIT_VERSION;
  accountId: string;
  profileId: string;
  verifierScheme: RuneLocalIdentity['verifierScheme'];
  /**
   * The described identity's own creation time. For a post-recovery Kit this is
   * the recovery instant (the credential was minted then); the *superseded*
   * identity's creation time lives in `auth.identityHistory`.
   */
  createdAt: string;
  recovery: RuneRecoveryKitRecovery;
}

/**
 * Correlation digest over the identity's **public** metadata.
 *
 * FNV-1a, deliberately non-cryptographic: this is an identifier for matching a
 * Kit to the identity it describes, not a security control. It carries no
 * credential material and reveals nothing that `accountId` / `profileId` do not
 * already reveal.
 */
export function computeRuneIdentityFingerprint(
  identity: Pick<RuneLocalIdentity, 'accountId' | 'profileId' | 'version'>,
): string {
  const material = `${identity.accountId}|${identity.profileId}|v${identity.version}`;
  let hash = 0x811c9dc5;
  for (let index = 0; index < material.length; index += 1) {
    hash ^= material.charCodeAt(index);
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return `rvk-${hash.toString(16).padStart(8, '0')}`;
}

export function createRuneRecoveryKit(
  identity: RuneLocalIdentity,
  options: { sequence: number; issuedAt?: string; reason?: RuneRecoveryReason },
): RuneRecoveryKit {
  return {
    format: RUNE_RECOVERY_KIT_FORMAT,
    version: RUNE_RECOVERY_KIT_VERSION,
    accountId: identity.accountId,
    profileId: identity.profileId,
    verifierScheme: identity.verifierScheme,
    createdAt: identity.createdAt,
    recovery: {
      issuedAt: options.issuedAt ?? new Date().toISOString(),
      reason: options.reason ?? 'access-key-recovery',
      sequence: Math.max(1, Math.floor(options.sequence)),
      fingerprint: computeRuneIdentityFingerprint(identity),
      limitations: RUNE_RECOVERY_KIT_LIMITATIONS,
    },
  };
}

/** Tolerant validation for a Kit parsed from user input or storage. */
export function normalizeRuneRecoveryKit(value: unknown): RuneRecoveryKit | undefined {
  if (!value || typeof value !== 'object') return undefined;
  const candidate = value as Partial<RuneRecoveryKit>;
  if (candidate.format !== RUNE_RECOVERY_KIT_FORMAT) return undefined;
  if (candidate.version !== RUNE_RECOVERY_KIT_VERSION) return undefined;
  if (typeof candidate.accountId !== 'string' || !candidate.accountId) return undefined;
  if (typeof candidate.profileId !== 'string' || !candidate.profileId) return undefined;
  const scheme = candidate.verifierScheme;
  if (scheme !== 'sha256-legacy' && scheme !== 'pbkdf2-sha256-v1') return undefined;
  if (typeof candidate.createdAt !== 'string' || !candidate.createdAt) return undefined;

  const recovery = candidate.recovery as Partial<RuneRecoveryKitRecovery> | undefined;
  if (!recovery || typeof recovery !== 'object') return undefined;
  if (typeof recovery.issuedAt !== 'string' || !recovery.issuedAt) return undefined;
  if (recovery.reason !== 'access-key-recovery') return undefined;
  if (typeof recovery.sequence !== 'number' || !Number.isFinite(recovery.sequence) || recovery.sequence < 1) return undefined;
  if (typeof recovery.fingerprint !== 'string' || !recovery.fingerprint) return undefined;
  if (typeof recovery.limitations !== 'string') return undefined;

  return {
    format: RUNE_RECOVERY_KIT_FORMAT,
    version: RUNE_RECOVERY_KIT_VERSION,
    accountId: candidate.accountId,
    profileId: candidate.profileId,
    verifierScheme: scheme,
    createdAt: candidate.createdAt,
    recovery: {
      issuedAt: recovery.issuedAt,
      reason: 'access-key-recovery',
      sequence: Math.floor(recovery.sequence),
      fingerprint: recovery.fingerprint,
      limitations: recovery.limitations,
    },
  };
}

export function serializeRuneRecoveryKit(kit: RuneRecoveryKit): string {
  return JSON.stringify(kit, null, 2);
}

export function parseRuneRecoveryKit(serialized: string): RuneRecoveryKit | undefined {
  try {
    return normalizeRuneRecoveryKit(JSON.parse(serialized));
  } catch {
    return undefined;
  }
}

/* ── Ownership verification ── */

export type RuneRecoveryOwnershipMethod = 'recovery-kit' | 'device-only';

export interface RuneRecoveryOwnership {
  /** The local identity record is present and structurally complete. */
  identityIntact: boolean;
  /** Which signal established ownership. */
  method: RuneRecoveryOwnershipMethod;
  /** `true`/`false` when a Kit was supplied; `null` when none was. */
  kitMatches: boolean | null;
  /** Every supplied ownership signal agrees. */
  verified: boolean;
  /** Always `true` — recovery is never automatic (S1C §4). */
  requiresExplicitConfirmation: true;
  /** Which signals disagreed, for UI feedback. */
  mismatches: string[];
}

/**
 * Establish ownership of the local identity.
 *
 * Two signals exist, both local:
 *   - **device-only** — the identity record exists on this device. Rune is a
 *     local device unlock, explicitly not a server-authenticated account, so
 *     possession of the profile is the baseline signal. The caller must still
 *     obtain explicit user confirmation.
 *   - **recovery-kit** — a previously exported Kit must match the live identity
 *     metadata field-for-field. A mismatched Kit fails closed.
 *
 * A lost credential can never be re-proved cryptographically, so this function
 * never claims more than it verifies.
 */
export function verifyRuneRecoveryOwnership(
  auth: Pick<AuthState, 'localIdentity'> | null | undefined,
  kit?: RuneRecoveryKit | null,
): RuneRecoveryOwnership {
  const identity = auth?.localIdentity;
  const identityIntact = Boolean(
    identity
    && identity.version === 1
    && identity.profileId
    && identity.accountId
    && identity.credentialVerifier
    && identity.createdAt,
  );

  if (!identity || !identityIntact) {
    return {
      identityIntact: false,
      method: kit ? 'recovery-kit' : 'device-only',
      kitMatches: kit ? false : null,
      verified: false,
      requiresExplicitConfirmation: true,
      mismatches: ['local-identity-missing-or-malformed'],
    };
  }

  if (!kit) {
    return {
      identityIntact: true,
      method: 'device-only',
      kitMatches: null,
      verified: true,
      requiresExplicitConfirmation: true,
      mismatches: [],
    };
  }

  const mismatches: string[] = [];
  if (kit.accountId !== identity.accountId) mismatches.push('accountId');
  if (kit.profileId !== identity.profileId) mismatches.push('profileId');
  if (kit.verifierScheme !== identity.verifierScheme) mismatches.push('verifierScheme');
  if (kit.createdAt !== identity.createdAt) mismatches.push('createdAt');
  if (kit.recovery.fingerprint !== computeRuneIdentityFingerprint(identity)) mismatches.push('fingerprint');

  return {
    identityIntact: true,
    method: 'recovery-kit',
    kitMatches: mismatches.length === 0,
    verified: mismatches.length === 0,
    requiresExplicitConfirmation: true,
    mismatches,
  };
}

/* ── Recovery UI helpers ── */

/**
 * Short, non-secret Account ID imprint for the recovery surface. Mirrors the
 * first-run treatment on the login gate: the full UUID is never displayed.
 */
export function maskRuneAccountId(accountId: string): string {
  return accountId.replace(/-/g, '').slice(0, 8).toUpperCase();
}

/**
 * Stable export filename for a Recovery Kit:
 * `rune-recovery-kit-<account-short>-YYYY-MM-DD.json`.
 */
export function runeRecoveryKitFilename(kit: RuneRecoveryKit, date: Date = new Date()): string {
  return `rune-recovery-kit-${maskRuneAccountId(kit.accountId).toLowerCase()}-${localDateKey(date)}.json`;
}

/**
 * Whether the re-typed Access Key matches the generated one.
 *
 * Deliberately normalized (case/separator/prefix insensitive, same seam as
 * login) so a user who retypes their own key in another case still confirms it,
 * while a genuinely different key never matches.
 */
export function isRuneAccessKeyConfirmationMatch(input: string, expected: string): boolean {
  const normalizedInput = normalizeRuneAccessKey(input);
  const normalizedExpected = normalizeRuneAccessKey(expected);
  if (!normalizedInput || !normalizedExpected) return false;
  return normalizedInput === normalizedExpected;
}

/* ── Recovery outcome ── */

export type RuneRecoveryFailure =
  /** The caller did not pass explicit user confirmation (S1C §4). */
  | 'confirmation-required'
  /** No local identity record to recover. */
  | 'identity-missing'
  /** A supplied Recovery Kit did not match the live identity. */
  | 'ownership-mismatch'
  /** The proposed Access Key is not a canonical Rune Access Key. */
  | 'invalid-access-key'
  /** Minting the new verifier failed (e.g. no WebCrypto in this context). */
  | 'commit-failed';

/**
 * `unlocked` is pinned to `false`: a recovery commits a new credential but never
 * grants access by itself. The user must unlock with the new Access Key, which is
 * what proves the credential was actually captured.
 */
export type RuneRecoveryOutcome =
  | { ok: true; kit: RuneRecoveryKit; unlocked: false }
  | { ok: false; reason: RuneRecoveryFailure };

/* ── Recovery plan (what changes, what is kept) ── */

export interface RuneRecoveryPlan {
  from: RuneLocalIdentity['verifierScheme'];
  to: 'pbkdf2-sha256-v1';
  /** Carried over untouched. */
  preserved: string[];
  /** Replaced by the new PBKDF2 material. */
  rotated: string[];
  /** No longer accepted for verification. */
  retired: string[];
  /** Kept as metadata only (never consulted for verification). */
  archived: string[];
}

/**
 * Machine-readable statement of what a recovery does. Consumed by the Recovery UI
 * (later round) and pinned by tests, so the promise cannot drift from the code.
 */
export function describeRuneRecoveryPlan(
  from: RuneLocalIdentity['verifierScheme'] = 'sha256-legacy',
): RuneRecoveryPlan {
  return {
    from,
    to: 'pbkdf2-sha256-v1',
    preserved: [
      'accountId',
      'profileId',
      'username',
      'onboardingComplete',
      'all non-auth Rune data (conversations, calendar, stash, assets, IndexedDB)',
    ],
    rotated: [
      'passwordHash',
      'localIdentity.verifierScheme',
      'localIdentity.credentialVerifier',
      'localIdentity.credentialSalt',
    ],
    retired: ['accessString (plaintext legacy credential)'],
    archived: [
      'previous verifierScheme',
      'previous credentialVerifier (hash only)',
      'previous credentialSalt',
      'previous accountId / profileId / createdAt',
      'archivedAt',
      'reason',
    ],
  };
}
