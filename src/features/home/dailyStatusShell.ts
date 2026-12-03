/**
 * Anchored Daily Status shell geometry — Phase 1.
 * The panel is a width-capped, height-flexible card. It must never be forced
 * into a square, including on 320px-wide or short viewports.
 */

export interface DailyStatusAnchorInput {
  viewport: { width: number; height: number };
  frameTop: number;
  frameBottom: number;
  headerBottom: number;
  dockTop: number | null;
  anchorLeft: number;
  anchorWidth: number;
  mobile: boolean;
}

export interface DailyStatusAnchorBox {
  left: number;
  top: number;
  width: number;
  maxHeight: number;
  origin: number;
}

export interface DailyStatusAnchoredStyle {
  left: number;
  top: number;
  width: number;
  maxHeight: number;
}

export const DAILY_STATUS_MAX_WIDTH = 420;
export const DAILY_STATUS_MIN_WIDTH = 240;
export const DAILY_STATUS_HORIZONTAL_GUTTER = 24;
export const DAILY_STATUS_VIEWPORT_INSET = 12;

export function measureDailyStatusAnchor(input: DailyStatusAnchorInput): DailyStatusAnchorBox {
  const top = Math.max(input.frameTop, input.headerBottom) + 8;
  const bottom = Math.min(input.frameBottom, input.dockTop ?? input.frameBottom) - 12;
  const maxHeight = Math.max(0, bottom - top);
  const width = Math.min(
    DAILY_STATUS_MAX_WIDTH,
    Math.max(0, input.viewport.width - DAILY_STATUS_HORIZONTAL_GUTTER),
  );
  const anchorCenter = input.anchorLeft + input.anchorWidth / 2;
  const panelLeft = input.mobile
    ? (input.viewport.width - width) / 2
    : Math.max(
        DAILY_STATUS_VIEWPORT_INSET,
        Math.min(anchorCenter - width / 2, input.viewport.width - width - DAILY_STATUS_VIEWPORT_INSET),
      );
  return {
    left: panelLeft,
    top,
    width,
    maxHeight,
    origin: anchorCenter - panelLeft,
  };
}

/** Style for the anchored surface: width + maxHeight only, never a fixed square height. */
export function dailyStatusAnchoredStyle(box: Pick<DailyStatusAnchorBox, 'left' | 'top' | 'width' | 'maxHeight'>): DailyStatusAnchoredStyle {
  return {
    left: box.left,
    top: box.top,
    width: box.width,
    maxHeight: box.maxHeight,
  };
}
