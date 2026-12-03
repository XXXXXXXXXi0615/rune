import { describe, expect, it } from 'vitest';
import {
  INITIAL_AVATAR_FRAME_SETTINGS,
  PROJECT_SCHEMA,
  PROJECT_VERSION,
  buildProject,
  clampNum,
  detectOpeningFromAlpha,
  ellipseForSize,
  parseProject,
  sanitizeSettings,
} from './avatarFrameMath';

function ellipseAlpha(size: number, cx: number, cy: number, rx: number, ry: number) {
  const data = new Uint8ClampedArray(size * size * 4);
  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      const inside = ((x - cx) / rx) ** 2 + ((y - cy) / ry) ** 2 <= 1;
      data[(y * size + x) * 4 + 3] = inside ? 0 : 255;
    }
  }
  return data;
}

describe('avatarFrameMath', () => {
  it('clamps and sanitizes settings', () => {
    const s = sanitizeSettings({ zoom: 99, rotate: -400, offsetX: -999, maskRX: 0, background: 'neon' as never, outputSize: 777 as never });
    expect(s.zoom).toBe(4);
    expect(s.rotate).toBe(-180);
    expect(s.offsetX).toBe(-100);
    expect(s.maskRX).toBe(1);
    expect(s.background).toBe('checker');
    expect(s.outputSize).toBe(512);
    expect(clampNum(Number.NaN, 0, 1)).toBe(0);
  });

  it('detects a centered transparent opening', () => {
    const data = ellipseAlpha(512, 256, 256, 120, 140);
    const result = detectOpeningFromAlpha(data, 512);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.maskX).toBeCloseTo(50, 0);
    expect(result.maskY).toBeCloseTo(50, 0);
    expect(result.maskRX).toBeGreaterThan(15);
    expect(result.maskRY).toBeGreaterThan(20);
    expect(result.maskRX).toBeLessThan(30);
    expect(result.maskRY).toBeLessThan(32);
  });

  it('rejects an opaque center', () => {
    const data = new Uint8ClampedArray(512 * 512 * 4);
    for (let i = 3; i < data.length; i += 4) data[i] = 255;
    expect(detectOpeningFromAlpha(data, 512)).toEqual({ ok: false, reason: 'opaque-center' });
  });

  it('round-trips a project and rejects a bad schema', () => {
    const project = buildProject({ ...INITIAL_AVATAR_FRAME_SETTINGS, zoom: 1.4 }, { avatar: 'a.png', frame: '內建閃電頭像框' });
    expect(project.schema).toBe(PROJECT_SCHEMA);
    expect(project.version).toBe(PROJECT_VERSION);
    expect(parseProject(JSON.parse(JSON.stringify(project))).settings.zoom).toBe(1.4);
    expect(() => parseProject({ schema: 'nope', version: 1, settings: {} })).toThrow(/不支援/);
  });

  it('maps mask percentages onto a canvas', () => {
    const e = ellipseForSize({ ...INITIAL_AVATAR_FRAME_SETTINGS, maskX: 50, maskY: 25, maskRX: 25, maskRY: 10 }, 200);
    expect(e).toEqual({ cx: 100, cy: 50, rx: 50, ry: 20 });
  });
});
