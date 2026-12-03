import { create } from 'zustand';
import { persist, type PersistStorage } from 'zustand/middleware';
import { MOONLEX_SEED_ENTRIES } from '@/features/moonlex/seedVocabulary';
import type {
  MoonLexLanguageFilter,
  VocabularyEntry,
  VocabularyLanguage,
  VocabularyMastery,
  VocabularyPracticeMode,
  VocabularyPracticeRecord,
  VocabularyPracticeResult,
} from '@/features/moonlex/types';

const STORAGE_KEY = 'lunartide-moonlex-v1';
const SCHEMA_VERSION = 2;
const MASTERIES: VocabularyMastery[] = ['new', 'learning', 'familiar', 'mastered'];
const PRACTICE_RESULTS: VocabularyPracticeResult[] = ['again', 'hard', 'good', 'easy'];
const PRACTICE_MODES: VocabularyPracticeMode[] = ['flip', 'choice'];

export interface MoonLexState {
  schemaVersion: number;
  entries: VocabularyEntry[];
  practiceRecords: VocabularyPracticeRecord[];
  selectedEntryId: string | null;
  languageFilter: MoonLexLanguageFilter;
  practiceDifficulty: 1 | 2 | 3 | 4 | 5;
  addEntry: (entry: Omit<VocabularyEntry, 'id' | 'createdAt' | 'updatedAt'> & Partial<Pick<VocabularyEntry, 'id' | 'createdAt' | 'updatedAt'>>) => string;
  updateEntry: (id: string, updates: Partial<Omit<VocabularyEntry, 'id' | 'createdAt'>>) => void;
  /** Phase 1A boundary: returns false until a shared generic Trash owner exists. */
  deleteEntry: (id: string) => false;
  toggleFavorite: (id: string) => void;
  setSelectedEntry: (id: string | null) => void;
  setLanguageFilter: (language: MoonLexLanguageFilter) => void;
  setPracticeDifficulty: (difficulty: 1 | 2 | 3 | 4 | 5) => void;
  recordPractice: (input: Omit<VocabularyPracticeRecord, 'id' | 'reviewedAt'> & Partial<Pick<VocabularyPracticeRecord, 'id' | 'reviewedAt'>>) => void;
}

type PersistedMoonLexState = Pick<MoonLexState, 'schemaVersion' | 'entries' | 'practiceRecords' | 'selectedEntryId' | 'languageFilter' | 'practiceDifficulty'>;
type PersistenceStatus = { mode: 'loading' | 'fresh' | 'compatible' | 'blocked'; reason?: string };
let persistenceStatus: PersistenceStatus = { mode: 'loading' };
let originalBytes: string | null | undefined;
let committed: PersistedMoonLexState | undefined;
let restoreMemory: ((state: PersistedMoonLexState) => void) | undefined;
let restoring = false;

/** Session-only diagnostics. Never persisted; blocked sessions require a reload. */
export const getMoonLexPersistenceStatus = (): Readonly<PersistenceStatus> => ({ ...persistenceStatus });
const blockPersistence = (reason: string) => { persistenceStatus = { mode: 'blocked', reason }; };
const isObject = (value: unknown): value is Record<string, unknown> => !!value && typeof value === 'object' && !Array.isArray(value);
const onlyKeys = (value: Record<string, unknown>, keys: string[]) => Object.keys(value).every((key) => keys.includes(key));
const nonempty = (value: unknown): value is string => typeof value === 'string' && value.trim().length > 0;
const finite = (value: unknown) => typeof value === 'number' && Number.isFinite(value);

