/** Pure geometry, project JSON, and opening detection for the avatar-frame studio. */

import type { AvatarCrop, AvatarShape } from '@/types';

export type { AvatarCrop, AvatarShape };

export const PROJECT_SCHEMA = 'creative-asset-studio/avatar-project';
export const PROJECT_VERSION = 1;
export const OUTPUT_SIZES = [128, 256, 512, 1024] as const;
export type AvatarFrameOutputSize = (typeof OUTPUT_SIZES)[number];
export type AvatarFrameBackground = 'checker' | 'white' | 'black' | 'grey';

export const AVATAR_SHAPES: readonly AvatarShape[] = ['circle', 'square', 'rounded-square'];
export const AVATAR_SHAPE_LABELS: Record<AvatarShape, string> = {
  circle: '圓形',
  square: '方形',
  'rounded-square': '圓角方形',
};
/** Corner radius of the rounded-square mask, as a fraction of the mask box edge. */
export const ROUNDED_SQUARE_RADIUS = 0.22;

export const AVATAR_FRAME_RANGES = {
  zoom: { min: 0.35, max: 4, step: 0.01 },
  rotate: { min: -180, max: 180, step: 1 },
  offsetX: { min: -100, max: 100, step: 0.1 },
  offsetY: { min: -100, max: 100, step: 0.1 },
  maskX: { min: 0, max: 100, step: 0.1 },
  maskY: { min: 0, max: 100, step: 0.1 },
  maskRX: { min: 1, max: 50, step: 0.1 },
  maskRY: { min: 1, max: 50, step: 0.1 },
} as const;

export interface AvatarFrameSettings {
  zoom: number;
  rotate: number;
  offsetX: number;
  offsetY: number;
  maskX: number;
  maskY: number;
  maskRX: number;
  maskRY: number;
  guide: boolean;
  background: AvatarFrameBackground;
  outputSize: AvatarFrameOutputSize;
  shape: AvatarShape;
}

export const INITIAL_AVATAR_FRAME_SETTINGS: AvatarFrameSettings = {
  zoom: 1,
  rotate: 0,
  offsetX: 0,
  offsetY: 0,
  maskX: 50,
  maskY: 50,
  maskRX: 34,
  maskRY: 34,
  guide: true,
  background: 'checker',
  outputSize: 512,
  shape: 'circle',
};

export const BUILTIN_FRAME_LABEL = '內建閃電頭像框';

export function clampNum(value: number, min: number, max: number): number {
  if (!Number.isFinite(value)) return min;
  return Math.max(min, Math.min(max, value));
}

export function sanitizeSettings(input: Partial<AvatarFrameSettings> | null | undefined): AvatarFrameSettings {
  const src = input && typeof input === 'object' ? input : {};
  const background: AvatarFrameBackground = src.background === 'white' || src.background === 'black' || src.background === 'grey'
    ? src.background
    : 'checker';
  const outputSize = OUTPUT_SIZES.includes(src.outputSize as AvatarFrameOutputSize)
    ? (src.outputSize as AvatarFrameOutputSize)
    : 512;
  const shape: AvatarShape = AVATAR_SHAPES.includes(src.shape as AvatarShape) ? (src.shape as AvatarShape) : 'circle';
  return {
    zoom: clampNum(Number(src.zoom), AVATAR_FRAME_RANGES.zoom.min, AVATAR_FRAME_RANGES.zoom.max),
    rotate: clampNum(Number(src.rotate), AVATAR_FRAME_RANGES.rotate.min, AVATAR_FRAME_RANGES.rotate.max),
    offsetX: clampNum(Number(src.offsetX), AVATAR_FRAME_RANGES.offsetX.min, AVATAR_FRAME_RANGES.offsetX.max),
    offsetY: clampNum(Number(src.offsetY), AVATAR_FRAME_RANGES.offsetY.min, AVATAR_FRAME_RANGES.offsetY.max),
    maskX: clampNum(Number(src.maskX), AVATAR_FRAME_RANGES.maskX.min, AVATAR_FRAME_RANGES.maskX.max),
    maskY: clampNum(Number(src.maskY), AVATAR_FRAME_RANGES.maskY.min, AVATAR_FRAME_RANGES.maskY.max),
    maskRX: clampNum(Number(src.maskRX), AVATAR_FRAME_RANGES.maskRX.min, AVATAR_FRAME_RANGES.maskRX.max),
    maskRY: clampNum(Number(src.maskRY), AVATAR_FRAME_RANGES.maskRY.min, AVATAR_FRAME_RANGES.maskRY.max),
    guide: src.guide !== false,
    background,
    outputSize,
    shape,
  };
}

