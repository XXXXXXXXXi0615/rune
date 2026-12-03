import { useCallback, useEffect, useRef, useState } from 'react';
import { DAILY_CANDIDATES_COUNT, DAILY_CANDIDATES_SIGNATURE } from '@/data/lexicon/daily-candidates-v1';
import { candidateMeta } from './dailyCatalog';
import {
  DAILY_STORAGE_KEY, commitDailyRecord, emptyDailyRecord, pruneDays,
  validateDailyRecord, type DailyDay, type DailyRecord, type DailyRecordProblem, type DailySupply,
} from './dailyRecord';
import { allocateDailyDay, type DailyPreference } from './policy';

export type DailySnapshotStatus = 'ready' | 'degraded' | 'absent';
export type DailySnapshotProblem = DailyRecordProblem | 'storage-unavailable' | 'storage-write-failed' | 'external-change';

export interface DailyWord {
  readonly identity: string;
  readonly term: string;
  readonly reading?: string;
  readonly meanings: readonly string[];
  readonly level?: string;
  readonly sourceId: string;
  readonly sourceVersion: string;
  readonly difficulty: number;
  readonly language: 'en' | 'ja';
}

export interface DailySnapshot {
  readonly status: DailySnapshotStatus;
  readonly problem?: DailySnapshotProblem;
  readonly record?: DailyRecord;
  readonly day?: DailyDay;
  readonly supply?: DailySupply;
  readonly words: readonly DailyWord[];
  readonly missing: number;
  readonly notice?: 'clock-rollback' | 'catalog-updated' | 'partial' | 'exhausted';
}

const ABSENT: DailySnapshot = { status: 'absent', words: [], missing: 0 };

function deviceZone(): string {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
  } catch {
    return 'UTC';
  }
}

function readBytes(): string | null {
  return localStorage.getItem(DAILY_STORAGE_KEY);
}

function resolveDay(day: DailyDay | undefined): { words: DailyWord[]; missing: number } {
  if (!day) return { words: [], missing: 0 };
  const words: DailyWord[] = [];
  let missing = 0;
  for (const identity of day.identityKeys) {
    const meta = candidateMeta(identity);
    if (!meta) { missing += 1; continue; }
    words.push({
      identity, term: meta.term, reading: meta.reading, meanings: meta.meanings, level: meta.level,
      sourceId: meta.sourceId, sourceVersion: meta.sourceVersion, difficulty: meta.difficulty, language: meta.language,
    });
  }
  return { words, missing };
}

function snapshotFor(record: DailyRecord, day: DailyDay | undefined, notice?: DailySnapshot['notice']): DailySnapshot {
  const { words, missing } = resolveDay(day);
  return {
    status: 'ready', record, day, supply: day?.supply, words, missing,
    notice: notice ?? (day?.supply === 'partial' ? 'partial' : day?.supply === 'exhausted' ? 'exhausted' : undefined),
  };
}

/** Synchronous and idempotent: safe to call twice (StrictMode, storage events, remounts). */
export function syncDaily(preference: DailyPreference, nowMs = Date.now()): DailySnapshot {
  let bytes: string | null;
  try { bytes = readBytes(); } catch { return { status: 'degraded', problem: 'storage-unavailable', words: [], missing: 0 }; }

  let base: DailyRecord;
  let storedNotice: DailySnapshot['notice'];
  if (bytes === null) {
    base = emptyDailyRecord(deviceZone(), DAILY_CANDIDATES_SIGNATURE);
  } else {
    const checked = validateDailyRecord(bytes);
    if (!checked.ok) return { status: 'degraded', problem: checked.problem, words: [], missing: 0 };
    base = checked.record;
    if (base.catalogSignature !== DAILY_CANDIDATES_SIGNATURE) storedNotice = 'catalog-updated';
  }

  const allocation = allocateDailyDay({ record: base, nowMs, preference });
  if (allocation.status === 'clock-rollback') {
    const latest = [...base.days].sort((a, b) => (a.dayKey < b.dayKey ? -1 : 1)).at(-1);
    return snapshotFor(base, latest, 'clock-rollback');
  }
  if (allocation.status === 'existing') return snapshotFor(base, allocation.day ?? undefined, storedNotice);

  const store = { bytes };
  let outcome: ReturnType<typeof commitDailyRecord>;
  try {
    outcome = commitDailyRecord({ store, base, next: { ...allocation.record, days: pruneDays(allocation.record.days) } });
  } catch {
    return { status: 'degraded', problem: 'storage-write-failed', words: [], missing: 0 };
  }
  if (outcome.outcome === 'written' || outcome.outcome === 'unchanged') {
    if (outcome.outcome === 'written' && store.bytes) {
      try { localStorage.setItem(DAILY_STORAGE_KEY, store.bytes); } catch {
        return { status: 'degraded', problem: 'storage-write-failed', words: [], missing: 0 };
      }
    }
    return snapshotFor(outcome.record, allocation.day ?? outcome.record.days.at(-1), storedNotice);
  }
  if (outcome.outcome === 'adopted-other-tab') {
    const adoptedDay = outcome.record.days.find(day => day.dayKey === allocation.day?.dayKey) ?? outcome.record.days.at(-1);
    return snapshotFor(outcome.record, adoptedDay, storedNotice);
  }
  return { status: 'degraded', problem: 'external-change', words: [], missing: 0 };
}

export interface DailyRecommendationApi {
  readonly snapshot: DailySnapshot;
  readonly exportRecord: () => string | null;
  readonly importRecord: (text: string) => { ok: boolean; problem?: DailySnapshotProblem };
  readonly resetRecord: () => void;
  readonly candidateCount: number;
}

export function useDailyRecommendation(preference: DailyPreference): DailyRecommendationApi {
  const preferenceRef = useRef(preference);
  const [snapshot, setSnapshot] = useState<DailySnapshot>(() => syncDaily(preference));

  useEffect(() => {
    preferenceRef.current = preference;
  }, [preference]);

  useEffect(() => {
    const onStorage = (event: StorageEvent) => {
      if (event.key !== DAILY_STORAGE_KEY) return;
      setSnapshot(syncDaily(preferenceRef.current));
    };
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, []);

  const exportRecord = useCallback(() => {
    try { return localStorage.getItem(DAILY_STORAGE_KEY); } catch { return null; }
  }, []);

  const importRecord = useCallback((text: string) => {
    const checked = validateDailyRecord(text);
    if (!checked.ok) return { ok: false, problem: checked.problem as DailySnapshotProblem };
    try { localStorage.setItem(DAILY_STORAGE_KEY, text); } catch {
      return { ok: false, problem: 'storage-write-failed' as DailySnapshotProblem };
    }
    setSnapshot(syncDaily(preferenceRef.current));
    return { ok: true };
  }, []);

  const resetRecord = useCallback(() => {
    try { localStorage.removeItem(DAILY_STORAGE_KEY); } catch { /* nothing to remove */ }
    setSnapshot(ABSENT);
  }, []);

  return { snapshot, exportRecord, importRecord, resetRecord, candidateCount: DAILY_CANDIDATES_COUNT };
}