/** Single owner of the daily-recommendation record. No Wordbook code is imported here. */
import { ASSIGNMENT_MODEL_VERSION, DAILY_NEW_WORD_LIMIT, studyDayKey } from '@/features/moonlex/dailyAssignment';

export const DAILY_STORAGE_KEY = 'lunartide-moonlex-daily-v1';
export const DAILY_RECORD_VERSION = 1;
export const DAILY_MODEL_VERSION = ASSIGNMENT_MODEL_VERSION;
export const DAILY_DAYS_CAP = 366;

export type DailySupply = 'full' | 'partial' | 'exhausted';

export interface DailyDay {
  readonly dayKey: string;
  readonly assignedAtMs: number;
  readonly supply: DailySupply;
  readonly identityKeys: readonly string[];
  readonly sourceVersions: readonly string[];
}

export interface DailyRecord {
  readonly modelVersion: string;
  readonly studyTimeZone: string;
  readonly revision: number;
  readonly cycle: number;
  readonly catalogSignature: string;
  readonly issuedIdentities: readonly string[];
  readonly days: readonly DailyDay[];
}

export type DailyRecordProblem =
  | 'corrupt-json' | 'unknown-field' | 'unsupported-version' | 'invalid-model' | 'invalid-zone'
  | 'invalid-revision' | 'invalid-signature' | 'invalid-day' | 'duplicate-day' | 'day-zone-mismatch'
  | 'duplicate-identity' | 'quota-exceeded';

const ENVELOPE_KEYS = ['version', 'state'] as const;
const STATE_KEYS = ['modelVersion', 'studyTimeZone', 'revision', 'cycle', 'catalogSignature', 'issuedIdentities', 'days'] as const;
const DAY_KEYS = ['dayKey', 'assignedAtMs', 'supply', 'identityKeys', 'sourceVersions'] as const;
const SUPPLIES: readonly DailySupply[] = ['full', 'partial', 'exhausted'];

function isObject(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === 'object' && !Array.isArray(value);
}
const onlyKeys = (value: Record<string, unknown>, keys: readonly string[]) => Object.keys(value).every(key => keys.includes(key));
const isDayKey = (value: unknown): value is string => typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value);

export function emptyDailyRecord(studyTimeZone: string, catalogSignature: string): DailyRecord {
  return { modelVersion: DAILY_MODEL_VERSION, studyTimeZone, revision: 0, cycle: 0, catalogSignature, issuedIdentities: [], days: [] };
}

export function serializeDailyRecord(record: DailyRecord): string {
  return JSON.stringify({ state: record, version: DAILY_RECORD_VERSION });
}

