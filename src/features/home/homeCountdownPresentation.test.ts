import { describe, expect, it } from 'vitest';
import { selectAnniversaryProjection } from '@/features/anniversary/anniversarySelectors';
import type { CountdownEvent } from '@/features/countdown/countdownEngine';
import {
  isAnniversaryCountdown,
  resolveHomeCountdownPresentation,
} from '@/components/home/homeCountdownPresentation';

const now = new Date(2026, 9, 15, 12);

function event(overrides: Partial<CountdownEvent> = {}): CountdownEvent {
  return {
    id: 'event-1',
    title: '相識紀念日',
    targetAt: '2020-10-20',
    timezone: 'Asia/Shanghai',
    direction: 'auto',
    recurrence: { type: 'yearly' },
    kind: 'anniversary',
    subjects: [{ role: 'user', identityId: 'user-1' }],
    includeTargetDay: false,
    showTime: false,
    pinnedToHome: true,
    createdAt: 1,
    updatedAt: 1,
    ...overrides,
  };
}

function projectionFor(value: CountdownEvent, asOfDate = '2026-10-15') {
  return selectAnniversaryProjection({
    asOfDate,
    countdownEvents: [value],
    identityDirectory: [{ role: 'user', identityId: 'user-1', status: 'active' }],
  })[0];
}

describe('homeCountdownPresentation', () => {
  it('recognises only anniversary and birthday domain events', () => {
    expect(isAnniversaryCountdown(event({ kind: 'anniversary' }))).toBe(true);
    expect(isAnniversaryCountdown(event({ kind: 'birthday' }))).toBe(true);
    expect(isAnniversaryCountdown(event({ kind: 'important-date' }))).toBe(false);
    expect(isAnniversaryCountdown(event({ kind: undefined }))).toBe(false);
  });

  it('uses shared yearly projection metrics instead of countdown direction', () => {
    const value = event({ direction: 'since' });
    expect(resolveHomeCountdownPresentation(value, projectionFor(value), now)).toMatchObject({
      mode: 'upcoming',
      dayCount: 5,
      label: '還有 5 天',
      occurrenceDate: '2026-10-20',
      usesAnniversaryProjection: true,
    });
  });

  it('keeps days elapsed separate when a one-shot anniversary has passed', () => {
    const value = event({ targetAt: '2026-10-10', recurrence: { type: 'none' } });
    expect(resolveHomeCountdownPresentation(value, projectionFor(value), now)).toMatchObject({
      mode: 'elapsed',
      dayCount: 5,
      label: '已經過 5 天',
      occurrenceDate: '2026-10-10',
    });
  });

  it('preserves leap-day fallback from the shared projection', () => {
    const value = event({ kind: 'birthday', targetAt: '2020-02-29' });
    const result = resolveHomeCountdownPresentation(
      value,
      projectionFor(value, '2027-02-27'),
      new Date(2027, 1, 27, 12),
    );
    expect(result).toMatchObject({ dayCount: 1, occurrenceDate: '2027-02-28' });
  });

  it('shows today from the shared selector contract', () => {
    const value = event({ targetAt: '2020-10-15' });
    expect(resolveHomeCountdownPresentation(value, projectionFor(value), now)).toMatchObject({
      mode: 'today', dayCount: 0, label: '今天', occurrenceDate: '2026-10-15',
    });
  });

  it('does not fabricate a date for an invalid anniversary record', () => {
    const value = event({ targetAt: '2026-02-31' });
    expect(resolveHomeCountdownPresentation(value, projectionFor(value), now)).toMatchObject({
      mode: 'partial',
      dayCount: null,
      occurrenceDate: null,
      calculability: 'invalid',
      issues: expect.arrayContaining(['invalid-date']),
    });
  });

  it('preserves partial identity status without guessing', () => {
    const value = event({ subjects: [{ role: 'agent', identityId: 'deleted-agent' }] });
    const projection = selectAnniversaryProjection({ asOfDate: '2026-10-15', countdownEvents: [value] })[0];
    expect(resolveHomeCountdownPresentation(value, projection, now)).toMatchObject({
      mode: 'upcoming',
      calculability: 'partial',
      issues: expect.arrayContaining(['unknown-identity']),
    });
  });

  it('retains the ordinary countdown formatter unchanged', () => {
    const value = event({ kind: undefined, title: '旅行倒數', targetAt: '2026-10-20', recurrence: { type: 'none' } });
    expect(resolveHomeCountdownPresentation(value, null, now)).toEqual({
      mode: 'upcoming',
      dayCount: 5,
      label: '還有 5 天',
      occurrenceDate: '2026-10-20',
      usesAnniversaryProjection: false,
      calculability: 'not-applicable',
      issues: [],
    });
  });
});
