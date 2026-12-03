export type ImportedCursorState = 'default' | 'pointer' | 'wait';
export interface CursorHotspot { hotspotX: number; hotspotY: number }

export function validateCursorHotspot(x: number, y: number, width: number, height: number): void {
  if (![width, height].every((value) => Number.isInteger(value) && value > 0)
    || ![x, y].every((value) => Number.isInteger(value) && value >= 0)
    || x >= width || y >= height) throw new Error('Cursor hotspot is outside decoded image bounds');
}

/**
 * New imports begin with the legacy suggestions, but callers may provide the
 * artwork's reviewed hotspot. Existing packs are never migrated or rewritten.
 */
export function importedCursorHotspot(state: ImportedCursorState, width: number, height: number, requested?: CursorHotspot) {
  const hotspotX = requested?.hotspotX ?? (state === 'wait' ? Math.floor(width / 2) : 0);
  const hotspotY = requested?.hotspotY ?? (state === 'wait' ? Math.floor(height / 2) : 0);
  validateCursorHotspot(hotspotX, hotspotY, width, height);
  return { hotspotX, hotspotY };
}
