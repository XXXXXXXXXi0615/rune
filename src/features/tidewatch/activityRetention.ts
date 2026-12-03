import { isLocalDateKey, toLocalDateString } from '@/utils/date';

export const ACTIVITY_COVERAGE_VERSION = 1 as const;
export interface SemanticActivityInput {
  occurredAt: number;
  actor: 'user' | 'agent';
  kind: 'text_committed' | 'agent_started' | 'agent_completed';
  surface: string;
  sourceId: string;
  sourceRevision?: string;
  counts?: { committedGraphemes?: number; commandCount?: number; changedFileCount?: number };
  durationMs?: number;
}
export interface SemanticActivityRecord extends SemanticActivityInput {
  id: string;
  recordType: 'semantic';
  coverageVersion: 1;
  localDate: string;
}
export interface ActivityDailyAggregate {
  localDate: string;
  coverageVersion: 1;
  updatedAt: number;
  metrics: {
    userCommittedGraphemes?: number;
    agentDurationMs?: number;
    commandCount?: number;
    changedFileCount?: number;
  };
}
export interface ActivityDedupeRecord {
  key: string;
  occurredAt: number;
  localDate: string;
  coverageVersion: 1;
  aggregated: boolean;
}
const identifier = /^[a-zA-Z0-9._:-]{1,160}$/;
const count = (v: unknown): v is number => typeof v === 'number' && Number.isSafeInteger(v) && v >= 0;
function onlyKeys(value: object, allowed: string[]) {
  if (Object.keys(value).some(key => !allowed.includes(key))) throw new Error('Unsupported activity field');
}
/** Strict metadata-only boundary. No content, labels, paths or raw payloads. */
export function semanticActivity(input: SemanticActivityInput): SemanticActivityRecord {
  if (!input || typeof input !== 'object' || Array.isArray(input)) throw new Error('Invalid activity');
  onlyKeys(input, ['occurredAt', 'actor', 'kind', 'surface', 'sourceId', 'sourceRevision', 'counts', 'durationMs']);
  if (!count(input.occurredAt) || !Number.isFinite(new Date(input.occurredAt).getTime())) throw new Error('Invalid activity time');
  if (typeof input.surface !== 'string' || typeof input.sourceId !== 'string' || !identifier.test(input.surface) || !identifier.test(input.sourceId) || input.sourceRevision !== undefined && (typeof input.sourceRevision !== 'string' || !identifier.test(input.sourceRevision))) throw new Error('Invalid source identity');
  if (!(input.actor === 'user' && input.kind === 'text_committed' || input.actor === 'agent' && (input.kind === 'agent_completed' || input.kind === 'agent_started'))) throw new Error('Unsupported activity semantics');
  const counts = input.counts;
  if (counts !== undefined) {
    if (!counts || typeof counts !== 'object' || Array.isArray(counts)) throw new Error('Invalid counts');
    onlyKeys(counts, ['committedGraphemes', 'commandCount', 'changedFileCount']);
    if (Object.values(counts).some(v => !count(v))) throw new Error('Invalid numeric count');
  }
  if (input.durationMs !== undefined && !count(input.durationMs)) throw new Error('Invalid duration');
  if (input.kind === 'text_committed' && (counts?.committedGraphemes === undefined || counts.commandCount !== undefined || counts.changedFileCount !== undefined || input.durationMs !== undefined)) throw new Error('Invalid text metrics');
  if (input.kind === 'agent_started' && (counts !== undefined || input.durationMs !== undefined)) throw new Error('Start has no completed metrics');
  if (input.kind === 'agent_completed' && counts?.committedGraphemes !== undefined) throw new Error('Invalid agent metrics');
  const localDate = toLocalDateString(new Date(input.occurredAt));
  if (!isLocalDateKey(localDate)) throw new Error('Unsupported local date');
  const identity = JSON.stringify([input.actor, input.surface, input.kind, input.sourceId, input.sourceRevision ?? null]);
  return {
    id: `semantic:${identity}`, recordType: 'semantic', coverageVersion: 1,
    localDate,
    occurredAt: input.occurredAt, actor: input.actor, kind: input.kind,
    surface: input.surface, sourceId: input.sourceId,
    ...(input.sourceRevision !== undefined ? { sourceRevision: input.sourceRevision } : {}),
    ...(counts !== undefined ? { counts: { ...counts } } : {}),
    ...(input.durationMs !== undefined ? { durationMs: input.durationMs } : {}),
  };
}
export function isSemanticRecord(value: unknown): value is SemanticActivityRecord {
  return !!value && typeof value === 'object' && (value as SemanticActivityRecord).recordType === 'semantic';
}
export function validateStoredSemantic(value: SemanticActivityRecord): void {
  onlyKeys(value, ['id', 'recordType', 'coverageVersion', 'localDate', 'occurredAt', 'actor', 'kind', 'surface', 'sourceId', 'sourceRevision', 'counts', 'durationMs']);
  const { id, recordType, coverageVersion, localDate, ...input } = value;
  const normalized = semanticActivity(input);
  if (id !== normalized.id || recordType !== 'semantic' || coverageVersion !== 1 || !isLocalDateKey(localDate)) throw new Error('Invalid stored activity');
  // Stored local day is fixed at ingestion; later timezone changes never rebucket it.
}
export function retentionDate(now: number, days: number): string {
  const date = new Date(now);
  if (!Number.isFinite(date.getTime())) throw new Error('Invalid retention clock');
  date.setHours(0, 0, 0, 0); date.setDate(date.getDate() - days + 1);
  return toLocalDateString(date);
}
export function addToDaily(previous: ActivityDailyAggregate | undefined, event: SemanticActivityRecord, now: number): ActivityDailyAggregate {
  if (previous && (previous.localDate !== event.localDate || previous.coverageVersion !== event.coverageVersion)) throw new Error('Aggregate identity mismatch');
  if (previous) {
    onlyKeys(previous, ['localDate', 'coverageVersion', 'updatedAt', 'metrics']);
    onlyKeys(previous.metrics, ['userCommittedGraphemes', 'agentDurationMs', 'commandCount', 'changedFileCount']);
    if (!isLocalDateKey(previous.localDate) || !count(previous.updatedAt) || Object.values(previous.metrics).some(v => !count(v))) throw new Error('Invalid aggregate');
  }
  const metrics = { ...previous?.metrics };
  const add = (key: keyof ActivityDailyAggregate['metrics'], n: number | undefined) => {
    if (n === undefined) return;
    const total = (metrics[key] ?? 0) + n;
    if (!count(total)) throw new Error('Aggregate overflow');
    metrics[key] = total;
  };
  if (event.kind === 'text_committed') add('userCommittedGraphemes', event.counts?.committedGraphemes);
  else if (event.kind === 'agent_completed') {
    add('agentDurationMs', event.durationMs);
    add('commandCount', event.counts?.commandCount);
    add('changedFileCount', event.counts?.changedFileCount);
  }
  return { localDate: event.localDate, coverageVersion: 1, updatedAt: now, metrics };
}
