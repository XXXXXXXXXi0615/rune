import { describe, expect, it } from 'vitest';
import {
  DEFAULT_WINDOW_WIDTH,
  FULL_OVERVIEW_BREAKPOINT,
  MAX_WINDOW_WIDTH,
  MIN_WINDOW_MAX_HEIGHT,
  MIN_WINDOW_WIDTH,
  clampGeometry,
  clampMaxHeight,
  clampWidth,
  defaultMaxHeightFor,
  maxWidthFor,
  parseGeometry,
  resizeGeometry,
  serializeGeometry,
  supportsFreeWindowViewport,
} from './windowGeometry';

const DESKTOP = { width: 1440, height: 900 };

describe('windowGeometry — width bounds', () => {
  it('keeps minimum, default and presentation breakpoint as separate contracts', () => {
    expect(MIN_WINDOW_WIDTH).toBe(380);
    expect(DEFAULT_WINDOW_WIDTH).toBe(406);
    expect(FULL_OVERVIEW_BREAKPOINT).toBe(480);
    expect(MAX_WINDOW_WIDTH).toBe(720);
    expect(clampWidth(200, DESKTOP.width)).toBe(MIN_WINDOW_WIDTH);
    expect(clampWidth(DEFAULT_WINDOW_WIDTH, DESKTOP.width)).toBe(406);
    expect(clampWidth(2000, DESKTOP.width)).toBe(MAX_WINDOW_WIDTH);
  });

  it('never exceeds the viewport minus the gutter', () => {
    expect(maxWidthFor(1024)).toBe(MAX_WINDOW_WIDTH);
    expect(maxWidthFor(768)).toBe(MAX_WINDOW_WIDTH);
    expect(clampWidth(900, 800)).toBe(MAX_WINDOW_WIDTH);
    expect(clampWidth(500, 360)).toBe(336);
  });
});

describe('windowGeometry — height cap bounds', () => {
  it('mirrors the 72dvh ceiling', () => {
    expect(defaultMaxHeightFor(900)).toBe(648);
    expect(defaultMaxHeightFor(768)).toBe(553);
  });

  it('clamps to the 420px floor and the safe viewport edge', () => {
    expect(clampMaxHeight(200, 900, 80)).toBe(MIN_WINDOW_MAX_HEIGHT);
    expect(clampMaxHeight(500, 900, 80)).toBe(500);
    expect(clampMaxHeight(2000, 900, 80)).toBe(808);
    expect(clampMaxHeight(2000, 900, 500)).toBe(388);
    // A window near the bottom edge can never keep a cap that would overflow.
    expect(clampMaxHeight(2000, 900, 860)).toBe(28);
  });
});

describe('windowGeometry — persistence payload', () => {
  it('reads a legacy { x, y } payload with default size', () => {
    expect(parseGeometry('{"x":120,"y":80}', DESKTOP)).toEqual({
      x: 120,
      y: 80,
      width: DEFAULT_WINDOW_WIDTH,
      maxHeight: null,
    });
  });

  it('reads an extended payload and clamps out-of-range fields', () => {
    expect(parseGeometry('{"x":12,"y":80,"width":620,"maxHeight":400}', DESKTOP)).toEqual({
      x: 12,
      y: 80,
      width: 620,
      maxHeight: 420,
    });
    expect(parseGeometry('{"x":12,"y":80,"width":99999,"maxHeight":1}', DESKTOP)).toEqual({
      x: 12,
      y: 80,
      width: MAX_WINDOW_WIDTH,
      maxHeight: MIN_WINDOW_MAX_HEIGHT,
    });
  });

  it('ignores invalid size fields without losing position', () => {
    expect(parseGeometry('{"x":12,"y":80,"width":"wide","maxHeight":null}', DESKTOP)).toEqual({
      x: 12,
      y: 80,
      width: DEFAULT_WINDOW_WIDTH,
      maxHeight: null,
    });
    expect(parseGeometry('{"x":12,"y":80,"width":1e999,"maxHeight":-4}', DESKTOP)).toEqual({
      x: 12,
      y: 80,
      width: DEFAULT_WINDOW_WIDTH,
      maxHeight: null,
    });
  });

  it('rejects payloads without a finite x/y (falls back to default placement)', () => {
    expect(parseGeometry(null, DESKTOP)).toBeNull();
    expect(parseGeometry('not json', DESKTOP)).toBeNull();
    expect(parseGeometry('{"x":12}', DESKTOP)).toBeNull();
    expect(parseGeometry('{"x":null,"y":80}', DESKTOP)).toBeNull();
    expect(parseGeometry('{"x":12,"y":"80"}', DESKTOP)).toBeNull();
  });

  it('omits default size fields so untouched users keep the legacy payload', () => {
    expect(serializeGeometry({ x: 10, y: 20, width: DEFAULT_WINDOW_WIDTH, maxHeight: null })).toBe('{"x":10,"y":20}');
    expect(serializeGeometry({ x: 10, y: 20, width: 800, maxHeight: 400 })).toBe('{"x":10,"y":20,"width":720,"maxHeight":420}');
    expect(serializeGeometry({ x: 10, y: 20, width: 800, maxHeight: null })).toBe('{"x":10,"y":20,"width":720}');
  });

  it('round-trips a resized geometry', () => {
    const geometry = { x: 96, y: 64, width: 700, maxHeight: 420 };
    expect(parseGeometry(serializeGeometry(geometry), DESKTOP)).toEqual(geometry);
  });

  it('clamps legacy coordinates without rewriting persistence', () => {
    expect(parseGeometry('{"x":9999,"y":9999,"width":620,"maxHeight":700}', DESKTOP)).toEqual({
      x: 808, y: 188, width: 620, maxHeight: 700,
    });
    expect(parseGeometry('{"x":-40,"y":-20}', DESKTOP)).toEqual({
      x: 12, y: 12, width: DEFAULT_WINDOW_WIDTH, maxHeight: null,
    });
  });

  it('re-clamps geometry deterministically after viewport resize', () => {
    expect(clampGeometry({ x: 900, y: 500, width: 620, maxHeight: 700 }, { width: 800, height: 600 }))
      .toEqual({ x: 168, y: 12, width: 620, maxHeight: 576 });
  });

  it('uses an explicit small-viewport fallback without claiming free-mode safety', () => {
    expect(supportsFreeWindowViewport({ width: 404, height: 444 })).toBe(true);
    expect(supportsFreeWindowViewport({ width: 403, height: 444 })).toBe(false);
    expect(supportsFreeWindowViewport({ width: 800, height: 443 })).toBe(false);
    expect(parseGeometry('{"x":100,"y":100}', { width: 360, height: 400 })).toEqual({
      x: 12, y: 100, width: 336, maxHeight: null,
    });
  });

  it('sanitizes non-finite serialization and preserves legacy omission rules', () => {
    expect(serializeGeometry({ x: Number.NaN, y: Number.POSITIVE_INFINITY, width: -1, maxHeight: Number.NaN }))
      .toBe('{"x":0,"y":0}');
  });
});