// Validate without repairing, dropping, trimming, generating IDs or truncating history.
// Unknown fields fail closed rather than being silently lost by partialize.
function isCompatibleData(value: unknown): value is PersistedMoonLexState {
  if (!isObject(value) || !onlyKeys(value, ['schemaVersion', 'entries', 'practiceRecords', 'selectedEntryId', 'languageFilter', 'practiceDifficulty'])
    || value.schemaVersion !== SCHEMA_VERSION || !Array.isArray(value.entries) || !Array.isArray(value.practiceRecords)
    || !['all', 'en', 'ja'].includes(value.languageFilter as string) || ![1, 2, 3, 4, 5].includes(value.practiceDifficulty as number)) return false;
  const ids = new Set<string>();
  for (const entry of value.entries) {
    if (!isObject(entry) || !onlyKeys(entry, ['id', 'language', 'term', 'reading', 'phonetic', 'meanings', 'example', 'exampleTranslation', 'notes', 'tags', 'difficulty', 'mastery', 'favorite', 'createdAt', 'updatedAt', 'source'])
      || !nonempty(entry.id) || ids.has(entry.id) || !['en', 'ja'].includes(entry.language as string) || !nonempty(entry.term)
      || !Array.isArray(entry.meanings) || !entry.meanings.length || !entry.meanings.every(nonempty)
      || !Array.isArray(entry.tags) || !entry.tags.every((tag) => typeof tag === 'string')
      || ![1, 2, 3, 4, 5].includes(entry.difficulty as number) || !MASTERIES.includes(entry.mastery as VocabularyMastery)
      || typeof entry.favorite !== 'boolean' || !finite(entry.createdAt) || !finite(entry.updatedAt)) return false;
    if (['reading', 'phonetic', 'example', 'exampleTranslation', 'notes'].some((key) => entry[key] !== undefined && typeof entry[key] !== 'string')) return false;
    if (entry.source !== undefined && (!isObject(entry.source) || !onlyKeys(entry.source, ['type', 'sourceId'])
      || !['manual', 'moonread', 'chat', 'journal', 'import'].includes(entry.source.type as string)
      || (entry.source.sourceId !== undefined && typeof entry.source.sourceId !== 'string'))) return false;
    ids.add(entry.id);
  }
  if (value.selectedEntryId !== null && (typeof value.selectedEntryId !== 'string' || !ids.has(value.selectedEntryId))) return false;
  return value.practiceRecords.every((record) => isObject(record)
    && onlyKeys(record, ['id', 'vocabularyId', 'reviewedAt', 'result', 'mode', 'correct'])
    && nonempty(record.id) && nonempty(record.vocabularyId) && finite(record.reviewedAt)
    && PRACTICE_RESULTS.includes(record.result as VocabularyPracticeResult) && PRACTICE_MODES.includes(record.mode as VocabularyPracticeMode)
    && (record.correct === undefined || typeof record.correct === 'boolean'));
}

function persistedData(state: PersistedMoonLexState): PersistedMoonLexState {
  return { schemaVersion: state.schemaVersion, entries: state.entries, practiceRecords: state.practiceRecords,
    selectedEntryId: state.selectedEntryId, languageFilter: state.languageFilter, practiceDifficulty: state.practiceDifficulty };
}

/** Write before publishing normal actions. A failed write never becomes a UI success. */
function commitData(state: PersistedMoonLexState): boolean {
  if (persistenceStatus.mode === 'blocked' || persistenceStatus.mode === 'loading') return false;
  try {
    const disk = localStorage.getItem(STORAGE_KEY);
    // A removed key contains no bytes to overwrite; a changed non-null key must be re-read on reload.
    if (disk !== originalBytes && disk !== null) { blockPersistence('external-change'); return false; }
    if (!isCompatibleData(state)) { blockPersistence('invalid-write'); return false; }
    const data = persistedData(state);
    if (disk === originalBytes && committed && JSON.stringify(data) === JSON.stringify(persistedData(committed))) return true;
    const bytes = JSON.stringify({ state: data, version: SCHEMA_VERSION });
    localStorage.setItem(STORAGE_KEY, bytes);
    originalBytes = bytes;
    committed = JSON.parse(bytes).state as PersistedMoonLexState;
    persistenceStatus = { mode: 'compatible' };
    return true;
  } catch { blockPersistence('storage-write-failed'); return false; }
}

