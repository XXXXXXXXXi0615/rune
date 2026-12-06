import { useCallback, useEffect, useLayoutEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react';
import { Link } from 'react-router-dom';
import { useMomentsOpenLink } from '@/features/moments/module/momentsRoute';
import {
  clampMomentsOrbPoint,
  computeMomentsOrbBounds,
  exceedsDragThreshold,
  momentsOrbPlacementToPoint,
  readMomentsOrbPlacement,
  snapMomentsOrbToEdge,
  writeMomentsOrbPlacement,
  type MomentsOrbBounds,
  type MomentsOrbLayout,
  type MomentsOrbPlacement,
  type MomentsOrbPoint,
} from '@/components/chat/momentsOrbPlacement';
import orbAvatar96 from '@/assets/chat/moments-orb-avatar-96.webp';
import orbAvatar144 from '@/assets/chat/moments-orb-avatar-144.webp';
import './ChatMomentsOrb.css';

/** Route the sidebar icon used, unchanged. */
export const CHAT_MOMENTS_ORB_PATH = '/chat/moments';

/** Orb lives on chat home (`/chat`, empty or new chat) only, never inside a conversation.
 *  Narrow: always. Desktop: only when the history sidebar is collapsed; the header
 *  entry already covers the expanded case. */
export function shouldShowMomentsOrb(
  isMobile: boolean | undefined,
  pathname: string,
  collapsed?: boolean,
): boolean {
  if (pathname !== '/chat') return false;
  if (isMobile) return true;
  return isMobile === false && Boolean(collapsed);
}

/**
 * Moments / feed glyph: a stacked pair of frames (the feed) holding a crescent moon.
 * Thin stroke, currentColor (the orb sets --clock-gold), drawn on a 24px grid so it stays crisp at 20-22px.
 */
export function MomentsIcon({ size = 22 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" data-testid="moments-icon">
      <path d="M8 4h9.2A2.8 2.8 0 0 1 20 6.8V16" />
      <rect x="3.5" y="7.5" width="13" height="13" rx="3.2" />
      <path d="M9.22 10.85A3.5 3.5 0 1 0 13.25 14.88A2.9 2.9 0 0 1 9.22 10.85Z" />
    </svg>
  );
}

interface DragSession {
  pointerId: number;
  startX: number;
  startY: number;
  originX: number;
  originY: number;
  moved: boolean;
  bounds: MomentsOrbBounds;
  lastPoint?: MomentsOrbPoint;
}

function prefersReducedMotion(): boolean {
  return typeof window !== 'undefined' && typeof window.matchMedia === 'function'
    && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

function safeStorage(): Storage | null {
  try {
    return typeof window === 'undefined' ? null : window.localStorage;
  } catch {
    return null;
  }
}

/**
 * Floating moments entry for the chat home. Rendered as the first child of
 * `.chat-composer-shell`. Before it is measured it sits above the composer's top edge
 * (pure CSS, also the no-layout fallback). Once the enclosing `.cw-main` pane is known it is
 * placed by `transform`, can be dragged, and snaps to the left or right edge of that pane,
 * kept between the header pill and the composer. A press that moves 6px or less is a tap
 * and follows the link as usual; the element stays a focusable link, so Enter works.
 */
export function ChatMomentsOrb({ layout = 'phone' }: { layout?: MomentsOrbLayout }) {
  const openLink = useMomentsOpenLink();
  const anchorRef = useRef<HTMLDivElement>(null);
  const sessionRef = useRef<DragSession | null>(null);
  const suppressClickRef = useRef(false);
  const snapTimerRef = useRef<number | null>(null);
  const [placement, setPlacement] = useState<MomentsOrbPlacement>(() => readMomentsOrbPlacement(safeStorage(), layout));
  const [layoutTick, setLayoutTick] = useState(0);
  const [placed, setPlaced] = useState(false);
  const [dragging, setDragging] = useState(false);
  const [snapping, setSnapping] = useState(false);

  // A different layout tier (phone <-> desktop) has its own remembered spot.
  useEffect(() => {
    setPlacement(readMomentsOrbPlacement(safeStorage(), layout));
  }, [layout]);

  const measure = useCallback((): { bounds: MomentsOrbBounds; shellLeft: number; shellTop: number } | null => {
    const anchor = anchorRef.current;
    const shell = anchor?.parentElement;
    const pane = anchor?.closest('.cw-main');
    if (!anchor || !shell || !pane) return null;
    const shellRect = shell.getBoundingClientRect();
    const paneRect = pane.getBoundingClientRect();
    // Hidden composer (call in progress) or unlaid-out tree: keep the CSS fallback.
    if (shellRect.height === 0 && shellRect.width === 0) return null;
    const header = pane.querySelector('.cw-pill-header');
    const bounds = computeMomentsOrbBounds({
      pane: { left: paneRect.left, top: paneRect.top, right: paneRect.right, bottom: paneRect.bottom },
      headerBottom: header ? header.getBoundingClientRect().bottom : null,
      composerTop: shellRect.top,
      layout,
    });
    return bounds ? { bounds, shellLeft: shellRect.left, shellTop: shellRect.top } : null;
  }, [layout]);

  const applyPoint = useCallback((point: MomentsOrbPoint, shellLeft: number, shellTop: number) => {
    const anchor = anchorRef.current;
    if (!anchor) return;
    anchor.style.transform = `translate3d(${Math.round((point.x - shellLeft) * 10) / 10}px, ${Math.round((point.y - shellTop) * 10) / 10}px, 0)`;
  }, []);

  // Resting position follows the stored placement and every layout change.
  useLayoutEffect(() => {
    if (sessionRef.current?.moved) return;
    const m = measure();
    if (!m) {
      if (anchorRef.current) anchorRef.current.style.transform = '';
      setPlaced(false);
      return;
    }
    applyPoint(momentsOrbPlacementToPoint(placement, m.bounds), m.shellLeft, m.shellTop);
    setPlaced(true);
  }, [placement, layoutTick, measure, applyPoint]);

  // Recompute on resize, composer growth, and soft-keyboard viewport changes.
  useEffect(() => {
    const anchor = anchorRef.current;
    const bump = () => setLayoutTick((tick) => tick + 1);
    window.addEventListener('resize', bump);
    window.visualViewport?.addEventListener('resize', bump);
    const observer = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(bump) : null;
    const shell = anchor?.parentElement;
    const pane = anchor?.closest('.cw-main');
    if (observer && shell) observer.observe(shell);
    if (observer && pane) observer.observe(pane);
    return () => {
      window.removeEventListener('resize', bump);
      window.visualViewport?.removeEventListener('resize', bump);
      observer?.disconnect();
    };
  }, []);

  useEffect(() => () => {
    if (snapTimerRef.current !== null) window.clearTimeout(snapTimerRef.current);
  }, []);

  const onPointerDown = (event: ReactPointerEvent<HTMLAnchorElement>) => {
    if (event.pointerType === 'mouse' && event.button !== 0) return;
    const m = measure();
    const anchor = anchorRef.current;
    if (!m || !anchor) return; // not placed yet: behave as a plain link
    suppressClickRef.current = false;
    if (snapTimerRef.current !== null) {
      window.clearTimeout(snapTimerRef.current);
      snapTimerRef.current = null;
    }
    setSnapping(false);
    const rect = anchor.getBoundingClientRect();
    sessionRef.current = {
      pointerId: event.pointerId ?? 1,
      startX: event.clientX,
      startY: event.clientY,
      originX: rect.left,
      originY: rect.top,
      moved: false,
      bounds: m.bounds,
    };
    try {
      event.currentTarget.setPointerCapture?.(event.pointerId);
    } catch {
      /* capture is best effort */
    }
  };

  const onPointerMove = (event: ReactPointerEvent<HTMLAnchorElement>) => {
    const session = sessionRef.current;
    if (!session || (event.pointerId ?? 1) !== session.pointerId) return;
    const dx = event.clientX - session.startX;
    const dy = event.clientY - session.startY;
    if (!session.moved) {
      if (!exceedsDragThreshold(dx, dy)) return;
      session.moved = true;
      setDragging(true);
    }
    const m = measure();
    if (m) session.bounds = m.bounds;
    const point = clampMomentsOrbPoint({ x: session.originX + dx, y: session.originY + dy }, session.bounds);
    const shell = anchorRef.current?.parentElement?.getBoundingClientRect();
    if (shell) applyPoint(point, shell.left, shell.top);
    session.lastPoint = point;
  };

  const finishSession = (event: ReactPointerEvent<HTMLAnchorElement>, commit: boolean) => {
    const session = sessionRef.current;
    if (!session || (event.pointerId ?? 1) !== session.pointerId) return;
    sessionRef.current = null;
    try {
      event.currentTarget.releasePointerCapture?.(event.pointerId);
    } catch {
      /* already released */
    }
    if (!session.moved) return; // a tap: the click that follows navigates
    setDragging(false);
    suppressClickRef.current = commit;
    if (commit) {
      // Keyboard activation never produces a pointer click; do not let the flag outlive this gesture.
      window.setTimeout(() => { suppressClickRef.current = false; }, 80);
    }
    if (commit && session.lastPoint) {
      const next = snapMomentsOrbToEdge(session.lastPoint, session.bounds);
      writeMomentsOrbPlacement(safeStorage(), layout, next);
      if (!prefersReducedMotion()) {
        setSnapping(true);
        snapTimerRef.current = window.setTimeout(() => {
          snapTimerRef.current = null;
          setSnapping(false);
        }, 420);
      }
      setPlacement(next);
      setLayoutTick((tick) => tick + 1);
    } else {
      setLayoutTick((tick) => tick + 1);
    }
  };

  const anchorClass = [
    'chat-moments-orb-anchor',
    placed ? 'is-placed' : '',
    dragging ? 'is-dragging' : '',
    snapping ? 'is-snapping' : '',
  ].filter(Boolean).join(' ');

  return (
    <div
      ref={anchorRef}
      className={anchorClass}
      data-testid="chat-moments-orb-anchor"
      data-side={placement.side}
    >
      <Link
        to={openLink.to}
        state={openLink.state}
        className="chat-moments-orb"
        aria-label="朋友圈"
        title="朋友圈"
        data-testid="chat-moments-orb"
        draggable={false}
        onDragStart={(event) => event.preventDefault()}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={(event) => finishSession(event, true)}
        onPointerCancel={(event) => finishSession(event, false)}
        onClick={(event) => {
          if (suppressClickRef.current) {
            suppressClickRef.current = false;
            event.preventDefault();
            return;
          }
          openLink.onClick(event);
        }}
      >
        <img
          className="chat-moments-orb__avatar"
          src={orbAvatar96}
          srcSet={`${orbAvatar96} 2x, ${orbAvatar144} 3x`}
          width={48}
          height={48}
          alt=""
          draggable={false}
          data-testid="chat-moments-orb-avatar"
        />
      </Link>
    </div>
  );
}
