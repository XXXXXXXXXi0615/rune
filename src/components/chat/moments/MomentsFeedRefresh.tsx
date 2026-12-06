import { useCallback, useEffect, useMemo, useRef, useState, type RefObject } from 'react';
import { CURRENT_USER_MOMENT_AUTHOR_ID } from '@/features/moments/domain';
import {
  FEED_TOP_TOLERANCE,
  newPostsLabel,
  pullPhaseFor,
  pullTravel,
  PULL_REFRESH_THRESHOLD,
  unseenPostIds,
  type PullPhase,
} from '@/features/moments/feedRefresh';
import { useMomentsStore } from '@/features/moments/store';
import './MomentsFeedRefresh.css';

type ScrollHost = HTMLElement | Window;

function findScrollHost(node: HTMLElement | null): ScrollHost {
  let current = node?.parentElement ?? null;
  while (current && current !== document.body && current !== document.documentElement) {
    const { overflowY } = getComputedStyle(current);
    if (overflowY === 'auto' || overflowY === 'scroll' || overflowY === 'overlay') return current;
    current = current.parentElement;
  }
  return window;
}
const scrollTopOf = (host: ScrollHost) => (host instanceof Window ? window.scrollY : host.scrollTop);

function usePrefersReducedMotion(): boolean {
  const query = '(prefers-reduced-motion: reduce)';
  const [reduced, setReduced] = useState(() => typeof window !== 'undefined' && !!window.matchMedia?.(query).matches);
  useEffect(() => {
    const media = window.matchMedia?.(query);
    if (!media) return undefined;
    const onChange = () => setReduced(media.matches);
    media.addEventListener?.('change', onChange);
    return () => media.removeEventListener?.('change', onChange);
  }, []);
  return reduced;
}

export interface MomentsFeedRefreshState {
  travel: number;
  phase: PullPhase;
  newCount: number;
  reducedMotion: boolean;
  refreshNow: () => Promise<void>;
  revealNew: () => void;
}

/**
 * Pull-to-refresh (touch) and new-post tracking for the moments feed.
 * Refresh goes through the store's `refresh`, which re-reads the local moments repository.
 */
export function useMomentsFeedRefresh(anchorRef: RefObject<HTMLElement | null>, touchEnabled: boolean): MomentsFeedRefreshState {
  const posts = useMomentsStore((state) => state.posts);
  const hydrated = useMomentsStore((state) => state.hydrated);
  const refreshing = useMomentsStore((state) => state.refreshing);
  const refresh = useMomentsStore((state) => state.refresh);
  const reducedMotion = usePrefersReducedMotion();
  const [travel, setTravel] = useState(0);
  const [seenVersion, setSeenVersion] = useState(0);
  const [atTop, setAtTop] = useState(true);
  const seenRef = useRef<Set<string>>(new Set());
  const hostRef = useRef<ScrollHost | null>(null);
  const postsRef = useRef(posts);
  postsRef.current = posts;

  const markAllSeen = useCallback(() => {
    const next = new Set(postsRef.current.map((post) => post.id));
    const prev = seenRef.current;
    if (next.size === prev.size && [...next].every((id) => prev.has(id))) return;
    seenRef.current = next;
    setSeenVersion((value) => value + 1);
  }, []);

  useEffect(() => {
    const host = findScrollHost(anchorRef.current);
    hostRef.current = host;
    const onScroll = () => setAtTop(scrollTopOf(host) <= FEED_TOP_TOLERANCE);
    onScroll();
    host.addEventListener('scroll', onScroll, { passive: true });
    return () => host.removeEventListener('scroll', onScroll);
  }, [anchorRef, hydrated]);

  useEffect(() => { if (hydrated && atTop) markAllSeen(); }, [atTop, hydrated, posts, markAllSeen]);

  const newCount = useMemo(() => {
    if (!hydrated) return 0;
    void seenVersion;
    const unseen = new Set(unseenPostIds(posts, seenRef.current));
    return posts.filter((post) => unseen.has(post.id) && post.authorId !== CURRENT_USER_MOMENT_AUTHOR_ID).length;
  }, [hydrated, posts, seenVersion]);

  const refreshNow = useCallback(async () => { await refresh(); }, [refresh]);

  const revealNew = useCallback(() => {
    const host = hostRef.current ?? window;
    host.scrollTo({ top: 0, behavior: reducedMotion ? 'auto' : 'smooth' });
    markAllSeen();
  }, [markAllSeen, reducedMotion]);

  useEffect(() => {
    const node = anchorRef.current;
    if (!node || !touchEnabled) return undefined;
    let startY: number | null = null;
    let current = 0;
    const onStart = (event: TouchEvent) => {
      if (event.touches.length !== 1 || useMomentsStore.getState().refreshing) return;
      const host = hostRef.current ?? window;
      if (scrollTopOf(host) > 0) return;
      if ((event.target as Element | null)?.closest?.('[role="dialog"], input, textarea')) return;
      startY = event.touches[0].clientY;
    };
    const onMove = (event: TouchEvent) => {
      if (startY === null) return;
      const delta = event.touches[0].clientY - startY;
      if (delta <= 0) { if (current) { current = 0; setTravel(0); } return; }
      if (event.cancelable) event.preventDefault();
      current = pullTravel(delta);
      setTravel(current);
    };
    const onEnd = () => {
      if (startY === null) return;
      startY = null;
      const fire = current >= PULL_REFRESH_THRESHOLD;
      current = 0;
      setTravel(0);
      if (fire) void useMomentsStore.getState().refresh();
    };
    node.addEventListener('touchstart', onStart, { passive: true });
    node.addEventListener('touchmove', onMove, { passive: false });
    node.addEventListener('touchend', onEnd);
    node.addEventListener('touchcancel', onEnd);
    return () => {
      node.removeEventListener('touchstart', onStart);
      node.removeEventListener('touchmove', onMove);
      node.removeEventListener('touchend', onEnd);
      node.removeEventListener('touchcancel', onEnd);
    };
  }, [anchorRef, touchEnabled]);

  return { travel, phase: pullPhaseFor(travel, refreshing), newCount, reducedMotion, refreshNow, revealNew };
}

