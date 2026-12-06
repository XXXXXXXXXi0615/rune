import { describe, expect, it } from 'vitest';
import {
  DEFAULT_MOMENTS_ORB_PLACEMENT,
  MOMENTS_ORB_DRAG_THRESHOLD,
  MOMENTS_ORB_SIZE,
  MOMENTS_ORB_STORAGE_KEY,
  clampMomentsOrbPoint,
  computeMomentsOrbBounds,
  exceedsDragThreshold,
  momentsOrbPlacementToPoint,
  readMomentsOrbPlacement,
  snapMomentsOrbToEdge,
  writeMomentsOrbPlacement,
} from '@/components/chat/momentsOrbPlacement';

function memoryStorage(initial: Record<string, string> = {}) {
  const data = new Map(Object.entries(initial));
  return {
    getItem: (key: string) => data.get(key) ?? null,
    setItem: (key: string, value: string) => { data.set(key, value); },
    dump: () => Object.fromEntries(data),
  };
}

const bounds = computeMomentsOrbBounds({
  pane: { left: 0, top: 0, right: 390, bottom: 844 },
  headerBottom: 80,
  composerTop: 740,
  layout: 'phone',
})!;

describe('moments orb drag threshold', () => {
  it('treats up to 6px of travel as a tap and anything beyond as a drag', () => {
    expect(MOMENTS_ORB_DRAG_THRESHOLD).toBe(6);
    expect(exceedsDragThreshold(0, 0)).toBe(false);
    expect(exceedsDragThreshold(3, 4)).toBe(false);
    expect(exceedsDragThreshold(6, 0)).toBe(false);
    expect(exceedsDragThreshold(0, -6)).toBe(false);
    expect(exceedsDragThreshold(6, 1)).toBe(true);
    expect(exceedsDragThreshold(-5, 5)).toBe(true);
  });
});

describe('moments orb bounds', () => {
  it('keeps the orb inside the pane, below the header and above the composer', () => {
    expect(bounds.minX).toBe(8);
    expect(bounds.maxX).toBe(390 - 8 - MOMENTS_ORB_SIZE);
    expect(bounds.minY).toBe(90); // header bottom + 10
    expect(bounds.maxY).toBe(740 - 12 - MOMENTS_ORB_SIZE);
    expect(clampMomentsOrbPoint({ x: -50, y: 10 }, bounds)).toEqual({ x: bounds.minX, y: bounds.minY });
    expect(clampMomentsOrbPoint({ x: 999, y: 999 }, bounds)).toEqual({ x: bounds.maxX, y: bounds.maxY });
  });

  it('stays inside a desktop pane that starts to the right of the rail and sidebar', () => {
    const desktop = computeMomentsOrbBounds({
      pane: { left: 340, top: 0, right: 1440, bottom: 900 },
      headerBottom: 70,
      composerTop: 800,
      layout: 'desktop',
    })!;
    expect(desktop.minX).toBe(340 + 16);
    expect(desktop.maxX).toBe(1440 - 16 - MOMENTS_ORB_SIZE);
  });

  it('never inverts the vertical band, and returns null when nothing is laid out', () => {
    const squeezed = computeMomentsOrbBounds({
      pane: { left: 0, top: 0, right: 390, bottom: 300 },
      headerBottom: 200,
      composerTop: 220,
      layout: 'phone',
    })!;
    expect(squeezed.maxY).toBe(squeezed.minY);
    expect(computeMomentsOrbBounds({
      pane: { left: 0, top: 0, right: 40, bottom: 300 },
      headerBottom: 50,
      composerTop: 220,
      layout: 'phone',
    })).toBeNull();
  });

  it('grows upward with the composer: relative y follows the band, not a fixed pixel', () => {
    const resting = momentsOrbPlacementToPoint(DEFAULT_MOMENTS_ORB_PLACEMENT, bounds);
    expect(resting).toEqual({ x: bounds.maxX, y: bounds.maxY });
    const taller = computeMomentsOrbBounds({
      pane: { left: 0, top: 0, right: 390, bottom: 844 },
      headerBottom: 80,
      composerTop: 640,
      layout: 'phone',
    })!;
    expect(momentsOrbPlacementToPoint(DEFAULT_MOMENTS_ORB_PLACEMENT, taller).y).toBe(taller.maxY);
    expect(taller.maxY).toBeLessThan(bounds.maxY);
  });
});