const protectedStorage: PersistStorage<PersistedMoonLexState> = {
  getItem: () => {
    if (persistenceStatus.mode === 'blocked') return null;
    try {
      originalBytes = localStorage.getItem(STORAGE_KEY);
      if (originalBytes === null) { persistenceStatus = { mode: 'fresh' }; return null; }
      let envelope: unknown;
      try { envelope = JSON.parse(originalBytes); } catch { blockPersistence('corrupt-json'); return null; }
      if (!isObject(envelope) || envelope.version !== SCHEMA_VERSION) { blockPersistence('unsupported-version'); return null; }
      if (!onlyKeys(envelope, ['state', 'version']) || !isCompatibleData(envelope.state)) { blockPersistence('incompatible-payload'); return null; }
      persistenceStatus = { mode: 'compatible' };
      committed = envelope.state;
      return { state: envelope.state, version: SCHEMA_VERSION };
    } catch { blockPersistence('storage-read-failed'); return null; }
  },
  setItem: (_name, envelope) => {
    if (restoring) return;
    if (!commitData(envelope.state) && committed) {
      restoring = true;
      try { restoreMemory?.(committed); } finally { restoring = false; }
    }
  },
  // No UI consumer may clear an incompatible payload through the persist API.
  removeItem: () => { blockPersistence('clear-denied'); },
};

function createId(prefix: string): string {
  if (typeof crypto !== 'undefined' && 'randomUUID' in crypto) return `${prefix}-${crypto.randomUUID()}`;
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;
}

function clampDifficulty(value: unknown): 1 | 2 | 3 | 4 | 5 {
  const numeric = Math.round(Number(value));
  return Math.min(5, Math.max(1, Number.isFinite(numeric) ? numeric : 1)) as 1 | 2 | 3 | 4 | 5;
}

export function normalizeVocabularyEntry(raw: unknown): VocabularyEntry | null {
  if (!raw || typeof raw !== 'object') return null;
  const value = raw as Partial<VocabularyEntry>;
  const term = typeof value.term === 'string' ? value.term.trim() : '';
  const meanings = Array.isArray(value.meanings)
    ? value.meanings.filter((item): item is string => typeof item === 'string' && item.trim().length > 0).map((item) => item.trim())
    : [];
  if (!term || meanings.length === 0 || (value.language !== 'en' && value.language !== 'ja')) return null;
  const now = Date.now();
  return {
    id: typeof value.id === 'string' && value.id ? value.id : createId('moonlex'),
    language: value.language,
    term,
    reading: typeof value.reading === 'string' && value.reading.trim() ? value.reading.trim() : undefined,
    phonetic: typeof value.phonetic === 'string' && value.phonetic.trim() ? value.phonetic.trim() : undefined,
    meanings,
    example: typeof value.example === 'string' && value.example.trim() ? value.example.trim() : undefined,
    exampleTranslation: typeof value.exampleTranslation === 'string' && value.exampleTranslation.trim() ? value.exampleTranslation.trim() : undefined,
    notes: typeof value.notes === 'string' && value.notes.trim() ? value.notes.trim() : undefined,
    tags: Array.isArray(value.tags) ? [...new Set(value.tags.filter((tag): tag is string => typeof tag === 'string' && tag.trim().length > 0).map((tag) => tag.trim()))] : [],
    difficulty: clampDifficulty(value.difficulty),
    mastery: MASTERIES.includes(value.mastery as VocabularyMastery) ? value.mastery as VocabularyMastery : 'new',
    favorite: value.favorite === true,
    createdAt: typeof value.createdAt === 'number' && Number.isFinite(value.createdAt) ? value.createdAt : now,
    updatedAt: typeof value.updatedAt === 'number' && Number.isFinite(value.updatedAt) ? value.updatedAt : now,
    source: value.source && ['manual', 'moonread', 'chat', 'journal', 'import'].includes(value.source.type)
      ? { type: value.source.type, sourceId: typeof value.source.sourceId === 'string' ? value.source.sourceId : undefined }
      : undefined,
  };
}

