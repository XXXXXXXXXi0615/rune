/** L1-only catalog contract. No Store, storage, production vocabulary or I/O. */
export type CatalogLanguage = 'en' | 'ja';

interface CatalogBase {
  readonly sourceId: string;
  readonly sourceVersion: string;
  readonly lexemeId: string;
  readonly senseId: string;
  readonly term: string;
  readonly meanings: readonly string[];
}

export type CatalogEntry = CatalogBase & (
  | { readonly language: 'en' }
  | { readonly language: 'ja'; readonly readingId: string; readonly reading: string }
);

function requireId(value: string, label: string): void {
  if (typeof value !== 'string' || !value || value.trim() !== value) {
    throw new Error(`Invalid ${label}`);
  }
}

/** Source version and editable display text never form the scheduling identity.
 * IDs must be stable upstream; distinct senses/readings must have distinct IDs.
 * This does not infer equivalence across different dictionaries or manual words. */
export function vocabularyIdentity(entry: CatalogEntry): string {
  if (entry.language !== 'en' && entry.language !== 'ja') throw new Error('Invalid language');
  requireId(entry.sourceId, 'sourceId');
  requireId(entry.lexemeId, 'lexemeId');
  requireId(entry.senseId, 'senseId');
  if (entry.language === 'ja') requireId(entry.readingId, 'readingId');
  return JSON.stringify([
    entry.language, entry.sourceId, entry.lexemeId, entry.senseId,
    entry.language === 'ja' ? entry.readingId : null,
  ]);
}

export function copyCatalogEntry(entry: CatalogEntry): CatalogEntry {
  return { ...entry, meanings: [...entry.meanings] };
}

/** Deterministic source-ID order; duplicate conflicting identities fail closed. */
export function buildCatalog(input: readonly CatalogEntry[]): readonly CatalogEntry[] {
  const entries = new Map<string, CatalogEntry>();
  for (const entry of input) {
    const identity = vocabularyIdentity(entry);
    requireId(entry.sourceVersion, 'sourceVersion');
    if (!entry.term?.trim() || !Array.isArray(entry.meanings) || !entry.meanings.length
      || entry.meanings.some(meaning => typeof meaning !== 'string' || !meaning.trim())
      || (entry.language === 'ja' && !entry.reading?.trim())) throw new Error('Invalid vocabulary content');
    const previous = entries.get(identity);
    if (previous && (previous.sourceVersion !== entry.sourceVersion || previous.term !== entry.term
      || JSON.stringify(previous.meanings) !== JSON.stringify(entry.meanings)
      || (previous.language === 'ja' && entry.language === 'ja' && previous.reading !== entry.reading))) {
      throw new Error(`Conflicting catalog identity: ${identity}`);
    }
    if (!previous) entries.set(identity, copyCatalogEntry(entry));
  }
  return [...entries.entries()].sort(([a], [b]) => a < b ? -1 : a > b ? 1 : 0).map(([, entry]) => entry);
}
