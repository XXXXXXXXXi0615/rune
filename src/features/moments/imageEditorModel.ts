import type { MomentMediaAspect } from './domain';

export type EditorTool = 'brush' | 'sticker' | 'text' | 'crop' | 'mosaic';
export type EditorPoint = { x: number; y: number };
export type EditorTransform = { x: number; y: number; scale: number; rotation: number };

export type BrushLayer = { id: string; kind: 'brush'; color: string; size: number; points: EditorPoint[] };
export type MosaicLayer = { id: string; kind: 'mosaic'; size: number; strength: number; points: EditorPoint[] };
export type StickerLayer = { id: string; kind: 'sticker'; sticker: 'star' | 'moon' | 'heart' | 'sparkle'; transform: EditorTransform };
export type TextLayer = {
  id: string; kind: 'text'; text: string; color: string; size: number; align: CanvasTextAlign;
  strokeColor: string; strokeWidth: number; background: string; backgroundAlpha: number; transform: EditorTransform;
};
export type ImageEditorLayer = BrushLayer | MosaicLayer | StickerLayer | TextLayer;

export interface ImageEditorDocument {
  version: 1;
  crop: { aspect: MomentMediaAspect; x: number; y: number; zoom: number };
  layers: ImageEditorLayer[];
}

export const createImageEditorDocument = (): ImageEditorDocument => ({
  version: 1,
  crop: { aspect: 'original', x: 50, y: 50, zoom: 1 },
  layers: [],
});

const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));

/* Preview and output must agree. Both the DOM overlay (px) and the canvas (px)
   derive their sizes from the same helpers below, keyed off the shorter stage
   side, so a 390px phone and a 760px desktop produce the same composition. */
export const textFontSize = (size: number, minSide: number) => (size / 100) * minSide;
export const textStrokeWidth = (strokeWidth: number, minSide: number) => (strokeWidth * minSide) / 220;
/** Canvas glyph box for a sticker; the drawn path spans 90% of it. */
export const stickerRenderSize = (minSide: number) => minSide * .18;
/** Visible sticker diameter in CSS pixels, so the DOM overlay matches the canvas. */
export const stickerPreviewSize = (minSide: number) => stickerRenderSize(minSide) * .9;

/**
 * Brush and mosaic belong to the image surface; stickers and text float above it.
 * Splitting the passes keeps the preview (canvas + DOM objects) identical to the
 * exported bitmap: a mosaic can never eat a sticker the user sees on top of it.
 */
export function splitEditorLayers(layers: ImageEditorLayer[]) {
  const surface: Array<BrushLayer | MosaicLayer> = [];
  const objects: Array<StickerLayer | TextLayer> = [];
  layers.forEach(layer => { if (layer.kind === 'brush' || layer.kind === 'mosaic') surface.push(layer); else objects.push(layer); });
  return { surface, objects };
}

export function outputSize(image: Pick<HTMLImageElement, 'naturalWidth' | 'naturalHeight'>, aspect: MomentMediaAspect, max = 1800) {
  const sourceWidth = Math.max(1, image.naturalWidth);
  const sourceHeight = Math.max(1, image.naturalHeight);
  const ratio = aspect === '1:1' ? 1 : aspect === '4:5' ? 4 / 5 : sourceWidth / sourceHeight;
  if (ratio >= 1) return { width: Math.min(max, sourceWidth), height: Math.round(Math.min(max, sourceWidth) / ratio) };
  return { height: Math.min(max, sourceHeight), width: Math.round(Math.min(max, sourceHeight) * ratio) };
}

function drawImageCover(context: CanvasRenderingContext2D, image: HTMLImageElement, editorDocument: ImageEditorDocument, width: number, height: number) {
  const base = Math.max(width / image.naturalWidth, height / image.naturalHeight);
  const scale = base * editorDocument.crop.zoom;
  const drawnWidth = image.naturalWidth * scale;
  const drawnHeight = image.naturalHeight * scale;
  const overflowX = Math.max(0, drawnWidth - width);
  const overflowY = Math.max(0, drawnHeight - height);
  const dx = (width - drawnWidth) / 2 + ((50 - editorDocument.crop.x) / 50) * overflowX / 2;
  const dy = (height - drawnHeight) / 2 + ((50 - editorDocument.crop.y) / 50) * overflowY / 2;
  context.drawImage(image, dx, dy, drawnWidth, drawnHeight);
}

