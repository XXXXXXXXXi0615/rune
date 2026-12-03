import { useEffect, useRef, useState, useSyncExternalStore, type ReactNode } from 'react';
import { formatUsedSeconds } from '@/features/chat/chatMarkdown';
import { ChatMarkdown } from '@/components/chat/ChatMarkdown';
import { useReplyActionsStore } from '@/features/chat/replyActionsStore';
import { canSpeakReply, getSpeakingReplyId, stopSpeaking, subscribeSpeaking, toggleSpeakReply } from '@/features/chat/speakReply';
import { useToastStore } from '@/store/useToastStore';

function Icon({ children }: { children: ReactNode }) {
  return (
    <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      {children}
    </svg>
  );
}

export function AssistantReply({
  text,
  status,
  startedAt,
  finishedAt,
  reducedMotion = false,
  messageId,
  conversationId,
  conversationTitle,
  onCopy,
  onRegenerate,
  onDelete,
  copied = false,
}: {
  text: string;
  status: 'thinking' | 'streaming' | 'done' | 'stopped';
  startedAt?: number;
  finishedAt?: number;
  reducedMotion?: boolean;
  messageId?: string;
  conversationId?: string | null;
  conversationTitle?: string;
  onCopy?: () => void;
  onRegenerate?: () => void;
  onDelete?: () => void;
  copied?: boolean;
}) {
  const streaming = status === 'streaming' || status === 'thinking';
  const done = status === 'done' || status === 'stopped';
  const elapsedLabel = startedAt
    ? formatUsedSeconds(startedAt, finishedAt ?? Date.now())
    : null;
  const actionId = messageId || 'preview-reply';
  const feedback = useReplyActionsStore((state) => (messageId ? state.feedback[messageId] : undefined));
  const bookmarked = useReplyActionsStore((state) => (messageId ? state.bookmarks.some((item) => item.messageId === messageId) : false));
  const toggleFeedback = useReplyActionsStore((state) => state.toggleFeedback);
  const toggleBookmark = useReplyActionsStore((state) => state.toggleBookmark);
  const speakingId = useSyncExternalStore(subscribeSpeaking, getSpeakingReplyId, () => null);
  const speaking = speakingId === actionId;
  const [moreOpen, setMoreOpen] = useState(false);
  const [speechSupported, setSpeechSupported] = useState(false);
  const bodyRef = useRef<HTMLDivElement>(null);
  const moreRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setSpeechSupported(canSpeakReply());
  }, []);

  useEffect(() => () => { if (speaking) stopSpeaking(); }, [speaking]);

  useEffect(() => {
    if (!moreOpen) return undefined;
    const onPointer = (event: PointerEvent) => {
      if (!moreRef.current?.contains(event.target as Node)) setMoreOpen(false);
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setMoreOpen(false);
    };
    document.addEventListener('pointerdown', onPointer);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('pointerdown', onPointer);
      document.removeEventListener('keydown', onKey);
    };
  }, [moreOpen]);

  const copyText = async () => {
    if (onCopy) {
      onCopy();
      return;
    }
    try {
      await navigator.clipboard.writeText(text);
      useToastStore.getState().showToast('已複製');
    } catch { /* ignore */ }
  };

  const shareText = async () => {
    try {
      if (typeof navigator.share === 'function') {
        await navigator.share({ text });
        return;
      }
    } catch (error) {
      if ((error as { name?: string } | null)?.name === 'AbortError') return;
    }
    try {
      await navigator.clipboard.writeText(text);
      useToastStore.getState().showToast('已複製');
    } catch { /* ignore */ }
  };

  const selectText = () => {
    const node = bodyRef.current;
    const selection = window.getSelection();
    if (!node || !selection) return;
    const range = document.createRange();
    range.selectNodeContents(node);
    selection.removeAllRanges();
    selection.addRange(range);
    setMoreOpen(false);
  };

  const saveReply = () => {
    if (!messageId || !conversationId) return;
    toggleBookmark({
      conversationId,
      messageId,
      text,
      title: conversationTitle || '對話',
    });
  };

  return (
    <div className={`assistant-reply is-${status}`} data-slot="assistant-reply" data-status={status}>
      <div className="assistant-reply-status" aria-live="polite">
        {streaming ? (
          <span className={`assistant-reply-thinking${reducedMotion ? '' : ' is-shimmer'}`}>思考中</span>
        ) : (
          <span className="assistant-reply-used">
            <span className="assistant-reply-check" aria-hidden="true">✓</span>
            {elapsedLabel || '已完成'}
          </span>
        )}
      </div>
      {(text || streaming) && (
        <div ref={bodyRef}>
          <ChatMarkdown
            className="assistant-reply-body"
            text={text}
            streaming={streaming}
            reducedMotion={reducedMotion}
          />
        </div>
      )}
      {done && text && (
        <div className="assistant-reply-actions" role="group" aria-label="回覆操作">
          <button type="button" className="assistant-reply-action" onClick={() => void copyText()} aria-label={copied ? '已複製' : '複製'} data-testid="assistant-copy">
            <Icon><rect x="8" y="8" width="12" height="12" rx="2" /><path d="M16 8V5a2 2 0 0 0-2-2H5a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h3" /></Icon>
          </button>
          <button
            type="button"
            className={`assistant-reply-action${feedback === 'up' ? ' is-on' : ''}`}
            onClick={() => messageId && toggleFeedback(messageId, 'up')}
            aria-label="讚"
            aria-pressed={feedback === 'up'}
            data-testid="assistant-like"
          >
            <Icon><path d="M7 11v9H4a1 1 0 0 1-1-1v-7a1 1 0 0 1 1-1h3Zm0 0 5.2-7.2A2.2 2.2 0 0 1 16 5.2V9h3.4a1.6 1.6 0 0 1 1.6 1.9l-1.3 7.2A2 2 0 0 1 17.8 20H7" /></Icon>
          </button>
          <button
            type="button"
            className={`assistant-reply-action${feedback === 'down' ? ' is-on' : ''}`}
            onClick={() => messageId && toggleFeedback(messageId, 'down')}
            aria-label="倒讚"
            aria-pressed={feedback === 'down'}
            data-testid="assistant-dislike"
          >
            <Icon><path d="M7 13V4H4a1 1 0 0 0-1 1v7a1 1 0 0 0 1 1h3Zm0 0 5.2 7.2A2.2 2.2 0 0 0 16 18.8V15h3.4a1.6 1.6 0 0 0 1.6-1.9l-1.3-7.2A2 2 0 0 0 17.8 4H7" /></Icon>
          </button>
          {speechSupported && (
            <button
              type="button"
              className={`assistant-reply-action${speaking ? ' is-on' : ''}`}
              onClick={() => toggleSpeakReply(actionId, text)}
              aria-label={speaking ? '停止朗讀' : '朗讀'}
              aria-pressed={speaking}
              data-testid="assistant-speak"
            >
              {speaking ? (
                <Icon><rect x="7" y="7" width="10" height="10" rx="1.4" fill="currentColor" stroke="none" /></Icon>
              ) : (
                <Icon><path d="M4 9v6h3.5L13 19V5L7.5 9H4Z" /><path d="M16.5 8.5a5 5 0 0 1 0 7" /><path d="M18.7 6.2a8 8 0 0 1 0 11.6" /></Icon>
              )}
            </button>
          )}
          <button type="button" className="assistant-reply-action" onClick={() => void shareText()} aria-label="分享" data-testid="assistant-share">
            <Icon><path d="M12 14V4" /><path d="m8 8 4-4 4 4" /><path d="M5 16v2a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-2" /></Icon>
          </button>
          <button
            type="button"
            className={`assistant-reply-action${bookmarked ? ' is-on' : ''}`}
            onClick={saveReply}
            aria-label={bookmarked ? '取消收藏' : '存到資料夾'}
            aria-pressed={bookmarked}
            data-testid="assistant-save"
            disabled={!messageId || !conversationId}
          >
            <Icon>
              <path d="M3 7.5A2.5 2.5 0 0 1 5.5 5H9l2 2h7.5A2.5 2.5 0 0 1 21 9.5V18a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7.5Z" fill={bookmarked ? 'currentColor' : 'none'} fillOpacity={bookmarked ? 0.22 : 0} />
              <path d="M12 11v6" />
              <path d="m9 14 3 3 3-3" />
            </Icon>
          </button>
          <div className="assistant-reply-more" ref={moreRef}>
            <button
              type="button"
              className={`assistant-reply-action${moreOpen ? ' is-on' : ''}`}
              onClick={() => setMoreOpen((open) => !open)}
              aria-label="更多"
              aria-haspopup="menu"
              aria-expanded={moreOpen}
              data-testid="assistant-more"
            >
              <Icon><circle cx="5" cy="12" r="1.3" fill="currentColor" stroke="none" /><circle cx="12" cy="12" r="1.3" fill="currentColor" stroke="none" /><circle cx="19" cy="12" r="1.3" fill="currentColor" stroke="none" /></Icon>
            </button>
            {moreOpen && (
              <div className="assistant-reply-more-menu" role="menu" aria-label="更多回覆操作">
                {onRegenerate && (
                  <button type="button" role="menuitem" data-testid="assistant-regenerate" onClick={() => { setMoreOpen(false); onRegenerate(); }}>重新產生</button>
                )}
                {onDelete && (
                  <button type="button" role="menuitem" className="is-danger" data-testid="assistant-delete" onClick={() => { setMoreOpen(false); onDelete(); }}>刪除這則</button>
                )}
                <button type="button" role="menuitem" data-testid="assistant-select" onClick={selectText}>選取文字</button>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

export default AssistantReply;
