import {
  useCallback,
  useEffect,
  useId,
  useRef,
  useState,
  type CSSProperties,
  type KeyboardEvent as ReactKeyboardEvent,
  type RefObject,
} from 'react';
import { createPortal } from 'react-dom';
import { AvatarImage } from '@/components/ui/AvatarImage';
import { frameSubjectForPartner } from '@/features/stash/avatarFrameApply';
import type { AvatarImageMeta } from '@/types';
import './ProfilePopover.css';

export type ProfilePopoverTab = 'user' | 'agent';

export interface ProfilePopoverIdentity {
  displayName: string;
  initial: string;
  color: string;
  avatar?: AvatarImageMeta;
}

export interface ProfilePopoverProps {
  open: ProfilePopoverTab | null;
  onOpenChange: (open: ProfilePopoverTab | null) => void;
  onOpenEditor: (tab: ProfilePopoverTab) => void;
  user: ProfilePopoverIdentity;
  agent: ProfilePopoverIdentity;
  userAnchorRef: RefObject<HTMLElement | null>;
  agentAnchorRef: RefObject<HTMLElement | null>;
}

const GLASS_OPACITY_LIGHT = 0.26;
const GLASS_OPACITY_DARK = 0.22;
const GLASS_BLUR = 30;
const GLASS_SATURATE = 180;
const OPEN_MS = 380;
const CLOSE_MS = 220;
const VIEW_MARGIN = 8;
const ANCHOR_GAP = 6;
const FROM_SCALE_FALLBACK = 0.28;
const CARD_MIN = 120;
const CARD_MAX = 140;
const CARD_WIDTH = 132;

const SILK_LINEAR =
  'linear(0, 0.0078, 0.0298, 0.0645, 0.1105, 0.166, 0.2295, 0.299, 0.3728, 0.4488, 0.525, 0.5995, 0.6703, 0.7358, 0.7948, 0.8468, 0.8913, 0.9283, 0.9578, 0.9803, 0.996, 1)';
const SILK_CUBIC = 'cubic-bezier(0.22, 1, 0.36, 1)';

let silkEaseCached: string | null = null;

function silkEasing(): string {
  if (silkEaseCached) return silkEaseCached;
  try {
    const probe = document.createElement('div');
    if (typeof probe.animate !== 'function') {
      silkEaseCached = SILK_CUBIC;
      return silkEaseCached;
    }
    const anim = probe.animate({ opacity: [0, 1] }, { duration: 1, easing: SILK_LINEAR });
    anim.cancel();
    silkEaseCached = SILK_LINEAR;
  } catch {
    silkEaseCached = SILK_CUBIC;
  }
  return silkEaseCached;
}

export function silkCloseDuration(openMs: number): number {
  return Math.round((openMs * 200) / 360);
}

