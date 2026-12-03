import { describe, expect, it } from 'vitest';
import {
  applyHeroPresets,
  buildManifest,
  buildProject,
  clampInt,
  createDefaultSlots,
  createSlot,
  expandRect,
  getOutputDimensions,
  hotspotFromNormalized,
  measureAlphaBounds,
  normalizedFromHotspot,
  parseManifestCursorHotspots,
  parseProject,
  rectToRelative,
  relativeToRect,
  safeRect,
  sanitizeFilename,
  splitGridRects,
} from '@/features/cursor/spriteCutterMath';

describe('safeRect and relative mapping', () => {
  it('clamps a crop box to the source image', () => {
    expect(safeRect({ x: -10, y: 8, w: 400, h: 20 }, 100, 50)).toEqual({ x: 0, y: 8, w: 100, h: 20 });
    expect(safeRect({ x: 90, y: 40, w: 50, h: 50 }, 100, 50)).toEqual({ x: 90, y: 40, w: 10, h: 10 });
  });

  it('round-trips relative coordinates', () => {
    const rect = relativeToRect([0.25, 0.25, 0.5, 0.5], 200, 100);
    expect(rect).toEqual({ x: 50, y: 25, w: 100, h: 50 });
    const rel = rectToRelative(rect, 200, 100);
    expect(rel[0]).toBeCloseTo(0.25);
    expect(rel[1]).toBeCloseTo(0.25);
    expect(rel[2]).toBeCloseTo(0.5);
    expect(rel[3]).toBeCloseTo(0.5);
  });

  it('expands a box with padding without leaving the source', () => {
    expect(expandRect({ x: 10, y: 10, w: 10, h: 10 }, 8, 40, 40)).toEqual({ x: 2, y: 2, w: 26, h: 26 });
  });

  it('splits a sheet into a 2×2 grid that covers the image', () => {
    const cells = splitGridRects(100, 80, 4);
    expect(cells).toEqual([
      { x: 0, y: 0, w: 50, h: 40 },
      { x: 50, y: 0, w: 50, h: 40 },
      { x: 0, y: 40, w: 50, h: 40 },
      { x: 50, y: 40, w: 50, h: 40 },
    ]);
  });
});

describe('hotspot and output size', () => {
  it('converts normalized hotspots into pixel coordinates', () => {
    expect(hotspotFromNormalized(0, 0, 48, 48)).toEqual({ x: 0, y: 0 });
    expect(hotspotFromNormalized(1, 1, 48, 48)).toEqual({ x: 47, y: 47 });
    expect(hotspotFromNormalized(0.5, 0.5, 48, 48)).toEqual({ x: 24, y: 24 });
  });

  it('round-trips hotspot pixels through normalized values', () => {
    const { hotU, hotV } = normalizedFromHotspot(8, 3, 48, 48);
    expect(hotspotFromNormalized(hotU, hotV, 48, 48)).toEqual({ x: 8, y: 3 });
  });

  it('computes output dimensions for each size mode', () => {
    const slot = createSlot({ rect: { x: 0, y: 0, w: 20, h: 10 }, padding: 2, mode: 'source' }, 0, 100, 100);
    expect(getOutputDimensions(slot)).toEqual({ w: 24, h: 14 });
    expect(getOutputDimensions({ ...slot, mode: '48' })).toEqual({ w: 48, h: 48 });
    expect(getOutputDimensions({ ...slot, mode: 'custom', customW: 32, customH: 40 })).toEqual({ w: 32, h: 40 });
  });
});

describe('alpha bounds', () => {
  it('finds the opaque bounding box and reports border hits', () => {
    const w = 8;
    const h = 8;
    const data = new Uint8ClampedArray(w * h * 4);
    const paint = (x: number, y: number, a: number) => { data[(y * w + x) * 4 + 3] = a; };
    paint(2, 2, 255);
    paint(4, 3, 255);
    paint(3, 5, 4);
    const bounds = measureAlphaBounds(data, w, h, { x: 0, y: 0, w: 8, h: 8 }, 8);
    expect(bounds.box).toEqual({ x: 2, y: 2, w: 3, h: 2 });
    expect(bounds.count).toBe(2);
    expect(bounds.low).toBe(1);
    expect(bounds.border).toBe(0);
  });
});

describe('project and manifest', () => {
  it('builds and parses a project, remapping crops when source size changes', () => {
    const slots = createDefaultSlots(100, 100);
    const project = buildProject(slots, { name: 'sheet.png', width: 100, height: 100 }, { alphaThreshold: 8, relativeImport: true });
    expect(project.tool).toBe('Pixel Cursor Sprite Cutter');
    expect(project.slots).toHaveLength(4);
    const parsed = parseProject(JSON.parse(JSON.stringify(project)), 200, 200);
    expect(parsed.slots[0].rect.w).toBe(100);
    expect(parsed.slots[0].rect.h).toBe(100);
  });

  it('rejects a project without slots', () => {
    expect(() => parseProject({ slots: [] })).toThrow(/1 至 200/);
  });

  it('builds a manifest with cursor hotspots and omits them on particles', () => {
    const slots = createDefaultSlots(100, 100);
    const manifest = buildManifest(
      slots,
      { name: 'sheet.png', width: 100, height: 100 },
      8,
      slots.map((slot) => {
        const size = getOutputDimensions(slot);
        return { width: size.w, height: size.h, hotspot: slot.use === 'cursor' ? hotspotFromNormalized(slot.hotU, slot.hotV, size.w, size.h) : null };
      }),
    );
    expect(manifest.sprites[0].hotspot).toEqual(hotspotFromNormalized(slots[0].hotU, slots[0].hotV, 48, 48));
    expect(manifest.sprites[3].use).toBe('particle');
    expect(manifest.sprites[3].hotspot).toBeNull();
    const hotspots = parseManifestCursorHotspots(manifest);
    expect(hotspots.default).toBeTruthy();
    expect('sparkle' in hotspots).toBe(false);
  });

  it('sanitizes exported filenames', () => {
    expect(sanitizeFilename('Hero Cursor.png')).toBe('Hero-Cursor.png');
    expect(sanitizeFilename('wait')).toBe('wait.png');
  });

  it('maps hero-sheet relative boxes onto an arbitrary source size', () => {
    const mapped = applyHeroPresets(createDefaultSlots(1254, 1254), 1254, 1254);
    expect(mapped[0].rect).toEqual({ x: 185, y: 165, w: 325, h: 430 });
    expect(clampInt(3.9, 0, 10)).toBe(3);
  });
});