function traceStrokePath(context: CanvasRenderingContext2D, points: EditorPoint[], width: number, height: number, size: number) {
  if (!points.length) return;
  context.beginPath();
  context.moveTo(points[0].x * width, points[0].y * height);
  points.slice(1).forEach(point => context.lineTo(point.x * width, point.y * height));
  if (points.length === 1) context.lineTo(points[0].x * width + .01, points[0].y * height + .01);
  context.lineWidth = size * Math.min(width, height) / 100;
  context.lineCap = 'round';
  context.lineJoin = 'round';
}

function pathStroke(context: CanvasRenderingContext2D, points: EditorPoint[], width: number, height: number, size: number) {
  traceStrokePath(context, points, width, height, size);
  context.stroke();
}

/* Reused off-screen canvases: a mosaic stroke repaints on every pointer move. */
const scratch: { pixel?: HTMLCanvasElement; mask?: HTMLCanvasElement } = {};
function scratchCanvas(key: 'pixel' | 'mask', width: number, height: number) {
  let canvas = scratch[key];
  if (!canvas) { canvas = window.document.createElement('canvas'); scratch[key] = canvas; }
  if (canvas.width !== width || canvas.height !== height) { canvas.width = width; canvas.height = height; }
  else canvas.getContext('2d')?.clearRect(0, 0, width, height);
  return canvas;
}

function roundedRect(context: CanvasRenderingContext2D, x: number, y: number, width: number, height: number, radius: number) {
  context.beginPath();
  context.roundRect(x, y, width, height, radius);
}

function drawSticker(context: CanvasRenderingContext2D, sticker: StickerLayer['sticker'], size: number) {
  context.lineCap = 'round'; context.lineJoin = 'round'; context.lineWidth = Math.max(2, size * .065);
  context.strokeStyle = '#fff8da'; context.fillStyle = '#e8bd68';
  if (sticker === 'moon') {
    context.beginPath(); context.arc(0, 0, size * .38, -.9, 1.7); context.arc(size * .16, -size * .08, size * .34, 1.8, -.75, true); context.closePath(); context.fill(); context.stroke(); return;
  }
  if (sticker === 'heart') {
    context.fillStyle = '#d9899a'; context.beginPath(); context.moveTo(0, size * .38); context.bezierCurveTo(-size * .55, .02, -size * .32, -size * .46, 0, -size * .2); context.bezierCurveTo(size * .32, -size * .46, size * .55, .02, 0, size * .38); context.fill(); context.stroke(); return;
  }
  const points = sticker === 'sparkle' ? 4 : 5;
  context.beginPath();
  for (let index = 0; index < points * 2; index += 1) {
    const radius = index % 2 ? size * .16 : size * .45;
    const angle = -Math.PI / 2 + index * Math.PI / points;
    const x = Math.cos(angle) * radius; const y = Math.sin(angle) * radius;
    if (!index) context.moveTo(x, y); else context.lineTo(x, y);
  }
  context.closePath(); context.fill(); context.stroke();
}

