import { isLocalDateKey, localDateKey } from '@/utils/date';
const STORAGE_KEY = 'lunartide_period_records_v1';
/** Schema version for symptom tags migration (Phase 3.2) */
const CURRENT_SCHEMA_VERSION = 1;

export type PeriodMood = 'calm' | 'gentle' | 'radiant' | 'turbulent' | 'stormy';

export interface PeriodRecord {
  id: string;
  startDate: string; // YYYY-MM-DD
  /** Inclusive last bleeding day when completed. `null` / omitted means ongoing. */
  endDate?: string | null;
  symptoms: string[];
  notes: string;
  createdAt: number;
  /** Tide diary mood — added in v2 migration */
  mood?: PeriodMood;
  /** Tide level label — added in v2 migration */
  tideLevel?: string;
  /** Flow level — added in Phase 1 */
  flowLevel?: string;
  /** Phase 3.2: raw free-text symptom input */
  symptomRawText?: string;
  /** Phase 3.2: parsed symptom tags from raw text */
  symptomTags?: string[];
  /** Phase 3.2: schema version tracking */
  _schemaVersion?: number;
}

export const PERIOD_MOODS: { key: PeriodMood; label: string; subtitle: string; color: string; bg: string }[] = [
  { key: 'calm',       label: '平穩', subtitle: '如靜海', color: '#5db8a6', bg: '#e8f5f1' },
  { key: 'gentle',     label: '輕柔', subtitle: '如花開', color: '#e8a5a0', bg: '#fdf0ee' },
  { key: 'radiant',    label: '明亮', subtitle: '如日照', color: '#e8c55a', bg: '#fdf8e8' },
  { key: 'turbulent',  label: '暗湧', subtitle: '如暗流', color: '#a28fb8', bg: '#f3eff7' },
  { key: 'stormy',     label: '風暴', subtitle: '如暴風', color: '#c64545', bg: '#fdf0f0' },
];

export const TIDE_LEVELS = ['漲潮', '滿潮', '平潮', '退潮', '低潮'];

export const FLOW_LEVELS = ['無', '點滴', '輕', '中', '重'];

export const SYMPTOM_OPTIONS = [
  '腹痛', '頭痛', '疲勞', '情緒低落',
  '腰痛', '胸悶', '噁心', '食慾改變',
  '失眠', '水腫', '皮膚問題', '其他',
];

