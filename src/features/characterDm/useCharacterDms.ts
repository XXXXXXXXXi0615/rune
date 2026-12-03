import { useCallback, useEffect, useSyncExternalStore } from 'react';
import {
  appendThreadMessage,
  getCharacterDmSnapshot,
  listOrphanedThreads,
  listThreadsForGroup,
  listThreadsForViewer,
  markThreadRead,
  openOrCreateThread,
  refreshCharacterDmsFromStorage,
  setThreadSpeaker,
  subscribeCharacterDms,
  type ParentGroupRef,
} from './characterDmStorage';

export function useCharacterDms() {
  const state = useSyncExternalStore(subscribeCharacterDms, getCharacterDmSnapshot, emptySnapshot);
  useEffect(() => {
    const onStorage = (event: StorageEvent) => {
      if (event.key === null || event.key === 'rune.characterDMs.v1') refreshCharacterDmsFromStorage();
    };
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, []);
  const threadsForGroup = useCallback((parentGroupId: string) => listThreadsForGroup(state, parentGroupId), [state]);
  const threadsForViewer = useCallback((parentGroupId: string, viewerId: string) => listThreadsForViewer(state, parentGroupId, viewerId), [state]);
  const orphanedThreads = useCallback((groups: readonly ParentGroupRef[]) => listOrphanedThreads(state, groups), [state]);
  return {
    state,
    threadsForGroup,
    threadsForViewer,
    orphanedThreads,
    openOrCreateThread,
    appendThreadMessage,
    setThreadSpeaker,
    markThreadRead,
  };
}

function emptySnapshot() {
  return getCharacterDmSnapshot();
}
