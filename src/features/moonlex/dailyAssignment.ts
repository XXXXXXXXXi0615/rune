import { buildCatalog, copyCatalogEntry, vocabularyIdentity, type CatalogEntry, type CatalogLanguage } from './catalog';

export const ASSIGNMENT_MODEL_VERSION = 'moonlex-assignment-1' as const;
export const DAILY_NEW_WORD_LIMIT = 5;

export interface DailyAssignment {
  readonly dayKey: string;
  readonly studyTimeZone: string;
  readonly assignedAtMs: number;
  readonly entries: readonly CatalogEntry[];
  readonly supply: 'full' | 'partial' | 'exhausted';
}

/** Pure candidate state only; L1 does not persist this shape anywhere. */
export interface AssignmentState {
  readonly modelVersion: typeof ASSIGNMENT_MODEL_VERSION;
  readonly studyTimeZone: string;
  readonly issuedIdentities: readonly string[];
  readonly assignments: readonly DailyAssignment[];
}

export function assertClock(nowMs: number): void {
  if (!Number.isFinite(nowMs) || !Number.isFinite(new Date(nowMs).getTime())) throw new Error('Invalid clock');
}

/** Device timezone is deliberately never consulted. */
export function studyDayKey(nowMs: number, timeZone: string): string {
  assertClock(nowMs);
  if (!timeZone) throw new Error('Study timezone is required');
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone, calendar: 'iso8601', numberingSystem: 'latn', year: 'numeric', month: '2-digit', day: '2-digit',
  }).formatToParts(nowMs);
  const part = (name: string) => parts.find(item => item.type === name)?.value ?? '';
  const day = `${part('year')}-${part('month')}-${part('day')}`;
  validateDayKey(day);
  return day;
}

function validateDayKey(day: string): void {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) throw new Error('Invalid study day');
  const date = new Date(`${day}T00:00:00Z`);
  if (!Number.isFinite(date.getTime()) || date.toISOString().slice(0, 10) !== day) throw new Error('Invalid study day');
}

/** Civil-day arithmetic, not 24-hour timestamp arithmetic (DST-safe). */
export function addStudyDays(day: string, days: number): string {
  validateDayKey(day);
  if (!Number.isSafeInteger(days) || days < 0) throw new Error('Invalid day interval');
  const date = new Date(`${day}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + days);
  const result = date.toISOString().slice(0, 10);
  validateDayKey(result);
  return result;
}

export function createAssignmentState(studyTimeZone: string, previouslyIssued: readonly string[] = []): AssignmentState {
  studyDayKey(0, studyTimeZone);
  if (previouslyIssued.some(id => typeof id !== 'string' || !id)) throw new Error('Invalid issued identity');
  return { modelVersion: ASSIGNMENT_MODEL_VERSION, studyTimeZone, issuedIdentities: [...new Set(previouslyIssued)].sort(), assignments: [] };
}

function copyAssignment(value: DailyAssignment): DailyAssignment {
  return { ...value, entries: value.entries.map(copyCatalogEntry) };
}

function copyState(state: AssignmentState): AssignmentState {
  return { ...state, issuedIdentities: [...state.issuedIdentities], assignments: state.assignments.map(copyAssignment) };
}

function validateState(state: AssignmentState): void {
  if (state.modelVersion !== ASSIGNMENT_MODEL_VERSION) throw new Error('Unsupported assignment model version');
  studyDayKey(0, state.studyTimeZone);
  const days = new Set<string>();
  for (const assignment of state.assignments) {
    validateDayKey(assignment.dayKey);
    assertClock(assignment.assignedAtMs);
    if (days.has(assignment.dayKey) || assignment.studyTimeZone !== state.studyTimeZone
      || studyDayKey(assignment.assignedAtMs, state.studyTimeZone) !== assignment.dayKey
      || assignment.entries.length > DAILY_NEW_WORD_LIMIT) throw new Error('Invalid assignment snapshot');
    days.add(assignment.dayKey);
    const catalog = buildCatalog(assignment.entries);
    if (catalog.length !== assignment.entries.length) throw new Error('Duplicate assigned identity');
  }
}

export function assignDailyVocabulary(input: {
  readonly catalog: readonly CatalogEntry[];
  readonly state: AssignmentState;
  readonly nowMs: number;
}): { readonly status: 'created' | 'existing' | 'clock-rollback'; readonly state: AssignmentState; readonly assignment: DailyAssignment | null } {
  const { state, nowMs } = input;
  validateState(state);
  const dayKey = studyDayKey(nowMs, state.studyTimeZone);
  const existing = state.assignments.find(item => item.dayKey === dayKey);
  if (existing) return { status: 'existing', state: copyState(state), assignment: copyAssignment(existing) };
  const latestDay = state.assignments.reduce((latest, item) => item.dayKey > latest ? item.dayKey : latest, '');
  if (dayKey < latestDay) return { status: 'clock-rollback', state: copyState(state), assignment: null };
  const issued = new Set([
    ...state.issuedIdentities,
    ...state.assignments.flatMap(item => item.entries.map(vocabularyIdentity)),
  ]);
  const entries = buildCatalog(input.catalog).filter(entry => !issued.has(vocabularyIdentity(entry))).slice(0, DAILY_NEW_WORD_LIMIT);
  const assignment: DailyAssignment = {
    dayKey, studyTimeZone: state.studyTimeZone, assignedAtMs: nowMs, entries,
    supply: entries.length === DAILY_NEW_WORD_LIMIT ? 'full' : entries.length ? 'partial' : 'exhausted',
  };
  for (const entry of entries) issued.add(vocabularyIdentity(entry));
  return {
    status: 'created', assignment: copyAssignment(assignment),
    state: { ...copyState(state), issuedIdentities: [...issued].sort(), assignments: [...state.assignments.map(copyAssignment), copyAssignment(assignment)] },
  };
}

/** Filtering a fixed snapshot never allocates words or changes the shared quota. */
export function filterDailyAssignment(assignment: DailyAssignment, language: CatalogLanguage | 'all'): readonly CatalogEntry[] {
  if (!['all', 'en', 'ja'].includes(language)) throw new Error('Invalid language filter');
  return assignment.entries.filter(entry => language === 'all' || entry.language === language).map(copyCatalogEntry);
}
