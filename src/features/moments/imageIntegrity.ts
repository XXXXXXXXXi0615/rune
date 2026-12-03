import { MomentMediaError } from './mediaError';

/** MIME labels alone do not establish the encoded image format. */
export async function validateMomentImageContent(blob: Blob): Promise<{ width: number; height: number }> {
  const bytes = new Uint8Array(await blob.slice(0, 16).arrayBuffer());
  const signature = blob.type === 'image/png'
    ? [137,80,78,71,13,10,26,10].every((value, index) => bytes[index] === value)
    : blob.type === 'image/jpeg'
      ? bytes[0] === 255 && bytes[1] === 216 && bytes[2] === 255
      : blob.type === 'image/webp'
        && String.fromCharCode(...bytes.slice(0,4)) === 'RIFF'
        && String.fromCharCode(...bytes.slice(8,12)) === 'WEBP';
  if (!signature) throw new MomentMediaError('圖片內容不是有效的 PNG、JPEG 或 WebP；請匯出為支援格式後重試');
  try {
    if (typeof createImageBitmap === 'function') {
      const bitmap = await createImageBitmap(blob);
      try {
        if (!bitmap.width || !bitmap.height) throw new Error('Empty image');
        return { width: bitmap.width, height: bitmap.height };
      } finally { bitmap.close(); }
    }
    const url = URL.createObjectURL(blob);
    try {
      const image = new Image();
      image.src = url;
      await image.decode();
      if (!image.naturalWidth || !image.naturalHeight) throw new Error('Empty image');
      return { width: image.naturalWidth, height: image.naturalHeight };
    } finally { URL.revokeObjectURL(url); }
  } catch { throw new MomentMediaError('圖片無法解碼；請選擇完整的 PNG、JPEG 或 WebP 圖片'); }
}
