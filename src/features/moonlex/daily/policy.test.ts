import { describe, expect, test } from 'vitest';
import { buildCatalog, vocabularyIdentity, type CatalogEntry } from '@/features/moonlex/catalog';
import { emptyDailyRecord } from './dailyRecord';
import { allocateDailyDay, preferenceFromStore, selectCandidates } from './policy';

const ZONE = 'Asia/Taipei';
const DAY_MS = 86_400_000;
const base = Date.UTC(2026, 10, 23, 4);
const SIG = 'sig';

function catalogOf(en: number, ja: number): { entries: CatalogEntry[]; difficulty: Map<string, number> } {
  const entries: CatalogEntry[] = [];
  const difficulty = new Map<string, number>();
  for (let index = 0; index < en; index += 1) {
    const entry: CatalogEntry = { language: 'en', sourceId: 'test-en', sourceVersion: 'v1', lexemeId: `en-${index}`, senseId: 's1', term: `en${index}`, meanings: ['m'] };
    entries.push(entry); difficulty.set(vocabularyIdentity(entry), (index % 5) + 1);
  }
  for (let index = 0; index < ja; index += 1) {
    const entry: CatalogEntry = { language: 'ja', sourceId: 'test-ja', sourceVersion: 'v1', lexemeId: `ja-${index}`, senseId: 's1', readingId: 'r1', term: `語${index}`, reading: `ご${index}`, meanings: ['m'] };
    entries.push(entry); difficulty.set(vocabularyIdentity(entry), (index % 5) + 1);
  }
  return { entries: [...buildCatalog(entries)], difficulty };
}

const blank = () => emptyDailyRecord(ZONE, SIG);

describe('daily policy', () => {
  test('default quota is 3 EN / 2 JA and repeats nothing across days', () => {
    const { entries, difficulty } = catalogOf(12, 12);
    let record = blank();
    const seen: string[] = [];
    for (let index = 0; index < 4; index += 1) {
      const result = allocateDailyDay({ record, nowMs: base + index * DAY_MS, preference: { languages: ['en', 'ja'], maxDifficulty: 5 }, catalog: entries, difficulty });
      expect(result.status).toBe('created');
      expect(result.day?.identityKeys).toHaveLength(5);
      expect(result.day?.identityKeys.filter(key => JSON.parse(key)[0] === 'en')).toHaveLength(3);
      if (index > 0) expect(result.day?.identityKeys.some(key => seen.includes(key))).toBe(false);
      seen.push(...(result.day?.identityKeys ?? []));
      record = result.record;
    }
    expect(new Set(seen).size).toBe(20);
  });

  test('same day is stable and the second call is existing', () => {
    const { entries, difficulty } = catalogOf(10, 10);
    const first = allocateDailyDay({ record: blank(), nowMs: base, preference: { languages: ['en', 'ja'], maxDifficulty: 5 }, catalog: entries, difficulty });
    const second = allocateDailyDay({ record: first.record, nowMs: base + 3_600_000, preference: { languages: ['en', 'ja'], maxDifficulty: 5 }, catalog: entries, difficulty });
    expect(second.status).toBe('existing');
    expect(second.day?.identityKeys).toEqual(first.day?.identityKeys);
  });

  test('clock rollback allocates nothing', () => {
    const { entries, difficulty } = catalogOf(10, 10);
    const first = allocateDailyDay({ record: blank(), nowMs: base + DAY_MS, preference: { languages: ['en', 'ja'], maxDifficulty: 5 }, catalog: entries, difficulty });
    const rollback = allocateDailyDay({ record: first.record, nowMs: base, preference: { languages: ['en', 'ja'], maxDifficulty: 5 }, catalog: entries, difficulty });
    expect(rollback.status).toBe('clock-rollback');
    expect(rollback.day).toBeNull();
    expect(rollback.record).toBe(first.record);
  });

  test('difficulty band and language preference are respected', () => {
    const { entries, difficulty } = catalogOf(10, 10);
    const banded = allocateDailyDay({ record: blank(), nowMs: base, preference: { languages: ['en', 'ja'], maxDifficulty: 2 }, catalog: entries, difficulty });
    for (const key of banded.day?.identityKeys ?? []) expect(difficulty.get(key)).toBeLessThanOrEqual(2);
    const enOnly = allocateDailyDay({ record: blank(), nowMs: base, preference: { languages: ['en'], maxDifficulty: 5 }, catalog: entries, difficulty });
    expect(enOnly.day?.identityKeys.every(key => JSON.parse(key)[0] === 'en')).toBe(true);
  });

  test('short pools report partial then exhausted without repeating', () => {
    const { entries, difficulty } = catalogOf(4, 3);
    let record = blank();
    const supplies: string[] = [];
    for (let index = 0; index < 3; index += 1) {
      const result = allocateDailyDay({ record, nowMs: base + index * DAY_MS, preference: { languages: ['en', 'ja'], maxDifficulty: 5 }, catalog: entries, difficulty });
      supplies.push(result.day?.supply ?? 'none');
      record = result.record;
    }
    expect(supplies).toEqual(['full', 'partial', 'exhausted']);
    const all = record.days.flatMap(d => d.identityKeys);
    expect(new Set(all).size).toBe(all.length);
  });

  test('preferenceFromStore maps the Wordbook filters to a band', () => {
    expect(preferenceFromStore({ languageFilter: 'all', practiceDifficulty: 3 })).toEqual({ languages: ['en', 'ja'], maxDifficulty: 4 });
    expect(preferenceFromStore({ languageFilter: 'ja', practiceDifficulty: 5 })).toEqual({ languages: ['ja'], maxDifficulty: 5 });
    expect(preferenceFromStore({ languageFilter: 'en', practiceDifficulty: 1 })).toEqual({ languages: ['en'], maxDifficulty: 2 });
  });

  test('selection never exceeds five even with a huge pool', () => {
    const { entries, difficulty } = catalogOf(50, 50);
    const selection = selectCandidates({ catalog: entries, issued: new Set(), preference: { languages: ['en', 'ja'], maxDifficulty: 5 }, difficulty });
    expect(selection.entries).toHaveLength(5);
    expect(selection.supply).toBe('full');
    expect(selection.pools.en.total + selection.pools.ja.total).toBe(100);
  });
});
