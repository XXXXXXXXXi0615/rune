import { describe, expect, it } from 'vitest';
import type { Anniversary, CalendarEvent, CountdownItem } from '@/types';
import type { CountdownEvent } from '@/features/countdown/countdownEngine';
import { projectAnniversaries } from './anniversaryProjection';
import { selectAnniversariesToday, selectAnniversaryProjection, selectNextAnniversary } from './anniversarySelectors';

function countdown(overrides: Partial<CountdownEvent> = {}): CountdownEvent {
  return {
    id: 'canonical-1',
    title: '相識紀念日',
    targetAt: '2023-10-15',
    timezone: 'Asia/Shanghai',
    direction: 'since',
    recurrence: { type: 'yearly' },
    includeTargetDay: false,
    showTime: false,
    pinnedToHome: true,
    createdAt: 1,
    updatedAt: 1,
    ...overrides,
  };
}

function calendar(overrides: Partial<CalendarEvent> = {}): CalendarEvent {
  return {
    id: 'calendar-1',
    type: 'event',
    date: '2023-10-15',
    title: '相識紀念日',
    completed: false,
    description: '',
    isAllDay: true,
    category: 'anniversary',
    repeat: 'yearly',
    ...overrides,
  };
}

function legacyCountdown(overrides: Partial<CountdownItem> = {}): CountdownItem {
  return {
    id: 'legacy-countdown-1',
    title: '旧纪念',
    targetDate: '2020-06-01',
    type: 'anniversary',
    color: 'gold',
    pinned: false,
    createdAt: 1,
    updatedAt: 1,
    ...overrides,
  };
}

function legacyAnniversary(overrides: Partial<Anniversary> = {}): Anniversary {
  return { id: 'legacy-anniversary-1', title: '旧周年', date: '2019-03-02', pinned: false, ...overrides };
}

describe('AnniversaryProjection — canonical calculations', () => {
  it('calculates elapsed lifetime and next occurrence independently', () => {
    const [result] = projectAnniversaries({
      asOfDate: '2026-10-15',
      countdownEvents: [countdown({ kind: 'anniversary', subjects: [{ role: 'user', identityId: 'profile-a' }] })],
      identityDirectory: [{ role: 'user', identityId: 'profile-a', status: 'active' }],
    });
    expect(result).toMatchObject({ daysElapsed: 1096, nextOccurrenceDate: '2026-10-15', daysUntilNext: 0, calculability: 'complete' });
  });

  it('handles yearly recurrence across the year boundary', () => {
    const [result] = projectAnniversaries({
      asOfDate: '2026-12-31',
      countdownEvents: [countdown({ targetAt: '2020-01-01', kind: 'anniversary', subjects: [{ role: 'agent', identityId: 'agent-a' }] })],
      identityDirectory: [{ role: 'agent', identityId: 'agent-a', status: 'active' }],
    });
    expect(result.nextOccurrenceDate).toBe('2027-01-01');
    expect(result.daysUntilNext).toBe(1);
  });

  it('uses the existing February 29 fallback contract', () => {
    const [result] = projectAnniversaries({
      asOfDate: '2025-02-27',
      countdownEvents: [countdown({ targetAt: '2024-02-29', kind: 'birthday', subjects: [{ role: 'user', identityId: 'p' }] })],
      identityDirectory: [{ role: 'user', identityId: 'p', status: 'active' }],
    });
    expect(result.nextOccurrenceDate).toBe('2025-02-28');
    expect(result.daysUntilNext).toBe(1);
  });

  it('keeps a future origin at zero elapsed and marks not-started', () => {
    const [result] = projectAnniversaries({ asOfDate: '2026-10-15', countdownEvents: [countdown({ targetAt: '2026-12-21', kind: 'important-date' })] });
    expect(result).toMatchObject({ daysElapsed: 0, nextOccurrenceDate: '2026-12-21', daysUntilNext: 67, calculability: 'partial' });
    expect(result.issues).toContain('not-started');
  });

  it('returns no next occurrence for an elapsed one-shot', () => {
    const [result] = projectAnniversaries({ asOfDate: '2026-10-15', countdownEvents: [countdown({ targetAt: '2026-10-14', recurrence: { type: 'none' }, kind: 'important-date' })] });
    expect(result).toMatchObject({ daysElapsed: 1, nextOccurrenceDate: null, daysUntilNext: null });
  });

  it('rejects impossible dates instead of rolling them forward', () => {
    const [result] = projectAnniversaries({ asOfDate: '2026-10-15', countdownEvents: [countdown({ targetAt: '2026-02-30', kind: 'anniversary' })] });
    expect(result).toMatchObject({ originDate: '2026-02-30', calculability: 'invalid', daysElapsed: null, daysUntilNext: null });
    expect(result.issues).toContain('invalid-date');
  });

  it('is stable at a DST boundary because inputs are calendar keys', () => {
    const [result] = projectAnniversaries({ asOfDate: '2026-03-08', countdownEvents: [countdown({ targetAt: '2026-03-07', recurrence: { type: 'none' }, kind: 'important-date' })] });
    expect(result.daysElapsed).toBe(1);
  });
});

