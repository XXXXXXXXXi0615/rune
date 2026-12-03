export interface FirstSendActions {
  createConversation: () => string;
  createConversationInProject: (projectId: string) => string;
  hasProject?: (projectId: string) => boolean;
}

export function createConversationOnFirstSend(
  existingId: string | undefined,
  draftProjectId: string | undefined,
  actions: FirstSendActions,
): { id: string; created: boolean } {
  if (existingId) return { id: existingId, created: false };
  if (draftProjectId && (actions.hasProject?.(draftProjectId) ?? true)) {
    return { id: actions.createConversationInProject(draftProjectId), created: true };
  }
  return { id: actions.createConversation(), created: true };
}
