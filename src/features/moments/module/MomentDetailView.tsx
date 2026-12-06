import { useCallback, useEffect, useRef, useState } from 'react';
import { MomentCommentSheet } from '@/components/chat/moments/MomentCommentSheet';
import { MomentConfirmDialog } from '@/components/chat/moments/MomentConfirmDialog';
import { MomentPostCard } from '@/components/chat/moments/MomentPostCard';
import type { MomentComment, MomentPost } from '@/features/moments/domain';
import { useMomentsStore } from '@/features/moments/store';
import { CloseGlyph } from './MomentsModule';
import { useBackToMomentsList } from './momentsRoute';

type DeleteTarget = { kind: 'post'; post: MomentPost } | { kind: 'comment'; comment: MomentComment };

/** One post inside the moments window. Back returns to the list; the list keeps its scroll position. */
export function MomentDetailView({ postId, onClose }: { postId: string; onClose: () => void }) {
  const backToList = useBackToMomentsList();
  const posts = useMomentsStore((state) => state.posts);
  const comments = useMomentsStore((state) => state.comments);
  const hydrated = useMomentsStore((state) => state.hydrated);
  const hydrate = useMomentsStore((state) => state.hydrate);
  const toggleLike = useMomentsStore((state) => state.toggleLike);
  const deletePost = useMomentsStore((state) => state.deletePost);
  const deleteComment = useMomentsStore((state) => state.deleteComment);
  const [commentTarget, setCommentTarget] = useState<{ post: MomentPost; replyTo?: MomentComment }>();
  const [deleteTarget, setDeleteTarget] = useState<DeleteTarget>();
  const restoreFocusRef = useRef<HTMLElement | null>(null);
  const post = posts.find((item) => item.id === postId);

  useEffect(() => { void hydrate().catch(() => {}); }, [hydrate]);
  const closeOverlay = useCallback(() => {
    setCommentTarget(undefined);
    setDeleteTarget(undefined);
    window.requestAnimationFrame(() => restoreFocusRef.current?.focus());
  }, []);
  const remember = (element: HTMLElement) => { restoreFocusRef.current = element; };

  return (
    <section className="moment-detail-page" data-testid={hydrated && !post ? 'moment-detail-not-found' : 'moment-detail-page'} data-moment-post-id={postId}>
      <header className="moments-modal__compact moments-modal__compact--detail">
        <button type="button" className="moments-modal__icon-btn" aria-label="返回朋友圈" data-testid="moment-detail-back" onClick={backToList}>
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="m15 18-6-6 6-6" /></svg>
        </button>
        <h2>動態詳情</h2>
        <div className="moments-modal__compact-actions">
          <button type="button" className="moments-modal__icon-btn" aria-label="關閉朋友圈" title="關閉" data-testid="moments-close-detail" onClick={onClose}><CloseGlyph /></button>
        </div>
      </header>
      <div className="moments-modal__scroll moments-modal__scroll--detail">
        <div className="moments-modal__inner moments-modal__inner--detail">
          {!hydrated && <p className="moments-loading" role="status">正在整理這條動態…</p>}
          {hydrated && post && <MomentPostCard
            post={post} comments={comments} detail
            onLike={(item) => void toggleLike(item.id)}
            onComment={(item, trigger) => { remember(trigger); setCommentTarget({ post: item }); }}
            onReply={(item, replyTo, trigger) => { remember(trigger); setCommentTarget({ post: item, replyTo }); }}
            onDeletePost={(item, trigger) => { remember(trigger); setDeleteTarget({ kind: 'post', post: item }); }}
            onDeleteComment={(item, trigger) => { remember(trigger); setDeleteTarget({ kind: 'comment', comment: item }); }}
          />}
          {hydrated && !post && <div className="moment-detail-empty"><p>找不到這條動態。</p><button type="button" className="moment-detail-empty__back" onClick={backToList}>回到朋友圈</button></div>}
        </div>
      </div>
      {commentTarget && <MomentCommentSheet postId={commentTarget.post.id} replyTo={commentTarget.replyTo} replyToName={commentTarget.replyTo ? '這則留言' : undefined} onClose={closeOverlay} />}
      {deleteTarget && <MomentConfirmDialog
        title={deleteTarget.kind === 'post' ? '刪除這條動態？' : '刪除這則留言？'}
        description={deleteTarget.kind === 'post' ? '動態、留言與未被引用的圖片都會從本機移除。' : '只會移除這則留言。'}
        onCancel={closeOverlay}
        onConfirm={async () => {
          if (deleteTarget.kind === 'post') {
            const removed = await deletePost(deleteTarget.post.id);
            if (removed) { setDeleteTarget(undefined); backToList(); return; }
          } else await deleteComment(deleteTarget.comment.id);
          closeOverlay();
        }}
      />}
    </section>
  );
}