function RefreshGlyph() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <path d="M20 11a8 8 0 1 0-2.34 5.66" />
      <path d="M20 4v7h-7" />
    </svg>
  );
}

const PHASE_TEXT: Record<PullPhase, string> = { idle: '', pulling: '下拉更新', armed: '放開更新', refreshing: '正在更新…' };

export function MomentsPullIndicator({ travel, phase }: { travel: number; phase: PullPhase }) {
  const height = phase === 'refreshing' ? 52 : travel;
  const progress = Math.min(1, travel / PULL_REFRESH_THRESHOLD);
  return (
    <div
      className={`moments-pull is-${phase}`}
      style={{ height, ['--pull-progress' as string]: phase === 'refreshing' ? 1 : progress }}
      data-testid="moments-pull-indicator"
      data-phase={phase}
      aria-hidden={phase === 'idle'}
    >
      {phase !== 'idle' && (
        <div className="moments-pull__chip" role={phase === 'refreshing' ? 'status' : undefined}>
          <span className="moments-pull__glyph"><RefreshGlyph /></span>
          <span className="moments-pull__text">{PHASE_TEXT[phase]}</span>
        </div>
      )}
    </div>
  );
}

export function MomentsNewPostsPill({ count, onReveal }: { count: number; onReveal: () => void }) {
  if (count <= 0) return null;
  return (
    <div className="moments-new-pill-dock">
      <button type="button" className="moments-new-pill" data-testid="moments-new-posts-pill" onClick={onReveal} aria-live="polite">
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 19V5" /><path d="m6 11 6-6 6 6" /></svg>
        {newPostsLabel(count)}
      </button>
    </div>
  );
}

export function MomentsRefreshButton({ refreshing, onRefresh }: { refreshing: boolean; onRefresh: () => void }) {
  return (
    <button
      type="button"
      className={`moments-refresh-entry${refreshing ? ' is-refreshing' : ''}`}
      aria-label={refreshing ? '正在更新朋友圈' : '更新朋友圈'}
      title="更新朋友圈"
      data-testid="moments-refresh-entry"
      disabled={refreshing}
      onClick={onRefresh}
    >
      <RefreshGlyph />
    </button>
  );
}