function normalizeEntries(raw: unknown): VocabularyEntry[] {
  if (!Array.isArray(raw)) return MOONLEX_SEED_ENTRIES.map((entry) => ({ ...entry, meanings: [...entry.meanings], tags: [...entry.tags] }));
  const seen = new Set<string>();
  return raw.flatMap((item) => {
    const entry = normalizeVocabularyEntry(item);
    if (!entry || seen.has(entry.id)) return [];
    seen.add(entry.id);
    return [entry];
  });
}

export function normalizePracticeRecords(raw: unknown, legacyReviewHistory?: unknown): VocabularyPracticeRecord[] {
  const source = Array.isArray(raw) ? raw : Array.isArray(legacyReviewHistory) ? legacyReviewHistory : [];
  return source.flatMap((item) => {
    if (!item || typeof item !== 'object') return [];
    const value = item as Record<string, unknown>;
    const vocabularyId = typeof value.vocabularyId === 'string' ? value.vocabularyId : typeof value.entryId === 'string' ? value.entryId : '';
    if (!vocabularyId) return [];
    const legacyRating = value.rating === 'remembered' ? 'good' : value.rating;
    const candidateResult = value.result ?? legacyRating;
    const result = PRACTICE_RESULTS.includes(candidateResult as VocabularyPracticeResult) ? candidateResult as VocabularyPracticeResult : 'again';
    const mode = PRACTICE_MODES.includes(value.mode as VocabularyPracticeMode) ? value.mode as VocabularyPracticeMode : 'flip';
    return [{
      id: typeof value.id === 'string' && value.id ? value.id : createId('moonlex-practice'),
      vocabularyId,
      reviewedAt: typeof value.reviewedAt === 'number' && Number.isFinite(value.reviewedAt) ? value.reviewedAt : Date.now(),
      result,
      mode,
      correct: typeof value.correct === 'boolean' ? value.correct : undefined,
    }];
  });
}

function nextMastery(current: VocabularyMastery, result: VocabularyPracticeResult): VocabularyMastery {
  if (result === 'again') return current === 'mastered' ? 'familiar' : current === 'familiar' ? 'learning' : current;
  if (result === 'hard') return current === 'new' ? 'learning' : current;
  if (result === 'good') return current === 'new' ? 'learning' : current === 'learning' ? 'familiar' : current;
  return current === 'new' || current === 'learning' ? 'familiar' : 'mastered';
}

export const useMoonLexStore = create<MoonLexState>()(
  persist<MoonLexState, [], [], PersistedMoonLexState>(
    (set, get) => {
      const safeSet = (update: Partial<MoonLexState> | ((state: MoonLexState) => Partial<MoonLexState>)) => {
        if (persistenceStatus.mode === 'blocked') return;
        const changes = typeof update === 'function' ? update(get()) : update;
        if (commitData(persistedData({ ...get(), ...changes }))) set(changes);
      };
      restoreMemory = (snapshot) => set(snapshot);
      return {
        schemaVersion: SCHEMA_VERSION,
        entries: normalizeEntries(undefined),
        practiceRecords: [],
        selectedEntryId: null,
        languageFilter: 'en',
        practiceDifficulty: 3,
        addEntry: (input) => {
          if (persistenceStatus.mode === 'blocked') return '';
          const now = Date.now();
          const entry = normalizeVocabularyEntry({ ...input, id: input.id ?? createId('moonlex'), createdAt: input.createdAt ?? now, updatedAt: input.updatedAt ?? now });
          if (!entry) throw new Error('MoonLex entry requires a language, term, and at least one meaning.');
          safeSet((state) => ({ entries: [entry, ...state.entries.filter((item) => item.id !== entry.id)] }));
          return getMoonLexPersistenceStatus().mode === 'blocked' ? '' : entry.id;
        },
        updateEntry: (id, updates) => safeSet((state) => ({
          entries: state.entries.map((entry) => entry.id === id
            ? normalizeVocabularyEntry({ ...entry, ...updates, id: entry.id, createdAt: entry.createdAt, updatedAt: Date.now() }) ?? entry
            : entry),
        })),
        deleteEntry: () => false,
        toggleFavorite: (id) => safeSet((state) => ({
          entries: state.entries.map((entry) => entry.id === id ? { ...entry, favorite: !entry.favorite, updatedAt: Date.now() } : entry),
        })),
        setSelectedEntry: (selectedEntryId) => safeSet({ selectedEntryId }),
        setLanguageFilter: (languageFilter) => safeSet({ languageFilter }),
        setPracticeDifficulty: (practiceDifficulty) => safeSet({ practiceDifficulty: clampDifficulty(practiceDifficulty) }),
        recordPractice: (input) => {
          if (!get().entries.some((entry) => entry.id === input.vocabularyId)) return;
          const reviewedAt = input.reviewedAt ?? Date.now();
          const record = normalizePracticeRecords([{ ...input, id: input.id ?? createId('moonlex-practice'), reviewedAt }])[0];
          if (!record) return;
          safeSet((state) => ({
            practiceRecords: [record, ...state.practiceRecords],
            entries: state.entries.map((entry) => entry.id === record.vocabularyId
              ? { ...entry, mastery: nextMastery(entry.mastery, record.result), updatedAt: reviewedAt }
              : entry),
          }));
        },
      };
    },
    {
      name: STORAGE_KEY,
      version: SCHEMA_VERSION,
      storage: protectedStorage,
      partialize: persistedData,
      merge: (persisted, current) => {
        if (persistenceStatus.mode === 'blocked') {
          return { ...current, ...(committed ?? { entries: [], practiceRecords: [], selectedEntryId: null }) };
        }
        // protectedStorage already validated this exact object. Never normalize on hydration.
        const data = persisted as PersistedMoonLexState | undefined;
        committed = data ?? persistedData(current);
        return { ...current, ...committed };
      },
    },
  ),
);

