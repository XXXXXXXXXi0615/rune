import type { JudgeResult } from '../types';
export function swipeDecision(dx: number, velocity: number, width: number): JudgeResult | null {
  if (!Number.isFinite(dx) || !Number.isFinite(velocity) || !Number.isFinite(width) || width <= 0) return null;
  if (Math.abs(dx) > width * .35) return dx > 0 ? 'known' : 'unknown';
  if (Math.abs(dx) >= Math.max(56, width * .18) && Math.abs(velocity) > .65) return velocity > 0 ? 'known' : 'unknown';
  return null;
}
