import type { Conversation } from '@/types';
import { getVisibleMessages } from '@/features/chat/messageVisibility';

export const DEFAULT_UNTITLED_CONVERSATION_TITLE = '新對話';

/** Empty untitled drafts that should be hidden from history lists only. Data is not deleted. */
export function isHiddenEmptyHistoryDraft(conversation: Conversation): boolean {
  if (conversation.customTitle?.trim()) return false;
  const title = (conversation.title || '').trim() || DEFAULT_UNTITLED_CONVERSATION_TITLE;
  if (title !== DEFAULT_UNTITLED_CONVERSATION_TITLE) return false;
  return getVisibleMessages(conversation.messages).length === 0;
}