type MoonLexDataSlice = Pick<MoonLexState, 'entries' | 'practiceRecords' | 'languageFilter' | 'practiceDifficulty'>;

export function selectFilteredDeck(state: Pick<MoonLexState, 'entries' | 'languageFilter'>): VocabularyEntry[] {
  return state.entries.filter((entry) => state.languageFilter === 'all' || entry.language === state.languageFilter);
}

export function selectFavorites(state: Pick<MoonLexState, 'entries'>): VocabularyEntry[] {
  return state.entries.filter((entry) => entry.favorite);
}

export function selectMasteryCounts(state: Pick<MoonLexState, 'entries'>): Record<VocabularyMastery, number> {
  return state.entries.reduce<Record<VocabularyMastery, number>>((counts, entry) => {
    counts[entry.mastery] += 1;
    return counts;
  }, { new: 0, learning: 0, familiar: 0, mastered: 0 });
}

export function selectTodayVocabulary(state: Pick<MoonLexState, 'entries' | 'practiceRecords'>, now = Date.now()): VocabularyEntry[] {
  const start = new Date(now).setHours(0, 0, 0, 0);
  const practiced = new Set(state.practiceRecords.filter((record) => record.reviewedAt >= start && record.reviewedAt <= now).map((record) => record.vocabularyId));
  const prioritized = [...state.entries].sort((a, b) => Number(practiced.has(a.id)) - Number(practiced.has(b.id)) || a.updatedAt - b.updatedAt);
  return prioritized.slice(0, 5);
}

/** Phase 1A due semantics: active-learning entries not yet reviewed today. No SRS interval is implied. */
export function selectDueCount(state: Pick<MoonLexState, 'entries' | 'practiceRecords'>, now = Date.now()): number {
  const start = new Date(now).setHours(0, 0, 0, 0);
  const practiced = new Set(state.practiceRecords.filter((record) => record.reviewedAt >= start && record.reviewedAt <= now).map((record) => record.vocabularyId));
  return state.entries.filter((entry) => (entry.mastery === 'new' || entry.mastery === 'learning') && !practiced.has(entry.id)).length;
}

export function selectMoonLexPracticePool(state: MoonLexDataSlice): VocabularyEntry[] {
  const filtered = selectFilteredDeck(state);
  const exact = filtered.filter((entry) => entry.difficulty === state.practiceDifficulty);
  return exact.length > 0 ? exact : filtered;
}
