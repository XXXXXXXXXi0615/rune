import { beforeEach, describe, expect, it } from 'vitest';
import {
  AVATAR_SHAPES,
  INITIAL_AVATAR_FRAME_SETTINGS,
  ROUNDED_SQUARE_RADIUS,
  buildProject,
  compatibleShapes,
  cropFromSettings,
  displayCoverScale,
  openingClass,
  parseProject,
  sanitizeSettings,
  shapeClipForOpening,
  shapeClipPath,
  shapeMaskBox,
} from './avatarFrameMath';
import {
  builtinLightningFrame,
  friendlyFrameName,
  type StoredAvatarFrame,
} from './avatarFrameApply';
import { buildDraftRecord, parseAvatarFrameDraft } from './avatarFrameDraft';
import { commitUserAvatarAppearance } from './avatarAppearance';
import { useAppStore } from '@/store/useAppStore';
import { STORAGE_KEY } from '@/store/storage';

describe('Avatar Shape v0.1 — settings contract', () => {
  it('defaults to circle and tolerates legacy settings without shape', () => {
    const legacy = { ...INITIAL_AVATAR_FRAME_SETTINGS } as Partial<typeof INITIAL_AVATAR_FRAME_SETTINGS>;
    delete legacy.shape;
    expect(sanitizeSettings(legacy).shape).toBe('circle');
    expect(sanitizeSettings({ shape: 'hexagon' as never }).shape).toBe('circle');
    for (const shape of AVATAR_SHAPES) {
      expect(sanitizeSettings({ shape }).shape).toBe(shape);
    }
  });

  it('round-trips shape through project JSON without a version bump', () => {
    const settings = sanitizeSettings({ ...INITIAL_AVATAR_FRAME_SETTINGS, shape: 'rounded-square', zoom: 1.4 });
    const project = buildProject(settings, { avatar: 'a.png', frame: null });
    const restored = parseProject(JSON.parse(JSON.stringify(project)));
    expect(restored.settings.shape).toBe('rounded-square');
    expect(restored.settings.zoom).toBe(1.4);
  });

  it('extracts display-size-independent crop ratios', () => {
    const crop = cropFromSettings({ zoom: 1.25, offsetX: -12.5, offsetY: 8, rotate: 30 });
    expect(crop).toEqual({ zoom: 1.25, offsetX: -12.5, offsetY: 8, rotate: 30 });
  });
});

describe('Avatar Shape v0.1 — mask geometry', () => {
  it('fits the shape to the opening box with a frame and to the full canvas without', () => {
    const settings = sanitizeSettings({ maskX: 50, maskY: 50, maskRX: 34, maskRY: 34 });
    expect(shapeMaskBox(settings, 256, false)).toEqual({ x: 0, y: 0, w: 256, h: 256 });
    const box = shapeMaskBox(settings, 256, true);
    expect(box.x).toBeCloseTo(256 * 0.16, 5);
    expect(box.w).toBeCloseTo(256 * 0.68, 5);
    expect(box.h).toBeCloseTo(256 * 0.68, 5);
  });

  it('builds opening-fitted CSS clips that mirror the canvas paths', () => {
    const opening = { maskX: 50, maskY: 50, maskRX: 34, maskRY: 34 };
    expect(shapeClipForOpening('circle', opening)).toBe('ellipse(34% 34% at 50% 50%)');
    expect(shapeClipForOpening('square', opening)).toBe('inset(16% 16% 16% 16%)');
    const radius = ROUNDED_SQUARE_RADIUS * 2 * 34;
    expect(shapeClipForOpening('rounded-square', opening)).toBe(`inset(16% 16% 16% 16% round ${radius}%)`);
    expect(shapeClipPath('circle')).toBe('ellipse(50% 50% at 50% 50%)');
    expect(shapeClipPath('square')).toBe('inset(0)');
  });

  it('scales a full-box cover photo onto the mask box', () => {
    expect(displayCoverScale(null)).toBe(1);
    expect(displayCoverScale({ maskRX: 34, maskRY: 34 })).toBeCloseTo(0.68, 5);
    expect(displayCoverScale({ maskRX: 50, maskRY: 50 })).toBe(1);
  });

  it('discloses compatibility instead of modifying frames', () => {
    expect(openingClass({ maskRX: 34, maskRY: 34 })).toBe('circle');
    expect(openingClass({ maskRX: 50, maskRY: 50 })).toBe('wide');
    expect(compatibleShapes({ maskRX: 34, maskRY: 34 })).toEqual(['circle']);
    expect(compatibleShapes({ maskRX: 50, maskRY: 50 })).toEqual([...AVATAR_SHAPES]);
  });
});

