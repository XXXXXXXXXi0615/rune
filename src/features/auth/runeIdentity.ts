/**
 * Rune Auth Simplification S1A — single-user local identity foundation.
 *
 * Canonical owner: `AuthState` (`src/store/useAppStore.ts`, persisted as
 * `lunartide_data`). This module owns the identity primitives only:
 *
 *   - cryptographically secure Account ID minting (`crypto.randomUUID`),
 *   - the human-readable Access Key format (Crockford Base32, 100 bits),
 *   - the PBKDF2-SHA-256 credential verifier (parameters aligned with the
 *     existing repo WebCrypto pattern in `src/services/diaryCrypto.ts`),
 *   - `verifyRuneCredential` — the single credential verification seam used by
 *     the login gate. Boundary never consumes credentials.
 *
 * Compatibility: `verifierScheme: 'sha256-legacy'` keeps pre-S1A credentials
 * verifiable. Legacy verification always reads `auth.passwordHash` (the
 * canonical legacy field); `localIdentity.credentialVerifier` mirrors it.
 * No plaintext Access Key is persisted for `pbkdf2-sha256-v1` identities.
 *
 * S1B.2 — legacy input normalization: the legacy branch used to compare the
 * submitted value byte-exactly, so benign spellings of a *correct* pre-S1A
 * credential failed with the same feedback as a wrong one. See
 * `legacyCredentialCandidates` below.
 */
import type { AuthState, RuneIdentityArchiveEntry, RuneLocalIdentity } from '@/types';
import { verifyPassword } from '@/utils/auth';
import { ACCESS_STRING_LENGTH } from './runeLogin';

/** Human-readable key: `RUNE-XXXXX-XXXXX-XXXXX-XXXXX` (20 symbols = 100 bits). */
export const RUNE_ACCESS_KEY_PREFIX = 'RUNE';
export const RUNE_ACCESS_KEY_GROUP_SIZE = 5;
export const RUNE_ACCESS_KEY_GROUP_COUNT = 4;
export const RUNE_ACCESS_KEY_BODY_LENGTH = RUNE_ACCESS_KEY_GROUP_SIZE * RUNE_ACCESS_KEY_GROUP_COUNT;

/** Crockford Base32 — excludes I, L, O and U to avoid visual ambiguity. */
export const RUNE_ACCESS_KEY_ALPHABET = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';

/** PBKDF2 parameters are bound to `verifierScheme: 'pbkdf2-sha256-v1'`. */
export const RUNE_CREDENTIAL_ITERATIONS = 180_000;
export const RUNE_CREDENTIAL_SALT_BYTES = 16;

const ACCESS_KEY_ALIASES: Record<string, string> = { I: '1', L: '1', O: '0' };

function toBase64(bytes: Uint8Array): string {
  let value = '';
  bytes.forEach((byte) => { value += String.fromCharCode(byte); });
  return btoa(value);
}

function fromBase64(value: string): Uint8Array {
  return Uint8Array.from(atob(value), (character) => character.charCodeAt(0));
}

function formatAccessKeyBody(body: string): string {
  const groups: string[] = [];
  for (let index = 0; index < body.length; index += RUNE_ACCESS_KEY_GROUP_SIZE) {
    groups.push(body.slice(index, index + RUNE_ACCESS_KEY_GROUP_SIZE));
  }
  return `${RUNE_ACCESS_KEY_PREFIX}-${groups.join('-')}`;
}

/** Cryptographically secure local identity label. Minted once and persisted. */
export function generateRuneAccountId(): string {
  return crypto.randomUUID();
}

/**
 * Generate a canonical Access Key: 20 Crockford Base32 symbols (100 bits) drawn
 * from `crypto.getRandomValues`. The 32-symbol alphabet divides 256 evenly, so
 * the low 5 bits of each random byte are unbiased — no modulo-biased sampling.
 */
export function generateRuneAccessKey(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(RUNE_ACCESS_KEY_BODY_LENGTH));
  let body = '';
  for (const byte of bytes) body += RUNE_ACCESS_KEY_ALPHABET[byte & 0x1f];
  return formatAccessKeyBody(body);
}

/**
 * Normalize user input back to the canonical key, or `null` when it cannot be
 * a key: case-insensitive, hyphens/spaces ignored, optional `RUNE-` prefix,
 * Crockford aliases I/L→1 and O→0.
 */
export function normalizeRuneAccessKey(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  let body = raw.toUpperCase().replace(/[^0-9A-Z]/g, '');
  const prefixedLength = RUNE_ACCESS_KEY_BODY_LENGTH + RUNE_ACCESS_KEY_PREFIX.length;
  if (body.length === prefixedLength && body.startsWith(RUNE_ACCESS_KEY_PREFIX)) {
    body = body.slice(RUNE_ACCESS_KEY_PREFIX.length);
  }
  body = body.replace(/[ILO]/g, (character) => ACCESS_KEY_ALIASES[character] ?? character);
  if (body.length !== RUNE_ACCESS_KEY_BODY_LENGTH) return null;
  for (const character of body) {
    if (!RUNE_ACCESS_KEY_ALPHABET.includes(character)) return null;
  }
  return formatAccessKeyBody(body);
}

