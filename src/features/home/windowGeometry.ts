/**
 * Desktop TodayStatusFloat window geometry (Rune Daily Status Window Resize Phase 1).
 *
 * Pure helpers only — the component owns state and gestures, this module owns the
 * bounds, the move/resize projections and the tolerant (legacy-compatible) payload.
 *
 * Payload: `{ x, y, width?, maxHeight? }` on the canonical
 * `lunartide-daily-tide-window-position` key. `{ x, y }` (legacy) stays readable and
 * missing fields fall back to the defaults below. No second geometry owner.
 *
 * The desktop shell keeps `height: auto` + `.dt-dock-body` internal scroll; a user
 * `maxHeight` is a *cap*, never a fixed height.
 */

/** Current anchored-popover width; Phase C may use it as the initial free-window width. */
export const DEFAULT_WINDOW_WIDTH = 406;
/** Compact composition floor validated by the Daily Status container matrix. */
export const MIN_WINDOW_WIDTH = 380;
/** Presentation breakpoint only. It is not a minimum or a default. */
export const FULL_OVERVIEW_BREAKPOINT = 480;
/** Largest width that still reads as a floating utility window. */
export const MAX_WINDOW_WIDTH = 720;
/** Smallest usable height cap (header ~86px + a scrollable body). */
export const MIN_WINDOW_MAX_HEIGHT = 420;
/** Mirrors the frozen `.dt-window { max-height: 72dvh }` ceiling. */
export const WINDOW_MAX_HEIGHT_RATIO = 0.72;
/** Keeps the shell clear of the viewport edge after a resize. */
export const VIEWPORT_MARGIN = 12;
export const KEYBOARD_RESIZE_STEP = 8;
export const KEYBOARD_RESIZE_STEP_LARGE = 32;

export interface WindowSize {
  width: number;
  /** `null` = no user cap (the frozen 72dvh default applies). */
  maxHeight: number | null;
}

export interface WindowGeometry extends WindowSize {
  x: number;
  y: number;
}

export function clamp(value: number, min: number, max: number): number {
  if (!Number.isFinite(value)) return min;
  return Math.min(Math.max(value, min), Math.max(min, max));
}

function safeDimension(value: number): number {
  return Number.isFinite(value) ? Math.max(0, Math.floor(value)) : 0;
}

/** Maximum legal width inside the viewport's two 12px safety margins. */
export function maxWidthFor(viewportWidth: number): number {
  return Math.max(0, Math.min(MAX_WINDOW_WIDTH, safeDimension(viewportWidth) - VIEWPORT_MARGIN * 2));
}

export function clampWidth(width: number, viewportWidth: number): number {
  const maximum = maxWidthFor(viewportWidth);
  if (maximum < MIN_WINDOW_WIDTH) return maximum;
  return clamp(Math.round(width), MIN_WINDOW_WIDTH, maximum);
}

/** The frozen 72dvh ceiling expressed in pixels for the current viewport. */
export function defaultMaxHeightFor(viewportHeight: number): number {
  return Math.round(safeDimension(viewportHeight) * WINDOW_MAX_HEIGHT_RATIO);
}

/** User caps may grow past the 72dvh default, but never past the safe viewport edge. */
export function clampMaxHeight(maxHeight: number, viewportHeight: number, y: number): number {
  const safeY = Number.isFinite(y) ? Math.max(VIEWPORT_MARGIN, Math.round(y)) : VIEWPORT_MARGIN;
  const ceiling = Math.max(0, safeDimension(viewportHeight) - safeY - VIEWPORT_MARGIN);
  if (ceiling < MIN_WINDOW_MAX_HEIGHT) return ceiling;
  return clamp(Math.round(maxHeight), MIN_WINDOW_MAX_HEIGHT, ceiling);
}

/**
 * Free mode is only safe when both validated minima fit with viewport margins.
 * Phase C must use its anchored/mobile fallback when this returns false.
 */
export function supportsFreeWindowViewport(viewport: { width: number; height: number }): boolean {
  return maxWidthFor(viewport.width) >= MIN_WINDOW_WIDTH
    && safeDimension(viewport.height) - VIEWPORT_MARGIN * 2 >= MIN_WINDOW_MAX_HEIGHT;
}

