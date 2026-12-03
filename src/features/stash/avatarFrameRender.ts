import { ellipseForSize, shapeMaskBox, traceShapePath, type AvatarFrameSettings } from './avatarFrameMath';

function sourceSize(image: CanvasImageSource): { width: number; height: number } {
  if (image instanceof HTMLImageElement) {
    return { width: image.naturalWidth, height: image.naturalHeight };
  }
  if (image instanceof HTMLVideoElement) {
    return { width: image.videoWidth, height: image.videoHeight };
  }
  if (image instanceof HTMLCanvasElement) {
    return { width: image.width, height: image.height };
  }
  if (typeof ImageBitmap !== 'undefined' && image instanceof ImageBitmap) {
    return { width: image.width, height: image.height };
  }
  if (typeof OffscreenCanvas !== 'undefined' && image instanceof OffscreenCanvas) {
    return { width: image.width, height: image.height };
  }
  return { width: 0, height: 0 };
}

export function drawPlaceholder(ctx: CanvasRenderingContext2D, size: number): void {
  const gradient = ctx.createLinearGradient(0, 0, size, size);
  gradient.addColorStop(0, '#5d667e');
  gradient.addColorStop(1, '#282b3d');
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, size, size);
  ctx.fillStyle = '#fbd8af';
  ctx.beginPath();
  ctx.arc(size * 0.5, size * 0.43, size * 0.18, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#e4b46b';
  ctx.beginPath();
  ctx.ellipse(size * 0.5, size * 0.88, size * 0.34, size * 0.3, 0, 0, Math.PI * 2);
  ctx.fill();
}

export function renderAvatarFrame(
  ctx: CanvasRenderingContext2D,
  size: number,
  input: {
    settings: AvatarFrameSettings;
    avatar: CanvasImageSource | null;
    frame: CanvasImageSource | null;
    showGuides?: boolean;
  },
): void {
  ctx.clearRect(0, 0, size, size);
  const { cx, cy, rx, ry } = ellipseForSize(input.settings, size);
  const hasFrame = Boolean(input.frame);
  const box = shapeMaskBox(input.settings, size, hasFrame);
  ctx.save();
  if (hasFrame) {
    // Photo stays inside the frame opening; the shape mask never clips the frame overlay.
    ctx.beginPath();
    ctx.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2);
    ctx.clip();
  }
  traceShapePath(ctx, input.settings.shape, box);
  ctx.clip();
  if (input.avatar) {
    const { width, height } = sourceSize(input.avatar);
    if (width > 0 && height > 0) {
      const base = Math.max(box.w / width, box.h / height) * input.settings.zoom;
      ctx.translate(box.x + box.w / 2 + input.settings.offsetX / 100 * size, box.y + box.h / 2 + input.settings.offsetY / 100 * size);
      ctx.rotate(input.settings.rotate * Math.PI / 180);
      ctx.drawImage(input.avatar, -width * base / 2, -height * base / 2, width * base, height * base);
    }
  } else {
    const back = document.createElement('canvas');
    back.width = back.height = 128;
    const placeholder = back.getContext('2d');
    if (placeholder) {
      drawPlaceholder(placeholder, 128);
      ctx.drawImage(back, 0, 0, size, size);
    }
  }
  ctx.restore();
  if (input.frame) ctx.drawImage(input.frame, 0, 0, size, size);
  if (input.showGuides && input.settings.guide) {
    ctx.save();
    ctx.strokeStyle = 'rgba(255,211,130,.95)';
    ctx.lineWidth = Math.max(1, size / 360);
    ctx.setLineDash([size / 95, size / 125]);
    traceShapePath(ctx, input.settings.shape, box);
    ctx.stroke();
    if (hasFrame) {
      ctx.setLineDash([]);
      ctx.beginPath();
      ctx.ellipse(cx, cy, rx * 0.72, ry * 0.72, 0, 0, Math.PI * 2);
      ctx.strokeStyle = 'rgba(247,255,255,.55)';
      ctx.stroke();
    }
    ctx.restore();
  }
}

/** Later-ready PNG composer for applying a frame to a Rune avatar. Not wired in v1. */
export async function composeAvatarFramePng(input: {
  settings: AvatarFrameSettings;
  avatar: CanvasImageSource | null;
  frame: CanvasImageSource | null;
  size?: number;
}): Promise<Blob> {
  const size = input.size ?? input.settings.outputSize;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('PNG 編碼失敗，請檢查瀏覽器記憶體。');
  renderAvatarFrame(ctx, size, { ...input, showGuides: false });
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/png'));
  if (!blob) throw new Error('PNG 編碼失敗，請檢查瀏覽器記憶體。');
  return blob;
}
