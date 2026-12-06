import { describe, expect, it } from 'vitest';
import { momentsDetailPath, readMomentsPostId, readMomentsRouteState } from './momentsRoute';

describe('moments route helpers', () => {
  it('reads the post id from the path', () => {
    expect(readMomentsPostId('/chat/moments')).toBeUndefined();
    expect(readMomentsPostId('/chat/moments/p1')).toBe('p1');
    expect(readMomentsPostId(momentsDetailPath('a b/c'))).toBe('a b/c');
    expect(readMomentsPostId('/chat/abc')).toBeUndefined();
  });

  it('accepts only a well-formed carried background that is not itself a moments route', () => {
    const bg = { pathname: '/chat/abc', search: '', hash: '', state: null };
    expect(readMomentsRouteState({ momentsBackground: bg, momentsDepth: 2 })).toEqual({ momentsBackground: bg, momentsDepth: 2 });
    expect(readMomentsRouteState({ momentsBackground: { ...bg, pathname: '/chat/moments' } }).momentsBackground).toBeUndefined();
    expect(readMomentsRouteState({ momentsBackground: 'x', momentsDepth: 0 })).toEqual({ momentsBackground: undefined, momentsDepth: undefined });
    expect(readMomentsRouteState(null)).toEqual({});
  });
});
