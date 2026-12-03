import { beforeEach, describe, expect, it } from 'vitest';
import { BUILTIN_RUNE_CURSOR_PACK_ID, useRuneCursorStore, type CursorPack } from '../cursor/useRuneCursorStore';
import { importedCursorHotspot, validateCursorHotspot } from '../cursor/cursorHotspot';

const pack = (id = 'pack:test'): CursorPack => ({
  id,
  name: 'Test cursor',
  installedAt: 1,
  default: { assetId: `${id}:default`, mimeType: 'image/png', hotspotX: 4, hotspotY: 5 },
});

describe('Rune cursor canonical owner', () => {
  it('uses approved import hotspots with decoded integer bounds', () => {
    expect(importedCursorHotspot('default', 48, 48)).toEqual({ hotspotX: 0, hotspotY: 0 });
    expect(importedCursorHotspot('pointer', 1, 1)).toEqual({ hotspotX: 0, hotspotY: 0 });
    expect(importedCursorHotspot('wait', 45, 31)).toEqual({ hotspotX: 22, hotspotY: 15 });
    expect(importedCursorHotspot('wait', 44, 44)).toEqual({ hotspotX: 22, hotspotY: 22 });
    expect(importedCursorHotspot('default', 32, 32, { hotspotX: 4, hotspotY: 4 })).toEqual({ hotspotX: 4, hotspotY: 4 });
    expect(importedCursorHotspot('pointer', 48, 48, { hotspotX: 6, hotspotY: 25 })).toEqual({ hotspotX: 6, hotspotY: 25 });
    expect(() => importedCursorHotspot('pointer', 48, 48, { hotspotX: 48, hotspotY: 25 })).toThrow();
    expect(() => importedCursorHotspot('default', 0, 48)).toThrow();
    expect(() => validateCursorHotspot(48, 2, 48, 48)).toThrow();
    expect(() => validateCursorHotspot(1, -1, 48, 48)).toThrow();
  });
  beforeEach(() => useRuneCursorStore.setState({ installedPacks: {}, activePackId: BUILTIN_RUNE_CURSOR_PACK_ID }));

  it('installs, activates, resets and removes through one owner', () => {
    const value = pack();
    useRuneCursorStore.getState().installPack(value);
    expect(useRuneCursorStore.getState().setActivePack(value.id)).toBe(true);
    expect(useRuneCursorStore.getState().activePackId).toBe(value.id);
    useRuneCursorStore.getState().resetToBundledCursor();
    expect(useRuneCursorStore.getState().activePackId).toBe(BUILTIN_RUNE_CURSOR_PACK_ID);
    useRuneCursorStore.getState().setActivePack(value.id);
    useRuneCursorStore.getState().removePack(value.id);
    expect(useRuneCursorStore.getState()).toMatchObject({ installedPacks: {}, activePackId: BUILTIN_RUNE_CURSOR_PACK_ID });
  });

  it('rejects missing selection and invalid metadata', () => {
    expect(useRuneCursorStore.getState().setActivePack('missing')).toBe(false);
    expect(() => useRuneCursorStore.getState().installPack({ ...pack(), default: { ...pack().default, mimeType: 'image/jpeg' as 'image/png' } })).toThrow();
  });
});
