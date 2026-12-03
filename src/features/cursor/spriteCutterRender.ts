import { getOutputDimensions, hotspotFromNormalized, safeRect, type SpriteSlot } from './spriteCutterMath';

export interface SlotRender {
  canvas: HTMLCanvasElement;
  width: number;
  height: number;
  hotspot: { x: number; y: number };
}

export function drawSlotToCanvas(source: CanvasImageSource, sourceW: number, sourceH: number, slot: SpriteSlot): SlotRender {
  const { w, h } = getOutputDimensions(slot);
  const rect = safeRect(slot.rect, sourceW, sourceH);
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const context = canvas.getContext('2d');
  if (!context) throw new Error('無法建立畫布。');
  context.clearRect(0, 0, w, h);
  const pad = Math.max(0, Math.min(256, slot.padding));
  const areaW = Math.max(0, w - 2 * pad);
  const areaH = Math.max(0, h - 2 * pad);
  let dest = { x: 0, y: 0, w: 0, h: 0 };
  if (slot.mode === 'source') dest = { x: pad, y: pad, w: rect.w, h: rect.h };
  else if (areaW > 0 && areaH > 0 && rect.w > 0 && rect.h > 0) {
    const scale = Math.min(areaW / rect.w, areaH / rect.h);
    const dw = rect.w * scale;
    const dh = rect.h * scale;
    dest = { x: (w - dw) / 2, y: (h - dh) / 2, w: dw, h: dh };
  }
  if (dest.w > 0 && dest.h > 0) {
    context.imageSmoothingEnabled = slot.sampling === 'smooth';
    if (context.imageSmoothingEnabled) context.imageSmoothingQuality = 'high';
    context.drawImage(source, rect.x, rect.y, rect.w, rect.h, dest.x, dest.y, dest.w, dest.h);
  }
  return { canvas, width: w, height: h, hotspot: hotspotFromNormalized(slot.hotU, slot.hotV, w, h) };
}

export function canvasToPngBlob(canvas: HTMLCanvasElement): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error('圖片輸出失敗。'))), 'image/png');
  });
}

export function downloadBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.append(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 2000);
}
