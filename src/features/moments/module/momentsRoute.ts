import { useCallback, useMemo } from 'react';
import { useLocation, useNavigate, type Location } from 'react-router-dom';
import { isChatMomentRoute } from '@/utils/chatRoutes';

/**
 * Moments is an independent module that opens as a floating window over whatever page the user is on.
 * The URL stays the single source of truth: `/chat/moments` (and `/chat/moments/:postId`) mean "the
 * window is open". The page underneath is carried in the history entry as `momentsBackground`, so
 * refresh, the browser Back button and the Android back button all close the window and land on the
 * page the user came from. A bare deep link (no carried page) falls back to chat home underneath.
 */
export const MOMENTS_ROUTE = '/chat/moments';
export const MOMENTS_FALLBACK_BACKGROUND = '/chat';

export interface MomentsBackground {
  pathname: string;
  search: string;
  hash: string;
  state: unknown;
}

export interface MomentsRouteState {
  momentsBackground?: MomentsBackground;
  /** History entries pushed since the window opened (1 = list, 2 = a post opened from the list). */
  momentsDepth?: number;
}

export function momentsDetailPath(postId: string): string {
  return `${MOMENTS_ROUTE}/${encodeURIComponent(postId)}`;
}

export function readMomentsPostId(pathname: string): string | undefined {
  if (!pathname.startsWith(`${MOMENTS_ROUTE}/`)) return undefined;
  const raw = pathname.slice(MOMENTS_ROUTE.length + 1).split('/')[0];
  if (!raw) return undefined;
  try { return decodeURIComponent(raw); } catch { return raw; }
}

export function readMomentsRouteState(state: unknown): MomentsRouteState {
  if (!state || typeof state !== 'object') return {};
  const rec = state as Partial<MomentsRouteState>;
  const bg = rec.momentsBackground;
  const validBg = bg && typeof bg === 'object' && typeof bg.pathname === 'string' && !isChatMomentRoute(bg.pathname) ? bg : undefined;
  const depth = typeof rec.momentsDepth === 'number' && Number.isFinite(rec.momentsDepth) && rec.momentsDepth >= 1 ? Math.floor(rec.momentsDepth) : undefined;
  return { momentsBackground: validBg, momentsDepth: depth };
}

export interface MomentsRouteInfo {
  open: boolean;
  postId?: string;
  /** The page the window floats over (the real location whenever the window is closed). */
  underlay: Location;
  /** Same page as a plain object, ready to carry in a history entry. */
  background: MomentsBackground;
}

/** Route-derived view of the moments window. Cheap enough to call from the shell and the entries. */
export function useMomentsRoute(): MomentsRouteInfo {
  const location = useLocation();
  const open = isChatMomentRoute(location.pathname);
  const carried = open ? readMomentsRouteState(location.state).momentsBackground : undefined;
  const { pathname, search, hash, state, key } = location;
  return useMemo<MomentsRouteInfo>(() => {
    const background: MomentsBackground = open
      ? (carried ?? { pathname: MOMENTS_FALLBACK_BACKGROUND, search: '', hash: '', state: null })
      : { pathname, search, hash, state };
    const underlay: Location = open
      ? { pathname: background.pathname, search: background.search, hash: background.hash, state: background.state, key: 'moments-underlay' }
      : { pathname, search, hash, state, key };
    return { open, postId: open ? readMomentsPostId(pathname) : undefined, underlay, background };
  }, [carried, hash, key, open, pathname, search, state]);
}

/** The location the app should render as "the page". Equal to the real one unless the window is open. */
export function useMomentsUnderlayLocation(): Location {
  return useMomentsRoute().underlay;
}

let lastTrigger: HTMLElement | null = null;
export function rememberMomentsTrigger(element: Element | null): void {
  lastTrigger = element instanceof HTMLElement ? element : null;
}
export function takeMomentsTrigger(): HTMLElement | null {
  const el = lastTrigger;
  lastTrigger = null;
  return el;
}

/** Props for any link that opens the window: carries the current page and remembers the trigger for focus return. */
export function useMomentsOpenLink() {
  const { background } = useMomentsRoute();
  const state = useMemo<MomentsRouteState>(() => ({ momentsBackground: background, momentsDepth: 1 }), [background]);
  const onClick = useCallback((event: { currentTarget: Element }) => rememberMomentsTrigger(event.currentTarget), []);
  return { to: MOMENTS_ROUTE, state, onClick };
}

/** State for a link that goes one level deeper inside the open window (list -> post). */
export function useMomentsDetailLinkState(): MomentsRouteState {
  const location = useLocation();
  const { background } = useMomentsRoute();
  const depth = readMomentsRouteState(location.state).momentsDepth ?? 1;
  return useMemo(() => ({ momentsBackground: background, momentsDepth: depth + 1 }), [background, depth]);
}

function historyIndex(): number | undefined {
  const idx = (window.history.state as { idx?: unknown } | null)?.idx;
  return typeof idx === 'number' ? idx : undefined;
}

/** Closes the window: pops every entry it pushed, or replaces a bare deep link with chat home. */
export function useCloseMoments() {
  const navigate = useNavigate();
  const location = useLocation();
  return useCallback(() => {
    const { momentsBackground, momentsDepth = 1 } = readMomentsRouteState(location.state);
    const idx = historyIndex();
    if (momentsBackground && (idx === undefined || idx >= momentsDepth)) {
      navigate(-momentsDepth);
      return;
    }
    navigate(momentsBackground?.pathname ?? MOMENTS_FALLBACK_BACKGROUND, { replace: true, state: momentsBackground?.state ?? null });
  }, [location.state, navigate]);
}

/** Post -> list. Pops one entry when the post was opened from the list, otherwise swaps in the list. */
export function useBackToMomentsList() {
  const navigate = useNavigate();
  const location = useLocation();
  return useCallback(() => {
    const rs = readMomentsRouteState(location.state);
    const idx = historyIndex();
    if (rs.momentsBackground && (rs.momentsDepth ?? 1) > 1 && (idx === undefined || idx >= 1)) {
      navigate(-1);
      return;
    }
    navigate(MOMENTS_ROUTE, { replace: true, state: { momentsBackground: rs.momentsBackground, momentsDepth: 1 } satisfies MomentsRouteState });
  }, [location.state, navigate]);
}