function generateId(): string {
  return `period_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
}

export function loadPeriodRecords(): PeriodRecord[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const records = JSON.parse(raw) as PeriodRecord[];
      // Phase 3.2 migration: add symptomTags from old symptoms array.
      // Does not rewrite endDate of existing completed records.
      return migrateSymptomTags(records).map(canonicalizePeriodRecord);
    }
  } catch { /* ignore */ }
  return [];
}

/** Read-only health probe for presentation error states. Never writes. */
export function readPeriodStorageState(): { status: 'ok' | 'corrupt'; records: PeriodRecord[] } {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return { status: 'ok', records: [] };
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return { status: 'corrupt', records: [] };
    return { status: 'ok', records: migrateSymptomTags(parsed as PeriodRecord[]).map(canonicalizePeriodRecord) };
  } catch {
    return { status: 'corrupt', records: [] };
  }
}

/** Phase 3.2: Migrate old symptoms[] to symptomTags[].
 *  Idempotent — won't duplicate or overwrite existing symptomTags. */
function migrateSymptomTags(records: PeriodRecord[]): PeriodRecord[] {
  let changed = false;
  const migrated = records.map((r) => {
    if (r._schemaVersion !== undefined && r._schemaVersion >= CURRENT_SCHEMA_VERSION) return r;
    const next = { ...r, _schemaVersion: CURRENT_SCHEMA_VERSION };
    // Copy old symptoms array to symptomTags if not already populated
    if (!next.symptomTags || next.symptomTags.length === 0) {
      if (r.symptoms.length > 0) {
        // Deduplicate and normalize
        const tags = [...new Set(r.symptoms.map(s => s.trim()).filter(Boolean))];
        if (tags.length > 0) {
          next.symptomTags = tags;
          changed = true;
        }
      }
    }
    if (next.symptomRawText === undefined) {
      // If there are tags but no raw text, leave raw text empty
      // (don't fabricate text from tags)
      next.symptomRawText = '';
    }
    return next;
  });
  if (changed) {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(migrated));
  }
  return migrated;
}

export function savePeriodRecord(record: PeriodRecord): void {
  const next = canonicalizePeriodRecord(record);
  const invalid = validatePeriodRecordShape(next);
  if (invalid) throw new PeriodRecordValidationError(invalid);
  const records = loadPeriodRecords();
  const idx = records.findIndex((r) => r.id === next.id);
  if (isOngoingPeriod(next)) {
    const conflict = records.find((r) => r.id !== next.id && isOngoingPeriod(r));
    if (conflict) throw new PeriodRecordConflictError(conflict);
  }
  if (idx >= 0) records[idx] = next;
  else records.push(next);
  localStorage.setItem(STORAGE_KEY, JSON.stringify(records));
}

export function deletePeriodRecord(id: string): void {
  const records = loadPeriodRecords().filter((r) => r.id !== id);
  localStorage.setItem(STORAGE_KEY, JSON.stringify(records));
}

export function createPeriodRecord(
  startDate: string,
  endDate: string | null,
  symptoms: string[],
  notes: string,
  mood?: PeriodMood,
  tideLevel?: string,
  flowLevel?: string,
  opts?: { symptomRawText?: string; symptomTags?: string[] },
): PeriodRecord {
  return {
    id: generateId(),
    startDate,
    endDate,
    symptoms,
    notes,
    mood,
    tideLevel,
    flowLevel,
    symptomRawText: opts?.symptomRawText ?? '',
    symptomTags: opts?.symptomTags ?? [],
    _schemaVersion: CURRENT_SCHEMA_VERSION,
    createdAt: Date.now(),
  };
}


export class PeriodRecordValidationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'PeriodRecordValidationError';
  }
}

export class PeriodRecordConflictError extends Error {
  readonly existing: PeriodRecord;
  constructor(existing: PeriodRecord) {
    super('已有進行中的經期紀錄');
    this.name = 'PeriodRecordConflictError';
    this.existing = existing;
  }
}

/** Completed records always have a YYYY-MM-DD endDate, including start === end. */
export function isOngoingPeriod(record: Pick<PeriodRecord, 'endDate'>): boolean {
  return record.endDate == null || record.endDate === '';
}

export function listOngoingPeriods(records: readonly PeriodRecord[]): PeriodRecord[] {
  return records.filter(isOngoingPeriod);
}

export function canonicalizePeriodRecord(record: PeriodRecord): PeriodRecord {
  if (record.endDate === '' || record.endDate === undefined) return { ...record, endDate: null };
  return record;
}

export function validatePeriodRecordShape(record: Pick<PeriodRecord, 'startDate' | 'endDate'>): string | null {
  return validatePeriodBounds(record.startDate, isOngoingPeriod(record) ? null : record.endDate ?? null);
}

/** Structural checks only. Future-date limits are enforced in the editor UI. */
export function validatePeriodBounds(startDate: string, endDate: string | null | undefined): string | null {
  if (!isLocalDateKey(startDate)) return '開始日期無效';
  if (endDate == null || endDate === '') return null;
  if (!isLocalDateKey(endDate)) return '結束日期無效';
  if (endDate < startDate) return '結束日期不能早於開始日期';
  return null;
}

export function isFuturePeriodDate(value: string, today: string = localDateKey()): boolean {
  return isLocalDateKey(value) && value > today;
}

/** Inclusive coverage. Ongoing records cover start…today only, never future days. */
export function periodCoversDate(record: PeriodRecord, date: string, today: string = localDateKey()): boolean {
  if (!isLocalDateKey(record.startDate) || !isLocalDateKey(date)) return false;
  if (record.startDate > date) return false;
  if (isOngoingPeriod(record)) return date <= today;
  return typeof record.endDate === 'string' && isLocalDateKey(record.endDate) && record.endDate >= date;
}

export function periodDisplayRange(record: PeriodRecord): string {
  if (isOngoingPeriod(record)) return `進行中 · 開始於 ${record.startDate}`;
  if (!record.endDate || record.endDate === record.startDate) return record.startDate;
  return `${record.startDate} – ${record.endDate}`;
}

export interface PeriodUndoEntry {
  id: string;
  beforeSnapshot: string;
  afterSnapshotHash: string;
  createdAt: number;
  expiresAt: number;
}