describe('Avatar Shape v0.1 — readable frame names', () => {
  const custom = (name: string, imageName: string): StoredAvatarFrame => ({
    id: 'custom-abc',
    kind: 'custom',
    name,
    opening: { maskX: 50, maskY: 50, maskRX: 34, maskRY: 34 },
    image: { name: imageName, mime: 'image/png', width: 256, height: 256, dataUrl: 'data:image/png;base64,AA' },
  });

  it('keeps the builtin label', () => {
    expect(friendlyFrameName(builtinLightningFrame())).toBe('內建閃電頭像框');
  });

  it('never shows a UUID or asset id as the sole name', () => {
    expect(friendlyFrameName(custom('avatar-user-3f2a9c1e-8b4d-4e6a-9f01-223344556677', 'frame.png'))).toBe('frame.png');
    expect(friendlyFrameName(custom('custom-abc', 'blob-9f8e7d6c5b4a3210'))).toBe('自訂頭像框');
    expect(friendlyFrameName(custom('我的框', 'x.png'))).toBe('我的框');
  });
});

describe('Avatar Shape v0.1 — frameless draft', () => {
  it('round-trips the none frame variant', () => {
    const record = buildDraftRecord(sanitizeSettings({ shape: 'square' }), null, { kind: 'none' });
    const parsed = parseAvatarFrameDraft(JSON.stringify(record));
    expect(parsed?.frame).toEqual({ kind: 'none' });
    expect(parsed?.settings.shape).toBe('square');
  });
});

describe('Avatar Shape v0.1 — Profile appearance commit', () => {
  beforeEach(() => {
    useAppStore.getState().updateProfile({ avatarShape: undefined, avatarCrop: undefined });
    localStorage.removeItem(STORAGE_KEY);
  });

  it('reports ok only after the durable payload reads back', () => {
    const result = commitUserAvatarAppearance({ ...INITIAL_AVATAR_FRAME_SETTINGS, shape: 'square', zoom: 1.2, offsetX: 5 });
    expect(result).toBe('ok');
    const raw = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? '{}') as { state?: { profile?: { avatarShape?: string; avatarCrop?: { zoom: number } } } };
    expect(raw.state?.profile?.avatarShape).toBe('square');
    expect(raw.state?.profile?.avatarCrop?.zoom).toBe(1.2);
    expect(useAppStore.getState().profile.avatarShape).toBe('square');
  });

  it('rolls back the official appearance when readback fails', () => {
    useAppStore.getState().updateProfile({ avatarShape: 'circle', avatarCrop: { zoom: 1, offsetX: 0, offsetY: 0, rotate: 0 } });
    const brokenStorage = { getItem: () => JSON.stringify({ state: { profile: { avatarShape: 'circle' } } }) };
    const result = commitUserAvatarAppearance({ ...INITIAL_AVATAR_FRAME_SETTINGS, shape: 'rounded-square' }, brokenStorage);
    expect(result).toBe('failed');
    expect(useAppStore.getState().profile.avatarShape).toBe('circle');
    expect(useAppStore.getState().profile.avatarCrop).toEqual({ zoom: 1, offsetX: 0, offsetY: 0, rotate: 0 });
  });

  it('survives store re-normalization (additive fields are not stripped)', async () => {
    commitUserAvatarAppearance({ ...INITIAL_AVATAR_FRAME_SETTINGS, shape: 'rounded-square', offsetY: -4 });
    const { normalizeStore } = await import('@/store/storage');
    const persisted = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? '{}') as { state?: Record<string, unknown> };
    const normalized = normalizeStore(persisted.state as never);
    expect(normalized.profile.avatarShape).toBe('rounded-square');
    expect(normalized.profile.avatarCrop?.offsetY).toBe(-4);
  });
});