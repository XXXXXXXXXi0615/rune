import { addStudyDays, assertClock, studyDayKey } from './dailyAssignment';

export const REVIEW_MODEL_VERSION = 'moonlex-fixed-srs-1' as const;
export const REVIEW_INTERVAL_DAYS: readonly number[] = Object.freeze([1, 3, 7, 14, 30]);
export type ReviewAnswer = 'again' | 'hard' | 'good';
export type ReviewDue = { readonly kind: 'instant'; readonly atMs: number } | { readonly kind: 'day'; readonly dayKey: string };
export interface ReviewReceipt { readonly reviewId: string; readonly reviewedAtMs: number; readonly answer: ReviewAnswer }
export interface ReviewSchedule {
  readonly modelVersion: typeof REVIEW_MODEL_VERSION;
  readonly identity: string;
  readonly studyTimeZone: string;
  /** -1 means no successful fixed-interval step yet; 0..4 index the frozen ladder. */
  readonly stage: number;
  readonly phase: 'learning' | 'review' | 'relearning';
  readonly due: ReviewDue;
  readonly lastReviewAtMs: number | null;
  readonly receipts: readonly ReviewReceipt[];
}

function copySchedule(schedule: ReviewSchedule): ReviewSchedule {
  return { ...schedule, due: { ...schedule.due }, receipts: schedule.receipts.map(receipt => ({ ...receipt })) };
}

function validateSchedule(schedule: ReviewSchedule): void {
  if (schedule.modelVersion !== REVIEW_MODEL_VERSION) throw new Error('Unsupported review model version');
  if (!schedule.identity || !Number.isInteger(schedule.stage) || schedule.stage < -1 || schedule.stage > 4
    || !['learning', 'review', 'relearning'].includes(schedule.phase)) throw new Error('Invalid schedule');
  studyDayKey(0, schedule.studyTimeZone);
  if (schedule.due.kind === 'instant') assertClock(schedule.due.atMs);
  else if (schedule.due.kind === 'day') addStudyDays(schedule.due.dayKey, 0);
  else throw new Error('Invalid due kind');
  if (schedule.lastReviewAtMs !== null) assertClock(schedule.lastReviewAtMs);
}

/** Initial learning is available immediately. No legacy mastery is inferred. */
export function createReviewSchedule(identity: string, nowMs: number, studyTimeZone: string): ReviewSchedule {
  if (!identity || identity.trim() !== identity) throw new Error('Invalid vocabulary identity');
  studyDayKey(nowMs, studyTimeZone);
  return { modelVersion: REVIEW_MODEL_VERSION, identity, studyTimeZone, stage: -1, phase: 'learning', due: { kind: 'instant', atMs: nowMs }, lastReviewAtMs: null, receipts: [] };
}

export function isReviewDue(schedule: ReviewSchedule, nowMs: number): boolean {
  validateSchedule(schedule);
  assertClock(nowMs);
  if (schedule.lastReviewAtMs !== null && nowMs < schedule.lastReviewAtMs) return false;
  return schedule.due.kind === 'instant' ? nowMs >= schedule.due.atMs
    : studyDayKey(nowMs, schedule.studyTimeZone) >= schedule.due.dayKey;
}

/** Again resets the ladder and retries after 10 elapsed minutes. Hard retains
 * stage and returns next study day. Good advances one step, capped at 30 days.
 * Overdue answers schedule from the actual answer day, never from the old due.
 * Receipts make exact retry requests idempotent; L2 must commit them atomically. */
export function submitReview(input: {
  readonly schedule: ReviewSchedule; readonly reviewId: string; readonly answer: ReviewAnswer; readonly nowMs: number;
}): { readonly status: 'applied' | 'duplicate'; readonly schedule: ReviewSchedule } {
  const { schedule, reviewId, answer, nowMs } = input;
  validateSchedule(schedule);
  assertClock(nowMs);
  if (!reviewId || reviewId.trim() !== reviewId || !['again', 'hard', 'good'].includes(answer)) throw new Error('Invalid review event');
  const duplicate = schedule.receipts.find(receipt => receipt.reviewId === reviewId);
  if (duplicate) {
    if (duplicate.answer !== answer || duplicate.reviewedAtMs !== nowMs) throw new Error('Conflicting review event');
    return { status: 'duplicate', schedule: copySchedule(schedule) };
  }
  if (schedule.lastReviewAtMs !== null && nowMs < schedule.lastReviewAtMs) throw new Error('Clock rollback');
  if (!isReviewDue(schedule, nowMs)) throw new Error('Review is not due');
  const stage = answer === 'again' ? -1 : answer === 'hard' ? schedule.stage : Math.min(schedule.stage + 1, REVIEW_INTERVAL_DAYS.length - 1);
  const phase = answer === 'again' ? 'relearning' : answer === 'hard' ? schedule.phase : 'review';
  const due: ReviewDue = answer === 'again' ? { kind: 'instant', atMs: nowMs + 10 * 60 * 1000 }
    : { kind: 'day', dayKey: addStudyDays(studyDayKey(nowMs, schedule.studyTimeZone), answer === 'hard' ? 1 : REVIEW_INTERVAL_DAYS[stage]) };
  if (due.kind === 'instant') assertClock(due.atMs);
  return {
    status: 'applied', schedule: {
      ...copySchedule(schedule), stage, phase, due, lastReviewAtMs: nowMs,
      receipts: [...schedule.receipts.map(receipt => ({ ...receipt })), { reviewId, reviewedAtMs: nowMs, answer }],
    },
  };
}
