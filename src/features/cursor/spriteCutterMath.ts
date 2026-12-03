export type Rect = { x: number; y: number; w: number; h: number };
export type SpriteUse = 'cursor' | 'particle';
export type SizeMode = 'source' | '32' | '40' | '48' | '64' | 'custom';
export type Sampling = 'nearest' | 'smooth';
export type CursorSlotId = 'default' | 'pointer' | 'wait';

export const CURSOR_SLOT_IDS: readonly CursorSlotId[] = ['default', 'pointer', 'wait'];
export const SIZE_MODES: readonly SizeMode[] = ['source', '32', '40', '48', '64', 'custom'];
export const PROJECT_TOOL = 'Pixel Cursor Sprite Cutter';
export const PROJECT_VERSION = 2;

export interface SpriteSlot {
  id: string;
  name: string;
  filename: string;
  use: SpriteUse;
  rect: Rect;
  relative: [number, number, number, number];
  mode: SizeMode;
  customW: number;
  customH: number;
  padding: number;
  sampling: Sampling;
  hotU: number;
  hotV: number;
}

export interface CutterSourceMeta {
  name: string;
  width: number;
  height: number;
  mime?: string;
  sizeBytes?: number;
}

export interface CutterProject {
  tool: typeof PROJECT_TOOL;
  version: typeof PROJECT_VERSION;
  source: CutterSourceMeta | null;
  settings: {
    alphaThreshold: number;
    relativeImport: boolean;
  };
  slots: SpriteSlot[];
}

export interface CutterManifestSprite {
  id: string;
  name: string;
  filename: string;
  sourceCrop: { x: number; y: number; width: number; height: number };
  output: { width: number; height: number };
  padding: number;
  sampling: Sampling;
  hotspot: { x: number; y: number } | null;
  use: SpriteUse;
}

export interface CutterManifest {
  tool: typeof PROJECT_TOOL;
  version: typeof PROJECT_VERSION;
  source: CutterSourceMeta | null;
  alphaThresholdForInspectionOnly: number;
  sprites: CutterManifestSprite[];
}

export const DEFAULT_SLOT_PRESETS: Array<Pick<SpriteSlot, 'id' | 'name' | 'filename' | 'use'> & { relative: [number, number, number, number]; hot: [number, number] }> = [
  { id: 'default', name: 'Default Cursor', filename: 'hero-cursor-default.png', use: 'cursor', relative: [0, 0, 0.5, 0.5], hot: [0.17, 0.07] },
  { id: 'pointer', name: 'Pointer Cursor', filename: 'hero-cursor-pointer.png', use: 'cursor', relative: [0.5, 0, 0.5, 0.5], hot: [0.91, 0.55] },
  { id: 'wait', name: 'Wait Cursor', filename: 'hero-cursor-wait.png', use: 'cursor', relative: [0, 0.5, 0.5, 0.5], hot: [0.5, 0.5] },
  { id: 'sparkle', name: 'Sparkle Particle', filename: 'hero-cursor-sparkle.png', use: 'particle', relative: [0.5, 0.5, 0.5, 0.5], hot: [0.5, 0.5] },
];

/** Relative crop boxes from the 1254×1254 hero sheet; mapped to any source size. */
export const HERO_SHEET_PRESETS: Array<{ id: string; relative: [number, number, number, number]; hot: [number, number] }> = [
  { id: 'default', relative: [185 / 1254, 165 / 1254, 325 / 1254, 430 / 1254], hot: [0.17, 0.07] },
  { id: 'pointer', relative: [585 / 1254, 55 / 1254, 635 / 1254, 590 / 1254], hot: [0.91, 0.55] },
  { id: 'wait', relative: [100 / 1254, 645 / 1254, 610 / 1254, 570 / 1254], hot: [0.5, 0.5] },
  { id: 'sparkle', relative: [720 / 1254, 765 / 1254, 465 / 1254, 390 / 1254], hot: [0.5, 0.5] },
];

export const ALPHA_THRESHOLDS = [0, 8, 16, 32] as const;

export function clampInt(value: number, min: number, max: number): number {
  const n = Number.isFinite(value) ? Math.trunc(value) : min;
  return Math.max(min, Math.min(max, n));
}