/** Re-clamps persisted or live geometry after any viewport change. */
export function clampGeometry(
  geometry: WindowGeometry,
  viewport: { width: number; height: number },
): WindowGeometry {
  const width = clampWidth(geometry.width, viewport.width);
  const wholeViewportHeight = Math.max(0, safeDimension(viewport.height) - VIEWPORT_MARGIN * 2);
  const maxHeight = geometry.maxHeight === null
    ? null
    : clampMaxHeight(geometry.maxHeight, viewport.height, VIEWPORT_MARGIN);
  const effectiveHeight = Math.min(
    maxHeight ?? defaultMaxHeightFor(viewport.height),
    wholeViewportHeight,
  );
  const maxX = Math.max(VIEWPORT_MARGIN, safeDimension(viewport.width) - width - VIEWPORT_MARGIN);
  const maxY = Math.max(VIEWPORT_MARGIN, safeDimension(viewport.height) - effectiveHeight - VIEWPORT_MARGIN);
  return {
    x: clamp(Math.round(geometry.x), VIEWPORT_MARGIN, maxX),
    y: clamp(Math.round(geometry.y), VIEWPORT_MARGIN, maxY),
    width,
    maxHeight,
  };
}

/**
 * Bottom-right corner resize projection (Phase D). `dx` drives the width, `dy` drives
 * the height cap — the shell stays `height: auto`, so the vertical axis is the same
 * `maxHeight` cap the parser and the drag already use (never a fixed height).
 *
 * Always resolved from the pointerdown snapshot and re-clamped by `clampGeometry()`,
 * so one clamp path owns every invariant. `dy === 0` (a horizontal-only gesture)
 * leaves `maxHeight` exactly as it was: users who never resized vertically keep the
 * legacy payload shape instead of materialising a cap out of the 72dvh default.
 */
export function resizeGeometry(
  snapshot: WindowGeometry,
  delta: { dx: number; dy: number },
  viewport: { width: number; height: number },
): WindowGeometry {
  // A non-finite pointer delta is a dead gesture, never a resize.
  const dx = Number.isFinite(delta.dx) ? delta.dx : 0;
  const dy = Number.isFinite(delta.dy) ? delta.dy : 0;
  const baseMaxHeight = snapshot.maxHeight ?? defaultMaxHeightFor(viewport.height);
  const maxHeight = dy === 0
    ? snapshot.maxHeight
    // `y` anchors the ceiling: the top-left corner stays put and the bottom edge
    // stops at the viewport margin instead of pushing the window around.
    : clampMaxHeight(baseMaxHeight + dy, viewport.height, snapshot.y);
  return clampGeometry({
    ...snapshot,
    width: snapshot.width + dx,
    maxHeight,
  }, viewport);
}

/**
 * Tolerant read: x/y must be finite numbers (otherwise `null`, matching the previous
 * behaviour); width/maxHeight are validated per field and clamped, so legacy
 * `{ x, y }` payloads and out-of-range values both resolve to a legal size.
 */
export function parseGeometry(
  raw: string | null,
  viewport: { width: number; height: number },
): WindowGeometry | null {
  if (!raw) return null;
  try {
    const value = JSON.parse(raw) as Partial<WindowGeometry> | null;
    if (!value || typeof value.x !== 'number' || typeof value.y !== 'number') return null;
    if (!Number.isFinite(value.x) || !Number.isFinite(value.y)) return null;
    const width = typeof value.width === 'number' && Number.isFinite(value.width) && value.width > 0
      ? value.width
      : DEFAULT_WINDOW_WIDTH;
    const maxHeight = typeof value.maxHeight === 'number' && Number.isFinite(value.maxHeight) && value.maxHeight > 0
      ? value.maxHeight
      : null;
    return clampGeometry({ x: value.x, y: value.y, width, maxHeight }, viewport);
  } catch {
    return null;
  }
}

/** Writes the defaults implicitly: a user who never resized keeps the legacy `{ x, y }` payload. */
export function serializeGeometry(geometry: WindowGeometry): string {
  const x = Number.isFinite(geometry.x) ? Math.max(0, Math.round(geometry.x)) : 0;
  const y = Number.isFinite(geometry.y) ? Math.max(0, Math.round(geometry.y)) : 0;
  const width = Number.isFinite(geometry.width) && geometry.width > 0
    ? clamp(Math.round(geometry.width), MIN_WINDOW_WIDTH, MAX_WINDOW_WIDTH)
    : DEFAULT_WINDOW_WIDTH;
  const maxHeight = geometry.maxHeight !== null && Number.isFinite(geometry.maxHeight) && geometry.maxHeight > 0
    ? Math.max(MIN_WINDOW_MAX_HEIGHT, Math.round(geometry.maxHeight))
    : null;
  const payload: Record<string, number> = { x, y };
  if (width !== DEFAULT_WINDOW_WIDTH) payload.width = width;
  if (maxHeight !== null) payload.maxHeight = maxHeight;
  return JSON.stringify(payload);
}
