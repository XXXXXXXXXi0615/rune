import { validateMomentImageFiles } from './media';
import { compressImageFile } from '@/utils/imageCompression';
import { savePortableAsset } from '@/store/assets';
import { useAppStore } from '@/store/useAppStore';

/** Reuses image policy/processing and commits only the existing profile reference. */
export async function replaceMomentCover(file: File, isCurrent: () => boolean) {
  validateMomentImageFiles([file]);
  const previous = useAppStore.getState().profile.coverAssetId;
  const blob = await compressImageFile(file, { maxWidth: 1800, maxHeight: 1800, outputType: 'image/webp', quality: .86 });
  const id = await savePortableAsset(blob, blob.type);
  if (!isCurrent() || useAppStore.getState().profile.coverAssetId !== previous) throw new Error('封面已變更，請重新選擇圖片。');
  try {
    useAppStore.getState().updateProfile({ coverAssetId: id });
    if (useAppStore.getState().profile.coverAssetId !== id) throw new Error('封面未能儲存。');
  } catch (error) {
    // Zustand can commit memory before persistence reports failure. Restore only
    // this operation's reference through the same canonical action.
    if (useAppStore.getState().profile.coverAssetId === id) {
      try { useAppStore.getState().updateProfile({ coverAssetId: previous }); }
      catch { throw new Error('封面儲存失敗，請確認裝置儲存空間後重試。'); }
    }
    throw error;
  }
  // No shared-asset deletion: reference ownership is not exclusive to this view.
  return id;
}

export function removeMomentCover() {
  const previous = useAppStore.getState().profile.coverAssetId;
  try { useAppStore.getState().updateProfile({ coverAssetId: undefined }); }
  catch (error) {
    if (useAppStore.getState().profile.coverAssetId === undefined) useAppStore.getState().updateProfile({ coverAssetId: previous });
    throw error;
  }
}
