import { describe, expect, it } from 'vitest';
import { hydrationStatusCopy } from './hydrationStatusCopy';

describe('hydrationStatusCopy', () => {
  it('uses Traditional Chinese for the empty state', () => {
    expect(hydrationStatusCopy(0)).toBe('今天還沒有喝水');
    expect(hydrationStatusCopy(-1)).toBe('今天還沒有喝水');
    expect(hydrationStatusCopy(Number.NaN)).toBe('今天還沒有喝水');
  });

  it('reports intake without an overdose warning past 1000 ml', () => {
    expect(hydrationStatusCopy(250)).toBe('已喝 250 ml');
    expect(hydrationStatusCopy(1000)).toBe('已喝 1000 ml');
    expect(hydrationStatusCopy(1212)).toBe('已喝 1212 ml');
    expect(hydrationStatusCopy(2000)).toBe('已喝 2000 ml');
    expect(hydrationStatusCopy(1212)).not.toMatch(/過量|过量|不足/);
  });
});
