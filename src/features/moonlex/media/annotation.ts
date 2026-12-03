export type AnnotationTool = 'highlighter' | 'line' | 'rect';

export interface AnnotationPoint {
  readonly x: number;
  readonly y: number;
}

export interface AnnotationStroke {
  readonly tool: AnnotationTool;
  readonly color: string;
  readonly size: number;
  readonly opacity: number;
  readonly points: readonly AnnotationPoint[];
}

export const ANNOTATION_COLORS: readonly string[] = ['#ffd166', '#ff6b81', '#6ee7b7', '#7dd3fc', '#f8fafc'];
export const ANNOTATION_SIZES: readonly number[] = [6, 14, 28];
export const ANNOTATION_OPACITIES: readonly number[] = [0.35, 0.65, 1];

export type CaptureFailure = 'no-frame' | 'security' | 'draw-failed';

export class FrameCaptureError extends Error {
  readonly reason: CaptureFailure;

  constructor(reason: CaptureFailure, message: string) {
    super(message);
    this.name = 'FrameCaptureError';
    this.reason = reason;
  }
}

export interface Box {
  readonly left: number;
  readonly top: number;
  readonly width: number;
  readonly height: number;
}

/**
 * The canvas element can be a different aspect ratio than the frame it contains
 * (expanded view), and object-fit:contain letterboxes the picture. Mapping pointers
 * through the element box would misalign the ink, so map through the picture box.
 */
export function containedRect(box: Box, width: number, height: number): Box {
  if (box.width <= 0 || box.height <= 0 || width <= 0 || height <= 0) return box;
  const scale = Math.min(box.width / width, box.height / height);
  const drawnWidth = width * scale;
  const drawnHeight = height * scale;
  return {
    left: box.left + (box.width - drawnWidth) / 2,
    top: box.top + (box.height - drawnHeight) / 2,
    width: drawnWidth,
    height: drawnHeight,
  };
}

/** Stroke coordinates are always native frame pixels, so a resized view never misaligns ink. */
export function toFramePoint(event: { clientX: number; clientY: number }, rect: Box, width: number, height: number): AnnotationPoint {
  if (rect.width <= 0 || rect.height <= 0) return { x: 0, y: 0 };
  const x = ((event.clientX - rect.left) / rect.width) * width;
  const y = ((event.clientY - rect.top) / rect.height) * height;
  return {
    x: Math.round(Math.max(0, Math.min(width, x))),
    y: Math.round(Math.max(0, Math.min(height, y))),
  };
}

export function strokeBounds(stroke: AnnotationStroke): { left: number; top: number; right: number; bottom: number } | null {
  if (!stroke.points.length) return null;
  let left = Infinity;
  let top = Infinity;
  let right = -Infinity;
  let bottom = -Infinity;
  for (const point of stroke.points) {
    left = Math.min(left, point.x);
    top = Math.min(top, point.y);
    right = Math.max(right, point.x);
    bottom = Math.max(bottom, point.y);
  }
  return { left, top, right, bottom };
}

export function drawStroke(context: CanvasRenderingContext2D, stroke: AnnotationStroke): void {
  const bounds = strokeBounds(stroke);
  if (!bounds) return;
  context.save();
  context.globalAlpha = stroke.opacity;
  context.strokeStyle = stroke.color;
  context.lineWidth = stroke.size;
  context.lineCap = 'round';
  context.lineJoin = 'round';
  if (stroke.tool === 'rect') {
    context.strokeRect(bounds.left, bounds.top, bounds.right - bounds.left, bounds.bottom - bounds.top);
  } else if (stroke.tool === 'line') {
    const first = stroke.points[0];
    const last = stroke.points[stroke.points.length - 1];
    context.beginPath();
    context.moveTo(first.x, first.y);
    context.lineTo(last.x, last.y);
    context.stroke();
  } else {
    context.beginPath();
    stroke.points.forEach((point, index) => {
      if (index === 0) context.moveTo(point.x, point.y);
      else context.lineTo(point.x, point.y);
    });
    context.stroke();
  }
  context.restore();
}

export function drawStrokes(context: CanvasRenderingContext2D, strokes: readonly AnnotationStroke[]): void {
  for (const stroke of strokes) drawStroke(context, stroke);
}

/**
 * Copies the current frame at its native resolution. A tainted or missing frame
 * throws instead of returning a blank canvas, so the UI can report a real failure.
 */
export function captureVideoFrame(video: HTMLVideoElement): HTMLCanvasElement {
  const width = video.videoWidth;
  const height = video.videoHeight;
  if (!width || !height || video.readyState < 2) {
    throw new FrameCaptureError('no-frame', '目前沒有可擷取的影格（尚未解碼出畫面）。');
  }
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext('2d');
  if (!context) throw new FrameCaptureError('draw-failed', '此瀏覽器無法建立繪圖緩衝區。');
  try {
    context.drawImage(video, 0, 0, width, height);
    // Reading one pixel proves the canvas is not tainted; a tainted canvas cannot export.
    context.getImageData(0, 0, 1, 1);
  } catch (error) {
    if (error instanceof DOMException && /Security/i.test(error.name)) {
      throw new FrameCaptureError('security', '影格擷取被瀏覽器安全限制擋下，無法匯出標註圖片。');
    }
    throw new FrameCaptureError('draw-failed', '影格擷取失敗，無法匯出標註圖片。');
  }
  return canvas;
}

/**
 * preload="metadata" leaves no decoded picture (WebKit reports readyState 1), so a
 * same-position seek asks the element for one real frame instead of guessing.
 */
export function waitForDecodedFrame(video: HTMLVideoElement, timeoutMs = 4000): Promise<boolean> {
  if (video.readyState >= 2 && video.videoWidth > 0) return Promise.resolve(true);
  return new Promise(resolve => {
    let settled = false;
    const detach = () => {
      window.clearTimeout(timer);
      video.removeEventListener('loadeddata', onProgress);
      video.removeEventListener('seeked', onProgress);
      video.removeEventListener('canplay', onProgress);
    };
    const finish = (decoded: boolean) => {
      if (settled) return;
      settled = true;
      detach();
      resolve(decoded);
    };
    const onProgress = () => { if (video.readyState >= 2 && video.videoWidth > 0) finish(true); };
    const timer = window.setTimeout(() => finish(false), timeoutMs);
    video.addEventListener('loadeddata', onProgress);
    video.addEventListener('seeked', onProgress);
    video.addEventListener('canplay', onProgress);
    try {
      const span = Number.isFinite(video.duration) && video.duration > 0 ? video.duration : video.currentTime + 1;
      video.currentTime = Math.min(video.currentTime + 0.001, span);
    } catch { /* a seek that the element refuses still leaves the timeout as the honest answer */ }
  });
}

export function composeAnnotation(base: HTMLCanvasElement, strokes: readonly AnnotationStroke[]): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = base.width;
  canvas.height = base.height;
  const context = canvas.getContext('2d');
  if (!context) throw new FrameCaptureError('draw-failed', '此瀏覽器無法建立繪圖緩衝區。');
  context.drawImage(base, 0, 0);
  drawStrokes(context, strokes);
  return canvas;
}

export function canvasToPngBlob(canvas: HTMLCanvasElement): Promise<Blob | null> {
  return new Promise(resolve => {
    canvas.toBlob(blob => resolve(blob), 'image/png');
  });
}
