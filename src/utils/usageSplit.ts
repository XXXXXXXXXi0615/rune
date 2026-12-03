import type { UsageSession, DailyUsageRecord } from '@/types/usage';
import { toLocalDateString } from '@/utils/date';

export function makeId(): string {
  return crypto.randomUUID();
}

/** Elapsed timestamps partitioned at local calendar midnights (including DST). */
export function splitUsageInterval(startMs: number, endMs: number) {
  const parts: { dateKey: string; startedAt: number; endedAt: number }[] = [];
  if (!Number.isFinite(startMs) || !Number.isFinite(endMs) || endMs <= startMs) return parts;
  let start = startMs;
  while (start < endMs) {
    const next = new Date(start);
    next.setHours(24, 0, 0, 0);
    const end = Math.min(endMs, next.getTime());
    if (!(end > start)) break;
    parts.push({ dateKey: toLocalDateString(new Date(start)), startedAt: start, endedAt: end });
    start = end;
  }
  return parts;
}

/** Read projection only: never closes, mutates or persists the active session. */
export function projectUsageRecords(records: DailyUsageRecord[], session: UsageSession | null, now: number): DailyUsageRecord[] {
  const projected = records.map(record => ({ ...record, moduleDurationsMs: { ...record.moduleDurationsMs } }));
  if (!session) return projected;
  for (const part of splitUsageInterval(session.startedAt, now)) {
    let record = projected.find(record => record.dateKey === part.dateKey);
    if (!record) {
      record = { dateKey: part.dateKey, moduleDurationsMs: {}, totalDurationMs: 0 };
      projected.push(record);
    }
    const duration = part.endedAt - part.startedAt;
    record.totalDurationMs += duration;
    record.moduleDurationsMs[session.moduleId] = (record.moduleDurationsMs[session.moduleId] ?? 0) + duration;
  }
  return projected;
}

/** Finalization uses the same buckets as every read projection. */
export function splitSessionAcrossMidnight(sessions: UsageSession[], session: UsageSession, startMs: number, endMs: number): UsageSession[] {
  const parts = splitUsageInterval(startMs, endMs);
  return [...sessions, ...parts.map(part => ({ ...session, ...part, id: parts.length === 1 ? session.id : makeId() }))];
}
