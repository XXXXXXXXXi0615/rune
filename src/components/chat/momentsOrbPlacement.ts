/**
 * Pure placement maths and persistence for the draggable chat-home moments orb.
 * No DOM access here, so the drag threshold, edge snap and storage can be tested directly.
 */

export const MOMENTS_ORB_STORAGE_KEY = 'rune.chat.momentsOrb.v1';
export const MOMENTS_ORB_SIZE = 48;
/** Movement (px) a pointer must travel before a press counts as a drag instead of a tap. */
export const MOMENTS_ORB_DRAG_THRESHOLD = 6;
/** Gap kept above the composer's top edge, same as the pre-drag fixed position. */
export const MOMENTS_ORB_COMPOSER_GAP = 12;
/** Gap kept below the floating header pill. */
export const MOMENTS_ORB_HEADER_GAP = 10;

export type MomentsOrbLayout = 'phone' | 'desktop';
export type MomentsOrbSide = 'left' | 'right';

/** `y` is relative: 0 = top of the allowed band, 1 = bottom (resting on the composer). */
export interface MomentsOrbPlacement {
  side: MomentsOrbSide;
  y: number;
}

export interface MomentsOrbRect {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

export interface MomentsOrbBounds {
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
}

export interface MomentsOrbPoint {
  x: number;
  y: number;
}

/** Right edge, resting on the composer: where the orb sat before it became draggable. */
export const DEFAULT_MOMENTS_ORB_PLACEMENT: MomentsOrbPlacement = { side: 'right', y: 1 };

const EDGE_MARGIN: Record<MomentsOrbLayout, number> = { phone: 8, desktop: 16 };

export function exceedsDragThreshold(dx: number, dy: number, threshold = MOMENTS_ORB_DRAG_THRESHOLD): boolean {
  return Math.hypot(dx, dy) > threshold;
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(Math.max(value, min), max);
}

/**
 * Allowed top-left corner range. Horizontally: inside the conversation pane. Vertically:
 * below the header pill and above the composer, so the orb never covers either.
 * Returns null while the geometry is not laid out (e.g. composer hidden during a call).
 */
export function computeMomentsOrbBounds(input: {
  pane: MomentsOrbRect;
  headerBottom: number | null;
  composerTop: number;
  layout: MomentsOrbLayout;
  size?: number;
}): MomentsOrbBounds | null {
  const size = input.size ?? MOMENTS_ORB_SIZE;
  const margin = EDGE_MARGIN[input.layout];
  const minX = input.pane.left + margin;
  const maxX = input.pane.right - margin - size;
  const top = Math.max(input.pane.top, input.headerBottom ?? input.pane.top) + MOMENTS_ORB_HEADER_GAP;
  const maxYRaw = input.composerTop - MOMENTS_ORB_COMPOSER_GAP - size;
  if (!(maxX > minX) || !Number.isFinite(top) || !Number.isFinite(maxYRaw)) return null;
  // A very short pane collapses the band onto its top edge instead of inverting it.
  return { minX, maxX, minY: top, maxY: Math.max(top, maxYRaw) };
}

export function clampMomentsOrbPoint(point: MomentsOrbPoint, bounds: MomentsOrbBounds): MomentsOrbPoint {
  return { x: clamp(point.x, bounds.minX, bounds.maxX), y: clamp(point.y, bounds.minY, bounds.maxY) };
}

export function momentsOrbPlacementToPoint(placement: MomentsOrbPlacement, bounds: MomentsOrbBounds): MomentsOrbPoint {
  return {
    x: placement.side === 'left' ? bounds.minX : bounds.maxX,
    y: bounds.minY + clamp(placement.y, 0, 1) * (bounds.maxY - bounds.minY),
  };
}

/** Snap a released point to the nearer vertical edge; y is kept as a fraction of the band. */
export function snapMomentsOrbToEdge(point: MomentsOrbPoint, bounds: MomentsOrbBounds): MomentsOrbPlacement {
  const clamped = clampMomentsOrbPoint(point, bounds);
  const mid = (bounds.minX + bounds.maxX) / 2;
  const span = bounds.maxY - bounds.minY;
  return {
    side: clamped.x < mid ? 'left' : 'right',
    y: span > 0 ? clamp((clamped.y - bounds.minY) / span, 0, 1) : 1,
  };
}

interface StoredShape {
  v?: number;
  phone?: unknown;
  desktop?: unknown;
}

function parsePlacement(value: unknown): MomentsOrbPlacement | null {
  if (!value || typeof value !== 'object') return null;
  const { side, y } = value as { side?: unknown; y?: unknown };
  if (side !== 'left' && side !== 'right') return null;
  if (typeof y !== 'number' || !Number.isFinite(y)) return null;
  return { side, y: clamp(y, 0, 1) };
}

function readStore(storage: Pick<Storage, 'getItem'> | null | undefined): StoredShape {
  if (!storage) return {};
  try {
    const raw = storage.getItem(MOMENTS_ORB_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== 'object') return {};
    const doc = parsed as StoredShape;
    return doc.v === 1 ? doc : {};
  } catch {
    return {};
  }
}

export function readMomentsOrbPlacement(
  storage: Pick<Storage, 'getItem'> | null | undefined,
  layout: MomentsOrbLayout,
): MomentsOrbPlacement {
  return parsePlacement(readStore(storage)[layout]) ?? DEFAULT_MOMENTS_ORB_PLACEMENT;
}

/** Phone and desktop are stored side by side; writing one never disturbs the other. */
export function writeMomentsOrbPlacement(
  storage: Pick<Storage, 'getItem' | 'setItem'> | null | undefined,
  layout: MomentsOrbLayout,
  placement: MomentsOrbPlacement,
): void {
  if (!storage) return;
  const current = readStore(storage);
  const next = {
    v: 1,
    phone: parsePlacement(current.phone) ?? undefined,
    desktop: parsePlacement(current.desktop) ?? undefined,
    [layout]: { side: placement.side, y: Math.round(clamp(placement.y, 0, 1) * 1000) / 1000 },
  };
  try {
    storage.setItem(MOMENTS_ORB_STORAGE_KEY, JSON.stringify(next));
  } catch {
    /* storage full or blocked: the placement just won't survive a reload */
  }
}
