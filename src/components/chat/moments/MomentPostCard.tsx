import '@/components/ui/rune/RuneGlassSurface.css';
import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { momentsDetailPath, useMomentsDetailLinkState } from '@/features/moments/module/momentsRoute';
import { AvatarImage } from '@/components/ui/AvatarImage';
import { frameSubjectForMomentAuthor } from '@/features/stash/avatarFrameApply';
import { ChatIcon } from '@/components/icons/LunartideIcons';
import { CURRENT_USER_MOMENT_AUTHOR_ID, type MomentAuthorId, type MomentComment, type MomentPost } from '@/features/moments/domain';
import { selectMomentComments } from '@/features/moments/selectors';
import { relativeTime } from '@/utils/relativeTime';
import { useToastStore } from '@/store/useToastStore';
import { useMomentAuthor, useMomentAuthorLookup } from './useMomentAuthor';
export { useMomentAuthor } from './useMomentAuthor';
import { MomentMediaGrid } from './MomentMediaGrid';
import { MomentPostText } from './MomentPostText';

function formatMomentTime(timestamp: number): string {
  const date = new Date(timestamp);
  return new Intl.DateTimeFormat('zh-TW', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' }).format(date);
}

function MomentCommentRow({ comment, onReply, onDelete }: { comment: MomentComment; onReply: (comment: MomentComment, trigger: HTMLElement) => void; onDelete: (comment: MomentComment, trigger: HTMLElement) => void }) {
  const author = useMomentAuthor(comment.authorId);
  const target = useMomentAuthor(comment.replyToAuthorId ?? comment.authorId);
  return (
    <div className="moment-comment-row" data-comment-id={comment.id}>
      <p><strong>{author.displayName}</strong>{comment.parentCommentId && <><span> 回覆 </span><strong>{target.displayName}</strong></>}<span>：{comment.text}</span><time dateTime={new Date(comment.createdAt).toISOString()}>{relativeTime(comment.createdAt)}</time></p>
      <div><button type="button" onClick={(event) => onReply(comment, event.currentTarget)}>回覆</button><button type="button" onClick={(event) => onDelete(comment, event.currentTarget)}>刪除</button></div>
    </div>
  );
}

function MomentLikedBy({ ids }: { ids: MomentAuthorId[] }) {
  const lookup = useMomentAuthorLookup();
  const names = ids.map((id) => lookup(id).displayName);
  return <p className="moment-likes" data-testid="moment-liked-by"><span aria-hidden="true">♡</span>{names.join('、')}</p>;
}

function MomentPostMenu({ post, onEditPost, onDeletePost }: {
  post: MomentPost;
  onEditPost?: (post: MomentPost, trigger: HTMLElement) => void;
  onDeletePost: (post: MomentPost, trigger: HTMLElement) => void;
}) {
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const showToast = useToastStore((state) => state.showToast);
  useEffect(() => {
    if (!open) return;
    const pointer = (event: PointerEvent) => {
      if (!root.current?.contains(event.target as Node)) setOpen(false);
    };
    const key = (event: KeyboardEvent) => {
      if (event.key === 'Escape') { setOpen(false); trigger.current?.focus(); }
    };
    document.addEventListener('pointerdown', pointer);
    document.addEventListener('keydown', key);
    return () => { document.removeEventListener('pointerdown', pointer); document.removeEventListener('keydown', key); };
  }, [open]);
  const isOwn = post.authorId === CURRENT_USER_MOMENT_AUTHOR_ID;
  const canEdit = Boolean(onEditPost) && isOwn;
  const copyText = async () => {
    setOpen(false);
    const text = post.text.trim();
    if (!text) {
      showToast('沒有可複製的文字');
      return;
    }
    try {
      await navigator.clipboard.writeText(text);
      showToast('已複製文字');
    } catch {
      showToast('複製失敗');
    }
  };
  return (
    <div className="moment-post-menu-root" ref={root}>
      <button type="button" ref={trigger} className="moment-post-menu-trigger" aria-label="動態選項" aria-haspopup="menu" aria-expanded={open} onClick={() => setOpen(value => !value)} data-testid="moment-post-menu" data-pet-safe-region="interactive">
        <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="5" cy="12" r="1.7" /><circle cx="12" cy="12" r="1.7" /><circle cx="19" cy="12" r="1.7" /></svg>
      </button>
      {open && <div className="post-action-menu" role="menu" aria-label="動態管理" data-testid="moment-post-menu-list">
        <button type="button" role="menuitem" className="post-action-item" aria-label="複製文字" data-testid="moment-post-copy" onClick={() => { void copyText(); }}>
          <svg viewBox="0 0 24 24" aria-hidden="true"><rect x="8" y="8" width="10" height="12" rx="1.5" /><path d="M6 16H5a1.5 1.5 0 0 1-1.5-1.5v-11A1.5 1.5 0 0 1 5 2h11A1.5 1.5 0 0 1 17.5 3.5V6" /></svg>複製文字
        </button>
        {canEdit && <button type="button" role="menuitem" className="post-action-item" aria-label="編輯動態" data-testid="moment-post-edit" onClick={(event) => { setOpen(false); onEditPost?.(post, event.currentTarget); }}>
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 20h4L19.5 8.5a2.12 2.12 0 0 0-3-3L5 17v3Z" /><path d="m13.5 6.5 3 3" /></svg>編輯動態
        </button>}
        {isOwn && <button type="button" role="menuitem" className="post-action-item danger" aria-label="刪除動態" data-testid="moment-post-delete" onClick={(event) => { setOpen(false); onDeletePost(post, event.currentTarget); }}>
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 7h16M9 7V4h6v3M6.5 7l1 13h9l1-13" /></svg>刪除動態
        </button>}
      </div>}
    </div>
  );
}

export function MomentPostCard({ post, comments, detail = false, onLike, onComment, onReply, onDeletePost, onEditPost, onDeleteComment }: {
  post: MomentPost;
  comments: MomentComment[];
  detail?: boolean;
  onLike: (post: MomentPost) => void;
  onComment: (post: MomentPost, trigger: HTMLElement) => void;
  onReply: (post: MomentPost, comment: MomentComment, trigger: HTMLElement) => void;
  onDeletePost: (post: MomentPost, trigger: HTMLElement) => void;
  onEditPost?: (post: MomentPost, trigger: HTMLElement) => void;
  onDeleteComment: (comment: MomentComment, trigger: HTMLElement) => void;
}) {
  const author = useMomentAuthor(post.authorId);
  const detailState = useMomentsDetailLinkState();
  const postComments = selectMomentComments(post, comments);
  const liked = post.likedBy.includes(CURRENT_USER_MOMENT_AUTHOR_ID);
  const [commentsOpen, setCommentsOpen] = useState(detail);
  const [likePop, setLikePop] = useState(false);
  const likePopTimer = useRef<number | undefined>(undefined);
  useEffect(() => () => { if (likePopTimer.current) window.clearTimeout(likePopTimer.current); }, []);
  useEffect(() => { if (detail) setCommentsOpen(true); }, [detail]);
  const handleLike = () => {
    if (!liked) {
      setLikePop(true);
      if (likePopTimer.current) window.clearTimeout(likePopTimer.current);
      likePopTimer.current = window.setTimeout(() => setLikePop(false), 280);
    }
    onLike(post);
  };
  return (
    <article data-rune-glass-variant="moon" data-rune-glass-scrim="local" className={`rune-glass-surface moment-post${detail ? ' is-detail' : ''}`} data-post-id={post.id} data-testid="moment-post">
      <div className="moment-post-content">
        <header className="moment-post-header">
          <AvatarImage avatarConfig={author.avatarImage} fallbackStyle={post.authorId === CURRENT_USER_MOMENT_AUTHOR_ID ? 'initial' : 'sphere'} fallbackInitial={author.initial} initial={author.initial} color={author.color} size={38} label={author.displayName} frameFor={frameSubjectForMomentAuthor(post.authorId)} frame={null} />
          <div className="moment-post-identity">
            <strong>{author.displayName}</strong>
            <div className="moment-post-meta">{detail
              ? <time dateTime={new Date(post.createdAt).toISOString()}>{formatMomentTime(post.createdAt)}</time>
              : <Link className="moment-detail-link" to={momentsDetailPath(post.id)} state={detailState} aria-label={`查看 ${author.displayName} 的動態詳情`}><time dateTime={new Date(post.createdAt).toISOString()}>{relativeTime(post.createdAt)}</time></Link>}{post.visibility === 'only-me' && <span>僅自己</span>}</div>
          </div>
          <MomentPostMenu post={post} onEditPost={onEditPost} onDeletePost={onDeletePost} />
        </header>
        <div className="moment-post-body">
          {post.text && <MomentPostText text={post.text} />}
          <MomentMediaGrid media={post.media} detail={detail} />
        </div>
        <div className="moment-post-footer">
        <div className="moment-post-actions" data-pet-safe-region="interactive">
          <button type="button" className={`${liked ? 'is-active' : ''}${likePop ? ' is-like-pop' : ''}`} aria-pressed={liked} onClick={handleLike} aria-label={liked ? '取消讚' : '讚'} data-testid="moment-like">
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 20S4 15.4 4 9.5A4.5 4.5 0 0 1 12 6.7a4.5 4.5 0 0 1 8 2.8C20 15.4 12 20 12 20Z" /></svg>{post.likedBy.length > 0 && <span>{post.likedBy.length}</span>}
          </button>
          <button type="button" onClick={(event) => onComment(post, event.currentTarget)} aria-label="評論" title="留言" data-testid="moment-comment"><ChatIcon size={17} />{postComments.length > 0 && <span>{postComments.length}</span>}</button>
        </div>
        </div>
        {(post.likedBy.length > 0 || postComments.length > 0) && <div className="moment-interactions">
          {post.likedBy.length > 0 && <MomentLikedBy ids={post.likedBy} />}
          {postComments.length > 0 && !detail && !commentsOpen && (
            <button type="button" className="moment-comments-toggle" data-testid="moment-comments-toggle" onClick={() => setCommentsOpen(true)}>
              查看 {postComments.length} 則留言
            </button>
          )}
          {postComments.length > 0 && (detail || commentsOpen) && (
            <>
              {postComments.map((comment) => <MomentCommentRow key={comment.id} comment={comment} onReply={(item, trigger) => onReply(post, item, trigger)} onDelete={onDeleteComment} />)}
              {!detail && <button type="button" className="moment-comments-toggle" data-testid="moment-comments-collapse" onClick={() => setCommentsOpen(false)}>收合留言</button>}
            </>
          )}
        </div>}
      </div>
    </article>
  );
}
