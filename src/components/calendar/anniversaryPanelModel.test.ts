import { describe, expect, it } from 'vitest';
import type { AnniversaryProjection } from '@/features/anniversary/anniversaryProjection';
import { anniversaryOccursOnDate, anniversaryRecurrenceLabel, anniversaryTemporalPresentation, selectAnniversaryPanelPrimary } from './anniversaryPanelModel';

const base: AnniversaryProjection = {
  projectionId: 'countdown-event:a', eventId: 'a', source: 'countdown-event', ownership: 'canonical',
  kind: 'anniversary', title: '相識紀念日', originDate: '2020-02-29', nextOccurrenceDate: '2027-02-28',
  daysElapsed: 2400, daysUntilNext: 136, recurrence: 'yearly', identitySubjects: [], pinnedToHome: false,
  calculability: 'complete', duplicateStatus: 'none', issues: [],
};

describe('anniversary panel model', () => {
  it('delegates yearly leap-day occurrence semantics to the countdown engine', () => {
    expect(anniversaryOccursOnDate(base, '2027-02-28')).toBe(true);
    expect(anniversaryOccursOnDate(base, '2027-03-01')).toBe(false);
  });

  it('does not invent an occurrence for unknown recurrence', () => {
    expect(anniversaryOccursOnDate({ ...base, recurrence: 'unknown', calculability: 'partial' }, '2027-02-28')).toBe(false);
  });

  it('prefers an event occurring on selectedDate without changing today-based metrics', () => {
    const nearer = { ...base, projectionId: 'countdown-event:b', eventId: 'b', title: '較近事件', originDate: '2026-10-20', recurrence: 'none' as const, daysUntilNext: 5 };
    expect(selectAnniversaryPanelPrimary([nearer, base], '2027-02-28')?.eventId).toBe('a');
    expect(selectAnniversaryPanelPrimary([nearer, base], '2026-10-15')?.eventId).toBe('b');
  });

  it('does not describe a future event as elapsed zero', () => {
    const future = { ...base, originDate: '2026-11-10', recurrence: 'none' as const, daysElapsed: 0, daysUntilNext: 26, nextOccurrenceDate: '2026-11-10', issues: ['not-started' as const] };
    expect(anniversaryTemporalPresentation(future)).toEqual({ state: 'future', label: '距離首次發生', value: '26 天' });
  });

  it('labels stored one-shot birthday and anniversary rules without inventing recurrence', () => {
    expect(anniversaryRecurrenceLabel({ ...base, kind: 'birthday', recurrence: 'none' })).toBe('單次生日');
    expect(anniversaryRecurrenceLabel({ ...base, recurrence: 'none' })).toBe('單次紀念');
    expect(anniversaryRecurrenceLabel(base)).toBe('每年');
  });
});

