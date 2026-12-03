import { describe, expect, it, vi } from 'vitest';
import { vocabularyIdentity, type CatalogEntry } from './catalog';
import { addStudyDays, assignDailyVocabulary, createAssignmentState, filterDailyAssignment, studyDayKey, type AssignmentState } from './dailyAssignment';
import { createReviewSchedule, submitReview } from './reviewScheduler';

const supply: readonly CatalogEntry[] = Array.from({ length: 12 }, (_, index): CatalogEntry => ({
  sourceId: 'synthetic', sourceVersion: '1', lexemeId: `word-${String(index).padStart(2, '0')}`,
  senseId: 'sense-1', term: `合成詞${index}`, meanings: [`合成詞義${index}`],
  ...(index % 2 === 0 ? { language: 'en' as const } : { language: 'ja' as const, readingId: 'reading-1', reading: `ご${index}` }),
}));
const at = (value: string) => Date.parse(value);
const start = at('2026-11-05T03:00:00Z');
const next = at('2026-11-06T03:00:00Z');

function frozen<T>(value: T): T {
  if (value && typeof value === 'object') {
    Object.values(value).forEach(child => frozen(child));
    Object.freeze(value);
  }
  return value;
}

describe('L1 daily allocation, shared EN/JA quota', () => {
  it('returns the exact same snapshot/state after same-day serialization/reload', () => {
    const first = assignDailyVocabulary({ catalog: supply, state: createAssignmentState('Asia/Shanghai'), nowMs: start });
    const reloaded = JSON.parse(JSON.stringify(first.state)) as AssignmentState;
    const again = assignDailyVocabulary({ catalog: [...supply].reverse(), state: reloaded, nowMs: start + 60_000 });
    expect(first.assignment?.entries).toHaveLength(5);
    expect(again.status).toBe('existing');
    expect(again.assignment).toEqual(first.assignment);
    expect(again.state).toEqual(first.state);
  });
  it('shares five words across languages and treats language switching as projection only', () => {
    const result = assignDailyVocabulary({ catalog: supply, state: createAssignmentState('Asia/Tokyo'), nowMs: start });
    const snapshot = result.assignment!;
    expect(filterDailyAssignment(snapshot, 'en').length + filterDailyAssignment(snapshot, 'ja').length).toBe(5);
    expect(filterDailyAssignment(snapshot, 'all')).toHaveLength(5);
    expect(assignDailyVocabulary({ catalog: supply, state: result.state, nowMs: start }).state.assignments).toHaveLength(1);
  });
  it('excludes issued identities across days and reports partial/exhausted supply honestly', () => {
    let state = createAssignmentState('UTC');
    const seen = new Set<string>();
    const quantities: number[] = [];
    const statuses: string[] = [];
    for (let day = 0; day < 4; day++) {
      const result = assignDailyVocabulary({ catalog: supply, state, nowMs: start + day * 86_400_000 });
      state = result.state;
      quantities.push(result.assignment!.entries.length);
      statuses.push(result.assignment!.supply);
      for (const entry of result.assignment!.entries) {
        expect(seen.has(vocabularyIdentity(entry))).toBe(false);
        seen.add(vocabularyIdentity(entry));
      }
    }
    expect(quantities).toEqual([5, 5, 2, 0]);
    expect(statuses).toEqual(['full', 'full', 'partial', 'exhausted']);
    expect(seen.size).toBe(12);
  });
  it('does not backfill dates on which the app was not opened', () => {
    const first = assignDailyVocabulary({ catalog: supply, state: createAssignmentState('UTC'), nowMs: start });
    const later = assignDailyVocabulary({ catalog: supply, state: first.state, nowMs: at('2026-12-05T03:00:00Z') });
    expect(later.assignment?.entries).toHaveLength(5);
    expect(later.state.assignments.map(item => item.dayKey)).toEqual(['2026-11-05', '2026-12-05']);
  });
  it('excludes an explicit legacy-issued ledger even without retained day snapshots', () => {
    const state = createAssignmentState('UTC', supply.slice(0, 8).map(vocabularyIdentity));
    expect(assignDailyVocabulary({ catalog: supply, state, nowMs: start }).assignment?.entries).toHaveLength(4);
  });
  it('keeps source-revision snapshots stable and never reissues changed display text', () => {
    const first = assignDailyVocabulary({ catalog: supply, state: createAssignmentState('UTC'), nowMs: start });
    const revised = supply.map(entry => ({ ...entry, sourceVersion: '2', term: `${entry.term}修訂` }));
    const same = assignDailyVocabulary({ catalog: revised, state: first.state, nowMs: start });
    expect(same.assignment).toEqual(first.assignment);
    const tomorrow = assignDailyVocabulary({ catalog: revised, state: same.state, nowMs: next });
    const oldIds = new Set(first.assignment!.entries.map(vocabularyIdentity));
    expect(tomorrow.assignment!.entries.every(entry => !oldIds.has(vocabularyIdentity(entry)))).toBe(true);
  });
  it('freezes an exhausted day instead of topping it up after a catalog update', () => {
    const empty = assignDailyVocabulary({ catalog: [], state: createAssignmentState('UTC'), nowMs: start });
    expect(assignDailyVocabulary({ catalog: supply, state: empty.state, nowMs: start }).assignment?.supply).toBe('exhausted');
    expect(assignDailyVocabulary({ catalog: supply, state: empty.state, nowMs: next }).assignment?.entries).toHaveLength(5);
  });
  it('reuses known historical days and blocks allocation for an unseen earlier day', () => {
    const first = assignDailyVocabulary({ catalog: supply, state: createAssignmentState('UTC'), nowMs: start });
    const later = assignDailyVocabulary({ catalog: supply, state: first.state, nowMs: at('2026-11-08T03:00:00Z') });
    expect(assignDailyVocabulary({ catalog: supply, state: later.state, nowMs: start }).status).toBe('existing');
    const rollback = assignDailyVocabulary({ catalog: supply, state: later.state, nowMs: next });
    expect(rollback.status).toBe('clock-rollback');
    expect(rollback.assignment).toBeNull();
    expect(rollback.state).toEqual(later.state);
  });
  it.each([
    ['Asia/Tokyo', '2026-11-05T14:59:59Z', '2026-11-05T15:00:00Z'],
    ['America/New_York', '2026-03-08T04:59:59Z', '2026-03-08T05:00:00Z'],
    ['America/New_York', '2026-11-01T03:59:59Z', '2026-11-01T04:00:00Z'],
  ])('allocates once across local midnight in %s (%s)', (zone, before, after) => {
    const first = assignDailyVocabulary({ catalog: supply, state: createAssignmentState(zone), nowMs: at(before) });
    const second = assignDailyVocabulary({ catalog: supply, state: first.state, nowMs: at(after) });
    expect(second.status).toBe('created');
    expect(second.assignment?.dayKey).not.toBe(first.assignment?.dayKey);
  });
  it('does not reallocate during either DST clock jump or repeated hour', () => {
    for (const times of [ ['2026-03-08T06:59:59Z', '2026-03-08T07:00:00Z'], ['2026-11-01T05:30:00Z', '2026-11-01T06:30:00Z'] ]) {
      const first = assignDailyVocabulary({ catalog: supply, state: createAssignmentState('America/New_York'), nowMs: at(times[0]) });
      expect(assignDailyVocabulary({ catalog: supply, state: first.state, nowMs: at(times[1]) }).status).toBe('existing');
    }
  });
  it('uses an explicit study timezone, including an instant with different local dates', () => {
    const now = at('2026-11-05T16:30:00Z');
    expect(studyDayKey(now, 'Asia/Tokyo')).toBe('2026-11-06');
    expect(studyDayKey(now, 'America/Los_Angeles')).toBe('2026-11-05');
    expect(addStudyDays('2028-02-28', 1)).toBe('2028-02-29');
    expect(addStudyDays('2026-12-31', 1)).toBe('2027-01-01');
  });
  it('refuses changing an allocated study timezone instead of creating a travel bonus', () => {
    const first = assignDailyVocabulary({ catalog: supply, state: createAssignmentState('Asia/Tokyo'), nowMs: start });
    expect(() => assignDailyVocabulary({ catalog: supply, state: { ...first.state, studyTimeZone: 'America/Los_Angeles' }, nowMs: next })).toThrow('snapshot');
  });
  it('keeps reviews of old words independent of new-word allocation', () => {
    const first = assignDailyVocabulary({ catalog: supply, state: createAssignmentState('UTC'), nowMs: start });
    const before = JSON.stringify(first.state);
    const identity = vocabularyIdentity(first.assignment!.entries[0]);
    const review = submitReview({ schedule: createReviewSchedule(identity, start, 'UTC'), reviewId: 'old-word-review', answer: 'good', nowMs: start });
    expect(review.schedule.identity).toBe(identity);
    expect(JSON.stringify(first.state)).toBe(before);
    expect(assignDailyVocabulary({ catalog: supply, state: first.state, nowMs: next }).assignment?.entries).toHaveLength(5);
  });
  it('does not mutate frozen inputs or consult ambient time/randomness', () => {
    const state = frozen(createAssignmentState('UTC'));
    const input = frozen([...supply]);
    const original = JSON.stringify({ state, input });
    const clock = vi.spyOn(Date, 'now').mockImplementation(() => { throw new Error('ambient clock'); });
    const random = vi.spyOn(Math, 'random').mockImplementation(() => { throw new Error('random'); });
    try { assignDailyVocabulary({ catalog: input, state, nowMs: start }); }
    finally { clock.mockRestore(); random.mockRestore(); }
    expect(JSON.stringify({ state, input })).toBe(original);
  });
  it('rejects unsupported versions, invalid clocks, zones and calendar dates', () => {
    const state = createAssignmentState('UTC');
    expect(() => assignDailyVocabulary({ catalog: supply, state: { ...state, modelVersion: 'future' } as unknown as AssignmentState, nowMs: start })).toThrow('version');
    expect(() => studyDayKey(NaN, 'UTC')).toThrow('clock');
    expect(() => studyDayKey(start, 'Not/AZone')).toThrow();
    expect(() => addStudyDays('2026-02-30', 1)).toThrow('day');
  });
});
