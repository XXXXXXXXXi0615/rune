import { useEffect, useLayoutEffect, useRef, type ReactNode } from 'react';
import { applyStageOverlayPadding } from '@/features/home/moonlitRoom';
import { MobileShellOverlay } from './layout/MobileShellOverlay';
import './MapOverlay.css';

interface MapOverlayProps {
  open: boolean;
  onClose: () => void;
  /** The scene surface rendered inside the overlay (`RunePixelWorld` / `MoonlitRoom`). */
  children: ReactNode;
  label?: string;
  closeLabel?: string;
  /**
   * `framed` keeps the portrait world framing (941×1672).
   * `stage` gives a landscape scene the full overlay width and its own height.
   */
  variant?: 'framed' | 'stage';
}

function CloseGlyph() {
  return (
    <svg viewBox="0 0 20 20" width="18" height="18" aria-hidden="true" focusable="false">
      <path d="M5.5 5.5 14.5 14.5M14.5 5.5 5.5 14.5" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
    </svg>
  );
}

/**
 * Full-screen world overlay.
 *
 * Hosted on the canonical shell overlay contract (`MobileShellOverlay`) so it
 * layers above the Dock, hides the Dock while open, and makes the workspace
 * inert — the same behaviour every other shell overlay gets. Backdrop
 * dismissal comes from that contract; ESC and the ✕ control live here.
 * Motion is pure CSS keyframes, no animation library.
 *
 * The `stage` variant (Moonlit Room) hides the v0.1 caption and vertically
 * centres the loft. Dialogue grows downward; the room stays put unless the
 * screen is too short, in which case the block is nudged up (and may scroll).
 */
export function MapOverlay({ open, onClose, children, label = "Rune's World", closeLabel = '關閉地圖', variant = 'framed' }: MapOverlayProps) {
  const closeRef = useRef<HTMLButtonElement>(null);
  const innerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const handler = (event: KeyboardEvent) => {
      // A nested dialogue may claim Escape (e.g. close the chat, keep the scene).
      if (event.key !== 'Escape' || event.defaultPrevented) return;
      onClose();
    };
    document.addEventListener('keydown', handler);
    return () => document.removeEventListener('keydown', handler);
  }, [open, onClose]);

  useEffect(() => {
    if (!open) return;
    closeRef.current?.focus();
  }, [open]);

  useLayoutEffect(() => {
    if (!open || variant !== 'stage') return;
    const inner = innerRef.current;
    if (!inner) return;
    const overlay = inner.closest('.map-overlay') as HTMLElement | null;
    const apply = () => applyStageOverlayPadding(inner);
    apply();
    const raf = requestAnimationFrame(apply);
    if (typeof ResizeObserver !== 'function') return;
    const observer = new ResizeObserver(apply);
    if (overlay) observer.observe(overlay);
    observer.observe(inner);
    const stage = inner.querySelector('.moonlit-room__stage');
    if (stage) observer.observe(stage);
    const room = inner.querySelector('.moonlit-room');
    if (room) observer.observe(room);
    return () => {
      cancelAnimationFrame(raf);
      observer.disconnect();
    };
  }, [open, variant, children]);

  if (!open) return null;

  return (
    <MobileShellOverlay variant="dialog" onClose={onClose} className={`map-overlay map-overlay--${variant}`}>
      <div
        ref={innerRef}
        className="map-overlay-inner"
        role="dialog"
        aria-modal="true"
        aria-label={label}
        data-testid="map-overlay"
        data-stage-centered={variant === 'stage' ? 'true' : undefined}
      >
        <button ref={closeRef} type="button" className="map-close-btn" aria-label={closeLabel} onClick={onClose}>
          <CloseGlyph />
        </button>
        <div className="map-overlay-stage">
          {children}
        </div>
        {variant !== 'stage' && <div className="map-overlay-label">{label}</div>}
      </div>
    </MobileShellOverlay>
  );
}
