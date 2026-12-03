import { useId, useLayoutEffect, useRef, type ReactNode } from 'react';
import { createPortal } from 'react-dom';

interface MobileShellOverlayProps {
  children: ReactNode;
  onClose: () => void;
  variant?: 'fullscreen' | 'sheet' | 'dialog';
  dismissOnBackdrop?: boolean;
  className?: string;
  /** Opt-in keyboard/focus containment; existing shell consumers keep their own focus contract. */
  manageFocus?: boolean;
  /** Opt-in full-gesture backdrop dismissal ('click' prevents pointerup/click bleed-through to underlying controls). */
  dismissBackdropOn?: 'pointerdown' | 'click';
}

const OPEN_EVENT = 'lunartide:mobile-overlay-opened';

/** Single shell-relative overlay contract. It never mutates persisted Dock state. */
export function MobileShellOverlay({
  children,
  onClose,
  variant = 'fullscreen',
  dismissOnBackdrop = true,
  className = '',
  manageFocus = false,
  dismissBackdropOn = 'pointerdown',
}: MobileShellOverlayProps) {
  const reactId = useId();
  const id = `mobile-overlay-${reactId.replaceAll(':', '')}`;
  const app = typeof document === 'undefined' ? null : document.getElementById('app');
  const onCloseRef = useRef(onClose);
  const layerRef = useRef<HTMLDivElement>(null);
  const backdropPointerDownRef = useRef(false);

  useLayoutEffect(() => {
    onCloseRef.current = onClose;
  }, [onClose]);

  useLayoutEffect(() => {
    if (!app) return;
    const workspace = app.querySelector<HTMLElement>('.app-workspace');
    const handleCompetingOverlay = (event: Event) => {
      if ((event as CustomEvent<{ id: string }>).detail.id !== id) onCloseRef.current();
    };
    window.addEventListener(OPEN_EVENT, handleCompetingOverlay);
    window.dispatchEvent(new CustomEvent(OPEN_EVENT, { detail: { id } }));
    app.dataset.mobileOverlayActive = id;
    app.classList.add('app--mobile-overlay-open');
    const layer = layerRef.current;
    const opener = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const openedUrl = window.location.href;
    const focusable = () => layer ? [...layer.querySelectorAll<HTMLElement>('button, a[href], input, select, textarea, [tabindex]')]
      .filter(element => element.tabIndex >= 0 && !element.matches(':disabled') && !element.closest('[hidden], [inert], [aria-hidden="true"]') && getComputedStyle(element).display !== 'none' && getComputedStyle(element).visibility !== 'hidden') : [];
    const focusFirst = () => (focusable()[0] ?? layer)?.focus({ preventScroll: true });
    const containFocus = (event: FocusEvent) => {
      if (app.dataset.mobileOverlayActive !== id || window.location.href !== openedUrl) return;
      // A sibling portal may autofocus during commit, before its ownership event runs.
      const targetLayer = event.target instanceof Element ? event.target.closest('[data-mobile-overlay-layer]') : null;
      if (targetLayer && targetLayer !== layer) return;
      if (event.target instanceof Node && !layer?.contains(event.target)) focusFirst();
    };
    const trapTab = (event: KeyboardEvent) => {
      if (event.key !== 'Tab' || app.dataset.mobileOverlayActive !== id) return;
      const items = focusable();
      const first = items[0]; const last = items.at(-1);
      if (!first) { event.preventDefault(); layer?.focus({ preventScroll: true }); return; }
      if (event.shiftKey && (document.activeElement === first || document.activeElement === layer)) {
        event.preventDefault(); last?.focus({ preventScroll: true });
      } else if (!event.shiftKey && (document.activeElement === last || document.activeElement === layer)) {
        event.preventDefault(); first.focus({ preventScroll: true });
      }
    };
    // Move focus out of the workspace BEFORE hiding it from assistive technology.
    if (manageFocus) {
      focusFirst();
      document.addEventListener('focusin', containFocus);
      document.addEventListener('keydown', trapTab);
    }
    workspace?.setAttribute('inert', '');
    workspace?.setAttribute('aria-hidden', 'true');
    return () => {
      window.removeEventListener(OPEN_EVENT, handleCompetingOverlay);
      if (manageFocus) {
        document.removeEventListener('focusin', containFocus);
        document.removeEventListener('keydown', trapTab);
      }
      const mayRestore = manageFocus && window.location.href === openedUrl &&
        (layer?.contains(document.activeElement) || document.activeElement === document.body);
      if (app.dataset.mobileOverlayActive !== id) return;
      delete app.dataset.mobileOverlayActive;
      app.classList.remove('app--mobile-overlay-open');
      workspace?.removeAttribute('inert');
      workspace?.removeAttribute('aria-hidden');
      const returnTarget = opener?.isConnected && opener !== document.body ? opener :
        workspace?.querySelector<HTMLElement>('button:not(:disabled), a[href], [tabindex="0"]');
      if (mayRestore && returnTarget && !returnTarget.closest('[inert], [aria-hidden="true"]')) returnTarget.focus({ preventScroll: true });
    };
  }, [app, id, manageFocus]);

  if (!app) return null;
  return createPortal(
    <div
      ref={layerRef}
      tabIndex={manageFocus ? -1 : undefined}
      className={`mobile-shell-overlay mobile-shell-overlay--${variant}${className ? ` ${className}` : ''}`}
      data-mobile-overlay-layer={variant}
      onPointerDown={(event) => {
        if (!dismissOnBackdrop) return;
        if (dismissBackdropOn === 'click') {
          backdropPointerDownRef.current = event.target === event.currentTarget;
          return;
        }
        if (event.target === event.currentTarget) onClose();
      }}
      onPointerCancel={() => {
        backdropPointerDownRef.current = false;
      }}
      onClick={(event) => {
        if (!dismissOnBackdrop || dismissBackdropOn !== 'click') return;
        const startedOnBackdrop = backdropPointerDownRef.current;
        backdropPointerDownRef.current = false;
        if (event.target === event.currentTarget && (startedOnBackdrop || event.detail === 0)) {
          onClose();
        }
      }}
    >
      {children}
    </div>,
    app,
  );
}
