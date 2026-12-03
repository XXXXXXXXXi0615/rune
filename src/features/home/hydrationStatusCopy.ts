/**
 * Capsule ② hydration status line.
 * Presentation only — totals still come from useHydrationStore.
 */
export function hydrationStatusCopy(totalMl: number): string {
  if (!Number.isFinite(totalMl) || totalMl <= 0) return '今天還沒有喝水';
  return `已喝 ${Math.round(totalMl)} ml`;
}