describe('AnniversaryProjection — compatibility and ambiguity', () => {
  it('keeps old CountdownEvent records readable without kind or subjects', () => {
    const [result] = projectAnniversaries({ asOfDate: '2026-10-15', countdownEvents: [countdown()] });
    expect(result).toMatchObject({ kind: 'unknown', identitySubjects: [], calculability: 'partial' });
    expect(result.issues).toEqual(expect.arrayContaining(['missing-kind', 'missing-subjects']));
  });

  it('adapts a CalendarEntry and excludes soft-deleted entries', () => {
    const results = projectAnniversaries({ asOfDate: '2026-10-15', calendarEntries: [calendar(), calendar({ id: 'deleted', deletedAt: '2026-01-01' })] });
    expect(results).toHaveLength(1);
    expect(results[0]).toMatchObject({ source: 'calendar-entry', kind: 'anniversary', recurrence: 'yearly' });
  });

  it('keeps CalendarEntry with missing recurrence partial', () => {
    const [result] = projectAnniversaries({ asOfDate: '2026-10-15', calendarEntries: [calendar({ repeat: undefined })] });
    expect(result).toMatchObject({ recurrence: 'unknown', nextOccurrenceDate: null, calculability: 'partial' });
    expect(result.issues).toContain('unknown-recurrence');
  });

  it('adapts Legacy CountdownItem without inventing recurrence', () => {
    const [result] = projectAnniversaries({ asOfDate: '2026-10-15', legacyCountdownItems: [legacyCountdown()] });
    expect(result).toMatchObject({ source: 'legacy-countdown-item', eventId: 'legacy-countdown-1', kind: 'anniversary', recurrence: 'unknown' });
  });

  it('adapts Legacy Anniversary without pretending annual recurrence is known', () => {
    const [result] = projectAnniversaries({ asOfDate: '2026-10-15', legacyAnniversaries: [legacyAnniversary()] });
    expect(result).toMatchObject({ source: 'legacy-anniversary', recurrence: 'unknown', nextOccurrenceDate: null });
    expect(result.issues).toContain('legacy-recurrence-unknown');
  });

  it('has no TimeEvent input and therefore cannot double-project it', () => {
    const results = projectAnniversaries({ asOfDate: '2026-10-15', calendarEntries: [calendar({ id: 'migrated-time-event' })] });
    expect(results.map((result) => result.projectionId)).toEqual(['calendar-entry:migrated-time-event']);
  });

  it('preserves an unknown identity reference without rebinding it', () => {
    const [result] = projectAnniversaries({
      asOfDate: '2026-10-15',
      countdownEvents: [countdown({ kind: 'anniversary', subjects: [{ role: 'user', identityId: 'missing-profile' }] })],
    });
    expect(result.identitySubjects[0]).toEqual({ role: 'user', identityId: 'missing-profile', resolution: 'unknown' });
  });

  it('preserves a deleted identity reference', () => {
    const [result] = projectAnniversaries({
      asOfDate: '2026-10-15',
      countdownEvents: [countdown({ kind: 'anniversary', subjects: [{ role: 'agent', identityId: 'deleted-agent' }] })],
      identityDirectory: [{ role: 'agent', identityId: 'deleted-agent', status: 'deleted' }],
    });
    expect(result.identitySubjects[0].resolution).toBe('deleted');
    expect(result.issues).toContain('deleted-identity');
  });

  it('does not infer a profile id when subjects are missing', () => {
    const [result] = projectAnniversaries({
      asOfDate: '2026-10-15',
      countdownEvents: [countdown({ kind: 'anniversary' })],
      identityDirectory: [{ role: 'user', identityId: 'current-profile', status: 'active' }],
    });
    expect(result.identitySubjects).toEqual([]);
  });
});

describe('AnniversaryProjection — duplicates, purity, selectors', () => {
  it('flags possible cross-source duplicates but keeps both', () => {
    const results = projectAnniversaries({
      asOfDate: '2026-10-15',
      countdownEvents: [countdown({ kind: 'anniversary' })],
      calendarEntries: [calendar()],
    });
    expect(results).toHaveLength(2);
    expect(results.every((result) => result.duplicateStatus === 'possible')).toBe(true);
  });

  it('does not conflate distinct events on the same date', () => {
    const results = projectAnniversaries({
      asOfDate: '2026-10-15',
      countdownEvents: [countdown({ kind: 'anniversary', title: '相識' })],
      calendarEntries: [calendar({ title: '生日', category: 'birthday' })],
    });
    expect(results.every((result) => result.duplicateStatus === 'none')).toBe(true);
  });

  it('does not mutate any source', () => {
    const source = countdown({ kind: 'birthday', subjects: [{ role: 'user', identityId: 'p' }] });
    const before = structuredClone(source);
    projectAnniversaries({ asOfDate: '2026-10-15', countdownEvents: [source] });
    expect(source).toEqual(before);
  });

  it('does not write persistence', () => {
    localStorage.setItem('projection-sentinel', 'unchanged');
    const before = localStorage.getItem('projection-sentinel');
    projectAnniversaries({ asOfDate: '2026-10-15', countdownEvents: [countdown({ kind: 'anniversary' })] });
    expect(localStorage.getItem('projection-sentinel')).toBe(before);
  });

  it('is deterministic for identical explicit inputs', () => {
    const input = { asOfDate: '2026-10-15', countdownEvents: [countdown({ kind: 'anniversary' })] } as const;
    expect(projectAnniversaries(input)).toEqual(projectAnniversaries(input));
  });

  it('provides shared today and nearest selectors without new ownership', () => {
    const projections = selectAnniversaryProjection({
      asOfDate: '2026-10-15',
      countdownEvents: [
        countdown({ id: 'today', kind: 'anniversary' }),
        countdown({ id: 'next', targetAt: '2026-10-18', kind: 'important-date', recurrence: { type: 'none' } }),
      ],
    });
    expect(selectAnniversariesToday(projections).map((item) => item.eventId)).toEqual(['today']);
    expect(selectNextAnniversary(projections)?.eventId).toBe('today');
  });
});