export function clamp01(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.max(0, Math.min(1, value));
}

export function safeRect(rect: Rect, sourceW: number, sourceH: number): Rect {
  if (sourceW < 1 || sourceH < 1) return { x: 0, y: 0, w: 1, h: 1 };
  const x = clampInt(rect.x, 0, sourceW - 1);
  const y = clampInt(rect.y, 0, sourceH - 1);
  return {
    x,
    y,
    w: clampInt(rect.w, 1, sourceW - x),
    h: clampInt(rect.h, 1, sourceH - y),
  };
}

export function relativeToRect(relative: [number, number, number, number], sourceW: number, sourceH: number): Rect {
  return safeRect({
    x: Math.round(relative[0] * sourceW),
    y: Math.round(relative[1] * sourceH),
    w: Math.max(1, Math.round(relative[2] * sourceW)),
    h: Math.max(1, Math.round(relative[3] * sourceH)),
  }, sourceW, sourceH);
}

export function rectToRelative(rect: Rect, sourceW: number, sourceH: number): [number, number, number, number] {
  if (sourceW < 1 || sourceH < 1) return [0, 0, 1, 1];
  return [rect.x / sourceW, rect.y / sourceH, rect.w / sourceW, rect.h / sourceH];
}

export function expandRect(rect: Rect, pad: number, sourceW: number, sourceH: number): Rect {
  return safeRect({ x: rect.x - pad, y: rect.y - pad, w: rect.w + pad * 2, h: rect.h + pad * 2 }, sourceW, sourceH);
}

export function splitGridRects(sourceW: number, sourceH: number, count = 4): Rect[] {
  const cols = 2;
  const rows = Math.ceil(count / cols);
  const cellW = Math.floor(sourceW / cols);
  const cellH = Math.floor(sourceH / rows);
  return Array.from({ length: count }, (_, i) => {
    const col = i % cols;
    const row = Math.floor(i / cols);
    const x = col * cellW;
    const y = row * cellH;
    return safeRect({
      x,
      y,
      w: col === cols - 1 ? sourceW - x : cellW,
      h: row === rows - 1 ? sourceH - y : cellH,
    }, sourceW, sourceH);
  });
}

export function getOutputDimensions(slot: Pick<SpriteSlot, 'mode' | 'rect' | 'padding' | 'customW' | 'customH'>): { w: number; h: number } {
  if (slot.mode === 'source') {
    return {
      w: clampInt(slot.rect.w + slot.padding * 2, 1, 8192),
      h: clampInt(slot.rect.h + slot.padding * 2, 1, 8192),
    };
  }
  if (slot.mode === 'custom') {
    return { w: clampInt(slot.customW, 1, 2048), h: clampInt(slot.customH, 1, 2048) };
  }
  const n = clampInt(Number(slot.mode) || 48, 1, 2048);
  return { w: n, h: n };
}

export function hotspotFromNormalized(hotU: number, hotV: number, outW: number, outH: number): { x: number; y: number } {
  return {
    x: clampInt(Math.round(clamp01(hotU) * Math.max(outW - 1, 0)), 0, Math.max(outW - 1, 0)),
    y: clampInt(Math.round(clamp01(hotV) * Math.max(outH - 1, 0)), 0, Math.max(outH - 1, 0)),
  };
}

export function normalizedFromHotspot(x: number, y: number, outW: number, outH: number): { hotU: number; hotV: number } {
  return {
    hotU: outW <= 1 ? 0 : clamp01(x / (outW - 1)),
    hotV: outH <= 1 ? 0 : clamp01(y / (outH - 1)),
  };
}

export interface AlphaBounds {
  box: Rect | null;
  count: number;
  low: number;
  border: number;
}

