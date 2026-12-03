import type { Anniversary, CalendarEvent, CountdownItem } from '@/types';
import {
  dayDelta,
  formatLocalDateKey,
  localDateFromKey,
  resolveNextOccurrence,
  type AnniversaryIdentitySubject,
  type AnniversaryKind,
  type CountdownEvent,
  type CountdownRecurrenceType,
} from '@/features/countdown/countdownEngine';

export type AnniversaryProjectionSource =
  | 'countdown-event'
  | 'calendar-entry'
  | 'legacy-countdown-item'
  | 'legacy-anniversary';

export type AnniversaryRecurrence = CountdownRecurrenceType | 'unknown';
export type AnniversaryProjectionIssue =
  | 'missing-kind'
  | 'missing-subjects'
  | 'invalid-date'
  | 'unknown-recurrence'
  | 'not-started'
  | 'unknown-identity'
  | 'deleted-identity'
  | 'possible-duplicate'
  | 'legacy-recurrence-unknown';

export interface AnniversaryIdentityDirectoryEntry {
  role: AnniversaryIdentitySubject['role'];
  identityId: string;
  status: 'active' | 'deleted';
}

export interface AnniversaryProjectionSubject extends AnniversaryIdentitySubject {
  resolution: 'resolved' | 'missing' | 'deleted' | 'unknown';
}

export interface AnniversaryProjection {
  projectionId: string;
  eventId: string;
  source: AnniversaryProjectionSource;
  ownership: 'canonical' | 'compatibility';
  kind: AnniversaryKind | 'unknown';
  title: string;
  originDate: string;
  nextOccurrenceDate: string | null;
  daysElapsed: number | null;
  daysUntilNext: number | null;
  recurrence: AnniversaryRecurrence;
  identitySubjects: readonly AnniversaryProjectionSubject[];
  pinnedToHome: boolean;
  calculability: 'complete' | 'partial' | 'invalid';
  duplicateStatus: 'none' | 'possible' | 'lineage-match';
  duplicateGroupKey?: string;
  issues: readonly AnniversaryProjectionIssue[];
}

export interface AnniversaryProjectionInput {
  asOfDate: string;
  countdownEvents?: readonly CountdownEvent[];
  calendarEntries?: readonly CalendarEvent[];
  legacyCountdownItems?: readonly CountdownItem[];
  legacyAnniversaries?: readonly Anniversary[];
  identityDirectory?: readonly AnniversaryIdentityDirectoryEntry[];
}

interface ProjectionSeed {
  eventId: string;
  source: AnniversaryProjectionSource;
  ownership: AnniversaryProjection['ownership'];
  kind: AnniversaryProjection['kind'];
  title: string;
  originDate: string;
  recurrence: AnniversaryRecurrence;
  subjects: readonly AnniversaryIdentitySubject[];
  pinnedToHome: boolean;
  issues: AnniversaryProjectionIssue[];
}

function resolveSubjects(
  subjects: readonly AnniversaryIdentitySubject[],
  directory: readonly AnniversaryIdentityDirectoryEntry[],
  issues: AnniversaryProjectionIssue[],
): AnniversaryProjectionSubject[] {
  if (subjects.length === 0) {
    issues.push('missing-subjects');
    return [];
  }
  return subjects.map((subject) => {
    const match = directory.find((entry) => entry.role === subject.role && entry.identityId === subject.identityId);
    if (!match) {
      issues.push('unknown-identity');
      return { ...subject, resolution: 'unknown' };
    }
    if (match.status === 'deleted') {
      issues.push('deleted-identity');
      return { ...subject, resolution: 'deleted' };
    }
    return { ...subject, resolution: 'resolved' };
  });
}

function buildProjection(
  seed: ProjectionSeed,
  asOfDate: string,
  directory: readonly AnniversaryIdentityDirectoryEntry[],
): AnniversaryProjection {
  const issues = [...seed.issues];
  const asOf = localDateFromKey(asOfDate);
  const origin = localDateFromKey(seed.originDate);
  const identitySubjects = resolveSubjects(seed.subjects, directory, issues);
  if (!asOf || !origin) {
    if (!issues.includes('invalid-date')) issues.push('invalid-date');
    return {
      projectionId: `${seed.source}:${seed.eventId}`,
      eventId: seed.eventId,
      source: seed.source,
      ownership: seed.ownership,
      kind: seed.kind,
      title: seed.title,
      originDate: seed.originDate,
      nextOccurrenceDate: null,
      daysElapsed: null,
      daysUntilNext: null,
      recurrence: seed.recurrence,
      identitySubjects,
      pinnedToHome: seed.pinnedToHome,
      calculability: 'invalid',
      duplicateStatus: 'none',
      issues,
    };
  }

  const rawElapsed = dayDelta(origin, asOf);
  if (rawElapsed < 0) issues.push('not-started');
  const daysElapsed = Math.max(0, rawElapsed);
  let nextOccurrenceDate: string | null = null;
  let daysUntilNext: number | null = null;
  if (seed.recurrence === 'unknown') {
    issues.push('unknown-recurrence');
  } else if (seed.recurrence === 'none') {
    const untilOrigin = dayDelta(asOf, origin);
    if (untilOrigin >= 0) {
      nextOccurrenceDate = seed.originDate;
      daysUntilNext = untilOrigin;
    }
  } else {
    const occurrence = resolveNextOccurrence(seed.originDate, { type: seed.recurrence }, asOf);
    if (occurrence) {
      nextOccurrenceDate = formatLocalDateKey(occurrence);
      daysUntilNext = dayDelta(asOf, occurrence);
    }
  }

  // `not-started` is a valid temporal state, not missing or invalid data.
  // Keep it as an issue flag for presentation without downgrading a fully
  // known future event to a partial projection.
  const calculability = issues.some((issue) => issue !== 'not-started') ? 'partial' : 'complete';
  return {
    projectionId: `${seed.source}:${seed.eventId}`,
    eventId: seed.eventId,
    source: seed.source,
    ownership: seed.ownership,
    kind: seed.kind,
    title: seed.title,
    originDate: seed.originDate,
    nextOccurrenceDate,
    daysElapsed,
    daysUntilNext,
    recurrence: seed.recurrence,
    identitySubjects,
    pinnedToHome: seed.pinnedToHome,
    calculability,
    duplicateStatus: 'none',
    issues,
  };
}

