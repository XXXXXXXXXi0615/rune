/**
 * Rune Music Island — M2B motion contract.
 *
 * Pure functions and constants only: no DOM, no React, no timers.
 * Everything the island animates is derived from a single 0 → 1 progress
 * scalar, so the shape cannot drift out of step with itself.
 *
 * Values are the M2A study result (Rune Soft-Expressive), not invented here:
 * see docs/reports/rune-music-island-m2a.md §7.
 */

export const ISLAND_MOTION = {
  /** Shape tween. quart-out: fast off the mark, never passes its target. */
  durationMs: 280,
  heightFrom: 56,
  heightTo: 156,
  radiusFrom: 25,
  radiusTo: 28,
  artworkFrom: 38,
  artworkTo: 46,
  /** Expanded-only content fades in over the last 35% of the progress. */
  contentStage: 0.65,
  /** Whole-object swell, closing only. Peak dip 3.4% at ~63% of the close. */
  swellMax: 0.034,
  /** Press feedback (CSS owns this; values exported for the tests). */
  pressScale: 0.97,
  pressMs: 130,
  /** Play/pause mark morph. */
  markMs: 260,
} as const;

export function clamp01(value: number): number {
  if (!Number.isFinite(value)) return 0;
  if (value < 0) return 0;
  if (value > 1) return 1;
  return value;
}

/** 1 - (1 - t)^4. Equivalent to cubic-bezier(0.22, 1, 0.36, 1) in all but name. */
export function quartOut(t: number): number {
  const k = 1 - clamp01(t);
  return 1 - k * k * k * k;
}

export function easeInOutCubic(t: number): number {
  const k = clamp01(t);
  return k < 0.5 ? 4 * k * k * k : 1 - Math.pow(-2 * k + 2, 3) / 2;
}

/** 0 until the shape is 65% grown, then 0 → 1 over the remainder. */
export function contentStagger(progress: number): number {
  const stage = ISLAND_MOTION.contentStage;
  return clamp01((clamp01(progress) - stage) / (1 - stage));
}

/**
 * Close-only swell.
 *
 * Read off the SAME eased progress as the shape, not off a linear clock. The
 * shape is quart-out, so it covers 90% of its travel in the first 45% of the
 * time; a swell on a linear clock peaks at 63% of the time, which is after the
 * box has already collapsed — measured, that made the pill dip to 0.99 and grow
 * back 3.4% at the very end, a wobble in the dead zone rather than a gather.
 *
 * sin(pi * p) peaks at half travel and is exactly 0 at both ends, so the object
 * gathers while it is still moving and lands on precisely its resting size.
 */
export function collapseSwell(progress: number): number {
  return 1 - ISLAND_MOTION.swellMax * Math.sin(Math.PI * clamp01(progress));
}

export type MarkGeometry = {
  /** `d` for the left half of the mark. */
  left: string;
  /** `d` for the right half. */
  right: string;
  /** 0 at both ends, 1 mid-morph. Drives the rotate/scale/lean. */
  goo: number;
};

/* Both marks are the SAME two quadrilaterals; only the eight points differ.
   Pause is a pair of bars; play is that pair with the inner edges pulled to the
   middle and collapsed to a point. Wound the same way, or the halves turn
   inside out crossing. */
const PAUSE_LEFT = [6, 5, 10, 5, 10, 19, 6, 19] as const;
const PAUSE_RIGHT = [14, 5, 18, 5, 18, 19, 14, 19] as const;
/* The play triangle is the historical M1 silhouette: (8,5) → (19,12) → (8,19),
   split at x = 13.25 so both halves keep four points. */
const PLAY_LEFT = [8, 5, 13.25, 8.34, 13.25, 15.66, 8, 19] as const;
const PLAY_RIGHT = [13.25, 8.34, 19, 12, 19, 12, 13.25, 15.66] as const;

function quadPath(from: readonly number[], to: readonly number[], t: number): string {
  let d = '';
  for (let index = 0; index < 8; index += 2) {
    const x = from[index] + (to[index] - from[index]) * t;
    const y = from[index + 1] + (to[index + 1] - from[index + 1]) * t;
    d += `${index === 0 ? 'M' : 'L'}${x.toFixed(2)} ${y.toFixed(2)}`;
  }
  return `${d}Z`;
}

/**
 * @param playAmount 0 = pause bars, 1 = play triangle. Interpolated.
 */
export function markGeometry(playAmount: number): MarkGeometry {
  const t = clamp01(playAmount);
  return {
    left: quadPath(PAUSE_LEFT, PLAY_LEFT, t),
    right: quadPath(PAUSE_RIGHT, PLAY_RIGHT, t),
    goo: Math.sin(Math.PI * t),
  };
}

export function initialMarkGeometry(): MarkGeometry {
  return markGeometry(0);
}
