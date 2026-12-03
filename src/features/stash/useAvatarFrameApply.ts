import { useEffect, useMemo, useSyncExternalStore } from 'react';
import {
  AVATAR_FRAME_APPLY_KEY,
  getAvatarFrameApplySnapshot,
  refreshAvatarFrameApplyFromStorage,
  resolveAssignedFrame,
  subscribeAvatarFrameApply,
  type AvatarFrameApplyState,
  type AvatarFrameSubject,
  type StoredAvatarFrame,
} from './avatarFrameApply';

export function useAvatarFrameApplyState(): AvatarFrameApplyState {
  const state = useSyncExternalStore(subscribeAvatarFrameApply, getAvatarFrameApplySnapshot, getAvatarFrameApplySnapshot);
  useEffect(() => {
    refreshAvatarFrameApplyFromStorage();
    const onStorage = (event: StorageEvent) => {
      if (event.key === null || event.key === AVATAR_FRAME_APPLY_KEY) refreshAvatarFrameApplyFromStorage();
    };
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, []);
  return state;
}

export function useAssignedAvatarFrame(subject: AvatarFrameSubject | null | undefined): StoredAvatarFrame | null {
  const state = useAvatarFrameApplyState();
  return useMemo(() => resolveAssignedFrame(state, subject), [state, subject]);
}
