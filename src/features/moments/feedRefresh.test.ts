import { describe, expect, it } from 'vitest';
import { newPostsLabel, pullPhaseFor, pullTravel, PULL_REFRESH_MAX, PULL_REFRESH_THRESHOLD, unseenPostIds } from './feedRefresh';
import type { MomentPost } from './domain';

const post = (id: string) => ({ id }) as MomentPost;

describe('feed refresh model', () => {
  it('applies resistance and never exceeds the cap', () => {
    expect(pullTravel(-20)).toBe(0);
    expect(pullTravel(40)).toBeLessThan(40);
    expect(pullTravel(10_000)).toBeLessThanOrEqual(PULL_REFRESH_MAX);
    expect(pullTravel(80)).toBeGreaterThan(pullTravel(40));
  });
  it('arms once the threshold is reached and reports refreshing first', () => {
    expect(pullPhaseFor(0, false)).toBe('idle');
    expect(pullPhaseFor(PULL_REFRESH_THRESHOLD - 1, false)).toBe('pulling');
    expect(pullPhaseFor(PULL_REFRESH_THRESHOLD, false)).toBe('armed');
    expect(pullPhaseFor(0, true)).toBe('refreshing');
  });
  it('counts only posts missing from the seen set', () => {
    expect(unseenPostIds([post('a'), post('b'), post('c')], new Set(['b']))).toEqual(['a', 'c']);
    expect(newPostsLabel(3)).toBe('有 3 則新貼文');
  });
});