/** PBKDF2-SHA-256 verifier. Same WebCrypto parameters as `diaryCrypto.ts`. */
export async function deriveRuneCredentialVerifier(accessKey: string, saltBase64: string): Promise<string> {
  const material = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(accessKey),
    'PBKDF2',
    false,
    ['deriveBits'],
  );
  const bits = await crypto.subtle.deriveBits(
    {
      name: 'PBKDF2',
      hash: 'SHA-256',
      salt: fromBase64(saltBase64) as BufferSource,
      iterations: RUNE_CREDENTIAL_ITERATIONS,
    },
    material,
    256,
  );
  return toBase64(new Uint8Array(bits));
}

/** Legacy metadata for a pre-S1A credential (unsalted SHA-256 `passwordHash`). */
export function createLegacyRuneLocalIdentity(credentialVerifier: string): RuneLocalIdentity {
  return {
    version: 1,
    profileId: crypto.randomUUID(),
    accountId: generateRuneAccountId(),
    verifierScheme: 'sha256-legacy',
    credentialVerifier,
    credentialSalt: '',
    createdAt: new Date().toISOString(),
  };
}

/**
 * Mint a `pbkdf2-sha256-v1` identity from an Access Key. Only salt + verifier
 * are persisted — the plaintext key is never part of the metadata.
 *
 * `accountId` (S1B wiring): First Run mints the Account ID up front so the
 * previewed identity equals the committed one. When omitted the generator
 * mints one (unchanged S1A behaviour).
 *
 * `profileId` (S1C wiring): recovery rotates the credential of an *existing*
 * identity, so the caller passes the current `profileId` to preserve the local
 * profile binding. When omitted the generator mints one (unchanged behaviour).
 */
export async function createRuneLocalIdentity(
  accessKey: string,
  accountId?: string,
  profileId?: string,
): Promise<RuneLocalIdentity> {
  const normalized = normalizeRuneAccessKey(accessKey);
  if (!normalized) throw new Error('Invalid Rune Access Key');
  const salt = crypto.getRandomValues(new Uint8Array(RUNE_CREDENTIAL_SALT_BYTES));
  const credentialSalt = toBase64(salt);
  return {
    version: 1,
    profileId: typeof profileId === 'string' && profileId.length > 0 ? profileId : crypto.randomUUID(),
    accountId: typeof accountId === 'string' && accountId.length > 0 ? accountId : generateRuneAccountId(),
    verifierScheme: 'pbkdf2-sha256-v1',
    credentialVerifier: await deriveRuneCredentialVerifier(normalized, credentialSalt),
    credentialSalt,
    createdAt: new Date().toISOString(),
  };
}

/** Tolerant validation for persisted payloads (single storage boundary). */
export function normalizeRuneLocalIdentity(value: unknown): RuneLocalIdentity | undefined {
  if (!value || typeof value !== 'object') return undefined;
  const candidate = value as Partial<RuneLocalIdentity>;
  const scheme = candidate.verifierScheme;
  if (scheme !== 'sha256-legacy' && scheme !== 'pbkdf2-sha256-v1') return undefined;
  if (candidate.version !== 1) return undefined;
  if (typeof candidate.profileId !== 'string' || !candidate.profileId) return undefined;
  if (typeof candidate.accountId !== 'string' || !candidate.accountId) return undefined;
  if (typeof candidate.credentialVerifier !== 'string' || !candidate.credentialVerifier) return undefined;
  if (typeof candidate.credentialSalt !== 'string') return undefined;
  if (scheme === 'pbkdf2-sha256-v1') {
    try {
      if (fromBase64(candidate.credentialSalt).length !== RUNE_CREDENTIAL_SALT_BYTES
        || fromBase64(candidate.credentialVerifier).length !== 32) return undefined;
    } catch { return undefined; }
  }
  if (typeof candidate.createdAt !== 'string' || !candidate.createdAt) return undefined;
  return {
    version: 1,
    profileId: candidate.profileId,
    accountId: candidate.accountId,
    verifierScheme: scheme,
    credentialVerifier: candidate.credentialVerifier,
    credentialSalt: candidate.credentialSalt,
    createdAt: candidate.createdAt,
  };
}

/**
 * S1C — tolerant validation for the metadata-only identity archive.
 *
 * Returns `undefined` (rather than an empty array) when nothing valid is present,
 * so records that never recovered keep their persisted shape unchanged.
 */
