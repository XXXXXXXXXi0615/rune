import { describe, expect, it, vi } from 'vitest';
import { createReviewSchedule, isReviewDue, REVIEW_INTERVAL_DAYS, REVIEW_MODEL_VERSION, submitReview, type ReviewAnswer, type ReviewSchedule } from './reviewScheduler';

const at = (value: string) => Date.parse(value);
const now = at('2026-11-05T10:00:00Z');
function answer(schedule: ReviewSchedule, result: ReviewAnswer, time: number, id = `event-${schedule.receipts.length}`) {
  return submitReview({ schedule, reviewId: id, answer: result, nowMs: time }).schedule;
}
function frozen<T>(value: T): T {
  if (value && typeof value === 'object') { Object.values(value).forEach(child => frozen(child)); Object.freeze(value); }
  return value;
}

describe('L1 fixed interval review model', () => {
  it('starts immediately without pretending a new word was already reviewed', () => {
    const schedule = createReviewSchedule('synthetic-word', now, 'UTC');
    expect(schedule.stage).toBe(-1);
    expect(schedule.receipts).toEqual([]);
    expect(isReviewDue(schedule, now - 1)).toBe(false);
    expect(isReviewDue(schedule, now)).toBe(true);
  });
  it('advances Good through exactly 1/3/7/14/30 study days and caps at 30', () => {
    let schedule = createReviewSchedule('synthetic-word', now, 'UTC');
    let time = now;
    const dates = ['2026-11-06', '2026-11-09', '2026-11-16', '2026-11-30', '2026-12-30', '2027-01-29'];
    for (const day of dates) {
      schedule = answer(schedule, 'good', time);
      expect(schedule.due).toEqual({ kind: 'day', dayKey: day });
      expect(schedule.phase).toBe('review');
      time = at(`${day}T10:00:00Z`);
    }
    expect(schedule.stage).toBe(4);
    expect(REVIEW_INTERVAL_DAYS).toEqual([1, 3, 7, 14, 30]);
    expect(Object.isFrozen(REVIEW_INTERVAL_DAYS)).toBe(true);
  });
  it('Hard retains the current stage and returns on the next study day', () => {
    const first = answer(createReviewSchedule('word', now, 'UTC'), 'good', now);
    const hard = answer(first, 'hard', at('2026-11-06T10:00:00Z'));
    expect(hard.stage).toBe(0);
    expect(hard.due).toEqual({ kind: 'day', dayKey: '2026-11-07' });
    expect(answer(hard, 'good', at('2026-11-07T10:00:00Z')).due).toEqual({ kind: 'day', dayKey: '2026-11-10' });
    const initialHard = answer(createReviewSchedule('other', now, 'UTC'), 'hard', now);
    expect(initialHard.stage).toBe(-1);
    expect(initialHard.phase).toBe('learning');
  });
  it('Again resets the ladder and schedules ten elapsed minutes, then Good returns to day one', () => {
    const first = answer(createReviewSchedule('word', now, 'UTC'), 'good', now);
    const failedAt = at('2026-11-06T23:55:00Z');
    const again = answer(first, 'again', failedAt);
    expect(again.stage).toBe(-1);
    expect(again.phase).toBe('relearning');
    expect(again.due).toEqual({ kind: 'instant', atMs: at('2026-11-07T00:05:00Z') });
    expect(isReviewDue(again, failedAt + 599_999)).toBe(false);
    expect(isReviewDue(again, failedAt + 600_000)).toBe(true);
    expect(answer(again, 'good', failedAt + 600_000).due).toEqual({ kind: 'day', dayKey: '2026-11-08' });
  });
  it('schedules overdue reviews from the answer date, without inventing missed answers', () => {
    const first = answer(createReviewSchedule('word', now, 'UTC'), 'good', now);
    const late = answer(first, 'good', at('2027-01-01T10:00:00Z'));
    expect(late.due).toEqual({ kind: 'day', dayKey: '2027-01-04' });
    expect(late.receipts).toHaveLength(2);
  });
  it('makes exact duplicate event retries idempotent even after a later answer', () => {
    const first = answer(createReviewSchedule('word', now, 'UTC'), 'good', now, 'first');
    const later = answer(first, 'good', at('2026-11-06T10:00:00Z'), 'second');
    const retry = submitReview({ schedule: later, reviewId: 'first', answer: 'good', nowMs: now });
    expect(retry.status).toBe('duplicate');
    expect(retry.schedule).toEqual(later);
    expect(retry.schedule.receipts).toHaveLength(2);
    expect(() => submitReview({ schedule: later, reviewId: 'first', answer: 'hard', nowMs: now })).toThrow('Conflicting');
    expect(() => submitReview({ schedule: later, reviewId: 'first', answer: 'good', nowMs: now + 1 })).toThrow('Conflicting');
  });
  it('rejects early answers and clock rollback without changing progress', () => {
    const first = answer(createReviewSchedule('word', now, 'UTC'), 'good', now);
    const before = JSON.stringify(first);
    expect(() => answer(first, 'good', now + 1)).toThrow('not due');
    expect(() => answer(first, 'again', now - 1)).toThrow('rollback');
    expect(JSON.stringify(first)).toBe(before);
  });
  it.each([
    ['America/New_York', '2026-03-07T17:00:00Z', '2026-03-08', '2026-03-08T04:59:59Z', '2026-03-08T05:00:00Z'],
    ['America/New_York', '2026-10-31T16:00:00Z', '2026-11-01', '2026-11-01T03:59:59Z', '2026-11-01T04:00:00Z'],
    ['Asia/Tokyo', '2026-11-05T14:59:00Z', '2026-11-06', '2026-11-05T14:59:59Z', '2026-11-05T15:00:00Z'],
  ])('uses study-day boundaries through midnight/DST in %s', (zone, started, dueDay, before, due) => {
    const first = answer(createReviewSchedule('word', at(started), zone), 'good', at(started));
    expect(first.due).toEqual({ kind: 'day', dayKey: dueDay });
    expect(isReviewDue(first, at(before))).toBe(false);
    expect(isReviewDue(first, at(due))).toBe(true);
  });
  it('keeps a fixed study timezone across travel instead of adopting the device date', () => {
    const schedule = answer(createReviewSchedule('word', now, 'Asia/Tokyo'), 'good', now);
    expect(schedule.studyTimeZone).toBe('Asia/Tokyo');
    expect(isReviewDue(schedule, at('2026-11-05T16:00:00Z'))).toBe(true);
  });
  it.each(['2026-03-08T06:55:00Z', '2026-11-01T05:55:00Z'])('uses elapsed minutes for Again through DST at %s', started => {
    const time = at(started);
    const schedule = answer(createReviewSchedule('word', time, 'America/New_York'), 'again', time);
    expect(schedule.due).toEqual({ kind: 'instant', atMs: time + 600_000 });
    expect(isReviewDue(schedule, time + 599_999)).toBe(false);
    expect(isReviewDue(schedule, time + 600_000)).toBe(true);
  });
  it('keeps independent language/sense identities independent', () => {
    const en = createReviewSchedule('en:synthetic:bank:river', now, 'UTC');
    const ja = createReviewSchedule('ja:synthetic:生:nama', now, 'UTC');
    answer(en, 'good', now);
    expect(ja.stage).toBe(-1);
    expect(ja.receipts).toEqual([]);
  });
  it('survives serialization and refuses unknown versions rather than rescheduling', () => {
    const schedule = answer(createReviewSchedule('word', now, 'UTC'), 'good', now);
    expect(isReviewDue(JSON.parse(JSON.stringify(schedule)) as ReviewSchedule, at('2026-11-06T10:00:00Z'))).toBe(true);
    expect(schedule.modelVersion).toBe(REVIEW_MODEL_VERSION);
    expect(() => isReviewDue({ ...schedule, modelVersion: 'future' } as unknown as ReviewSchedule, now)).toThrow('version');
  });
  it('does not mutate frozen input or consult an ambient clock/randomness', () => {
    const schedule = frozen(createReviewSchedule('word', now, 'UTC'));
    const before = JSON.stringify(schedule);
    const clock = vi.spyOn(Date, 'now').mockImplementation(() => { throw new Error('ambient clock'); });
    const random = vi.spyOn(Math, 'random').mockImplementation(() => { throw new Error('random'); });
    try { answer(schedule, 'good', now); }
    finally { clock.mockRestore(); random.mockRestore(); }
    expect(JSON.stringify(schedule)).toBe(before);
  });
});
