import { useCallback, useEffect, useRef, useState } from 'react';
import { subscribeDailyCheckInCompleted } from '@/features/tideclock/dailyCheckInEvents';

/**
 * Observatory Motion Capsule — confirmation phase machine.
 *
 * `pending` and `confirmed` are the only resting states and are always derived
 * from the canonical check-in record (`deriveCheckInDayPresentation().reported`).
 * `morph` and `seal` are transient and start ONLY from the post-commit
 * `subscribeDailyCheckInCompleted` event, which `clockIn()` emits after the
 * store write and the MoonDew settlement have already committed.
 *
 * Consequences of that wiring:
 * - the animation can never start before the receipt exists (no fake success);
 * - it never replays on reload, because reload does not emit;
 * - a repeated / blocked `clockIn()` never replays, because it returns early
 *   through `canClockIn` and never emits;
 * - next-day rollover drops the transient state because the capsule is keyed on
 *   the local date, so a new day mounts a fresh instance instead of inheriting
 *   yesterday's animation state.
 *
 * This is pure presentation. It never writes, delays, gates or reads the store,
 * and it never blocks the real check-in action.
 */

export type ObservatoryPhase = 'pending' | 'morph' | 'seal' | 'confirmed';

/**
 * Phase timings in ms. Total budget is 1000ms, inside the 800–1500ms brief.
 * Values stay coarse on purpose: they sit on the Rune motion surface intent.
 */
const MORPH_MS = 320;
const SEAL_MS = 760;
const SETTLE_MS = 1000;

const REDUCED_MOTION_QUERY = '(prefers-reduced-motion: reduce)';

export function useIsReducedMotion(): boolean {
  const [reduced, setReduced] = useState<boolean>(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return false;
    return window.matchMedia(REDUCED_MOTION_QUERY).matches;
  });

  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return;
    const query = window.matchMedia(REDUCED_MOTION_QUERY);
    const onChange = () => setReduced(query.matches);
    onChange();
    query.addEventListener('change', onChange);
    return () => query.removeEventListener('change', onChange);
  }, []);

  return reduced;
}

export interface ObservatoryConfirmationResult {
  /** Current visual phase. `morph`/`seal` are transient; the rest are resting. */
  phase: ObservatoryPhase;
  /** True only while the transient confirmation sequence is running. */
  confirming: boolean;
  /** Under `prefers-reduced-motion: reduce` — states swap instantly, no morph. */
  reducedMotion: boolean;
}

export function useObservatoryConfirmation(reported: boolean): ObservatoryConfirmationResult {
  const reducedMotion = useIsReducedMotion();
  const [sequence, setSequence] = useState<ObservatoryPhase | null>(null);
  const reportedRef = useRef(reported);
  const timersRef = useRef<number[]>([]);

  const clearTimers = useCallback(() => {
    for (const id of timersRef.current) window.clearTimeout(id);
    timersRef.current = [];
  }, []);

  // Keep the "already reported" guard current without re-subscribing. A ref
  // write is safe here — no state is written inside an effect.
  useEffect(() => {
    reportedRef.current = reported;
  }, [reported]);

  // Unmount cleanup: timers and the subscription both leave with the component.
  useEffect(() => clearTimers, [clearTimers]);

  useEffect(() => {
    // Exactly one subscription per mount, removed on unmount — no duplicate
    // listeners accumulate across re-renders.
    const unsubscribe = subscribeDailyCheckInCompleted(() => {
      if (reportedRef.current) return; // already reported: never replay
      clearTimers();
      // Reduced motion is a static switch: no transient phase is entered.
      if (reducedMotion) return;
      setSequence('morph');
      timersRef.current = [
        window.setTimeout(() => setSequence('seal'), MORPH_MS),
        window.setTimeout(() => setSequence('confirmed'), SEAL_MS),
        window.setTimeout(() => setSequence(null), SETTLE_MS),
      ];
    });
    return unsubscribe;
  }, [clearTimers, reducedMotion]);

  const resting: ObservatoryPhase = reported ? 'confirmed' : 'pending';

  return {
    phase: sequence ?? resting,
    confirming: sequence !== null,
    reducedMotion,
  };
}