describe('windowGeometry — corner resize projection', () => {
  const FREE = { x: 120, y: 64, width: DEFAULT_WINDOW_WIDTH, maxHeight: null };

  it('drives the width from dx inside the frozen 380 – 720 contract', () => {
    expect(resizeGeometry(FREE, { dx: 100, dy: 0 }, DESKTOP))
      .toEqual({ x: 120, y: 64, width: 506, maxHeight: null });
    expect(resizeGeometry(FREE, { dx: -100, dy: 0 }, DESKTOP).width).toBe(MIN_WINDOW_WIDTH);
    expect(resizeGeometry(FREE, { dx: 2000, dy: 0 }, DESKTOP).width).toBe(MAX_WINDOW_WIDTH);
  });

  it('drives the height cap from dy, starting at the frozen 72dvh default', () => {
    expect(resizeGeometry(FREE, { dx: 0, dy: -100 }, DESKTOP))
      .toEqual({ x: 120, y: 64, width: DEFAULT_WINDOW_WIDTH, maxHeight: 548 });
    expect(resizeGeometry(FREE, { dx: 0, dy: -2000 }, DESKTOP).maxHeight).toBe(MIN_WINDOW_MAX_HEIGHT);
    // 900 − y(64) − 12: the bottom edge stops at the viewport margin.
    expect(resizeGeometry(FREE, { dx: 0, dy: 2000 }, DESKTOP).maxHeight).toBe(824);
  });

  it('keeps the payload shape for a horizontal-only gesture', () => {
    expect(resizeGeometry(FREE, { dx: 80, dy: 0 }, DESKTOP).maxHeight).toBeNull();
    expect(resizeGeometry({ ...FREE, maxHeight: 500 }, { dx: 80, dy: 0 }, DESKTOP).maxHeight).toBe(500);
    expect(resizeGeometry({ ...FREE, maxHeight: 500 }, { dx: 0, dy: 100 }, DESKTOP).maxHeight).toBe(600);
  });

  it('anchors the top-left corner and slides the box left instead of overflowing the right margin', () => {
    expect(resizeGeometry(FREE, { dx: 120, dy: 40 }, DESKTOP))
      .toMatchObject({ x: 120, y: 64, width: 526 });
    const cornered = resizeGeometry({ ...FREE, x: 1000 }, { dx: 200, dy: 0 }, DESKTOP);
    expect(cornered).toEqual({ x: 822, y: 64, width: 606, maxHeight: null });
    expect(cornered.x + cornered.width).toBe(DESKTOP.width - 12);
  });

  it('keeps the bottom edge inside the viewport margin without moving the window up', () => {
    const lower = resizeGeometry({ ...FREE, y: 300 }, { dx: 0, dy: 2000 }, DESKTOP);
    expect(lower).toEqual({ x: 120, y: 300, width: DEFAULT_WINDOW_WIDTH, maxHeight: 588 });
    expect(lower.maxHeight).not.toBeNull();
    expect(lower.y + (lower.maxHeight ?? 0)).toBe(DESKTOP.height - 12);
  });

  it('treats a non-finite pointer delta as a dead gesture, never a resize', () => {
    expect(resizeGeometry(FREE, { dx: Number.NaN, dy: Number.POSITIVE_INFINITY }, DESKTOP)).toEqual(FREE);
    expect(resizeGeometry({ ...FREE, maxHeight: 500 }, { dx: Number.NEGATIVE_INFINITY, dy: Number.NaN }, DESKTOP))
      .toEqual({ ...FREE, maxHeight: 500 });
  });
});