export function normalizeRuneIdentityArchive(value: unknown): RuneIdentityArchiveEntry[] | undefined {
  if (!Array.isArray(value)) return undefined;
  const entries: RuneIdentityArchiveEntry[] = [];
  for (const candidate of value) {
    if (!candidate || typeof candidate !== 'object') continue;
    const entry = candidate as Partial<RuneIdentityArchiveEntry>;
    if (entry.reason !== 'access-key-recovery') continue;
    const scheme = entry.verifierScheme;
    if (scheme !== 'sha256-legacy' && scheme !== 'pbkdf2-sha256-v1') continue;
    if (typeof entry.credentialVerifier !== 'string' || !entry.credentialVerifier) continue;
    if (typeof entry.credentialSalt !== 'string') continue;
    if (typeof entry.accountId !== 'string' || !entry.accountId) continue;
    if (typeof entry.profileId !== 'string' || !entry.profileId) continue;
    if (typeof entry.createdAt !== 'string' || !entry.createdAt) continue;
    if (typeof entry.archivedAt !== 'string' || !entry.archivedAt) continue;
    entries.push({
      reason: 'access-key-recovery',
      verifierScheme: scheme,
      credentialVerifier: entry.credentialVerifier,
      credentialSalt: entry.credentialSalt,
      accountId: entry.accountId,
      profileId: entry.profileId,
      createdAt: entry.createdAt,
      archivedAt: entry.archivedAt,
    });
  }
  return entries.length > 0 ? entries : undefined;
}

/**
 * S1B.2 — legacy (`sha256-legacy`) input normalization.
 *
 * A pre-S1A Access String is `ACCESS_STRING_LENGTH` symbols drawn from a
 * 60-symbol mixed-case alphabet, and the legacy verifier compared the submitted
 * value byte-exactly. S1B exposes a single normalized "Access Key" concept to
 * returning users, so benign spellings of a *correct* legacy credential — the
 * canonical `RUNE-XXXXX-XXXXX-XXXXX-XXXXX` presentation, keyboard whitespace,
 * uniform case drift — all produced the same `Access Key 不正確` feedback as a
 * genuinely wrong credential, with no way for the user to tell the difference.
 *
 * The legacy branch therefore tries a small, bounded set of canonical spellings
 * of the submitted secret against the persisted `passwordHash`. The verbatim
 * spelling is tried first, so every credential that unlocked before still
 * unlocks. Only `auth.passwordHash` is read: nothing is written, no plaintext
 * Access Key is consulted, and the verifier scheme is never changed.
 *
 * Limitation (deliberate): arbitrary mid-string case drift cannot be recovered
 * from a salted-free hash without either storing a case-folded hash (a schema
 * migration) or comparing against the persisted plaintext. Both are out of scope
 * for S1B.2, so only uniform case folding is accepted.
 */
const LEGACY_ACCESS_STRING_PREFIX = 'RUNE';

function legacyCredentialCandidates(input: string): string[] {
  const candidates: string[] = [];
  const seen = new Set<string>();
  const push = (value: string) => {
    if (!value || seen.has(value)) return;
    seen.add(value);
    candidates.push(value);
  };

  const compact = input.replace(/[^0-9A-Za-z]/g, '');
  /* Spellings of the secret itself: the raw body, plus the same body with the
     canonical `RUNE` prefix removed when the user pasted the S1B presentation. */
  const bodies = [compact];
  if (
    compact.length === LEGACY_ACCESS_STRING_PREFIX.length + ACCESS_STRING_LENGTH
    && compact.slice(0, LEGACY_ACCESS_STRING_PREFIX.length).toUpperCase() === LEGACY_ACCESS_STRING_PREFIX
  ) {
    bodies.push(compact.slice(LEGACY_ACCESS_STRING_PREFIX.length));
  }

  push(input);                                   // verbatim — pre-S1B behaviour, always first
  push(input.trim());                            // stray keyboard whitespace
  for (const body of bodies) {
    push(body);                                  // separators/prefix dropped, case preserved
    push(body.toUpperCase());                    // uniform case drift
    push(body.toLowerCase());
  }
  return candidates;
}

async function verifyLegacyRuneCredential(input: string, passwordHash: string): Promise<boolean> {
  if (!passwordHash) return false;
  if (typeof input !== 'string' || !input) return false;
  for (const candidate of legacyCredentialCandidates(input)) {
    if (await verifyPassword(candidate, passwordHash)) return true;
  }
  return false;
}

/**
 * Single credential verification seam.
 * - `pbkdf2-sha256-v1` → normalized Access Key against the salted PBKDF2 verifier.
 * - `sha256-legacy` (or no identity metadata) → the pre-S1A NFKC SHA-256 `passwordHash`.
 */
export async function verifyRuneCredential(
  input: string,
  auth: Pick<AuthState, 'passwordHash' | 'localIdentity'> & Pick<Partial<AuthState>, 'quarantine' | 'recovering'> | null | undefined,
): Promise<boolean> {
  if (typeof input !== 'string' || !auth || auth.quarantine || auth.recovering) return false;
  const identity = auth.localIdentity;
  if (identity && !normalizeRuneLocalIdentity(identity)) return false;
  if (identity?.verifierScheme === 'pbkdf2-sha256-v1') {
    const normalized = normalizeRuneAccessKey(input);
    if (!normalized) return false;
    try {
      const verifier = await deriveRuneCredentialVerifier(normalized, identity.credentialSalt);
      return verifier === identity.credentialVerifier;
    } catch { return false; }
  }
  return verifyLegacyRuneCredential(input, auth.passwordHash);
}
