/**
 * Hydration Cup 2.5D — vessel geometry.
 *
 * The glass is a tapered circular vessel: radius 70 at the base, 82 at the fill
 * line. Water level is derived from the volume integral of that taper, not from
 * a linear height, so 100 / 200 / 300 ml never look evenly spaced.
 *
 * Canvas coordinates match the SVG viewBox (300 × 340). 0 ml sits at
 * `BASE_Y`; the fill line at `BASE_Y - FILL_SPAN`.
 *
 * This is a visual estimate of the drawn vessel. It is not a measurement of any
 * physical cup.
 */

export const HYDRATION_CUP_BASE_Y = 289;
export const HYDRATION_CUP_FILL_SPAN = 216;
export const HYDRATION_CUP_BASE_RADIUS = 70;
export const HYDRATION_CUP_RADIUS_SPAN = 12;
export const HYDRATION_CUP_LIQUID_FLOOR_Y = 310;
export const HYDRATION_CUP_LIQUID_LEFT_X = 50;
export const HYDRATION_CUP_LIQUID_RIGHT_X = 250;
export const HYDRATION_CUP_LIQUID_CENTER_X = 150;

/** Height ↔ volume for the tapered vessel, normalised to h ∈ [0, 1]. */
function vesselVolume(height: number): number {
  return 4900 * height + 840 * height * height + 48 * height * height * height;
}

const VESSEL_VOLUME_AT_FULL = vesselVolume(1);

export function clampVolume(ml: number, capacityMl: number): number {
  const safeCapacity = Number.isFinite(capacityMl) && capacityMl > 0 ? capacityMl : 0;
  if (!Number.isFinite(ml) || ml <= 0 || safeCapacity === 0) return 0;
  return Math.min(ml, safeCapacity);
}

/** Recorded volume as a fraction of the vessel, 0…1. */
export function fillFraction(ml: number, capacityMl: number): number {
  if (!Number.isFinite(capacityMl) || capacityMl <= 0) return 0;
  return clampVolume(ml, capacityMl) / capacityMl;
}

/**
 * Geometric fill height, 0…1, solved from the volume integral so the painted
 * surface matches the volume the label claims.
 */
export function heightFraction(ml: number, capacityMl: number): number {
  const fraction = fillFraction(ml, capacityMl);
  if (fraction <= 0) return 0;
  if (fraction >= 1) return 1;
  const target = VESSEL_VOLUME_AT_FULL * fraction;
  let low = 0;
  let high = 1;
  for (let index = 0; index < 30; index += 1) {
    const mid = (low + high) / 2;
    if (vesselVolume(mid) < target) low = mid;
    else high = mid;
  }
  return (low + high) / 2;
}

/** Canvas Y of the water surface. */
export function surfaceY(ml: number, capacityMl: number): number {
  return HYDRATION_CUP_BASE_Y - HYDRATION_CUP_FILL_SPAN * heightFraction(ml, capacityMl);
}

/** Canvas X radius of the water surface ellipse. */
export function surfaceRadius(ml: number, capacityMl: number): number {
  return HYDRATION_CUP_BASE_RADIUS + HYDRATION_CUP_RADIUS_SPAN * heightFraction(ml, capacityMl);
}

/** Liquid body path. `wave` is a transient canvas-unit offset, never persisted. */
export function liquidPath(ml: number, capacityMl: number, wave = 0): string {
  const y = surfaceY(ml, capacityMl);
  return `M${HYDRATION_CUP_LIQUID_LEFT_X} ${y} Q100 ${y - wave} ${HYDRATION_CUP_LIQUID_CENTER_X} ${y} T${HYDRATION_CUP_LIQUID_RIGHT_X} ${y} L${HYDRATION_CUP_LIQUID_RIGHT_X} ${HYDRATION_CUP_LIQUID_FLOOR_Y} H${HYDRATION_CUP_LIQUID_LEFT_X} Z`;
}

/** Surface ripple path, drawn on top of the liquid body. */
export function ripplePath(ml: number, capacityMl: number, wave: number, phase: number): string {
  const y = surfaceY(ml, capacityMl);
  const radius = surfaceRadius(ml, capacityMl);
  const offset = wave * Math.sin(phase);
  return `M${HYDRATION_CUP_LIQUID_CENTER_X - radius} ${y} Q110 ${y + offset} ${HYDRATION_CUP_LIQUID_CENTER_X} ${y} T${HYDRATION_CUP_LIQUID_CENTER_X + radius} ${y}`;
}

/** True when the liquid layer would be invisible and should be skipped. */
export function isVesselEmpty(ml: number): boolean {
  return !Number.isFinite(ml) || ml < 0.01;
}
