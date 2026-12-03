import { DAILY_CANDIDATES, DAILY_CANDIDATES_SIGNATURE, DAILY_CANDIDATES_VERSION, type DailyCandidate } from '@/data/lexicon/daily-candidates-v1';
import { buildCatalog, vocabularyIdentity, type CatalogEntry } from '@/features/moonlex/catalog';

export { DAILY_CANDIDATES_SIGNATURE, DAILY_CANDIDATES_VERSION };
export type { DailyCandidate };

function toCatalogEntry(candidate: DailyCandidate): CatalogEntry {
  const base = {
    language: candidate.language, sourceId: candidate.sourceId, sourceVersion: candidate.sourceVersion,
    lexemeId: candidate.lexemeId, senseId: candidate.senseId, term: candidate.term,
    meanings: [...candidate.meanings],
  };
  if (candidate.language === 'ja') {
    return { ...base, language: 'ja', readingId: candidate.readingId ?? 'r1', reading: candidate.reading ?? '' };
  }
  return { ...base, language: 'en' };
}

export interface CandidateMeta {
  readonly difficulty: number;
  readonly level?: string;
  readonly sourceId: string;
  readonly reading?: string;
  readonly term: string;
  readonly meanings: readonly string[];
  readonly language: 'en' | 'ja';
  readonly sourceVersion: string;
}

/** Immutable, identity-sorted catalog built once at module load. */
export const DAILY_CATALOG: readonly CatalogEntry[] = buildCatalog(DAILY_CANDIDATES.map(toCatalogEntry));

const catalogueByIdentity = new Map<string, CandidateMeta>();
for (const candidate of DAILY_CANDIDATES) {
  const entry = toCatalogEntry(candidate);
  catalogueByIdentity.set(vocabularyIdentity(entry), {
    difficulty: candidate.difficulty, level: candidate.level, sourceId: candidate.sourceId,
    reading: candidate.reading, term: candidate.term, meanings: candidate.meanings,
    language: candidate.language, sourceVersion: candidate.sourceVersion,
  });
}

export const DAILY_DIFFICULTY: ReadonlyMap<string, number> = new Map(
  [...catalogueByIdentity.entries()].map(([identity, meta]) => [identity, meta.difficulty]),
);

export function candidateMeta(identity: string): CandidateMeta | undefined {
  return catalogueByIdentity.get(identity);
}