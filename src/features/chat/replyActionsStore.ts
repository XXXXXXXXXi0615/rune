import { create } from 'zustand';
import { persist } from 'zustand/middleware';

export const REPLY_ACTIONS_STORAGE_KEY = 'rune.chatReplyActions.v1';

export type ReplyFeedback = 'up' | 'down';

export interface SavedReply {
  id: string;
  conversationId: string;
  messageId: string;
  text: string;
  title: string;
  savedAt: number;
}

interface ReplyActionsState {
  feedback: Record<string, ReplyFeedback>;
  bookmarks: SavedReply[];
  setFeedback: (messageId: string, value: ReplyFeedback | null) => void;
  toggleFeedback: (messageId: string, value: ReplyFeedback) => void;
  isBookmarked: (messageId: string) => boolean;
  toggleBookmark: (entry: Omit<SavedReply, 'id' | 'savedAt'> & { id?: string; savedAt?: number }) => void;
  removeBookmark: (messageId: string) => void;
}

function bookmarkId(conversationId: string, messageId: string) {
  return `${conversationId}:${messageId}`;
}

export const useReplyActionsStore = create<ReplyActionsState>()(
  persist(
    (set, get) => ({
      feedback: {},
      bookmarks: [],
      setFeedback: (messageId, value) => {
        set((state) => {
          const next = { ...state.feedback };
          if (!value) delete next[messageId];
          else next[messageId] = value;
          return { feedback: next };
        });
      },
      toggleFeedback: (messageId, value) => {
        const current = get().feedback[messageId];
        get().setFeedback(messageId, current === value ? null : value);
      },
      isBookmarked: (messageId) => get().bookmarks.some((item) => item.messageId === messageId),
      toggleBookmark: (entry) => {
        set((state) => {
          const exists = state.bookmarks.some((item) => item.messageId === entry.messageId);
          if (exists) {
            return { bookmarks: state.bookmarks.filter((item) => item.messageId !== entry.messageId) };
          }
          const saved: SavedReply = {
            id: entry.id || bookmarkId(entry.conversationId, entry.messageId),
            conversationId: entry.conversationId,
            messageId: entry.messageId,
            text: entry.text,
            title: entry.title,
            savedAt: entry.savedAt ?? Date.now(),
          };
          return { bookmarks: [saved, ...state.bookmarks] };
        });
      },
      removeBookmark: (messageId) => {
        set((state) => ({ bookmarks: state.bookmarks.filter((item) => item.messageId !== messageId) }));
      },
    }),
    { name: REPLY_ACTIONS_STORAGE_KEY },
  ),
);
