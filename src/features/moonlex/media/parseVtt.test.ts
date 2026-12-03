import { describe, expect, it } from 'vitest';
import { activeCueAt, normalizeWordToken, parseVtt, splitCueTokens } from './parseVtt';

const WELL_FORMED = `WEBVTT

1
00:00:00.000 --> 00:00:03.000
The tide rises slowly

2
00:00:03.500 --> 00:00:06.000
Rune keeps every <b>new</b> word
`;

describe('parseVtt', () => {
  it('reads timed cues, strips markup and sorts by start time', () => {
    const cues = parseVtt(WELL_FORMED);
    expect(cues).toEqual([
      { start: 0, end: 3, text: 'The tide rises slowly' },
      { start: 3.5, end: 6, text: 'Rune keeps every new word' },
    ]);
  });

  it('accepts the short MM:SS.mmm timing form and comma separators', () => {
    expect(parseVtt('WEBVTT\n\n00:01,500 --> 00:04,000\nSilver moon')).toEqual([
      { start: 1.5, end: 4, text: 'Silver moon' },
    ]);
  });

  it('returns an empty list for a file without any usable timeline', () => {
    expect(parseVtt('WEBVTT\n\njust some text\nno timing here\n')).toEqual([]);
  });

  it('drops cues whose end is not after their start', () => {
    expect(parseVtt('WEBVTT\n\n00:00:05.000 --> 00:00:05.000\nBroken\n')).toEqual([]);
  });
});

describe('activeCueAt', () => {
  const cues = parseVtt(WELL_FORMED);

  it('is inclusive at the start and exclusive at the end of a cue', () => {
    expect(activeCueAt(cues, 0)?.text).toBe('The tide rises slowly');
    expect(activeCueAt(cues, 2.999)?.text).toBe('The tide rises slowly');
    expect(activeCueAt(cues, 3)).toBeNull();
    expect(activeCueAt(cues, 3.5)?.text).toBe('Rune keeps every new word');
  });

  it('reports no cue outside the timeline instead of inventing one', () => {
    expect(activeCueAt(cues, 12)).toBeNull();
    expect(activeCueAt([], 1)).toBeNull();
    expect(activeCueAt(cues, Number.NaN)).toBeNull();
  });
});

describe('subtitle tokens', () => {
  it('keeps whitespace as tokens so the original spacing can be rebuilt', () => {
    const tokens = splitCueTokens('a  b');
    expect(tokens.join('')).toBe('a  b');
    expect(tokens.filter(token => token.trim())).toEqual(['a', 'b']);
  });

  it('normalizes a token to a comparable lowercase word', () => {
    expect(normalizeWordToken('Rises,')).toBe('rises');
    expect(normalizeWordToken('don’t')).toBe('don’t');
    expect(normalizeWordToken('—')).toBe('');
  });
});
