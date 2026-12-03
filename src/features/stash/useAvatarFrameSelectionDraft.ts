import { useCallback, useMemo, useState } from 'react';
import {
  assignedFrameId,
  commitFrameSelection,
  frameFromCatalog,
  listAvatarFrameCatalog,
  type ApplySaveResult,
  type AvatarFrameSubject,
} from './avatarFrameApply';
import { useAvatarFrameApplyState } from './useAvatarFrameApply';

export function useAvatarFrameSelectionDraft(subject: AvatarFrameSubject | null) {
  const state = useAvatarFrameApplyState();
  const catalog = useMemo(() => listAvatarFrameCatalog(state), [state]);
  const assignedId = assignedFrameId(state, subject);
  const [draftId, setDraftId] = useState<string | null>(assignedId);
  const [originId, setOriginId] = useState<string | null>(assignedId);
  const subjectKey = subject === 'user' ? 'user' : subject?.characterId ?? '';

  if (originId !== assignedId) {
    setOriginId(assignedId);
    setDraftId(assignedId);
  }

  const draftFrame = useMemo(
    () => (draftId == null ? null : catalog.find((frame) => frame.id === draftId) ?? null),
    [catalog, draftId],
  );
  const dirty = Boolean(subject) && draftId !== assignedId;

  const select = useCallback((frameId: string | null) => {
    setDraftId(frameId);
  }, []);

  const revert = useCallback(() => {
    setDraftId(assignedId);
  }, [assignedId]);

  const commit = useCallback((): ApplySaveResult => {
    if (!subject) return 'failed';
    if (draftId !== assignedId && draftId !== null && !frameFromCatalog(state, draftId)) return 'failed';
    if (!dirty) return 'ok';
    return commitFrameSelection(subject, draftId);
  }, [assignedId, dirty, draftId, state, subject]);

  return {
    subject,
    subjectKey,
    catalog,
    assignedId,
    draftId,
    draftFrame,
    dirty,
    select,
    revert,
    commit,
  };
}

export type AvatarFrameSelectionDraft = ReturnType<typeof useAvatarFrameSelectionDraft>;
