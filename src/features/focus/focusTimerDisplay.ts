import type { FocusTimerMode } from '@/components/focus/types';
import { COUNTUP_MAX_SECONDS } from '@/features/focus/focusRuntimeConstants';

type TimerDisplaySource = {
  timerMode: FocusTimerMode;
  remainingSeconds: number;
  elapsedFocusSeconds: number;
};

/** Seconds a timer face should show: elapsed for 正計時, remaining for countdown. */
export function focusDisplaySeconds(source: TimerDisplaySource): number {
  switch (source.timerMode) {
    case 'countup': return Math.max(0, Math.floor(source.elapsedFocusSeconds));
    case 'countdown': return Math.max(0, Math.floor(source.remainingSeconds));
  }
}

/** MM:SS below one hour, H:MM:SS at or above one hour. */
export function formatFocusClock(seconds: number): string {
  const safe = Math.max(0, Math.floor(seconds));
  const hours = Math.floor(safe / 3600);
  const minutes = Math.floor((safe % 3600) / 60);
  const rest = safe % 60;
  const mmss = `${String(minutes).padStart(2, '0')}:${String(rest).padStart(2, '0')}`;
  return hours > 0 ? `${String(hours).padStart(2, '0')}:${mmss}` : mmss;
}

export function isCountupCapped(source: Pick<TimerDisplaySource, 'timerMode' | 'elapsedFocusSeconds'>): boolean {
  return source.timerMode === 'countup' && source.elapsedFocusSeconds >= COUNTUP_MAX_SECONDS;
}

/** Human duration for records: 「1 小時 2 分 3 秒」. */
export function formatRecordedDuration(seconds: number): string {
  const safe = Math.max(0, Math.floor(seconds));
  const hours = Math.floor(safe / 3600);
  const minutes = Math.floor((safe % 3600) / 60);
  const rest = safe % 60;
  if (hours) return `${hours} 小時 ${minutes} 分`;
  if (minutes) return `${minutes} 分 ${rest} 秒`;
  return `${rest} 秒`;
}

/** Tight settlement tiles: no spaces, 時 instead of 小時, so values stay fully readable at 320px. */
export function formatCompactDuration(seconds: number): string {
  const safe = Math.max(0, Math.floor(seconds));
  const hours = Math.floor(safe / 3600);
  const minutes = Math.floor((safe % 3600) / 60);
  const rest = safe % 60;
  if (hours) return minutes ? `${hours}時${minutes}分` : `${hours}時`;
  if (minutes) return rest ? `${minutes}分${rest}秒` : `${minutes}分`;
  return `${rest}秒`;
}

export const COUNTUP_RECORD_ONLY_NOTE = '正計時 · 僅記錄，不計月露';