/** Bounding box of pixels whose alpha is greater than `threshold`, within `rect`. */
export function measureAlphaBounds(data: Uint8ClampedArray, sourceW: number, sourceH: number, rect: Rect, threshold: number): AlphaBounds {
  const r = safeRect(rect, sourceW, sourceH);
  const t = clampInt(threshold, 0, 255);
  let count = 0;
  let low = 0;
  let border = 0;
  let bx = sourceW;
  let by = sourceH;
  let ex = -1;
  let ey = -1;
  const x1 = r.x + r.w;
  const y1 = r.y + r.h;
  for (let y = r.y; y < y1; y++) {
    for (let x = r.x; x < x1; x++) {
      const a = data[(y * sourceW + x) * 4 + 3];
      if (a > 0 && a <= t) low++;
      if (a > t) {
        count++;
        if (x < bx) bx = x;
        if (y < by) by = y;
        if (x > ex) ex = x;
        if (y > ey) ey = y;
        if (x === r.x || x === x1 - 1 || y === r.y || y === y1 - 1) border++;
      }
    }
  }
  return { box: count ? { x: bx, y: by, w: ex - bx + 1, h: ey - by + 1 } : null, count, low, border };
}

export function createSlot(partial: Partial<SpriteSlot> = {}, index = 0, sourceW = 0, sourceH = 0): SpriteSlot {
  const preset = DEFAULT_SLOT_PRESETS[index] ?? {
    id: `sprite-${index + 1}`,
    name: `Sprite ${index + 1}`,
    filename: `sprite-${index + 1}.png`,
    use: 'cursor' as const,
    relative: [0, 0, 1, 1] as [number, number, number, number],
    hot: [0.5, 0.5] as [number, number],
  };
  const relative = partial.relative ?? (sourceW > 0 && sourceH > 0 ? preset.relative : [0, 0, 1, 1]);
  const rect = partial.rect
    ? safeRect(partial.rect, Math.max(sourceW, 1), Math.max(sourceH, 1))
    : sourceW > 0 && sourceH > 0
      ? relativeToRect(relative, sourceW, sourceH)
      : { x: 0, y: 0, w: 1, h: 1 };
  return {
    id: String(partial.id ?? preset.id).slice(0, 128),
    name: String(partial.name ?? preset.name).slice(0, 100),
    filename: sanitizeFilename(partial.filename ?? preset.filename),
    use: partial.use === 'particle' ? 'particle' : 'cursor',
    rect,
    relative: sourceW > 0 && sourceH > 0 ? rectToRelative(rect, sourceW, sourceH) : relative,
    mode: SIZE_MODES.includes(partial.mode as SizeMode) ? (partial.mode as SizeMode) : '48',
    customW: clampInt(partial.customW ?? 48, 1, 2048),
    customH: clampInt(partial.customH ?? 48, 1, 2048),
    padding: clampInt(partial.padding ?? 2, 0, 256),
    sampling: partial.sampling === 'smooth' ? 'smooth' : 'nearest',
    hotU: clamp01(partial.hotU ?? preset.hot[0]),
    hotV: clamp01(partial.hotV ?? preset.hot[1]),
  };
}

export function sanitizeFilename(value: string): string {
  let name = String(value || 'sprite.png').replace(/[^a-z0-9_.-]/gi, '-');
  if (!name.toLowerCase().endsWith('.png')) name += '.png';
  return name.slice(0, 120);
}

export function createDefaultSlots(sourceW = 0, sourceH = 0): SpriteSlot[] {
  return DEFAULT_SLOT_PRESETS.map((preset, i) => createSlot({
    id: preset.id,
    name: preset.name,
    filename: preset.filename,
    use: preset.use,
    relative: preset.relative,
    hotU: preset.hot[0],
    hotV: preset.hot[1],
  }, i, sourceW, sourceH));
}

export function applyHeroPresets(slots: SpriteSlot[], sourceW: number, sourceH: number): SpriteSlot[] {
  return slots.map((slot) => {
    const preset = HERO_SHEET_PRESETS.find((item) => item.id === slot.id);
    if (!preset) return slot;
    const rect = relativeToRect(preset.relative, sourceW, sourceH);
    return { ...slot, rect, relative: rectToRelative(rect, sourceW, sourceH), hotU: preset.hot[0], hotV: preset.hot[1] };
  });
}

export function buildProject(slots: SpriteSlot[], source: CutterSourceMeta | null, settings: { alphaThreshold: number; relativeImport: boolean }): CutterProject {
  return {
    tool: PROJECT_TOOL,
    version: PROJECT_VERSION,
    source,
    settings: {
      alphaThreshold: ALPHA_THRESHOLDS.includes(settings.alphaThreshold as typeof ALPHA_THRESHOLDS[number]) ? settings.alphaThreshold : 8,
      relativeImport: Boolean(settings.relativeImport),
    },
    slots: slots.map((slot) => ({ ...slot, rect: { ...slot.rect }, relative: [...slot.relative] as [number, number, number, number] })),
  };
}