export function cropFromSettings(settings: Partial<AvatarFrameSettings> | null | undefined): AvatarCrop {
  const sanitized = sanitizeSettings(settings);
  return { zoom: sanitized.zoom, offsetX: sanitized.offsetX, offsetY: sanitized.offsetY, rotate: sanitized.rotate };
}

/** Opening class drives shape compatibility hints; legacy frames stay unmodified. */
export function openingClass(opening: { maskRX: number; maskRY: number }): 'circle' | 'wide' {
  return Math.max(opening.maskRX, opening.maskRY) >= 45 ? 'wide' : 'circle';
}

/** Shapes a frame opening can show without the mask being constrained by the opening. */
export function compatibleShapes(opening: { maskRX: number; maskRY: number }): AvatarShape[] {
  return openingClass(opening) === 'wide' ? [...AVATAR_SHAPES] : ['circle'];
}

export interface MaskBox { x: number; y: number; w: number; h: number }

/**
 * Shape mask box in canvas pixels. With a frame the shape fits the opening box
 * (and is intersected with the opening ellipse by the renderer); without a
 * frame it fills the whole canvas.
 */
export function shapeMaskBox(settings: AvatarFrameSettings, size: number, hasFrame: boolean): MaskBox {
  if (!hasFrame) return { x: 0, y: 0, w: size, h: size };
  const { cx, cy, rx, ry } = ellipseForSize(settings, size);
  return { x: cx - rx, y: cy - ry, w: rx * 2, h: ry * 2 };
}

export function traceShapePath(ctx: CanvasRenderingContext2D, shape: AvatarShape, box: MaskBox): void {
  const { x, y, w, h } = box;
  ctx.beginPath();
  if (shape === 'circle') {
    ctx.ellipse(x + w / 2, y + h / 2, w / 2, h / 2, 0, 0, Math.PI * 2);
  } else if (shape === 'square') {
    ctx.rect(x, y, w, h);
  } else {
    const r = Math.min(w, h) * ROUNDED_SQUARE_RADIUS;
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  }
}

/** CSS clip-path for the shape span whose own box equals the mask box. */
export function shapeClipPath(shape: AvatarShape): string {
  if (shape === 'circle') return 'ellipse(50% 50% at 50% 50%)';
  if (shape === 'square') return 'inset(0)';
  return `inset(0 round ${ROUNDED_SQUARE_RADIUS * 100}%)`;
}

/**
 * Shape clip expressed in full-avatar-box percentages, fitted to a frame
 * opening. Composed under the opening ellipse clip it yields the exact
 * intersection the canvas renderer produces.
 */
export function shapeClipForOpening(
  shape: AvatarShape,
  opening: { maskX: number; maskY: number; maskRX: number; maskRY: number },
): string {
  if (shape === 'circle') {
    return `ellipse(${opening.maskRX}% ${opening.maskRY}% at ${opening.maskX}% ${opening.maskY}%)`;
  }
  const top = opening.maskY - opening.maskRY;
  const right = 100 - (opening.maskX + opening.maskRX);
  const bottom = 100 - (opening.maskY + opening.maskRY);
  const left = opening.maskX - opening.maskRX;
  if (shape === 'square') return `inset(${top}% ${right}% ${bottom}% ${left}%)`;
  const radius = ROUNDED_SQUARE_RADIUS * 2 * Math.min(opening.maskRX, opening.maskRY);
  return `inset(${top}% ${right}% ${bottom}% ${left}% round ${radius}%)`;
}