export function validateDailyRecord(bytes: string | null): { ok: true; record: DailyRecord } | { ok: false; problem: DailyRecordProblem } {
  if (bytes === null) return { ok: false, problem: 'corrupt-json' };
  let envelope: unknown;
  try { envelope = JSON.parse(bytes); } catch { return { ok: false, problem: 'corrupt-json' }; }
  if (!isObject(envelope) || !onlyKeys(envelope, ENVELOPE_KEYS)) return { ok: false, problem: 'unknown-field' };
  if (envelope.version !== DAILY_RECORD_VERSION) return { ok: false, problem: 'unsupported-version' };
  const state = envelope.state;
  if (!isObject(state) || !onlyKeys(state, STATE_KEYS)) return { ok: false, problem: 'unknown-field' };
  if (state.modelVersion !== DAILY_MODEL_VERSION) return { ok: false, problem: 'invalid-model' };
  if (typeof state.studyTimeZone !== 'string' || !state.studyTimeZone) return { ok: false, problem: 'invalid-zone' };
  if (typeof state.catalogSignature !== 'string' || !state.catalogSignature) return { ok: false, problem: 'invalid-signature' };
  if (!Number.isSafeInteger(state.revision) || (state.revision as number) < 0) return { ok: false, problem: 'invalid-revision' };
  if (!Number.isSafeInteger(state.cycle) || (state.cycle as number) < 0) return { ok: false, problem: 'invalid-revision' };
  if (!Array.isArray(state.issuedIdentities) || state.issuedIdentities.some(item => typeof item !== 'string' || !item)) {
    return { ok: false, problem: 'invalid-day' };
  }
  if (!Array.isArray(state.days) || state.days.length > DAILY_DAYS_CAP) return { ok: false, problem: 'invalid-day' };
  const seenDays = new Set<string>();
  const seenIdentities = new Set<string>();
  for (const day of state.days) {
    if (!isObject(day) || !onlyKeys(day, DAY_KEYS)) return { ok: false, problem: 'unknown-field' };
    if (!isDayKey(day.dayKey) || seenDays.has(day.dayKey)) return { ok: false, problem: 'duplicate-day' };
    if (typeof day.assignedAtMs !== 'number' || !Number.isFinite(day.assignedAtMs)) return { ok: false, problem: 'invalid-day' };
    try {
      if (studyDayKey(day.assignedAtMs, state.studyTimeZone as string) !== day.dayKey) return { ok: false, problem: 'day-zone-mismatch' };
    } catch { return { ok: false, problem: 'day-zone-mismatch' }; }
    if (!SUPPLIES.includes(day.supply as DailySupply)) return { ok: false, problem: 'invalid-day' };
    if (!Array.isArray(day.identityKeys) || day.identityKeys.length > DAILY_NEW_WORD_LIMIT) return { ok: false, problem: 'quota-exceeded' };
    if (!Array.isArray(day.sourceVersions) || day.sourceVersions.length !== day.identityKeys.length) return { ok: false, problem: 'invalid-day' };
    for (const identity of day.identityKeys) {
      if (typeof identity !== 'string' || !identity || seenIdentities.has(identity)) return { ok: false, problem: 'duplicate-identity' };
      seenIdentities.add(identity);
    }
    seenDays.add(day.dayKey);
  }
  return { ok: true, record: state as unknown as DailyRecord };
}

export function parseDailyRecord(bytes: string | null): DailyRecord | null {
  const result = validateDailyRecord(bytes);
  return result.ok ? result.record : null;
}

/** Oldest days drop first; `issuedIdentities` keeps the no-repeat guarantee. */
export function pruneDays(days: readonly DailyDay[]): readonly DailyDay[] {
  if (days.length <= DAILY_DAYS_CAP) return days;
  return [...days].sort((a, b) => (a.dayKey < b.dayKey ? -1 : a.dayKey > b.dayKey ? 1 : 0)).slice(-DAILY_DAYS_CAP);
}

export type DailyCommitOutcome = 'written' | 'unchanged' | 'adopted-other-tab' | 'external-change';

/** A missing key equals the fresh record; valid foreign bytes are adopted; invalid ones are refused.
 *  Equality is semantic: bytes that parse to the same record are the same record, whatever the
 *  formatting or key order (an imported export must still be able to allocate a new day). */
export function commitDailyRecord(input: {
  readonly store: { bytes: string | null };
  readonly base: DailyRecord;
  readonly next: DailyRecord;
}): { outcome: DailyCommitOutcome; record: DailyRecord } {
  const baseBytes = serializeDailyRecord(input.base);
  const freshBase = input.base.days.length === 0 && input.base.revision === 0;
  const stored = input.store.bytes === null ? null : parseDailyRecord(input.store.bytes);
  const matches = input.store.bytes === null
    ? freshBase
    : stored !== null && serializeDailyRecord(stored) === baseBytes;
  if (!matches) {
    return stored
      ? { outcome: 'adopted-other-tab', record: stored }
      : { outcome: 'external-change', record: input.base };
  }
  if (serializeDailyRecord(input.next) === baseBytes) return { outcome: 'unchanged', record: input.base };
  const candidate: DailyRecord = { ...input.next, revision: input.base.revision + 1 };
  input.store.bytes = serializeDailyRecord(candidate);
  return { outcome: 'written', record: candidate };
}