export function parseProject(raw: unknown, sourceW = 0, sourceH = 0): CutterProject {
  if (!raw || typeof raw !== 'object') throw new Error('專案不是有效的 JSON。');
  const data = raw as Partial<CutterProject> & { slots?: unknown };
  if (!Array.isArray(data.slots) || data.slots.length < 1 || data.slots.length > 200) {
    throw new Error('JSON 必須包含 1 至 200 個 slots');
  }
  const prior = data.source && typeof data.source === 'object' ? data.source : null;
  const relativeImport = Boolean(data.settings?.relativeImport);
  const slots = data.slots.map((item, index) => {
    if (!item || typeof item !== 'object') throw new Error('裁切框資料缺失');
    const value = item as Partial<SpriteSlot>;
    if (!value.rect || typeof value.rect !== 'object') throw new Error('裁切框資料缺失');
    let rect = value.rect as Rect;
    if (sourceW > 0 && sourceH > 0 && prior?.width && prior?.height && relativeImport) {
      rect = {
        x: rect.x * sourceW / prior.width,
        y: rect.y * sourceH / prior.height,
        w: rect.w * sourceW / prior.width,
        h: rect.h * sourceH / prior.height,
      };
    }
    return createSlot({ ...value, rect }, index, sourceW, sourceH);
  });
  return {
    tool: PROJECT_TOOL,
    version: PROJECT_VERSION,
    source: prior && prior.name && prior.width && prior.height
      ? { name: String(prior.name), width: Number(prior.width), height: Number(prior.height), mime: prior.mime, sizeBytes: prior.sizeBytes }
      : null,
    settings: {
      alphaThreshold: ALPHA_THRESHOLDS.includes(Number(data.settings?.alphaThreshold) as typeof ALPHA_THRESHOLDS[number]) ? Number(data.settings?.alphaThreshold) : 8,
      relativeImport,
    },
    slots,
  };
}

export function buildManifest(
  slots: SpriteSlot[],
  source: CutterSourceMeta | null,
  alphaThreshold: number,
  outputs: Array<{ width: number; height: number; hotspot: { x: number; y: number } | null }>,
): CutterManifest {
  return {
    tool: PROJECT_TOOL,
    version: PROJECT_VERSION,
    source,
    alphaThresholdForInspectionOnly: alphaThreshold,
    sprites: slots.map((slot, index) => {
      const out = outputs[index] ?? { width: getOutputDimensions(slot).w, height: getOutputDimensions(slot).h, hotspot: null };
      return {
        id: slot.id,
        name: slot.name,
        filename: slot.filename,
        sourceCrop: { x: slot.rect.x, y: slot.rect.y, width: slot.rect.w, height: slot.rect.h },
        output: { width: out.width, height: out.height },
        padding: slot.padding,
        sampling: slot.sampling,
        hotspot: slot.use === 'cursor' ? out.hotspot : null,
        use: slot.use,
      };
    }),
  };
}

export function parseManifestCursorHotspots(raw: unknown): Partial<Record<CursorSlotId, { x: number; y: number; output?: { width: number; height: number } }>> {
  if (!raw || typeof raw !== 'object' || !Array.isArray((raw as { sprites?: unknown }).sprites)) {
    throw new Error('缺少 sprites 数组');
  }
  const result: Partial<Record<CursorSlotId, { x: number; y: number; output?: { width: number; height: number } }>> = {};
  for (const sprite of (raw as CutterManifest).sprites) {
    if (!sprite || !CURSOR_SLOT_IDS.includes(sprite.id as CursorSlotId)) continue;
    if (!sprite.hotspot || !Number.isFinite(sprite.hotspot.x) || !Number.isFinite(sprite.hotspot.y)) continue;
    result[sprite.id as CursorSlotId] = {
      x: Math.round(sprite.hotspot.x),
      y: Math.round(sprite.hotspot.y),
      output: sprite.output,
    };
  }
  return result;
}
