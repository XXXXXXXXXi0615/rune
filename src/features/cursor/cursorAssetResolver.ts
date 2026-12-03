import { getAsset } from '@/store/assets';
import type { CursorFrame, CursorPack } from './useRuneCursorStore';
import { validateCursorHotspot } from './cursorHotspot';

export interface ResolvedCursorFrame extends CursorFrame {
  url: string;
}

export interface ResolvedCursorPack {
  id: string;
  default: ResolvedCursorFrame;
  pointer?: ResolvedCursorFrame;
  wait?: ResolvedCursorFrame;
}

async function decodePng(blob: Blob, frame: CursorFrame): Promise<string> {
  if (blob.type !== 'image/png') throw new Error('Rune cursor assets must be PNG');
  const url = URL.createObjectURL(blob);
  try {
    const image = new Image();
    image.src = url;
    if (typeof image.decode === 'function') await image.decode();
    else await new Promise<void>((resolve, reject) => {
      image.onload = () => resolve();
      image.onerror = () => reject(new Error('Rune cursor asset decode failed'));
    });
    validateCursorHotspot(frame.hotspotX, frame.hotspotY, image.naturalWidth, image.naturalHeight);
    return url;
  } catch (error) {
    URL.revokeObjectURL(url);
    throw error;
  }
}

async function resolveFrame(frame: CursorFrame): Promise<ResolvedCursorFrame> {
  const blob = await getAsset(frame.assetId);
  if (!blob) throw new Error(`Missing Rune cursor asset: ${frame.assetId}`);
  return { ...frame, url: await decodePng(blob, frame) };
}

export function revokeResolvedCursorPack(pack?: ResolvedCursorPack | null) {
  if (!pack) return;
  [pack.default, pack.pointer, pack.wait].forEach((frame) => {
    if (frame) URL.revokeObjectURL(frame.url);
  });
}

export async function resolveCursorPack(pack: CursorPack): Promise<ResolvedCursorPack> {
  const resolved: ResolvedCursorPack = { id: pack.id, default: await resolveFrame(pack.default) };
  try {
    if (pack.pointer) resolved.pointer = await resolveFrame(pack.pointer);
    if (pack.wait) resolved.wait = await resolveFrame(pack.wait);
    return resolved;
  } catch (error) {
    revokeResolvedCursorPack(resolved);
    throw error;
  }
}