describe('moments orb edge snap', () => {
  it('snaps to the nearest side', () => {
    const mid = (bounds.minX + bounds.maxX) / 2;
    expect(snapMomentsOrbToEdge({ x: mid - 1, y: 300 }, bounds).side).toBe('left');
    expect(snapMomentsOrbToEdge({ x: mid + 1, y: 300 }, bounds).side).toBe('right');
    expect(snapMomentsOrbToEdge({ x: bounds.minX, y: 300 }, bounds).side).toBe('left');
  });

  it('stores y as a 0..1 fraction of the band and clamps strays', () => {
    expect(snapMomentsOrbToEdge({ x: 10, y: bounds.minY }, bounds)).toEqual({ side: 'left', y: 0 });
    expect(snapMomentsOrbToEdge({ x: 300, y: bounds.maxY }, bounds)).toEqual({ side: 'right', y: 1 });
    const halfway = snapMomentsOrbToEdge({ x: 300, y: (bounds.minY + bounds.maxY) / 2 }, bounds);
    expect(halfway.y).toBeCloseTo(0.5, 5);
    expect(snapMomentsOrbToEdge({ x: 300, y: 5000 }, bounds).y).toBe(1);
    expect(snapMomentsOrbToEdge({ x: 300, y: -5000 }, bounds).y).toBe(0);
  });

  it('round-trips a placement through its pixel position', () => {
    const placement = { side: 'left' as const, y: 0.25 };
    const point = momentsOrbPlacementToPoint(placement, bounds);
    expect(point.x).toBe(bounds.minX);
    const back = snapMomentsOrbToEdge(point, bounds);
    expect(back.side).toBe('left');
    expect(back.y).toBeCloseTo(0.25, 5);
  });
});

describe('moments orb persistence', () => {
  it('uses the versioned key and defaults to resting on the right', () => {
    expect(MOMENTS_ORB_STORAGE_KEY).toBe('rune.chat.momentsOrb.v1');
    expect(readMomentsOrbPlacement(memoryStorage(), 'phone')).toEqual({ side: 'right', y: 1 });
    expect(readMomentsOrbPlacement(null, 'desktop')).toEqual({ side: 'right', y: 1 });
  });

  it('stores phone and desktop separately', () => {
    const storage = memoryStorage();
    writeMomentsOrbPlacement(storage, 'phone', { side: 'left', y: 0.4 });
    writeMomentsOrbPlacement(storage, 'desktop', { side: 'right', y: 0.1 });
    expect(readMomentsOrbPlacement(storage, 'phone')).toEqual({ side: 'left', y: 0.4 });
    expect(readMomentsOrbPlacement(storage, 'desktop')).toEqual({ side: 'right', y: 0.1 });
    writeMomentsOrbPlacement(storage, 'phone', { side: 'right', y: 0.9 });
    expect(readMomentsOrbPlacement(storage, 'desktop')).toEqual({ side: 'right', y: 0.1 });
    expect(JSON.parse(storage.dump()[MOMENTS_ORB_STORAGE_KEY]).v).toBe(1);
  });

  it('ignores corrupt, foreign-version or out-of-range data', () => {
    expect(readMomentsOrbPlacement(memoryStorage({ [MOMENTS_ORB_STORAGE_KEY]: '{nope' }), 'phone')).toEqual(DEFAULT_MOMENTS_ORB_PLACEMENT);
    expect(readMomentsOrbPlacement(memoryStorage({ [MOMENTS_ORB_STORAGE_KEY]: JSON.stringify({ v: 2, phone: { side: 'left', y: 0.2 } }) }), 'phone')).toEqual(DEFAULT_MOMENTS_ORB_PLACEMENT);
    expect(readMomentsOrbPlacement(memoryStorage({ [MOMENTS_ORB_STORAGE_KEY]: JSON.stringify({ v: 1, phone: { side: 'middle', y: 0.2 } }) }), 'phone')).toEqual(DEFAULT_MOMENTS_ORB_PLACEMENT);
    expect(readMomentsOrbPlacement(memoryStorage({ [MOMENTS_ORB_STORAGE_KEY]: JSON.stringify({ v: 1, phone: { side: 'left', y: 7 } }) }), 'phone')).toEqual({ side: 'left', y: 1 });
  });

  it('survives a storage that throws', () => {
    const broken = { getItem: () => { throw new Error('blocked'); }, setItem: () => { throw new Error('full'); } };
    expect(readMomentsOrbPlacement(broken, 'phone')).toEqual(DEFAULT_MOMENTS_ORB_PLACEMENT);
    expect(() => writeMomentsOrbPlacement(broken, 'phone', { side: 'left', y: 0.5 })).not.toThrow();
  });
});