function reducedMotionPreferred(): boolean {
  return typeof window !== 'undefined'
    && typeof window.matchMedia === 'function'
    && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

function viewportRect(): DOMRect {
  return new DOMRect(0, 0, window.innerWidth, window.innerHeight);
}

function fromScaleOf(root: HTMLElement): number {
  const v = parseFloat(root.style.getPropertyValue('--pp3-from-scale') || '');
  return Number.isFinite(v) && v > 0.08 && v < 1 ? v : FROM_SCALE_FALLBACK;
}

function silkParts(root: HTMLElement) {
  return {
    motion: root.querySelector<HTMLElement>('.pp3-motion'),
    frost: root.querySelector<HTMLElement>('.pp3-frost'),
    tint: root.querySelector<HTMLElement>('.pp3-tint'),
    rim: root.querySelector<HTMLElement>('.pp3-rim'),
    shadow: root.querySelector<HTMLElement>('.pp3-shadow'),
    row: root.querySelector<HTMLElement>('.pp3-row'),
  };
}

function commitAndCancel(anims: Animation[]): void {
  anims.forEach((anim) => {
    try { anim.commitStyles(); } catch { /* ignore */ }
    try { anim.cancel(); } catch { /* ignore */ }
  });
}

function playSilkAnimation(
  root: HTMLElement,
  opening: boolean,
  openMs: number,
  reduced: boolean,
): { finished: Promise<void>; cancel: () => void } {
  const parts = silkParts(root);
  const full = reduced ? 150 : opening ? openMs : CLOSE_MS;
  const ease = reduced ? 'ease' : silkEasing();
  const probe = parts.frost ?? root;
  const opacity = parseFloat(getComputedStyle(probe).opacity);
  const progress = Number.isFinite(opacity) ? Math.min(1, Math.max(0, opacity)) : opening ? 0 : 1;
  const remain = opening ? 1 - progress : progress;
  const fromRest = opening ? progress < 0.03 : progress > 0.97;
  const useDur = fromRest ? full : Math.max(reduced ? 80 : 70, Math.round(full * Math.max(remain, 0.18)));
  const startScale = reduced ? 1 : fromScaleOf(root);
  const fromScale = reduced ? 1 : startScale + (1 - startScale) * progress;
  const toScale = reduced ? 1 : opening ? 1 : startScale;
  const toOp = opening ? '1' : '0';

  const running: Animation[] = [];
  const run = (el: HTMLElement | null, keyframes: Keyframe[], duration: number, willChange: string) => {
    if (!el || typeof el.animate !== 'function') return;
    el.style.willChange = willChange;
    const anim = el.animate(keyframes, { duration, easing: ease, fill: 'forwards' });
    anim.finished
      .then(() => {
        if (!running.includes(anim)) return;
        try { anim.commitStyles(); } catch { /* ignore */ }
        el.style.willChange = 'auto';
      })
      .catch(() => { /* cancelled */ });
    running.push(anim);
  };

  root.style.opacity = '1';
  const motion = parts.motion ?? root;
  run(
    motion,
    [
      { transform: `translateZ(0) scale(${fromScale.toFixed(4)})` },
      { transform: `translateZ(0) scale(${toScale.toFixed(4)})` },
    ],
    useDur,
    'transform',
  );
  [parts.frost, parts.tint, parts.rim, parts.shadow, parts.row].forEach((el) => {
    if (!el) return;
    run(el, [{ opacity: getComputedStyle(el).opacity }, { opacity: toOp }], useDur, 'opacity');
  });

  return {
    finished: Promise.all(running.map((anim) => anim.finished.catch(() => undefined))).then(() => {
      running.forEach((anim) => {
        try { anim.commitStyles(); } catch { /* ignore */ }
      });
      [motion, parts.frost, parts.tint, parts.rim, parts.shadow, parts.row].forEach((el) => {
        if (el) el.style.willChange = 'auto';
      });
    }),
    cancel: () => commitAndCancel(running),
  };
}

function clearSilkInline(root: HTMLElement): void {
  const parts = silkParts(root);
  const nodes = [root, parts.motion, parts.frost, parts.tint, parts.rim, parts.shadow, parts.row];
  nodes.forEach((el) => {
    if (!el) return;
    el.style.opacity = '';
    el.style.transform = '';
    el.style.willChange = '';
  });
}

function prepareSilkOpen(root: HTMLElement, reduced: boolean): void {
  const parts = silkParts(root);
  const mid = parts.frost ? parseFloat(parts.frost.style.opacity || getComputedStyle(parts.frost).opacity) : 0;
  if (Number.isFinite(mid) && mid > 0.03) return;
  root.style.opacity = '1';
  if (parts.motion) {
    const startScale = fromScaleOf(root);
    parts.motion.style.transform = reduced ? 'translateZ(0)' : `translateZ(0) scale(${startScale})`;
  }
  [parts.frost, parts.tint, parts.rim, parts.shadow, parts.row].forEach((el) => {
    if (el) el.style.opacity = '0';
  });
}

function GlassCard({
  kind,
  identity,
  open,
  onOpenChange,
  onOpenEditor,
  anchorRef,
  restoreOnClose = true,
}: {
  kind: ProfilePopoverTab;
  identity: ProfilePopoverIdentity;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onOpenEditor: () => void;
  anchorRef: RefObject<HTMLElement | null>;
  restoreOnClose?: boolean;
}) {
  const dialogRef = useRef<HTMLDivElement>(null);
  const rowRef = useRef<HTMLButtonElement>(null);
  const lastFocusRef = useRef<HTMLElement | null>(null);
  const silkRef = useRef<{ cancel: () => void } | null>(null);
  const skipRestoreRef = useRef(false);
  const [placement, setPlacement] = useState<CSSProperties>({});
  const [rendered, setRendered] = useState(open);
  const nameId = useId();
  const caption = kind === 'user' ? '我的資料' : '智能體';
  const ariaLabel = `編輯${caption}：${identity.displayName}`;

  const close = useCallback(() => {
    onOpenChange(false);
  }, [onOpenChange]);

  useEffect(() => {
    if (!open) return undefined;
    lastFocusRef.current = (document.activeElement as HTMLElement | null) ?? null;
    return undefined;
  }, [open]);

  useEffect(() => {
    if (!open) return undefined;
    const place = () => {
      const pop = dialogRef.current;
      const anchor = anchorRef.current;
      if (!pop || !anchor) return;
      const gap = ANCHOR_GAP;
      const margin = VIEW_MARGIN;
      const rect = anchor.getBoundingClientRect();
      const shell = viewportRect();
      const maxW = Math.min(CARD_MAX, shell.width - margin * 2);
      const preferred = Math.min(CARD_WIDTH, Math.max(CARD_MIN, maxW));
      pop.style.width = `${preferred}px`;
      pop.style.minWidth = `${Math.min(CARD_MIN, maxW)}px`;
      pop.style.maxWidth = `${maxW}px`;
      const width = pop.getBoundingClientRect().width || preferred;
      let left = rect.left + rect.width / 2 - width / 2;
      if (left + width > shell.right - margin) left = shell.right - margin - width;
      if (left < shell.left + margin) left = shell.left + margin;
      let top = rect.bottom + gap;
      const height = pop.getBoundingClientRect().height || 120;
      if (top + height > shell.bottom - margin) {
        top = Math.max(shell.top + margin, rect.top - gap - height);
      }
      if (top < shell.top + margin) top = shell.top + margin;
      const originX = rect.left + rect.width / 2 - left;
      const originY = rect.top + rect.height / 2 - top;
      const fromScale = Math.max(0.16, Math.min(0.5, rect.width / Math.max(width, 1)));
      pop.style.setProperty('--pp3-from-scale', fromScale.toFixed(4));
      const motion = pop.querySelector<HTMLElement>('.pp3-motion');
      if (motion) motion.style.transformOrigin = `${originX}px ${originY}px`;
      setPlacement({
        left: Math.round(left),
        top: Math.round(top),
        width,
        transformOrigin: `${originX}px ${originY}px`,
        ['--pp3-from-scale' as string]: fromScale.toFixed(4),
      });
    };
    place();
    const raf = window.requestAnimationFrame(place);
    window.addEventListener('resize', place);
    window.addEventListener('scroll', place, true);
    return () => {
      window.cancelAnimationFrame(raf);
      window.removeEventListener('resize', place);
      window.removeEventListener('scroll', place, true);
    };
  }, [open, anchorRef]);

  useEffect(() => {
    if (open) {
      setRendered(true);
      return undefined;
    }
    const reduced = reducedMotionPreferred();
    const ms = reduced ? 150 : CLOSE_MS;
    const id = window.setTimeout(() => {
      setRendered(false);
      if (dialogRef.current) clearSilkInline(dialogRef.current);
    }, ms);
    return () => window.clearTimeout(id);
  }, [open]);

  useEffect(() => {
    const pop = dialogRef.current;
    if (!pop || (!open && !rendered)) return undefined;
    const reduced = reducedMotionPreferred();
    if (open) {
      prepareSilkOpen(pop, reduced);
      void pop.offsetWidth;
    }
    silkRef.current?.cancel();
    const handle = playSilkAnimation(pop, open, OPEN_MS, reduced);
    silkRef.current = handle;
    return () => {
      handle.cancel();
    };
  }, [open, rendered]);

  useEffect(() => {
    if (!open) return undefined;
    const onPointer = (event: PointerEvent) => {
      const target = event.target;
      if (!(target instanceof Node)) return;
      if (dialogRef.current?.contains(target)) return;
      if (anchorRef.current?.contains(target)) return;
      // Leave events on the pair capsule alone so the other avatar can open
      // its card; the parent will close this one by changing `open`.
      if (target instanceof Element && target.closest('[data-testid="pair-identity-capsule"]')) return;
      close();
      event.preventDefault();
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        close();
      }
    };
    document.addEventListener('pointerdown', onPointer);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('pointerdown', onPointer);
      document.removeEventListener('keydown', onKey);
    };
  }, [open, close, anchorRef]);

  const wasOpenRef = useRef(open);
  useEffect(() => {
    const wasOpen = wasOpenRef.current;
    wasOpenRef.current = open;
    if (open || !wasOpen) return;
    if (skipRestoreRef.current) {
      skipRestoreRef.current = false;
      return;
    }
    if (!restoreOnClose) return;
    const back = lastFocusRef.current ?? anchorRef.current;
    const go = () => {
      if (back && typeof back.focus === 'function' && document.contains(back)) back.focus();
    };
    go();
    const id = window.requestAnimationFrame(() => window.requestAnimationFrame(go));
    return () => window.cancelAnimationFrame(id);
  }, [open, anchorRef, restoreOnClose]);

  useEffect(() => {
    if (!open) return undefined;
    const id = window.requestAnimationFrame(() => rowRef.current?.focus());
    return () => window.cancelAnimationFrame(id);
  }, [open]);

  const onDialogKeyDown = (event: ReactKeyboardEvent<HTMLDivElement>) => {
    if (event.key !== 'Tab') return;
    const root = dialogRef.current;
    if (!root) return;
    const list = Array.from(
      root.querySelectorAll<HTMLElement>('button, [href], [tabindex]:not([tabindex="-1"])'),
    ).filter((el) => {
      if ((el as HTMLButtonElement).disabled || el.hidden || el.tabIndex < 0) return false;
      const style = window.getComputedStyle(el);
      return style.display !== 'none' && style.visibility !== 'hidden';
    });
    if (!list.length) return;
    const first = list[0];
    const last = list[list.length - 1];
    if (event.shiftKey && document.activeElement === first) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault();
      first.focus();
    }
  };

  const dark = typeof document !== 'undefined'
    && document.documentElement.getAttribute('data-theme') === 'dark';
  const style: CSSProperties = {
    position: 'fixed',
    zIndex: 10040,
    ...placement,
    ['--pp3-glass-bg' as string]: dark
      ? `rgba(22, 24, 26, ${GLASS_OPACITY_DARK})`
      : `rgba(255, 250, 242, ${GLASS_OPACITY_LIGHT})`,
    ['--pp3-glass-blur' as string]: `${GLASS_BLUR}px`,
    ['--pp3-glass-sat' as string]: `${GLASS_SATURATE}%`,
    ['--pp3-dur' as string]: `${OPEN_MS}ms`,
  };

  const className = [
    'pp3-glass',
    'profile-popover',
    open ? 'is-open' : '',
    !open && rendered ? 'is-closing' : '',
  ].filter(Boolean).join(' ');

  if (!open && !rendered) return null;

  const node = (
    <div
      ref={dialogRef}
      className={className}
      data-motion="silk"
      data-island="drop"
      data-testid={`profile-popover-shell-${kind}`}
      role={open ? 'dialog' : undefined}
      aria-modal={open ? true : undefined}
      aria-labelledby={nameId}
      aria-hidden={!open}
      inert={!open}
      hidden={!rendered && !open}
      style={style}
      onKeyDown={onDialogKeyDown}
    >
      <span className="pp3-shadow" aria-hidden="true" />
      <div className="pp3-motion">
        <span className="pp3-frost" aria-hidden="true" />
        <span className="pp3-tint" aria-hidden="true" />
        <span className="pp3-rim" aria-hidden="true" />
        <button
          type="button"
          className="pp3-row"
          ref={rowRef}
          data-testid={`profile-popover-${kind}`}
          aria-label={ariaLabel}
          onClick={() => {
            skipRestoreRef.current = true;
            onOpenEditor();
            onOpenChange(false);
          }}
        >
          <AvatarImage
            avatarConfig={identity.avatar}
            fallbackStyle="initial"
            fallbackInitial={identity.initial}
            initial={identity.initial}
            color={identity.color}
            size={52}
            label=""
            frameFor={kind === 'user' ? 'user' : frameSubjectForPartner()}
          />
          <span className="pp3-copy">
            <span className="pp3-name" id={nameId}>
              {identity.displayName}
            </span>
          </span>
        </button>
      </div>
    </div>
  );

  if (typeof document === 'undefined' || !document.body) return node;
  return createPortal(node, document.body);
}

/**
 * Two independent frosted cards, one open at a time, each anchored to its
 * avatar. Clicking a card asks the parent to open the full identity editor.
 */
export function ProfilePopover({
  open,
  onOpenChange,
  onOpenEditor,
  user,
  agent,
  userAnchorRef,
  agentAnchorRef,
}: ProfilePopoverProps) {
  return (
    <>
      <GlassCard
        kind="user"
        identity={user}
        open={open === 'user'}
        onOpenChange={(next) => onOpenChange(next ? 'user' : null)}
        onOpenEditor={() => onOpenEditor('user')}
        anchorRef={userAnchorRef}
        restoreOnClose={open === null}
      />
      <GlassCard
        kind="agent"
        identity={agent}
        open={open === 'agent'}
        onOpenChange={(next) => onOpenChange(next ? 'agent' : null)}
        onOpenEditor={() => onOpenEditor('agent')}
        anchorRef={agentAnchorRef}
        restoreOnClose={open === null}
      />
    </>
  );
}

export default ProfilePopover;
