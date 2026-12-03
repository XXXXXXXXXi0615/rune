import { describe, expect, it } from 'vitest';
import {
  HYDRATION_CUP_BASE_RADIUS,
  HYDRATION_CUP_BASE_Y,
  HYDRATION_CUP_FILL_SPAN,
  isVesselEmpty,
  liquidPath,
  ripplePath,
  surfaceRadius,
  surfaceY,
} from '@/features/home/hydrationCupGeometry';

describe('hydration cup geometry', () => {
  it('maps an empty and a full vessel to the drawn canvas', () => {
    expect(surfaceY(0, 500)).toBe(HYDRATION_CUP_BASE_Y);
    expect(surfaceRadius(0, 500)).toBe(HYDRATION_CUP_BASE_RADIUS);
    expect(surfaceY(500, 500)).toBeCloseTo(HYDRATION_CUP_BASE_Y - HYDRATION_CUP_FILL_SPAN, 6);
    expect(surfaceRadius(500, 500)).toBeCloseTo(HYDRATION_CUP_BASE_RADIUS + 12, 6);
  });

  it('clamps out-of-range and invalid volumes', () => {
    expect(surfaceY(-40, 500)).toBe(surfaceY(0, 500));
    expect(surfaceY(900, 500)).toBe(surfaceY(500, 500));
    expect(surfaceY(200, 0)).toBe(surfaceY(0, 500));
    expect(surfaceY(Number.NaN, 500)).toBe(surfaceY(0, 500));
  });

  it('rises monotonically and non-linearly, because the vessel tapers', () => {
    const levels = [0, 100, 200, 300, 400, 500].map((ml) => surfaceY(ml, 500));
    for (let index = 1; index < levels.length; index += 1) {
      expect(levels[index]).toBeLessThan(levels[index - 1]);
    }
    // Wider near the rim ⇒ the same 100 ml buys less height up there.
    const firstStep = levels[0] - levels[1];
    const lastStep = levels[4] - levels[5];
    expect(firstStep).toBeGreaterThan(lastStep);
    expect(lastStep).toBeGreaterThan(0);
  });

  it('scales with the declared capacity instead of a hard-coded 300 ml', () => {
    expect(surfaceY(250, 500)).not.toBeCloseTo(surfaceY(250, 300), 3);
    expect(surfaceY(300, 300)).toBeCloseTo(surfaceY(500, 500), 6);
  });

  it('draws the liquid body and surface ripple inside the glass', () => {
    const body = liquidPath(200, 500);
    expect(body.startsWith('M50 ')).toBe(true);
    expect(body.endsWith('H50 Z')).toBe(true);
    expect(body).toContain('L250 310');
    expect(ripplePath(200, 500, 2, 1)).toMatch(/^M[\d.]+ [\d.]+ Q110 /);
    expect(ripplePath(200, 500, 0, 0)).toContain('T');
  });

  it('treats only a truly empty draft as empty', () => {
    expect(isVesselEmpty(0)).toBe(true);
    expect(isVesselEmpty(0.004)).toBe(true);
    expect(isVesselEmpty(0.02)).toBe(false);
    expect(isVesselEmpty(Number.NaN)).toBe(true);
  });
});
