/**
 * 陪伴游標 V1 的純資料、幾何與環境判定。
 *
 * 這裡沒有 React、沒有可變狀態，因此元件與測試可以共用同一份定義。
 * （`react-refresh/only-export-components` 要求元件檔只匯出元件，純值一律放這裡。）
 *
 * 來源素材：業主提供的 `RuneCursorCompanionIdle.png`
 *   - 原始尺寸 1254×1254、8-bit RGBA、sha256 8c8d80c5…3e88b03
 *   - 實際透明背景（四角 alpha = 0，無不透明黑底）
 *   - 可見內容邊界 x 272..983、y 110..1191（alpha ≥ 8）
 *   - 執行期只裁切可見範圍，不重繪、不換角、不做 V1.1 動畫
 * 原始檔保留在 `public/assets/cursor-companion/rune/RuneCursorCompanionIdle.png`；
 * runtime 圖只是同一個 visible crop 的 1x/2x/3x 派生檔。
 */

const COMPANION_ASSET_DIR = `${import.meta.env.BASE_URL}assets/cursor-companion/rune/`;

/** 原始素材（保留完整透明留白，供資產驗證與未來 V1.1 使用）。 */
export const RUNE_COMPANION_ORIGINAL_URL = `${COMPANION_ASSET_DIR}RuneCursorCompanionIdle.png`;

/** 已裁切的可見範圍派生圖；1x 即 52px 視覺高度下的實際像素尺寸。 */
export const RUNE_COMPANION_SPRITE_SOURCES = {
  '1x': `${COMPANION_ASSET_DIR}RuneCursorCompanionIdle.runtime-1x.png`,
  '2x': `${COMPANION_ASSET_DIR}RuneCursorCompanionIdle.runtime-2x.png`,
  '3x': `${COMPANION_ASSET_DIR}RuneCursorCompanionIdle.runtime-3x.png`,
} as const;

export const RUNE_COMPANION_SPRITE_URL = RUNE_COMPANION_SPRITE_SOURCES['1x'];

export const RUNE_COMPANION_SPRITE_SRCSET = [
  `${RUNE_COMPANION_SPRITE_SOURCES['1x']} 1x`,
  `${RUNE_COMPANION_SPRITE_SOURCES['2x']} 2x`,
  `${RUNE_COMPANION_SPRITE_SOURCES['3x']} 3x`,
].join(', ');

/** 派生圖的 1x 尺寸（也就是原始可見內容的 712×1082 裁切）。 */
export const RUNE_COMPANION_SOURCE_SIZE = { width: 712, height: 1082 } as const;

/** V1 只有一個靜態 idle frame，這個值只作為 DOM 與測試的可讀標記。 */
export const RUNE_COMPANION_FRAME = { id: 'idle' } as const;

/** V1 預設視覺高度（px）。寬度按可見內容比例 712:1082 推導。 */
export const DEFAULT_RUNE_COMPANION_HEIGHT = 52;

/** 指針與精靈可見邊界之間的固定間隙（px）。 */
export const RUNE_COMPANION_OFFSET = { x: 16, y: 12 } as const;

/** 精靈貼近 app frame 邊緣時保留的安全距離（px）。 */
export const RUNE_COMPANION_EDGE_INSET = 4;

/** 平滑跟隨的時間常數；值越大越慢。 */
export const RUNE_COMPANION_SMOOTHING_MS = 90;

export interface CompanionPoint { x: number; y: number }
export interface CompanionSize { width: number; height: number }
export interface CompanionBounds { left: number; top: number; right: number; bottom: number }

export function companionRenderedSize(height: number): CompanionSize {
  return { width: (height * RUNE_COMPANION_SOURCE_SIZE.width) / RUNE_COMPANION_SOURCE_SIZE.height, height };
}

const clamp = (value: number, min: number, max: number) => Math.min(Math.max(value, min), max);

/**
 * 精靈容器的左上角座標。
 *
 * 預設放在指針右下方，維持固定可見間隙。若右／下空間不足，則翻到另一側；
 * 最後再夾在 app frame 內，避免在視窗邊緣被裁掉。傳入 bounds 才會做翻面與夾限，
 * 沒有 bounds 時就是單純的 pointer + offset（方便單元測試與其他宿主重用）。
 */
export function companionTarget(
  pointer: CompanionPoint,
  size: CompanionSize,
  bounds?: CompanionBounds,
): CompanionPoint {
  if (!bounds) {
    return { x: pointer.x + RUNE_COMPANION_OFFSET.x, y: pointer.y + RUNE_COMPANION_OFFSET.y };
  }

  const inset = RUNE_COMPANION_EDGE_INSET;
  const minX = bounds.left + inset;
  const maxX = Math.max(minX, bounds.right - inset - size.width);
  const minY = bounds.top + inset;
  const maxY = Math.max(minY, bounds.bottom - inset - size.height);

  let x = pointer.x + RUNE_COMPANION_OFFSET.x;
  if (x > maxX) x = pointer.x - RUNE_COMPANION_OFFSET.x - size.width;
  let y = pointer.y + RUNE_COMPANION_OFFSET.y;
  if (y > maxY) y = pointer.y - RUNE_COMPANION_OFFSET.y - size.height;

  return { x: clamp(x, minX, maxX), y: clamp(y, minY, maxY) };
}

export function isPointerWithinBounds(point: CompanionPoint, bounds: CompanionBounds): boolean {
  return point.x >= bounds.left && point.x < bounds.right
    && point.y >= bounds.top && point.y < bounds.bottom;
}

const TEXT_INPUT_TYPES = /^(text|search|email|url|tel|password|number|date|datetime-local|month|week|time)$/;

/** 文字輸入語境（輸入框／文字域／contenteditable），此時陪伴應讓位。 */
export function isTextEntryElement(node: EventTarget | null): boolean {
  if (typeof Element === 'undefined' || !(node instanceof Element)) return false;
  const field = node.closest('input, textarea, [contenteditable]');
  if (!field) return false;
  if (typeof HTMLTextAreaElement !== 'undefined' && field instanceof HTMLTextAreaElement) return true;
  if (typeof HTMLInputElement !== 'undefined' && field instanceof HTMLInputElement) return TEXT_INPUT_TYPES.test(field.type);
  // contenteditable 以屬性判定（含繼承自祖先的編輯區），不依賴 isContentEditable。
  const editable = field.getAttribute('contenteditable');
  return editable !== null && editable !== 'false';
}

/** 只有細指標（真正的滑鼠）才會有可跟隨的游標。 */
export function supportsRuneCursorCompanion(): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return false;
  return window.matchMedia('(pointer: fine)').matches && !window.matchMedia('(hover: none)').matches;
}
