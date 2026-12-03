import { describe, expect, it } from 'vitest';
import {
  BUILTIN_DRINKS,
  clampRatio,
  defaultDrinks,
  findDrink,
  formatHydrationMl,
  hydrateVolume,
  mergeDrinks,
} from './hydrationDrinks';

describe('hydrationDrinks', () => {
  it('uses the agreed default ratios', () => {
    const ratios = Object.fromEntries(BUILTIN_DRINKS.map((drink) => [drink.id, drink.ratioPercent]));
    expect(ratios).toEqual({
      water: 100,
      tea: 90,
      coffee: 80,
      milk: 85,
      yogurt: 85,
      juice: 90,
      beer: 50,
    });
  });

  it('hydrates volume by the frozen ratio and never exceeds the raw amount at 100%', () => {
    expect(hydrateVolume(240, 80)).toBe(192);
    expect(hydrateVolume(240, 50)).toBe(120);
    expect(hydrateVolume(241, 80)).toBe(193);
    expect(hydrateVolume(150, 100)).toBe(150);
    expect(hydrateVolume(0, 80)).toBe(0);
    expect(hydrateVolume(200, Number.NaN)).toBe(200);
  });

  it('clamps editable ratios to 0–100', () => {
    expect(clampRatio(-4)).toBe(0);
    expect(clampRatio(140)).toBe(100);
    expect(clampRatio(87.4)).toBe(87);
  });

  it('merges saved custom drinks and ratio edits without dropping builtins', () => {
    const drinks = mergeDrinks([
      { id: 'coffee', ratioPercent: 70 },
      { id: 'custom:abc', label: '  氣泡水  ', color: '#99ccff', ratioPercent: 95 },
    ]);
    expect(drinks).toHaveLength(8);
    expect(findDrink(drinks, 'coffee').ratioPercent).toBe(70);
    expect(findDrink(drinks, 'water').ratioPercent).toBe(100);
    expect(findDrink(drinks, 'custom:abc')).toMatchObject({ label: '氣泡水', custom: true, ratioPercent: 95 });
  });

  it('formats totals with a thousands separator', () => {
    expect(formatHydrationMl(1212)).toBe('1,212');
    expect(formatHydrationMl(2000)).toBe('2,000');
  });
});
