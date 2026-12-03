import { deleteAssets, savePortableAsset } from '@/store/assets';
import { importedCursorHotspot, validateCursorHotspot, type CursorHotspot, type ImportedCursorState } from './cursorHotspot';
import { useRuneCursorStore, type CursorFrame, type CursorPack } from './useRuneCursorStore';

export interface CursorImportFrame extends CursorHotspot { file: File; url: string; width: number; height: number }
export type CursorImportDraft = Partial<Record<ImportedCursorState, CursorImportFrame>> & { default: CursorImportFrame };
export type CursorImportHotspots = Partial<Record<ImportedCursorState, CursorHotspot>>;
export function revokeCursorDraft(draft: Partial<CursorImportDraft>) {
  Object.values(draft).forEach(frame => frame && URL.revokeObjectURL(frame.url));
}
export function applyCursorImportHotspots(draft: CursorImportDraft, hotspots: CursorImportHotspots): CursorImportDraft {
  const next: Partial<Record<ImportedCursorState, CursorImportFrame>> = {};
  for (const state of ['default', 'pointer', 'wait'] as const) {
    const frame = draft[state];
    if (!frame) continue;
    const hotspot = hotspots[state] ?? frame;
    validateCursorHotspot(hotspot.hotspotX, hotspot.hotspotY, frame.width, frame.height);
    next[state] = { ...frame, hotspotX: hotspot.hotspotX, hotspotY: hotspot.hotspotY };
  }
  return next as CursorImportDraft;
}
export async function validateCursorImport(files: Partial<Record<ImportedCursorState, File>>, hotspots: CursorImportHotspots = {}): Promise<CursorImportDraft> {
  if (!files.default) throw new Error('請選擇 Default PNG。');
  const draft: Partial<CursorImportDraft> = {};
  try {
    for (const state of ['default', 'pointer', 'wait'] as const) {
      const file = files[state];
      if (!file) continue;
      if (file.type !== 'image/png') throw new Error('只接受 image/png 圖片。');
      const url = URL.createObjectURL(file);
      try {
        const image = new Image(); image.src = url;
        await image.decode();
        draft[state] = {
          file,
          url,
          width: image.naturalWidth,
          height: image.naturalHeight,
          ...importedCursorHotspot(state, image.naturalWidth, image.naturalHeight, hotspots[state]),
        };
      } catch { URL.revokeObjectURL(url); throw new Error('PNG 無法解碼或尺寸無效。'); }
    }
    return draft as CursorImportDraft;
  } catch (error) { revokeCursorDraft(draft); throw error; }
}
export async function saveCursorImport(name: string, draft: CursorImportDraft, cancelled: () => boolean): Promise<CursorPack | null> {
  const created: string[] = [];
  let owned = false;
  try {
    const checked = applyCursorImportHotspots(draft, {});
    const frames: Partial<Record<ImportedCursorState, CursorFrame>> = {};
    for (const state of ['default', 'pointer', 'wait'] as const) {
      const frame = checked[state]; if (!frame) continue;
      const assetId = await savePortableAsset(frame.file, 'image/png'); created.push(assetId);
      frames[state] = { assetId, mimeType: 'image/png', hotspotX: frame.hotspotX, hotspotY: frame.hotspotY };
      if (cancelled()) return null;
    }
    const pack: CursorPack = { id: crypto.randomUUID(), name: name.trim(), default: frames.default!, pointer: frames.pointer, wait: frames.wait, installedAt: Date.now() };
    if (cancelled()) return null;
    useRuneCursorStore.getState().installPack(pack); owned = true;
    return pack;
  } finally { if (!owned && created.length) {
      const packs = Object.values(useRuneCursorStore.getState().installedPacks);
      const unowned = created.filter(id => !packs.some(pack => [pack.default, pack.pointer, pack.wait].some(frame => frame?.assetId === id)));
      if (unowned.length) await deleteAssets(unowned);
    } }
}
