import type { AvatarCrop, AvatarShape } from '@/types';
import { useAppStore } from '@/store/useAppStore';
import { STORAGE_KEY } from '@/store/storage';
import { cropFromSettings, sanitizeSettings, type AvatarFrameSettings } from './avatarFrameMath';

export type AppearanceSaveResult = 'ok' | 'failed';

function cropEqual(a: AvatarCrop | undefined | null, b: AvatarCrop): boolean {
  return Boolean(a) && a!.zoom === b.zoom && a!.offsetX === b.offsetX && a!.offsetY === b.offsetY && a!.rotate === b.rotate;
}

/**
 * Commit shape + crop to the canonical Profile owner (useAppStore.profile).
 * Success requires the durable localStorage payload to read back the exact
 * values; on any failure the previous appearance is restored.
 */
export function commitUserAvatarAppearance(
  settings: Partial<AvatarFrameSettings>,
  storage: Pick<Storage, 'getItem'> = localStorage,
): AppearanceSaveResult {
  const store = useAppStore.getState();
  const prevShape = store.profile.avatarShape;
  const prevCrop = store.profile.avatarCrop;
  const sanitized = sanitizeSettings(settings);
  const shape: AvatarShape = sanitized.shape;
  const crop = cropFromSettings(sanitized);
  try {
    store.updateProfile({ avatarShape: shape, avatarCrop: crop });
  } catch {
    return 'failed';
  }
  try {
    const raw = storage.getItem(STORAGE_KEY);
    const parsed = raw ? JSON.parse(raw) as { state?: { profile?: { avatarShape?: string; avatarCrop?: AvatarCrop } } } : null;
    const profile = parsed?.state?.profile;
    if (profile?.avatarShape === shape && cropEqual(profile.avatarCrop, crop)) return 'ok';
  } catch { /* fall through to rollback */ }
  try {
    useAppStore.getState().updateProfile({ avatarShape: prevShape, avatarCrop: prevCrop });
  } catch { /* persist may still be blocked; restore memory below */ }
  try {
    useAppStore.setState((s) => ({ profile: { ...s.profile, avatarShape: prevShape, avatarCrop: prevCrop } }));
  } catch { /* memory already restored by the set() preceding the persist failure */ }
  return 'failed';
}