import {
  type CountdownDisplay,
  type CountdownEvent,
  resolveCountdownDisplay,
} from '@/features/countdown/countdownEngine';
import type { AnniversaryProjection } from '@/features/anniversary/anniversaryProjection';

export interface HomeCountdownPresentation {
  mode: CountdownDisplay['mode'] | 'partial';
  dayCount: number | null;
  label: string;
  occurrenceDate: string | null;
  usesAnniversaryProjection: boolean;
  calculability: AnniversaryProjection['calculability'] | 'not-applicable';
  issues: readonly string[];
}

export function isAnniversaryCountdown(event: CountdownEvent): boolean {
  return event.kind === 'anniversary' || event.kind === 'birthday';
}

/**
 * Presentation-only bridge for the production Home countdown owner.
 * Ordinary countdowns retain the existing countdown formatter verbatim;
 * anniversary-domain metrics are read from the shared projection only.
 */
export function resolveHomeCountdownPresentation(
  event: CountdownEvent,
  projection: AnniversaryProjection | null,
  now: Date,
): HomeCountdownPresentation {
  if (!isAnniversaryCountdown(event) || !projection) {
    const display = resolveCountdownDisplay(event, now);
    return {
      mode: display.mode,
      dayCount: display.dayCount,
      label: display.label,
      occurrenceDate: display.nextOccurrenceAt,
      usesAnniversaryProjection: false,
      calculability: 'not-applicable',
      issues: [],
    };
  }

  if (projection.calculability === 'invalid') {
    return {
      mode: 'partial',
      dayCount: null,
      label: '日期待確認',
      occurrenceDate: null,
      usesAnniversaryProjection: true,
      calculability: projection.calculability,
      issues: projection.issues,
    };
  }

  if (projection.daysUntilNext != null && projection.nextOccurrenceDate) {
    return {
      mode: projection.daysUntilNext === 0 ? 'today' : 'upcoming',
      dayCount: projection.daysUntilNext,
      label: projection.daysUntilNext === 0 ? '今天' : `還有 ${projection.daysUntilNext} 天`,
      occurrenceDate: projection.nextOccurrenceDate,
      usesAnniversaryProjection: true,
      calculability: projection.calculability,
      issues: projection.issues,
    };
  }

  if (projection.daysElapsed != null) {
    return {
      mode: 'elapsed',
      dayCount: projection.daysElapsed,
      label: `已經過 ${projection.daysElapsed} 天`,
      occurrenceDate: projection.originDate,
      usesAnniversaryProjection: true,
      calculability: projection.calculability,
      issues: projection.issues,
    };
  }

  return {
    mode: 'partial',
    dayCount: null,
    label: '資料待確認',
    occurrenceDate: null,
    usesAnniversaryProjection: true,
    calculability: projection.calculability,
    issues: projection.issues,
  };
}
