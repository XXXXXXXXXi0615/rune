import { create } from 'zustand';
import { deleteAsset, getAsset } from '@/store/assets';
import { validateMomentImageContent } from './imageIntegrity';
import {
  CURRENT_USER_MOMENT_AUTHOR_ID,
  normalizeReplyTarget,
  setMomentLike,
  toggleMomentLike,
  type MomentAuthorId,
  type MomentComment,
  type MomentDraft,
  type MomentPost,
  normalizeMomentMedia,
} from './domain';
import {
  loadMoments,
  removeMomentComment,
  removeMomentPost,
  saveMomentComment,
  saveMomentPost,
} from './repository';

export interface MomentMediaRecovery {
  originalAssetId: string;
  originalSha256: string;
  expectedPost: MomentPost;
}

function recoverySnapshot(value: unknown): string {
  return JSON.stringify(value, (_key, item) => item && typeof item === 'object' && !Array.isArray(item)
    ? Object.fromEntries(Object.keys(item).sort().map(key => [key, item[key]])) : item);
}

interface MomentsState {
  posts: MomentPost[];
  comments: MomentComment[];
  hydrated: boolean;
  loading: boolean;
  error?: string;
  hydrate: () => Promise<void>;
  /** Re-reads the local moments repository; used by pull-to-refresh and the wide refresh action. */
  refreshing: boolean;
  refresh: () => Promise<void>;
  publishPost: (draft: MomentDraft, authorId?: MomentAuthorId) => Promise<string>;
  updatePost: (postId: string, draft: MomentDraft, actorId?: MomentAuthorId, recovery?: MomentMediaRecovery) => Promise<void>;
  toggleLike: (postId: string, authorId?: MomentAuthorId) => Promise<MomentPost>;
  setLike: (postId: string, liked: boolean, authorId: MomentAuthorId) => Promise<MomentPost>;
  addComment: (postId: string, text: string, parentCommentId?: string, authorId?: MomentAuthorId) => Promise<string>;
  deleteComment: (commentId: string, actorId?: MomentAuthorId) => Promise<boolean>;
  deletePost: (postId: string, actorId?: MomentAuthorId) => Promise<boolean>;
}

let hydrationPromise: Promise<void> | null = null;
let refreshPromise: Promise<void> | null = null;

// Transient single-runtime coordination, not business state or cross-tab locking.
const postMutationTails = new Map<string, Promise<void>>();
function coordinatePostMutation<T>(postId: string, operation: () => Promise<T>): Promise<T> {
  const previous = postMutationTails.get(postId) ?? Promise.resolve();
  const result = previous.then(operation);
  const tail = result.then(() => undefined, () => undefined);
  postMutationTails.set(postId, tail);
  void tail.then(() => { if (postMutationTails.get(postId) === tail) postMutationTails.delete(postId); });
  return result;
}


