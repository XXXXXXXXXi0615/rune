import { formatLocalDateKey, localDateFromKey, resolveNextOccurrence } from '@/features/countdown/countdownEngine';
import type { AnniversaryProjection } from '@/features/anniversary/anniversaryProjection';

export function anniversaryOccursOnDate(projection: AnniversaryProjection, dateKey: string): boolean {
  const selected = localDateFromKey(dateKey);
  if (!selected || projection.calculability === 'invalid' || projection.recurrence === 'unknown') return false;
  const occurrence = resolveNextOccurrence(projection.originDate, { type: projection.recurrence }, selected);
  return occurrence ? formatLocalDateKey(occurrence) === dateKey : false;
}

export function selectAnniversaryPanelPrimary(
  projections: readonly AnniversaryProjection[],
  selectedDate: string,
): AnniversaryProjection | null {
  return projections.find((item) => anniversaryOccursOnDate(item, selectedDate))
    ?? projections
      .filter((item) => item.daysUntilNext != null)
      .sort((a, b) => a.daysUntilNext! - b.daysUntilNext!)[0]
    ?? projections[0]
    ?? null;
}

export type AnniversaryTemporalState = 'future' | 'today' | 'past' | 'unavailable';

export interface AnniversaryTemporalPresentation {
  state: AnniversaryTemporalState;
  label: string;
  value: string;
}

export function anniversaryRecurrenceLabel(projection: AnniversaryProjection): string {
  if (projection.recurrence === 'unknown') return '重複規則未知';
  if (projection.recurrence === 'monthly') return '每月';
  if (projection.recurrence === 'yearly') return '每年';
  if (projection.kind === 'birthday') return '單次生日';
  if (projection.kind === 'anniversary') return '單次紀念';
  return '單次事件';
}

export function anniversaryTemporalPresentation(projection: AnniversaryProjection): AnniversaryTemporalPresentation {
  if (projection.calculability === 'invalid' || projection.daysElapsed == null) {
    return { state: 'unavailable', label: '日期狀態', value: '無法計算' };
  }
  if (projection.issues.includes('not-started')) {
    return {
      state: 'future',
      label: '距離首次發生',
      value: projection.daysUntilNext == null ? '日期待確認' : projection.daysUntilNext === 0 ? '就是今天' : `${projection.daysUntilNext} 天`,
    };
  }
  if (projection.daysUntilNext === 0) return { state: 'today', label: '日期狀態', value: '就是今天' };
  return { state: 'past', label: '已經經過', value: `${projection.daysElapsed} 天` };
}

