/** Selection policy for the daily recommendation. The shipped allocator remains the commit layer. */
import type { CatalogEntry, CatalogLanguage } from '@/features/moonlex/catalog';
import { vocabularyIdentity } from '@/features/moonlex/catalog';
import { assignDailyVocabulary, DAILY_NEW_WORD_LIMIT, studyDayKey, type AssignmentState } from '@/features/moonlex/dailyAssignment';
import { DAILY_CATALOG, DAILY_DIFFICULTY } from './dailyCatalog';
import { pruneDays, type DailyDay, type DailyRecord, type DailySupply } from './dailyRecord';

export interface DailyPreference {
  readonly languages: readonly CatalogLanguage[];
  readonly maxDifficulty: number;
}

export const DEFAULT_DAILY_PREFERENCE: DailyPreference = { languages: ['en', 'ja'], maxDifficulty: 5 };

export function preferenceFromStore(input: { languageFilter: 'all' | 'en' | 'ja'; practiceDifficulty: number }): DailyPreference {
  return {
    languages: input.languageFilter === 'all' ? ['en', 'ja'] : [input.languageFilter],
    maxDifficulty: Math.min(5, Math.max(1, input.practiceDifficulty) + 1),
  };
}

export interface PoolState {
  readonly available: number;
  readonly total: number;
}

/** Alternating language balance; default quota is 3 EN / 2 JA because EN is listed first. */
export function selectCandidates(input: {
  readonly catalog: readonly CatalogEntry[];
  readonly issued: ReadonlySet<string>;
  readonly preference: DailyPreference;
  readonly difficulty?: ReadonlyMap<string, number>;
}): { entries: CatalogEntry[]; supply: DailySupply; pools: Record<CatalogLanguage, PoolState> } {
  const difficulty = input.difficulty ?? DAILY_DIFFICULTY;
  const languages = input.preference.languages.length ? input.preference.languages : (['en', 'ja'] as const);
  const pools: Record<CatalogLanguage, CatalogEntry[]> = { en: [], ja: [] };
  for (const entry of input.catalog) {
    if (!pools[entry.language]) continue;
    if (!languages.includes(entry.language)) continue;
    if ((difficulty.get(vocabularyIdentity(entry)) ?? 3) > input.preference.maxDifficulty) continue;
    if (input.issued.has(vocabularyIdentity(entry))) continue;
    pools[entry.language].push(entry);
  }
  const total = { en: pools.en.length, ja: pools.ja.length };
  const picked: CatalogEntry[] = [];
  let slot = 0;
  while (picked.length < DAILY_NEW_WORD_LIMIT) {
    const preferred = languages[slot % languages.length];
    const take = pools[preferred].length ? preferred : (pools[preferred === 'en' ? 'ja' : 'en'].length ? (preferred === 'en' ? 'ja' : 'en') : null);
    if (!take) break;
    picked.push(pools[take].shift() as CatalogEntry);
    slot += 1;
  }
  const supply: DailySupply = picked.length === DAILY_NEW_WORD_LIMIT ? 'full' : picked.length ? 'partial' : 'exhausted';
  return { entries: picked, supply, pools: { en: { available: pools.en.length, total: total.en }, ja: { available: pools.ja.length, total: total.ja } } };
}

function toAssignmentState(record: DailyRecord, catalog: readonly CatalogEntry[]): AssignmentState {
  const byIdentity = new Map(catalog.map(entry => [vocabularyIdentity(entry), entry]));
  const assignments = record.days.map(day => ({
    dayKey: day.dayKey,
    studyTimeZone: record.studyTimeZone,
    assignedAtMs: day.assignedAtMs,
    supply: day.supply,
    entries: day.identityKeys.map(key => byIdentity.get(key)).filter((entry): entry is CatalogEntry => !!entry),
  }));
  return {
    modelVersion: record.modelVersion as AssignmentState['modelVersion'],
    studyTimeZone: record.studyTimeZone,
    issuedIdentities: [...record.issuedIdentities],
    assignments,
  };
}

export interface AllocationResult {
  readonly status: 'created' | 'existing' | 'clock-rollback';
  readonly record: DailyRecord;
  readonly day: DailyDay | null;
}

/** Pure: plans and commits one day in memory. The caller persists via `commitDailyRecord`. */
export function allocateDailyDay(input: {
  readonly record: DailyRecord;
  readonly nowMs: number;
  readonly preference: DailyPreference;
  readonly catalog?: readonly CatalogEntry[];
  readonly difficulty?: ReadonlyMap<string, number>;
}): AllocationResult {
  const catalog = input.catalog ?? DAILY_CATALOG;
  const dayKey = studyDayKey(input.nowMs, input.record.studyTimeZone);
  const stored = input.record.days.find(day => day.dayKey === dayKey);
  if (stored) return { status: 'existing', record: input.record, day: stored };
  const issued = new Set(input.record.issuedIdentities);
  for (const day of input.record.days) for (const key of day.identityKeys) issued.add(key);
  const selection = selectCandidates({ catalog, issued, preference: input.preference, difficulty: input.difficulty });
  const engine = assignDailyVocabulary({
    catalog: selection.entries,
    state: toAssignmentState(input.record, catalog),
    nowMs: input.nowMs,
  });
  if (engine.status !== 'created' || !engine.assignment) {
    return { status: engine.status === 'existing' ? 'existing' : 'clock-rollback', record: input.record, day: null };
  }
  const day: DailyDay = {
    dayKey: engine.assignment.dayKey,
    assignedAtMs: engine.assignment.assignedAtMs,
    supply: engine.assignment.supply,
    identityKeys: engine.assignment.entries.map(vocabularyIdentity),
    sourceVersions: engine.assignment.entries.map(entry => entry.sourceVersion),
  };
  return {
    status: 'created',
    day,
    record: {
      ...input.record,
      issuedIdentities: [...engine.state.issuedIdentities],
      days: pruneDays([...input.record.days, day]),
    },
  };
}