export const useMomentsStore = create<MomentsState>((set, get) => ({
  posts: [],
  comments: [],
  hydrated: false,
  loading: false,
  refreshing: false,

  hydrate: async () => {
    if (get().hydrated) return;
    if (hydrationPromise) return hydrationPromise;
    set({ loading: true, error: undefined });
    hydrationPromise = loadMoments()
      .then(({ posts, comments }) => set({ posts, comments, hydrated: true, loading: false }))
      .catch((error) => {
        set({ loading: false, error: error instanceof Error ? error.message : '朋友圈載入失敗' });
        throw error;
      })
      .finally(() => { hydrationPromise = null; });
    return hydrationPromise;
  },

  refresh: async () => {
    if (refreshPromise) return refreshPromise;
    if (!get().hydrated) return get().hydrate();
    set({ refreshing: true, error: undefined });
    refreshPromise = loadMoments()
      .then(({ posts, comments }) => set({ posts, comments, refreshing: false }))
      .catch((error) => {
        set({ refreshing: false, error: error instanceof Error ? error.message : '朋友圈更新失敗' });
      })
      .finally(() => { refreshPromise = null; });
    return refreshPromise;
  },

  publishPost: async (draft, authorId = CURRENT_USER_MOMENT_AUTHOR_ID) => {
    const text = draft.text.trim();
    if (!text && draft.media.length === 0) throw new Error('動態不能是空白的');
    const post: MomentPost = {
      id: crypto.randomUUID(), authorId, createdAt: Date.now(), text,
      media: normalizeMomentMedia(draft.media), visibility: draft.visibility,
      likedBy: [], commentIds: [],
    };
    return coordinatePostMutation(post.id, async () => {
      await saveMomentPost(post);
      set((state) => ({ posts: [post, ...state.posts] }));
      return post.id;
    });
  },

  updatePost: async (postId, draft, actorId = CURRENT_USER_MOMENT_AUTHOR_ID, recovery) => coordinatePostMutation(postId, async () => {
    const post = get().posts.find((item) => item.id === postId);
    if (!post || post.authorId !== actorId) throw new Error('找不到可編輯的動態');
    const text = draft.text.trim();
    if (!text && draft.media.length === 0) throw new Error('動態不能是空白的');
    const next = { ...post, text, media: normalizeMomentMedia(draft.media), visibility: draft.visibility, updatedAt: Date.now() };
    if (recovery) {
      if (recoverySnapshot(post) !== recoverySnapshot(recovery.expectedPost)) throw new Error('動態已變更，停止圖片修復');
      const replaced = post.media.filter((item, index) => item.assetId !== next.media[index]?.assetId);
      const original = replaced[0];
      const replacement = next.media[post.media.indexOf(original)];
      if (replaced.length !== 1 || original.assetId !== recovery.originalAssetId || !replacement
        || next.media.length !== post.media.length || text !== post.text || next.visibility !== post.visibility
        || JSON.stringify(next.media) !== JSON.stringify(post.media.map(item => item === original ? { ...item, assetId: replacement.assetId } : item))) {
        throw new Error('圖片修復只允許替換已驗證的單一資產引用');
      }
      const source = await getAsset(recovery.originalAssetId);
      if (!source) throw new Error('原圖片不存在，停止修復');
      const bytes = await source.arrayBuffer();
      const sha = Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', bytes)), value => value.toString(16).padStart(2, '0')).join('');
      if (sha !== recovery.originalSha256) throw new Error('原圖片已變更，停止修復');
      const signature = new Uint8Array(bytes).slice(4, 12);
      if (String.fromCharCode(...signature) !== 'ftypheic') throw new Error('修復保留契約只適用已驗證的 HEIC 原圖');
      const png = await getAsset(replacement.assetId);
      if (!png || png.type !== 'image/png') throw new Error('修復圖片必須為有效 PNG');
      await validateMomentImageContent(png);
      if (get().posts.find(item => item.id === postId) !== post) throw new Error('動態已變更，停止圖片修復');
    }
    await saveMomentPost(next);
    const retained = new Set([...get().posts.filter((item) => item.id !== postId).flatMap((item) => item.media), ...next.media].map((item) => item.assetId));
    if (recovery) retained.add(recovery.originalAssetId);
    await Promise.all(post.media.map((item) => item.assetId).filter((assetId) => !retained.has(assetId)).map((assetId) => deleteAsset(assetId).catch(() => {})));
    set((state) => ({ posts: state.posts.map((item) => item.id === postId ? next : item) }));
  }),

  toggleLike: async (postId, authorId = CURRENT_USER_MOMENT_AUTHOR_ID) => coordinatePostMutation(postId, async () => {
    const post = get().posts.find((item) => item.id === postId);
    if (!post) throw new Error('找不到這條動態');
    const next = toggleMomentLike(post, authorId);
    await saveMomentPost(next);
    set((state) => ({ posts: state.posts.map((item) => item.id === postId ? next : item) }));
    return next;
  }),

  setLike: async (postId, liked, authorId) => coordinatePostMutation(postId, async () => {
    const post = get().posts.find((item) => item.id === postId);
    if (!post) throw new Error('找不到這條動態');
    const next = setMomentLike(post, authorId, liked);
    if (next === post) return post;
    await saveMomentPost(next);
    set((state) => ({ posts: state.posts.map((item) => item.id === postId ? next : item) }));
    return next;
  }),

  addComment: async (postId, value, parentCommentId, authorId = CURRENT_USER_MOMENT_AUTHOR_ID) => coordinatePostMutation(postId, async () => {
    const text = value.trim();
    if (!text) throw new Error('留言不能是空白的');
    const post = get().posts.find((item) => item.id === postId);
    if (!post) throw new Error('找不到這條動態');
    const parent = parentCommentId ? get().comments.find((item) => item.id === parentCommentId && item.postId === postId) : undefined;
    const comment: MomentComment = {
      id: crypto.randomUUID(), postId, authorId, text, createdAt: Date.now(),
      ...normalizeReplyTarget(parent),
    };
    const nextPost = { ...post, commentIds: [...post.commentIds, comment.id], updatedAt: Date.now() };
    await saveMomentComment(nextPost, comment);
    set((state) => ({
      posts: state.posts.map((item) => item.id === postId ? nextPost : item),
      comments: [...state.comments, comment],
    }));
    return comment.id;
  }),

  deleteComment: async (commentId, actorId = CURRENT_USER_MOMENT_AUTHOR_ID) => {
    const initial = get().comments.find((item) => item.id === commentId);
    if (!initial) throw new Error('找不到這則留言');
    return coordinatePostMutation(initial.postId, async () => {
      const comment = get().comments.find((item) => item.id === commentId);
      if (!comment) throw new Error('找不到這則留言');
      if (actorId !== CURRENT_USER_MOMENT_AUTHOR_ID && comment.authorId !== actorId) return false;
      const post = get().posts.find((item) => item.id === comment.postId);
      if (!post) throw new Error('找不到這條動態');
      const nextPost = { ...post, commentIds: post.commentIds.filter((id) => id !== commentId), updatedAt: Date.now() };
      await removeMomentComment(nextPost, commentId);
      set((state) => ({
        posts: state.posts.map((item) => item.id === post.id ? nextPost : item),
        comments: state.comments.filter((item) => item.id !== commentId),
      }));
      return true;
    });
  },

  deletePost: async (postId, actorId = CURRENT_USER_MOMENT_AUTHOR_ID) => coordinatePostMutation(postId, async () => {
    const state = get();
    const post = state.posts.find((item) => item.id === postId);
    if (!post) throw new Error('找不到這條動態');
    if (actorId !== CURRENT_USER_MOMENT_AUTHOR_ID && post.authorId !== actorId) return false;
    const commentIds = state.comments.filter((item) => item.postId === postId).map((item) => item.id);
    await removeMomentPost(postId, commentIds);
    const remainingMedia = new Set(get().posts.filter((item) => item.id !== postId).flatMap((item) => item.media.map((media) => media.assetId)));
    await Promise.all(post.media.map((media) => media.assetId).filter((id) => !remainingMedia.has(id)).map((id) => deleteAsset(id).catch(() => {})));
    set((current) => ({
      posts: current.posts.filter((item) => item.id !== postId),
      comments: current.comments.filter((item) => item.postId !== postId),
    }));
    return true;
  }),
}));