function drawText(context: CanvasRenderingContext2D, layer: TextLayer, minSide: number) {
  const fontSize = textFontSize(layer.size, minSide);
  context.font = `700 ${fontSize}px system-ui, sans-serif`;
  context.textAlign = layer.align; context.textBaseline = 'middle';
  const metrics = context.measureText(layer.text);
  const padding = fontSize * .28;
  const x = 0;
  const backgroundX = layer.align === 'left' ? -padding : layer.align === 'right' ? -metrics.width - padding : -metrics.width / 2 - padding;
  if (layer.backgroundAlpha > 0) {
    context.globalAlpha = layer.backgroundAlpha;
    context.fillStyle = layer.background;
    roundedRect(context, backgroundX, -fontSize * .68, metrics.width + padding * 2, fontSize * 1.36, fontSize * .24);
    context.fill(); context.globalAlpha = 1;
  }
  context.lineJoin = 'round'; context.strokeStyle = layer.strokeColor; context.lineWidth = textStrokeWidth(layer.strokeWidth, minSide);
  if (layer.strokeWidth > 0) context.strokeText(layer.text, x, 0);
  context.fillStyle = layer.color; context.fillText(layer.text, x, 0);
}

export function renderImageEditorCanvas(canvas: HTMLCanvasElement, image: HTMLImageElement, editorDocument: ImageEditorDocument, includeObjects = true, max = 1800) {
  const size = outputSize(image, editorDocument.crop.aspect, max);
  canvas.width = size.width; canvas.height = size.height;
  const context = canvas.getContext('2d', { willReadFrequently: true });
  if (!context) throw new Error('此瀏覽器無法建立圖片畫布');
  context.clearRect(0, 0, size.width, size.height);
  drawImageCover(context, image, editorDocument, size.width, size.height);
  const { surface, objects } = splitEditorLayers(editorDocument.layers);

  surface.forEach(layer => {
    if (layer.kind === 'mosaic') {
      // The pixel canvas samples the surface only, so mosaic stays a real pixel
      // operation on the photo instead of a translucent preview mask.
      const pixelWidth = Math.max(8, Math.round(size.width / layer.strength));
      const pixelHeight = Math.max(8, Math.round(size.height / layer.strength));
      const pixels = scratchCanvas('pixel', pixelWidth, pixelHeight);
      const pixelContext = pixels.getContext('2d');
      if (!pixelContext) return;
      pixelContext.imageSmoothingEnabled = true;
      pixelContext.drawImage(canvas, 0, 0, pixelWidth, pixelHeight);
      // clip() only honours the filled area of a path, never the stroke, so the
      // brush footprint is applied as a destination-in mask instead.
      const mask = scratchCanvas('mask', size.width, size.height);
      const maskContext = mask.getContext('2d');
      if (!maskContext) return;
      maskContext.imageSmoothingEnabled = false;
      maskContext.drawImage(pixels, 0, 0, size.width, size.height);
      maskContext.globalCompositeOperation = 'destination-in';
      maskContext.strokeStyle = '#fff';
      traceStrokePath(maskContext, layer.points, size.width, size.height, layer.size);
      maskContext.stroke();
      maskContext.globalCompositeOperation = 'source-over';
      context.drawImage(mask, 0, 0);
      return;
    }
    context.strokeStyle = layer.color;
    pathStroke(context, layer.points, size.width, size.height, layer.size);
  });

  if (!includeObjects) return size;
  const minSide = Math.min(size.width, size.height);
  objects.forEach(layer => {
    context.save();
    context.translate(layer.transform.x * size.width, layer.transform.y * size.height);
    context.rotate(layer.transform.rotation * Math.PI / 180);
    context.scale(layer.transform.scale, layer.transform.scale);
    if (layer.kind === 'sticker') drawSticker(context, layer.sticker, stickerRenderSize(minSide));
    else drawText(context, layer, minSide);
    context.restore();
  });
  return size;
}

export async function renderImageEditorBlob(image: HTMLImageElement, editorDocument: ImageEditorDocument): Promise<Blob> {
  const canvas = window.document.createElement('canvas');
  renderImageEditorCanvas(canvas, image, editorDocument, true);
  return new Promise((resolve, reject) => canvas.toBlob(blob => blob ? resolve(blob) : reject(new Error('圖片輸出失敗')), 'image/png'));
}

export function clampTransform(transform: EditorTransform): EditorTransform {
  return { x: clamp(transform.x, .03, .97), y: clamp(transform.y, .03, .97), scale: clamp(transform.scale, .35, 4), rotation: transform.rotation };
}
