import { describe, expect, it } from 'vitest';
import { INITIAL_AVATAR_FRAME_SETTINGS } from './avatarFrameMath';
import {
  AVATAR_FRAME_DRAFT_KEY,
  buildDraftRecord,
  clearAvatarFrameDraft,
  isBuiltinFrameName,
  loadAvatarFrameDraft,
  parseAvatarFrameDraft,
  persistAvatarFrameDraft,
} from './avatarFrameDraft';

function memoryStorage(initial?: Record<string, string>) {
  const map = new Map<string, string>(Object.entries(initial ?? {}));
  return {
    getItem: (key: string) => map.get(key) ?? null,
    setItem: (key: string, value: string) => { map.set(key, value); },
    removeItem: (key: string) => { map.delete(key); },
    map,
  };
}

const tinyPng = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';

describe('avatarFrameDraft', () => {
  it('parses a valid draft and ignores corruption', () => {
    const draft = buildDraftRecord(
      { ...INITIAL_AVATAR_FRAME_SETTINGS, zoom: 2 },
      { name: 'me.png', mime: 'image/png', width: 1, height: 1, dataUrl: tinyPng },
      { kind: 'builtin' },
      '2026-11-15T00:00:00.000Z',
    );
    const parsed = parseAvatarFrameDraft(JSON.stringify(draft));
    expect(parsed?.settings.zoom).toBe(2);
    expect(parsed?.avatar?.name).toBe('me.png');
    expect(parsed?.frame).toEqual({ kind: 'builtin' });
    expect(parseAvatarFrameDraft('{"oops":true}')).toBeNull();
    expect(parseAvatarFrameDraft('{')).toBeNull();
    expect(parseAvatarFrameDraft({ version: 99, settings: {} })).toBeNull();
  });

  it('does not store built-in frame bytes', () => {
    const draft = buildDraftRecord(INITIAL_AVATAR_FRAME_SETTINGS, null, { kind: 'builtin' });
    const json = JSON.stringify(draft);
    expect(json).not.toContain('data:image');
    expect(json).toContain('"kind":"builtin"');
  });

  it('loads and clears through a storage adapter', () => {
    const storage = memoryStorage();
    persistAvatarFrameDraft(buildDraftRecord(INITIAL_AVATAR_FRAME_SETTINGS, null, { kind: 'builtin' }), storage);
    expect(storage.map.has(AVATAR_FRAME_DRAFT_KEY)).toBe(true);
    expect(loadAvatarFrameDraft(storage)?.frame).toEqual({ kind: 'builtin' });
    clearAvatarFrameDraft(storage);
    expect(loadAvatarFrameDraft(storage)).toBeNull();
  });

  it('falls back to settings-only when quota is exceeded', () => {
    const storage = {
      setItem: (key: string, value: string) => {
        if (value.includes('data:image')) {
          const error = new DOMException('The quota has been exceeded.', 'QuotaExceededError');
          throw error;
        }
        void key;
      },
    };
    const result = persistAvatarFrameDraft(buildDraftRecord(
      INITIAL_AVATAR_FRAME_SETTINGS,
      { name: 'big.png', mime: 'image/png', width: 1, height: 1, dataUrl: tinyPng },
      { kind: 'custom', image: { name: 'frame.png', mime: 'image/png', width: 1, height: 1, dataUrl: tinyPng } },
    ), storage);
    expect(result).toBe('settings-only');
  });

  it('recognizes both traditional and original built-in names', () => {
    expect(isBuiltinFrameName('內建閃電頭像框')).toBe(true);
    expect(isBuiltinFrameName('内置闪电头像框')).toBe(true);
    expect(isBuiltinFrameName('custom.png')).toBe(false);
  });
});
