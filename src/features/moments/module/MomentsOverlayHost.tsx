import { useEffect, useLayoutEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react';
import { useViewportTier } from '@/hooks/useViewportTier';
import { MomentDetailView } from './MomentDetailView';
import { MomentsModule } from './MomentsModule';
import { takeMomentsTrigger, useCloseMoments, useMomentsRoute } from './momentsRoute';
import './MomentsOverlay.css';

/** Exit animation length; must match `--moments-modal-exit` in MomentsOverlay.css. */
export const MOMENTS_EXIT_MS = 180;

const FOCUSABLE = 'button:not(:disabled), a[href], input:not(:disabled), select:not(:disabled), textarea:not(:disabled), [tabindex]:not([tabindex="-1"])';

function prefersReducedMotion(): boolean {
  return typeof window !== 'undefined' && !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
}

/** Another modal (composer, comment sheet, image viewer/editor, confirm) is above us and owns Esc and focus. */
function nestedModalOpen(panel: HTMLElement | null): boolean {
  return Array.from(document.querySelectorAll('[data-mobile-overlay-layer], [aria-modal="true"]')).some((node) => node !== panel && !panel?.contains(node) && node.getAttribute('data-moments-modal') !== 'true');
}

function visibleFocusables(panel: HTMLElement): HTMLElement[] {
  return Array.from(panel.querySelectorAll<HTMLElement>(FOCUSABLE)).filter((el) => !el.closest('[inert], [hidden]') && getComputedStyle(el).visibility !== 'hidden' && getComputedStyle(el).display !== 'none');
}

/**
 * The moments window. Mounted once by the app shell as a direct child of `#app` (so it sits above the global
 * top strip, the rail and the dock, and inside the phone frame on narrow screens; the same slot MobileShellOverlay uses). Everything underneath
 * stays mounted; this only paints a scrim and the rounded panel above it.
 */
export function MomentsOverlayHost() {
  const { open, postId } = useMomentsRoute();
  const close = useCloseMoments();
  const tier = useViewportTier();
  const desktop = tier === 'desktop';
  const [shown, setShown] = useState(open);
  const [viewPostId, setViewPostId] = useState<string | undefined>(postId);
  const panelRef = useRef<HTMLElement | null>(null);
  const scrimDown = useRef(false);
  const closeRef = useRef(close);
  const trapActive = useRef(false);

  // Adjust state while rendering (React-sanctioned) so the panel is in the DOM in the same commit as the route.
  if (open && !shown) setShown(true);
  if (open && postId !== viewPostId) setViewPostId(postId);

  useLayoutEffect(() => { closeRef.current = close; }, [close]);

  // Unmount after the exit animation.
  useEffect(() => {
    if (open || !shown) return undefined;
    const timer = window.setTimeout(() => setShown(false), prefersReducedMotion() ? 0 : MOMENTS_EXIT_MS);
    return () => window.clearTimeout(timer);
  }, [open, shown]);

  // Focus: move in on open, return to the trigger on close.
  useLayoutEffect(() => {
    if (!open) return undefined;
    const opener = takeMomentsTrigger() ?? (document.activeElement instanceof HTMLElement && document.activeElement !== document.body ? document.activeElement : null);
    trapActive.current = true;
    panelRef.current?.focus({ preventScroll: true });
    return () => {
      // Release the trap first, or the focusin guard would pull focus straight back into the panel.
      trapActive.current = false;
      // After the commit: React restores the pre-commit focused element at the end of a commit and would undo this.
      queueMicrotask(() => { if (opener?.isConnected) opener.focus({ preventScroll: true }); });
    };
  }, [open]);

  // Esc closes; Tab stays inside; focus that escapes is pulled back (unless a nested modal owns it).
  useEffect(() => {
    if (!open) return undefined;
    const onKeyDown = (event: KeyboardEvent) => {
      const panel = panelRef.current;
      if (!panel || event.defaultPrevented || event.isComposing) return;
      if (event.key === 'Escape') {
        if (nestedModalOpen(panel) || panel.querySelector('[aria-expanded="true"]')) return;
        event.preventDefault();
        closeRef.current();
        return;
      }
      if (event.key !== 'Tab' || nestedModalOpen(panel)) return;
      const items = visibleFocusables(panel);
      if (!items.length) { event.preventDefault(); panel.focus({ preventScroll: true }); return; }
      const first = items[0];
      const last = items[items.length - 1];
      const active = document.activeElement;
      if (event.shiftKey && (active === first || active === panel || !panel.contains(active))) { event.preventDefault(); last.focus({ preventScroll: true }); }
      else if (!event.shiftKey && (active === last || !panel.contains(active))) { event.preventDefault(); first.focus({ preventScroll: true }); }
    };
    const onFocusIn = (event: FocusEvent) => {
      const panel = panelRef.current;
      const target = event.target;
      if (!trapActive.current || !panel || !(target instanceof Node) || panel.contains(target) || nestedModalOpen(panel)) return;
      panel.focus({ preventScroll: true });
    };
    document.addEventListener('keydown', onKeyDown);
    document.addEventListener('focusin', onFocusIn);
    return () => {
      document.removeEventListener('keydown', onKeyDown);
      document.removeEventListener('focusin', onFocusIn);
    };
  }, [open]);

  if (!shown || typeof document === 'undefined') return null;
  const closing = !open;
  const onScrimPointerDown = (event: ReactPointerEvent<HTMLDivElement>) => { scrimDown.current = event.target === event.currentTarget; };

  return (
    <div
      className={`moments-modal-root${closing ? ' is-closing' : ''}`}
      data-testid="moments-overlay"
      data-state={closing ? 'closing' : 'open'}
      data-tier={tier}
    >
      <div
        className="moments-modal-scrim"
        data-testid="moments-overlay-scrim"
        onPointerDown={onScrimPointerDown}
        onClick={(event) => {
          const started = scrimDown.current;
          scrimDown.current = false;
          if (event.target === event.currentTarget && (started || event.detail === 0)) close();
        }}
      />
      <section
        ref={panelRef}
        className="moments-modal social-page"
        role="dialog"
        aria-modal="true"
        aria-label="朋友圈"
        tabIndex={-1}
        data-moments-modal="true"
        data-testid="moments-modal"
        data-clawd-anchor="chat-moments"
      >
        <div className="moments-modal__view" data-covered={viewPostId ? 'true' : undefined} inert={viewPostId ? true : undefined}>
          <MomentsModule onClose={close} desktop={desktop} />
        </div>
        {viewPostId && (
          <div className="moments-modal__view moments-modal__view--detail">
            <MomentDetailView postId={viewPostId} onClose={close} />
          </div>
        )}
      </section>
    </div>
  );
}