function normalizeTitle(value: string): string {
  return value.trim().replace(/\s+/g, ' ').toLocaleLowerCase();
}

function duplicateFingerprint(projection: AnniversaryProjection): string | null {
  if (projection.kind === 'unknown' || projection.recurrence === 'unknown' || projection.calculability === 'invalid') return null;
  const subjects = projection.identitySubjects
    .map((subject) => `${subject.role}:${subject.identityId}`)
    .sort()
    .join(',');
  return [normalizeTitle(projection.title), projection.originDate, projection.kind, projection.recurrence, subjects].join('|');
}

function markPossibleDuplicates(projections: readonly AnniversaryProjection[]): AnniversaryProjection[] {
  const groups = new Map<string, number[]>();
  projections.forEach((projection, index) => {
    const fingerprint = duplicateFingerprint(projection);
    if (!fingerprint) return;
    const indexes = groups.get(fingerprint) ?? [];
    indexes.push(index);
    groups.set(fingerprint, indexes);
  });
  const duplicateIndexes = new Map<number, string>();
  for (const [fingerprint, indexes] of groups) {
    const sources = new Set(indexes.map((index) => projections[index].source));
    if (indexes.length > 1 && sources.size > 1) indexes.forEach((index) => duplicateIndexes.set(index, fingerprint));
  }
  return projections.map((projection, index) => {
    const duplicateGroupKey = duplicateIndexes.get(index);
    if (!duplicateGroupKey) return projection;
    return {
      ...projection,
      duplicateStatus: 'possible',
      duplicateGroupKey,
      issues: projection.issues.includes('possible-duplicate')
        ? projection.issues
        : [...projection.issues, 'possible-duplicate'],
      calculability: projection.calculability === 'complete' ? 'partial' : projection.calculability,
    };
  });
}

/** Pure, source-aware, read-only anniversary view. TimeEvent is intentionally not an input. */
export function projectAnniversaries(input: AnniversaryProjectionInput): readonly AnniversaryProjection[] {
  const directory = input.identityDirectory ?? [];
  const seeds: ProjectionSeed[] = [];

  for (const event of input.countdownEvents ?? []) {
    seeds.push({
      eventId: event.id,
      source: 'countdown-event',
      ownership: 'canonical',
      kind: event.kind ?? 'unknown',
      title: event.title,
      originDate: event.targetAt,
      recurrence: event.recurrence.type,
      subjects: event.subjects ?? [],
      pinnedToHome: event.pinnedToHome,
      issues: event.kind ? [] : ['missing-kind'],
    });
  }

  for (const event of input.calendarEntries ?? []) {
    if (event.deletedAt || (event.category !== 'anniversary' && event.category !== 'birthday')) continue;
    seeds.push({
      eventId: event.id,
      source: 'calendar-entry',
      ownership: 'compatibility',
      kind: event.category,
      title: event.title,
      originDate: event.date,
      recurrence: event.repeat === 'none' || event.repeat === 'monthly' || event.repeat === 'yearly' ? event.repeat : 'unknown',
      subjects: [],
      pinnedToHome: event.pinned === true,
      issues: [],
    });
  }

  for (const event of input.legacyCountdownItems ?? []) {
    if (event.type !== 'anniversary' && event.type !== 'birthday' && event.type !== 'custom') continue;
    seeds.push({
      eventId: event.id,
      source: 'legacy-countdown-item',
      ownership: 'compatibility',
      kind: event.type === 'custom' ? 'important-date' : event.type,
      title: event.title,
      originDate: event.targetDate,
      recurrence: 'unknown',
      subjects: [],
      pinnedToHome: event.pinned,
      issues: [],
    });
  }

  for (const event of input.legacyAnniversaries ?? []) {
    seeds.push({
      eventId: event.id,
      source: 'legacy-anniversary',
      ownership: 'compatibility',
      kind: 'anniversary',
      title: event.title,
      originDate: event.date,
      recurrence: 'unknown',
      subjects: [],
      pinnedToHome: event.pinned,
      issues: ['legacy-recurrence-unknown'],
    });
  }

  return markPossibleDuplicates(seeds.map((seed) => buildProjection(seed, input.asOfDate, directory)));
}
