import { WALLPAPER_MAX_FILE_BYTES } from '@/storage/wallpaperStorage';

export const terminalCropDefaults = { x: 50, y: 50, scale: 1 };
export type TerminalCrop = typeof terminalCropDefaults;
export type TerminalWallpaper = { original: Blob; crop: TerminalCrop };

const mimeTypes = ['image/png', 'image/jpeg', 'image/webp'];
const maxSide = 8192;
const maxPixels = 32_000_000;

type WallpaperError = 'format' | 'size' | 'decode' | 'dimensions' | 'read';

export async function prepareTerminalWallpaper(file: File): Promise<{ original: Blob } | { error: WallpaperError }> {
  const reportedType = file.type === 'image/jpg' ? 'image/jpeg' : file.type;
  const knownType = reportedType !== '' && reportedType !== 'application/octet-stream';
  if (knownType && !mimeTypes.includes(reportedType)) return { error: 'format' };
  if (file.size > WALLPAPER_MAX_FILE_BYTES) return { error: 'size' };
  if (!file.size) return { error: 'decode' };

  let data: ArrayBuffer;
  try { data = await file.arrayBuffer(); }
  catch { return { error: 'read' }; }

  const bytes = new Uint8Array(data, 0, Math.min(12, data.byteLength));
  const startsWith = (prefix: number[], offset = 0) => prefix.every((byte, index) => bytes[index + offset] === byte);
  const signature = startsWith([137, 80, 78, 71, 13, 10, 26, 10]) ? 'image/png'
    : startsWith([255, 216, 255]) ? 'image/jpeg'
      : startsWith([82, 73, 70, 70]) && startsWith([87, 69, 66, 80], 8) ? 'image/webp' : undefined;
  if (!signature) return { error: knownType ? 'decode' : 'format' };
  if (knownType && signature !== reportedType) return { error: 'decode' };

  const original = new Blob([data], { type: signature });
  const url = URL.createObjectURL(original);
  try {
    const image = new Image();
    image.src = url;
    await image.decode();
    const { naturalWidth: width, naturalHeight: height } = image;
    if (!width || !height) return { error: 'decode' };
    if (width > maxSide || height > maxSide || width * height > maxPixels) return { error: 'dimensions' };
    return { original };
  } catch {
    return { error: 'decode' };
  } finally {
    URL.revokeObjectURL(url);
  }
}

export function terminalCropStyle(crop: TerminalCrop) {
  const position = `${crop.x}% ${crop.y}%`;
  return { objectPosition: position, transformOrigin: position, scale: String(crop.scale) };
}
