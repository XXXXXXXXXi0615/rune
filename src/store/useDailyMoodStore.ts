import { create } from 'zustand';
import { isLocalDateKey } from '@/utils/date';

// Key retained intentionally: payload.version, not the historical key suffix, owns schema versioning.
export const DAILY_MOOD_STORAGE_KEY = 'lunartide-daily-mood-v1';
export const DAILY_MOOD_IDS = ['calm', 'good', 'neutral', 'sad', 'angry', 'overwhelmed'] as const;
export type LegacyMoodId = (typeof DAILY_MOOD_IDS)[number];
export type MoodId = LegacyMoodId;
export type MoodValence = 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 | 10;
export type DailyMoodRecord = { legacyMood: LegacyMoodId; valence?: never } | { valence: MoodValence; legacyMood?: never };
export type DailyMoodRecords = Record<string, DailyMoodRecord>;
export interface DailyMoodEnvelope { version: 2; moods: DailyMoodRecords }
export type MoodLoadStatus = 'ready' | 'unsupported' | 'corrupt' | 'unavailable';

export function isMoodId(value: unknown): value is LegacyMoodId {
  return typeof value === 'string' && DAILY_MOOD_IDS.some(mood => mood === value);
}
export function isMoodValence(value: unknown): value is MoodValence {
  return typeof value === 'number' && Number.isInteger(value) && value >= 1 && value <= 10;
}
function isObject(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === 'object' && !Array.isArray(value);
}
function decodeRecord(value: unknown): DailyMoodRecord | null {
  if (!isObject(value)) return null;
  if (isMoodId(value.legacyMood) && !('valence' in value)) return { legacyMood: value.legacyMood };
  if (isMoodValence(value.valence) && !('legacyMood' in value)) return { valence: value.valence };
  return null;
}
export function decodeDailyMoods(value: unknown): { moods: DailyMoodRecords; loadStatus: MoodLoadStatus } {
  if (!isObject(value)) return { moods: {}, loadStatus: 'corrupt' };
  if ('version' in value && value.version !== 2) return { moods: {}, loadStatus: 'unsupported' };
  const versioned = 'version' in value;
  const source = versioned ? value.moods : value;
  if (!isObject(source)) return { moods: {}, loadStatus: 'corrupt' };
  const moods: DailyMoodRecords = {};
  for (const [date, raw] of Object.entries(source)) {
    if (!isLocalDateKey(date)) continue;
    const record = versioned ? decodeRecord(raw) : isMoodId(raw) ? { legacyMood: raw } : null;
    if (record) moods[date] = record;
  }
  return { moods, loadStatus: 'ready' };
}
export function normalizeDailyMoods(value: unknown): DailyMoodRecords {
  return decodeDailyMoods(value).moods;
}
function loadRecords(): ReturnType<typeof decodeDailyMoods> {
  let raw: string | null;
  try { raw = localStorage.getItem(DAILY_MOOD_STORAGE_KEY); }
  catch { return { moods: {}, loadStatus: 'unavailable' }; }
  if (raw === null) return { moods: {}, loadStatus: 'ready' };
  try { return decodeDailyMoods(JSON.parse(raw)); }
  catch { return { moods: {}, loadStatus: 'corrupt' }; }
}
function saveRecords(moods: DailyMoodRecords): boolean {
  try {
    const payload: DailyMoodEnvelope = { version: 2, moods };
    localStorage.setItem(DAILY_MOOD_STORAGE_KEY, JSON.stringify(payload));
    return true;
  } catch { return false; }
}
interface DailyMoodStore {
  moods: DailyMoodRecords;
  loadStatus: MoodLoadStatus;
  writeStatus: 'idle' | 'saved' | 'failed';
  getMood: (dateKey: string) => DailyMoodRecord | null;
  /** Transitional Emoji writer; future slider uses setValence and explicit clearMood. */
  setMood: (dateKey: string, moodId: LegacyMoodId) => void;
  setValence: (dateKey: string, valence: MoodValence) => void;
  clearMood: (dateKey: string) => void;
  /** Transitional Emoji toggle, never the future slider's clearing gesture. */
  toggleMood: (dateKey: string, moodId: LegacyMoodId) => void;
}
export const useDailyMoodStore = create<DailyMoodStore>((set, get) => {
  const commit = (moods: DailyMoodRecords) => {
    const saved = saveRecords(moods);
    // Same fail-soft domain behavior: memory succeeds even when persistence fails.
    set({ moods, writeStatus: saved ? 'saved' : 'failed' });
  };
  return {
    ...loadRecords(), writeStatus: 'idle',
    getMood: date => isLocalDateKey(date) ? get().moods[date] ?? null : null,
    setMood: (date, mood) => {
      if (get().loadStatus !== 'ready' || !isLocalDateKey(date) || !isMoodId(mood) || get().moods[date]?.legacyMood === mood) return;
      commit({ ...get().moods, [date]: { legacyMood: mood } });
    },
    setValence: (date, valence) => {
      if (get().loadStatus !== 'ready' || !isLocalDateKey(date) || !isMoodValence(valence) || get().moods[date]?.valence === valence) return;
      commit({ ...get().moods, [date]: { valence } });
    },
    clearMood: date => {
      if (get().loadStatus !== 'ready' || !isLocalDateKey(date) || !get().moods[date]) return;
      const moods = { ...get().moods }; delete moods[date]; commit(moods);
    },
    toggleMood: (date, mood) => {
      if (get().loadStatus !== 'ready' || !isLocalDateKey(date) || !isMoodId(mood)) return;
      if (get().moods[date]?.legacyMood === mood) get().clearMood(date);
      else get().setMood(date, mood);
    },
  };
});
