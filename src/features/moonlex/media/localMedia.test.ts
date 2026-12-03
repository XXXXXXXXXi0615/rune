import { describe, expect, it } from 'vitest';
import {
  SUPPORTED_MEDIA_KINDS,
  classifyMediaKind,
  formatMediaError,
  formatTimecode,
  isSupportedKind,
  predictPlayback,
  predictedMimeTypes,
} from './localMedia';

describe('classifyMediaKind', () => {
  it('trusts the declared MIME type first', () => {
    expect(classifyMediaKind('clip.bin', 'video/webm')).toBe('webm');
    expect(classifyMediaKind('clip.bin', 'video/quicktime')).toBe('mov');
    expect(classifyMediaKind('clip.bin', 'video/mp4')).toBe('mp4');
  });

  it('falls back to the extension when the MIME type is missing or generic', () => {
    expect(classifyMediaKind('tide.MP4', '')).toBe('mp4');
    expect(classifyMediaKind('tide.m4v', 'video/x-m4v')).toBe('mp4');
    expect(classifyMediaKind('tide.mov', '')).toBe('mov');
    expect(classifyMediaKind('tide.webm', '')).toBe('webm');
    expect(classifyMediaKind('notes.txt', 'text/plain')).toBe('other');
  });

  it('only accepts the three authorized containers', () => {
    expect(SUPPORTED_MEDIA_KINDS).toEqual(['mp4', 'webm', 'mov']);
    expect(SUPPORTED_MEDIA_KINDS.every(kind => isSupportedKind(kind))).toBe(true);
    expect(isSupportedKind('other')).toBe(false);
  });
});

describe('predictPlayback', () => {
  it('reports the strongest answer the element gives', () => {
    const canPlayType = (type: string) => (type.includes('vp9') ? 'probably' : '');
    expect(predictPlayback(canPlayType, 'webm')).toBe('probably');
    expect(predictPlayback(() => 'maybe', 'mp4')).toBe('maybe');
    expect(predictPlayback(() => '', 'mov')).toBe('');
    expect(predictPlayback(() => 'probably', 'other')).toBe('');
  });

  it('keeps MOV prediction honest: quicktime may be unknown while the shared MP4 codec answer still applies', () => {
    // Measured on Chromium: canPlayType('video/quicktime') === '' yet the H.264 MOV decodes.
    const chromium = (type: string) => (type === 'video/quicktime' ? '' : 'probably');
    expect(predictPlayback(chromium, 'mov')).toBe('probably');
    expect(predictedMimeTypes('mov')).toContain('video/quicktime');
  });
});

describe('formatTimecode', () => {
  it('formats whole seconds and pads both fields', () => {
    expect(formatTimecode(0)).toBe('00:00');
    expect(formatTimecode(5.95)).toBe('00:05');
    expect(formatTimecode(65)).toBe('01:05');
    expect(formatTimecode(3600)).toBe('60:00');
  });

  it('never prints NaN or a negative clock', () => {
    expect(formatTimecode(Number.NaN)).toBe('00:00');
    expect(formatTimecode(-4)).toBe('00:00');
    expect(formatTimecode(Number.POSITIVE_INFINITY)).toBe('00:00');
  });
});

describe('formatMediaError', () => {
  it('names the file and the real reason for every failure kind', () => {
    expect(formatMediaError({ reason: 'unsupported-container', fileName: 'notes.txt' })).toContain('notes.txt');
    expect(formatMediaError({ reason: 'empty-file', fileName: 'a.mp4' })).toContain('空檔案');
    expect(formatMediaError({ reason: 'no-video-track', fileName: 'a.mp4' })).toContain('videoWidth = 0');
    expect(formatMediaError({ reason: 'decode-error', fileName: 'a.mov', code: 4 })).toContain('MediaError 4');
    expect(formatMediaError({ reason: 'metadata-unavailable', fileName: 'a.webm' })).toContain('中繼資料');
  });
});
