import { describe, expect, it } from 'vitest';
import { isFatalMapLoadError } from './mapLoadError';

describe('isFatalMapLoadError', () => {
  it('keeps startup tile failures recoverable and other load errors fatal', () => {
    expect(isFatalMapLoadError({ tile: { id: '0/0/0' }, error: new Error('tile') })).toBe(false);
    expect(isFatalMapLoadError({ error: new Error('style') })).toBe(true);
    expect(isFatalMapLoadError({ tile: undefined, error: new Error('worker') })).toBe(true);
  });
});