/**
 * Uniform photo scale that turns a full-box `object-fit: cover` image into the
 * canvas cover of the mask box. Exact for square mask boxes (every circular
 * opening); a disclosed approximation for extreme photo aspects inside
 * elliptical openings.
 */
export function displayCoverScale(opening: { maskRX: number; maskRY: number } | null): number {
  if (!opening) return 1;
  return Math.max(opening.maskRX, opening.maskRY) * 2 / 100;
}

export type OpeningDetection =
  | { ok: true; maskX: number; maskY: number; maskRX: number; maskRY: number }
  | { ok: false; reason: 'opaque-center' };

/** Estimate an ellipse from a square alpha buffer (default 512), same heuristic as the original HTML tool. */
export function detectOpeningFromAlpha(data: Uint8ClampedArray, size = 512, threshold = 24): OpeningDetection {
  if (data.length < size * size * 4 || size < 2) return { ok: false, reason: 'opaque-center' };
  const opaque = (px: number, py: number) => data[(py * size + px) * 4 + 3] > threshold;
  const cx = Math.floor(size / 2);
  const cy = Math.floor(size / 2);
  if (opaque(cx, cy)) return { ok: false, reason: 'opaque-center' };
  let left = cx, right = cx, top = cy, bottom = cy;
  while (left > 0 && !opaque(left, cy)) left -= 1;
  while (right < size - 1 && !opaque(right, cy)) right += 1;
  while (top > 0 && !opaque(cx, top)) top -= 1;
  while (bottom < size - 1 && !opaque(cx, bottom)) bottom += 1;
  return {
    ok: true,
    maskX: (left + right) / (size * 2) * 100,
    maskY: (top + bottom) / (size * 2) * 100,
    maskRX: clampNum((right - left) / (size * 2) * 100 - 1.2, AVATAR_FRAME_RANGES.maskRX.min, AVATAR_FRAME_RANGES.maskRX.max),
    maskRY: clampNum((bottom - top) / (size * 2) * 100 - 1.2, AVATAR_FRAME_RANGES.maskRY.min, AVATAR_FRAME_RANGES.maskRY.max),
  };
}

export interface AvatarFrameProject {
  schema: typeof PROJECT_SCHEMA;
  version: typeof PROJECT_VERSION;
  settings: AvatarFrameSettings;
  references: { avatar: string | null; frame: string | null };
  warning: string;
}

export const PROJECT_WARNING = '圖片檔案本身未包含於 JSON。重新打開需單獨匯入頭像和自訂頭像框。';

export function buildProject(settings: AvatarFrameSettings, references: { avatar: string | null; frame: string | null }): AvatarFrameProject {
  return {
    schema: PROJECT_SCHEMA,
    version: PROJECT_VERSION,
    settings: sanitizeSettings(settings),
    references: {
      avatar: references.avatar ? String(references.avatar).slice(0, 200) : null,
      frame: references.frame ? String(references.frame).slice(0, 200) : null,
    },
    warning: PROJECT_WARNING,
  };
}

export function parseProject(raw: unknown): AvatarFrameProject {
  if (!raw || typeof raw !== 'object') throw new Error('專案不是有效的 JSON。');
  const data = raw as Partial<AvatarFrameProject>;
  if (data.schema !== PROJECT_SCHEMA || data.version !== PROJECT_VERSION || !data.settings || typeof data.settings !== 'object') {
    throw new Error('不支援的 Project 版本。');
  }
  const refs = data.references && typeof data.references === 'object' ? data.references : { avatar: null, frame: null };
  return buildProject(data.settings, {
    avatar: typeof refs.avatar === 'string' ? refs.avatar : null,
    frame: typeof refs.frame === 'string' ? refs.frame : null,
  });
}

/** Later: compose a PNG blob and hand it to a Rune avatar installer. Not wired in v1. */
export function ellipseForSize(settings: AvatarFrameSettings, size: number) {
  return {
    cx: settings.maskX / 100 * size,
    cy: settings.maskY / 100 * size,
    rx: settings.maskRX / 100 * size,
    ry: settings.maskRY / 100 * size,
  };
}
