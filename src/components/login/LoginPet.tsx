import { useCallback, useEffect, useImperativeHandle, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useCompanionPetStore } from '@/store/useCompanionPetStore';
import './LoginPet.css';

/**
 * Rune Login Pet — animation pack driven desktop pet on the login gate.
 *
 * Artwork: the DSH pet animation pack in `public/assets/login-pet/dsh/`
 * (CC BY-NC-SA 4.0 — see that folder's ATTRIBUTION.md / PACK.json). It is a
 * separate, replaceable pack and is NOT a Rune original character.
 *
 * Playback: one clip per state (idle / look / react / drag), WebM (VP9 alpha)
 * for Chromium+Firefox and MOV (HEVC alpha) for Safari/WebKit. Posters are the
 * transparent still fallback for Reduced Motion or a codec failure.
 *
 * No authentication, storage key, network (beyond the local pack) or AI
 * involvement. The drag position lives in the existing companion-pet store under
 * a login-scene route key (see LOGIN_PET_SCENE_KEY), so the in-app companion's
 * base position and its own route placements are never read or written here.
 * Hide/show is session-scoped and owned by the login gate itself.
 */

const PACK_ROOT = '/assets/login-pet/dsh';

type Phase = 'idle' | 'look' | 'react' | 'drag' | 'action';

type ManualCategory = 'daily' | 'play' | 'food' | 'talent' | 'work';
interface ManualClip { id: string; label: string; category: ManualCategory; poster: string; webm: string; mov: string }

/** Owner-selected first production batch (kept in sync with PACK.json). */
const MANUAL_CLIPS: ManualClip[] = [
  { id: 'yawn', label: '哈欠', category: 'daily', poster: `${PACK_ROOT}/poster/yawn.png`, webm: `${PACK_ROOT}/webm/yawn.webm`, mov: `${PACK_ROOT}/mov/yawn.mov` },
  { id: 'stretch', label: '伸懶腰', category: 'daily', poster: `${PACK_ROOT}/poster/stretch.png`, webm: `${PACK_ROOT}/webm/stretch.webm`, mov: `${PACK_ROOT}/mov/stretch.mov` },
  { id: 'cube', label: '玩魔方', category: 'play', poster: `${PACK_ROOT}/poster/cube.png`, webm: `${PACK_ROOT}/webm/cube.webm`, mov: `${PACK_ROOT}/mov/cube.mov` },
  { id: 'hotpot', label: '涮火鍋', category: 'food', poster: `${PACK_ROOT}/poster/hotpot.png`, webm: `${PACK_ROOT}/webm/hotpot.webm`, mov: `${PACK_ROOT}/mov/hotpot.mov` },
  { id: 'violin', label: '小提琴', category: 'talent', poster: `${PACK_ROOT}/poster/violin.png`, webm: `${PACK_ROOT}/webm/violin.webm`, mov: `${PACK_ROOT}/mov/violin.mov` },
  { id: 'code', label: '寫程式', category: 'work', poster: `${PACK_ROOT}/poster/code.png`, webm: `${PACK_ROOT}/webm/code.webm`, mov: `${PACK_ROOT}/mov/code.mov` },
];
const MANUAL_BY_ID = new Map(MANUAL_CLIPS.map(clip => [clip.id, clip]));
const MANUAL_CATEGORIES: Array<{ id: ManualCategory | 'all'; label: string }> = [
  { id: 'all', label: '全部' }, { id: 'daily', label: '日常' }, { id: 'play', label: '玩耍' },
  { id: 'food', label: '飲食' }, { id: 'talent', label: '才藝' }, { id: 'work', label: '工作' },
];
const MANUAL_CATEGORY_LABEL: Record<ManualCategory, string> = { daily: '日常', play: '玩耍', food: '飲食', talent: '才藝', work: '工作' };

const CLIPS: Record<'idle' | 'look' | 'react' | 'drag', { webm: string; mov: string; poster: string }> = {
  idle: { webm: `${PACK_ROOT}/webm/idle.webm`, mov: `${PACK_ROOT}/mov/idle.mov`, poster: `${PACK_ROOT}/poster/idle.png` },
  look: { webm: `${PACK_ROOT}/webm/look.webm`, mov: `${PACK_ROOT}/mov/look.mov`, poster: `${PACK_ROOT}/poster/look.png` },
  react: { webm: `${PACK_ROOT}/webm/react.webm`, mov: `${PACK_ROOT}/mov/react.mov`, poster: `${PACK_ROOT}/poster/react.png` },
  drag: { webm: `${PACK_ROOT}/webm/drag.webm`, mov: `${PACK_ROOT}/mov/drag.mov`, poster: `${PACK_ROOT}/poster/drag.png` },
};

const PHASES: Array<'idle' | 'look' | 'react' | 'drag'> = ['idle', 'look', 'react', 'drag'];

/**
 * Per-state playback window inside the 10.042s source clips.
 * `look` / `react` play a slice where the performance actually happens and then
 * hand back to idle; `drag` loops the suspended section while held.
 */
const WINDOWS: Record<'idle' | 'look' | 'react' | 'drag', { start: number; end: number; loop: boolean }> = {
  idle: { start: 0, end: 10.042, loop: true },
  look: { start: 0.1, end: 4.8, loop: false },
  react: { start: 5, end: 7.3, loop: false },
  drag: { start: 1.2, end: 8.2, loop: true },
};

/**
 * Character bounds inside the 640×360 frame (union across the four clips,
 * measured from the alpha channel). The video box is wider than the character,
 * so collision, clamping and the pointer hit area all use these fractions.
 */
const CHAR = { left: 0.306, top: 0.069, right: 0.705, bottom: 0.919 } as const;
const CHAR_W_RATIO = CHAR.right - CHAR.left;
const CHAR_H_RATIO = CHAR.bottom - CHAR.top;

/**
 * Scene key for the login pet inside the existing companion store's route map.
 *
 * The companion store already owns per-route placements (`routePresentation`),
 * so the login page can persist its own normalized position there without
 * touching `preferences.position` (the companion's base) or any real app route.
 * No second store, no new storage key, no schema change, and `CompanionPetHost`
 * never renders on /login.
 */
const LOGIN_PET_SCENE_KEY = '/login';

const DRAG_THRESHOLD = 7;
const LOOK_MIN_MS = 12_000;
const LOOK_MAX_MS = 20_000;
const VIEWPORT_MARGIN = 8;

type Point = { x: number; y: number };
type Rect = { left: number; top: number; right: number; bottom: number };

export interface LoginPetHandle {
  /** Return the pet to its default free slot beside the login panel. */
  reset: () => void;
  /** Open the context menu at explicit viewport coordinates. */
  openMenu: (x: number, y: number) => void;
  /** Open the context menu next to the paw trigger. */
  openMenuAtPaw: () => void;
}

export interface LoginPetProps {
  /** Session-scoped visibility, owned by the login gate paw entry. */
  hidden: boolean;
  /** Ask the gate to hide the pet (menu action). */
  onHide?: () => void;
  ref?: React.Ref<LoginPetHandle>;
}

/** Character height ≈ 96px (<768) / 136px (≥768); the box keeps the 16:9 clip ratio. */
const petBoxFor = (width: number) => {
  const height = width < 768 ? 113 : 160;
  return { height, width: Math.round((height * 640) / 360) };
};

const charSizeFor = (width: number) => {
  const box = petBoxFor(width);
  return { width: box.width * CHAR_W_RATIO, height: box.height * CHAR_H_RATIO };
};

const clamp = (value: number, min: number, max: number) => Math.min(Math.max(value, min), Math.max(min, max));
const intersects = (a: Rect, b: Rect, pad = 6) => (
  a.left < b.right + pad && a.right > b.left - pad && a.top < b.bottom + pad && a.bottom > b.top - pad
);

const readRect = (selector: string): Rect | null => {
  const element = document.querySelector(selector);
  if (!element) return null;
  const box = element.getBoundingClientRect();
  if (box.width < 2 || box.height < 2) return null;
  return { left: box.left, top: box.top, right: box.right, bottom: box.bottom };
};

const readRects = (selectors: string[]): Rect[] => (
  selectors.map(readRect).filter((rect): rect is Rect => Boolean(rect))
);

/**
 * Surfaces the pet must never cover: the form and the top controls.
 * The pet settings panel and the entry challenge are dialogs drawn above the pet
 * (z 25 / panel z 2), so they are intentionally not collision targets.
 */
const OBSTACLES = ['.rlg-panel', '.rlg-portrait', '.rlg-theme-toggle', '.rlg-audio-control'];

/** Safe-area insets are declared as CSS custom properties on the pet layer. */
const readSafeInsets = () => {
  const layer = document.querySelector('.login-pet-layer');
  if (!layer) return { top: 0, right: 0, bottom: 0, left: 0 };
  const style = getComputedStyle(layer);
  const px = (name: string) => {
    const value = Number.parseFloat(style.getPropertyValue(name));
    return Number.isFinite(value) ? value : 0;
  };
  return {
    top: px('--login-pet-safe-top'),
    right: px('--login-pet-safe-right'),
    bottom: px('--login-pet-safe-bottom'),
    left: px('--login-pet-safe-left'),
  };
};

/** Chromium/Firefox ship VP9 alpha; every WebKit browser (incl. iOS Chrome) needs HEVC MOV. */
const prefersMov = () => {
  if (typeof navigator === 'undefined') return false;
  const vendor = navigator.vendor || '';
  return /apple/i.test(vendor) && !/crios|fxios/i.test(navigator.userAgent || '');
};

export function LoginPet({ hidden, onHide, ref }: LoginPetProps) {
  const setRoutePresentation = useCompanionPetStore((state) => state.setRoutePresentation);
  const resetRoutePresentation = useCompanionPetStore((state) => state.resetRoutePresentation);
  const [viewport, setViewport] = useState(() => ({ w: window.innerWidth, h: window.innerHeight }));
  const [phase, setPhase] = useState<Phase>('idle');
  const [visibleClip, setVisibleClip] = useState<Phase>('idle');
  const [manualId, setManualId] = useState<string | null>(null);
  const [menu, setMenu] = useState<{ x: number; y: number } | null>(null);
  const [menuCategory, setMenuCategory] = useState<ManualCategory | 'all'>('all');
  const [menuInfo, setMenuInfo] = useState(false);
  const [randomEnabled, setRandomEnabled] = useState(true);
  const [lookFrequency, setLookFrequency] = useState<'quiet' | 'normal' | 'lively'>('normal');
  const [charPoint, setCharPoint] = useState<Point | null>(null);
  const [reduced, setReduced] = useState(() => window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  const [mediaFailed, setMediaFailed] = useState(false);
  const [stillFailed, setStillFailed] = useState(false);

  const dragRef = useRef<{ pointerId: number; startX: number; startY: number; baseX: number; baseY: number; moved: boolean } | null>(null);
  const lookTimer = useRef<number | undefined>(undefined);
  const longPressTimer = useRef<number | undefined>(undefined);
  const longPressFired = useRef(false);
  const menuOpenRef = useRef(false);
  const randomRef = useRef(true);
  const frequencyRef = useRef<'quiet' | 'normal' | 'lively'>('normal');
  const pointRef = useRef(charPoint);
  const phaseRef = useRef(phase);
  /* The persisted login position is adopted once per mount, before any nudge. */
  const adoptedRef = useRef(false);
  const videoRefs = {
    idle: useRef<HTMLVideoElement>(null),
    look: useRef<HTMLVideoElement>(null),
    react: useRef<HTMLVideoElement>(null),
    drag: useRef<HTMLVideoElement>(null),
  };
  const actionVideoRef = useRef<HTMLVideoElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const menuOpenerRef = useRef<HTMLElement | null>(null);
  useEffect(() => { pointRef.current = charPoint; }, [charPoint]);
  useEffect(() => { phaseRef.current = phase; }, [phase]);
  useEffect(() => { menuOpenRef.current = menu !== null; }, [menu]);
  useEffect(() => { randomRef.current = randomEnabled; }, [randomEnabled]);

  // Menu a11y: focus the first item, arrow keys, Escape, outside click, focus return.
  useEffect(() => {
    if (!menu) return;
    menuOpenerRef.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const first = menuRef.current?.querySelector<HTMLElement>('[role="menuitem"]');
    first?.focus({ preventScroll: true });
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        setMenu(null);
        menuOpenerRef.current?.focus?.({ preventScroll: true });
        return;
      }
      if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return;
      const items = [...(menuRef.current?.querySelectorAll<HTMLElement>('[role="menuitem"]') ?? [])];
      if (!items.length) return;
      event.preventDefault();
      const index = items.indexOf(document.activeElement as HTMLElement);
      const next = event.key === 'ArrowDown' ? (index + 1) % items.length : (index - 1 + items.length) % items.length;
      items[next]?.focus({ preventScroll: true });
    };
    const onPointer = (event: PointerEvent) => {
      if (menuRef.current && !menuRef.current.contains(event.target as Node)) setMenu(null);
    };
    document.addEventListener('keydown', onKey, true);
    document.addEventListener('pointerdown', onPointer, true);
    return () => {
      document.removeEventListener('keydown', onKey, true);
      document.removeEventListener('pointerdown', onPointer, true);
    };
  }, [menu]);
  useEffect(() => { frequencyRef.current = lookFrequency; }, [lookFrequency]);

  const mediaMode: 'video' | 'poster' = reduced || mediaFailed ? 'poster' : 'video';
  /* The media elements only exist once the pet has a position (first layout pass). */
  const mounted = Boolean(charPoint) && !hidden && !stillFailed;
  const sourceFor = (clip: 'idle' | 'look' | 'react' | 'drag') => (prefersMov() ? CLIPS[clip].mov : CLIPS[clip].webm);
  const box = petBoxFor(viewport.w);
  const charSize = charSizeFor(viewport.w);
  const stored = useCompanionPetStore((state) => state.preferences.routePresentation[LOGIN_PET_SCENE_KEY]);

  const persist = useCallback((next: Point) => {
    const width = window.innerWidth;
    const height = window.innerHeight;
    const size = charSizeFor(width);
    setRoutePresentation(LOGIN_PET_SCENE_KEY, {
      x: clamp(next.x / Math.max(1, width - size.width), 0, 1),
      y: clamp(next.y / Math.max(1, height - size.height), 0, 1),
    });
  }, [setRoutePresentation]);

  const movableBounds = useCallback(() => {
    const safe = readSafeInsets();
    const width = window.innerWidth;
    const height = window.innerHeight;
    const size = charSizeFor(width);
    return {
      minX: VIEWPORT_MARGIN + safe.left,
      minY: VIEWPORT_MARGIN + safe.top,
      maxX: Math.max(VIEWPORT_MARGIN + safe.left, width - size.width - VIEWPORT_MARGIN - safe.right),
      maxY: Math.max(VIEWPORT_MARGIN + safe.top, height - size.height - VIEWPORT_MARGIN - safe.bottom),
    };
  }, []);

  const charRect = useCallback((point: Point): Rect => {
    const size = charSizeFor(window.innerWidth);
    return { left: point.x, top: point.y, right: point.x + size.width, bottom: point.y + size.height };
  }, []);

  /** First free slot beside the panel, in viewport pixels. */
  const computeDefaultPoint = useCallback((): Point => {
    const bounds = movableBounds();
    const size = charSizeFor(window.innerWidth);
    const theme = readRect('.rlg-theme-toggle');
    const panel = readRect('.rlg-panel');
    const obstacles = readRects(OBSTACLES);
    const candidates: Point[] = [];
    if (theme) {
      candidates.push({ x: theme.right - size.width, y: theme.bottom + 16 });
      candidates.push({ x: theme.left - size.width - 16, y: theme.top });
    }
    if (panel) {
      candidates.push({ x: panel.right + 16, y: panel.top + 24 });
      candidates.push({ x: panel.left - size.width - 16, y: panel.top + 24 });
    }
    candidates.push({ x: bounds.maxX, y: bounds.minY });
    candidates.push({ x: bounds.minX, y: bounds.minY });
    candidates.push({ x: bounds.maxX, y: bounds.maxY });
    for (const candidate of candidates) {
      const left = clamp(candidate.x, bounds.minX, bounds.maxX);
      const top = clamp(candidate.y, bounds.minY, bounds.maxY);
      const rect = charRect({ x: left, y: top });
      if (!obstacles.some((obstacle) => intersects(rect, obstacle))) return { x: left, y: top };
    }
    return { x: bounds.maxX, y: bounds.maxY };
  }, [movableBounds, charRect]);

  const toPoint = useCallback((normalized: { x: number; y: number }): Point => {
    const bounds = movableBounds();
    const width = window.innerWidth;
    const height = window.innerHeight;
    const size = charSizeFor(width);
    // Exactly the inverse of persist(): normalized over (viewport - character),
    // then clamped into the safe area, so a reload cannot drift the pet.
    return {
      x: clamp(normalized.x * Math.max(1, width - size.width), bounds.minX, bounds.maxX),
      y: clamp(normalized.y * Math.max(1, height - size.height), bounds.minY, bounds.maxY),
    };
  }, [movableBounds]);

  const isFree = useCallback((candidate: Point) => {
    const bounds = movableBounds();
    if (candidate.x < bounds.minX - 0.5 || candidate.y < bounds.minY - 0.5) return false;
    if (candidate.x > bounds.maxX + 0.5 || candidate.y > bounds.maxY + 0.5) return false;
    const rect = charRect(candidate);
    return !readRects(OBSTACLES).some((obstacle) => intersects(rect, obstacle));
  }, [movableBounds, charRect]);

  const place = useCallback(() => {
    if (hidden || stillFailed) return;
    if (dragRef.current) return;
    const candidate = stored && typeof stored.x === 'number' && typeof stored.y === 'number'
      ? toPoint({ x: stored.x, y: stored.y })
      : null;
    setCharPoint((current) => {
      // Adopt the saved spot once, even if the first paint has not settled yet;
      // the scroll / ResizeObserver passes still nudge it off any real overlap.
      if (!adoptedRef.current && candidate) {
        adoptedRef.current = true;
        return candidate;
      }
      if (current && isFree(current)) return current;
      if (candidate && isFree(candidate)) return candidate;
      return computeDefaultPoint();
    });
  }, [hidden, stillFailed, stored, toPoint, isFree, computeDefaultPoint]);

  // Initial placement plus every viewport change keeps the pet inside the frame.
  useLayoutEffect(() => { place(); }, [place, viewport.w, viewport.h]);

  useEffect(() => {
    const onResize = () => setViewport({ w: window.innerWidth, h: window.innerHeight });
    window.addEventListener('resize', onResize);
    window.addEventListener('orientationchange', onResize);
    return () => {
      window.removeEventListener('resize', onResize);
      window.removeEventListener('orientationchange', onResize);
    };
  }, []);

  // The pet is fixed to the viewport, so scrolling the gate must re-check collisions.
  useEffect(() => {
    const gate = document.querySelector<HTMLElement>('.rune-login-gate');
    let frame = 0;
    const onScroll = () => {
      if (frame) return;
      frame = window.requestAnimationFrame(() => {
        frame = 0;
        place();
      });
    };
    gate?.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => {
      if (frame) window.cancelAnimationFrame(frame);
      gate?.removeEventListener('scroll', onScroll);
      window.removeEventListener('scroll', onScroll);
    };
  }, [place]);

  // The gate itself reflows (validation copy, first-run switches, challenge cancel).
  useEffect(() => {
    if (typeof ResizeObserver === 'undefined') return;
    const targets = ['.rlg-panel', '.rlg-portrait']
      .map(selector => document.querySelector(selector))
      .filter((element): element is Element => Boolean(element));
    if (!targets.length) return;
    const observer = new ResizeObserver(() => place());
    targets.forEach(target => observer.observe(target));
    return () => observer.disconnect();
  }, [place]);

  useEffect(() => {
    const query = window.matchMedia('(prefers-reduced-motion: reduce)');
    const update = () => setReduced(query.matches);
    query.addEventListener('change', update);
    return () => query.removeEventListener('change', update);
  }, []);

  const clearTimers = useCallback(() => {
    if (lookTimer.current) window.clearTimeout(lookTimer.current);
    lookTimer.current = undefined;
  }, []);

  const endTransientPhase = useCallback(() => {
    setPhase(current => (current === 'look' || current === 'react' ? 'idle' : current));
  }, []);

  const scheduleRef = useRef<() => void>(() => {});
  const scheduleLook = useCallback(() => {
    clearTimers();
    if (reduced || document.hidden || !randomRef.current) return;
    const [min, max] = frequencyRef.current === 'quiet' ? [30_000, 45_000]
      : frequencyRef.current === 'lively' ? [6_000, 10_000] : [LOOK_MIN_MS, LOOK_MAX_MS];
    const delay = min + Math.random() * (max - min);
    lookTimer.current = window.setTimeout(() => {
      // Never cut a click reaction or an active drag short.
      if (phaseRef.current !== 'idle' || menuOpenRef.current) {
        scheduleRef.current();
        return;
      }
      setPhase('look');
    }, delay);
  }, [clearTimers, reduced]);
  useEffect(() => { scheduleRef.current = scheduleLook; }, [scheduleLook]);

  // Idle life: pause while the tab is hidden, resume when it is visible again.
  useEffect(() => {
    if (hidden || stillFailed) return;
    scheduleLook();
    const onVisibility = () => {
      if (document.hidden) {
        clearTimers();
        if (phaseRef.current !== 'drag') setPhase('idle');
      } else {
        scheduleLook();
      }
    };
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      clearTimers();
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [hidden, stillFailed, scheduleLook, clearTimers, reduced]);

  useEffect(() => () => {
    clearTimers();
    if (longPressTimer.current) window.clearTimeout(longPressTimer.current);
  }, [clearTimers]);

  // `look` / `react` are one-shot windows; the timer also covers poster fallback,
  // where no video timeupdate can end them.
  useEffect(() => {
    if (phase !== 'look' && phase !== 'react') return;
    const window_ = WINDOWS[phase];
    const timer = window.setTimeout(endTransientPhase, (window_.end - window_.start) * 1000 + 260);
    return () => window.clearTimeout(timer);
  }, [phase, endTransientPhase]);

  // Playback: exactly one clip drives the visible pet. The next clip takes over
  // through its `playing` event, so a cold fetch never leaves an empty box.
  useEffect(() => {
    if (mediaMode !== 'video') return;
    if (phase !== 'action') actionVideoRef.current?.pause();
    PHASES.forEach((clip) => {
      const element = videoRefs[clip].current;
      if (!element) return;
      if (clip !== phase) {
        if (!element.paused) element.pause();
        return;
      }
      const window_ = WINDOWS[clip];
      if (clip !== 'idle' && (element.currentTime < window_.start || element.currentTime > window_.end)) {
        element.currentTime = window_.start;
      }
      const attempt = element.play();
      attempt?.catch(() => setMediaFailed(true));
    });
    // videoRefs is a stable set of refs; phase/mediaMode/mounted are the real inputs.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [phase, mediaMode, mounted, endTransientPhase]);

  // Manual action: one dedicated video element, loaded on demand.
  useEffect(() => {
    if (mediaMode !== 'video') return;
    const clip = manualId ? MANUAL_BY_ID.get(manualId) : undefined;
    const video = actionVideoRef.current;
    if (phase !== 'action' || !clip || !video) return;
    const source = prefersMov() ? clip.mov : clip.webm;
    if (video.dataset.clip !== clip.id) {
      video.dataset.clip = clip.id;
      video.src = source;
      video.load();
    }
    video.loop = false;
    try { video.currentTime = 0; } catch { /* metadata not ready */ }
    void video.play().catch(() => setMediaFailed(true));
    return () => { video.pause(); };
  }, [phase, manualId, mediaMode]);

  useEffect(() => {
    const video = actionVideoRef.current;
    if (!video) return;
    const onEnded = () => { if (phaseRef.current === 'action') setPhase('idle'); };
    video.addEventListener('ended', onEnded);
    return () => video.removeEventListener('ended', onEnded);
  }, []);

  // Safety net for poster / Reduced Motion, where no `ended` event exists.
  useEffect(() => {
    if (phase !== 'action') return;
    const timer = window.setTimeout(() => {
      if (phaseRef.current === 'action') setPhase('idle');
    }, 10_042 + 300);
    return () => window.clearTimeout(timer);
  }, [phase, manualId]);

  // Loop windows for `drag` (and keep `look` / `react` inside their slice).
  const handleTimeUpdate = useCallback((clip: 'idle' | 'look' | 'react' | 'drag') => (event: React.SyntheticEvent<HTMLVideoElement>) => {
    const element = event.currentTarget;
    const window_ = WINDOWS[clip];
    if (element.currentTime < window_.end) return;
    if (window_.loop) {
      element.currentTime = window_.start;
      return;
    }
    if (phaseRef.current === clip) endTransientPhase();
  }, [endTransientPhase]);

  // Reset request from the existing login pet settings entry: drop only the
  // login-scene entry, so the in-app companion keeps its own placements.
  const reset = useCallback(() => {
    resetRoutePresentation(LOGIN_PET_SCENE_KEY);
    adoptedRef.current = true;
    setCharPoint(computeDefaultPoint());
    setPhase('idle');
    setMenu(null);
  }, [resetRoutePresentation, computeDefaultPoint]);

  const openMenu = useCallback((x: number, y: number) => {
    if (longPressTimer.current) window.clearTimeout(longPressTimer.current);
    longPressTimer.current = undefined;
    setMenu({ x, y });
  }, []);

  useImperativeHandle(ref, () => ({
    reset,
    openMenu,
    openMenuAtPaw: () => {
      const rect = document.querySelector('[data-testid="login-pet-trigger"]')?.getBoundingClientRect();
      openMenu(rect ? rect.right + 8 : 60, rect ? rect.bottom + 8 : 64);
    },
  }), [reset, openMenu]);

  const react = useCallback(() => {
    if (phaseRef.current === 'drag') return;
    setMenu(null);
    setPhase('react');
  }, []);

  const playManual = useCallback((clip: ManualClip) => {
    setMenu(null);
    setManualId(clip.id);
    setPhase('action');
  }, []);

  const onPointerDown = useCallback((event: React.PointerEvent<HTMLDivElement>) => {
    const current = pointRef.current;
    if (!current) return;
    if (event.button !== 0 || !event.isPrimary) return;
    setMenu(null);
    event.currentTarget.setPointerCapture(event.pointerId);
    longPressFired.current = false;
    if (longPressTimer.current) window.clearTimeout(longPressTimer.current);
    const pointerId = event.pointerId;
    const startX = event.clientX;
    const startY = event.clientY;
    longPressTimer.current = window.setTimeout(() => {
      const drag = dragRef.current;
      if (!drag || drag.pointerId !== pointerId || drag.moved) return;
      longPressFired.current = true;
      openMenu(startX, startY);
    }, 500);
    dragRef.current = {
      pointerId: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      baseX: current.x,
      baseY: current.y,
      moved: false,
    };
  }, [openMenu]);

  const onPointerMove = useCallback((event: React.PointerEvent<HTMLDivElement>) => {
    const drag = dragRef.current;
    if (!drag || drag.pointerId !== event.pointerId) return;
    const dx = event.clientX - drag.startX;
    const dy = event.clientY - drag.startY;
    if (!drag.moved && Math.hypot(dx, dy) < DRAG_THRESHOLD) return;
    drag.moved = true;
    if (longPressTimer.current) { window.clearTimeout(longPressTimer.current); longPressTimer.current = undefined; }
    const bounds = movableBounds();
    if (phaseRef.current !== 'drag') setPhase('drag');
    setCharPoint({
      x: clamp(drag.baseX + dx, bounds.minX, bounds.maxX),
      y: clamp(drag.baseY + dy, bounds.minY, bounds.maxY),
    });
  }, [movableBounds]);

  const finishDrag = useCallback((event: React.PointerEvent<HTMLDivElement>) => {
    const drag = dragRef.current;
    if (!drag || drag.pointerId !== event.pointerId) return;
    dragRef.current = null;
    if (longPressTimer.current) { window.clearTimeout(longPressTimer.current); longPressTimer.current = undefined; }
    const current = pointRef.current;
    if (!current) {
      setPhase('idle');
      return;
    }
    if (!drag.moved) {
      if (longPressFired.current) { longPressFired.current = false; return; }
      // A press without movement is the click reaction; it never stacks.
      react();
      return;
    }
    const next = isFree(current) ? current : computeDefaultPoint();
    setCharPoint(next);
    setPhase('idle');
    persist(next);
  }, [isFree, computeDefaultPoint, persist, react]);

  const onPointerUp = useCallback((event: React.PointerEvent<HTMLDivElement>) => finishDrag(event), [finishDrag]);

  const abortDrag = useCallback(() => {
    if (longPressTimer.current) { window.clearTimeout(longPressTimer.current); longPressTimer.current = undefined; }
    longPressFired.current = false;
    const drag = dragRef.current;
    dragRef.current = null;
    if (drag) setCharPoint({ x: drag.baseX, y: drag.baseY });
    setPhase(current => (current === 'drag' ? 'idle' : current));
  }, []);

  const onPointerCancel = useCallback((event: React.PointerEvent<HTMLDivElement>) => {
    abortDrag();
    if (event.currentTarget.hasPointerCapture?.(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }
  }, [abortDrag]);

  if (hidden || stillFailed || !charPoint) return null;

  const origin = {
    x: charPoint.x - box.width * CHAR.left,
    y: charPoint.y - box.height * CHAR.top,
  };
  const charRectAttr = [
    Math.round(charPoint.x * 10) / 10,
    Math.round(charPoint.y * 10) / 10,
    Math.round(charSize.width * 10) / 10,
    Math.round(charSize.height * 10) / 10,
  ].join(',');

  return (
    <div className="login-pet-layer" data-testid="login-pet-layer">
      <div
        className={`login-pet is-${phase}${mediaMode === 'poster' ? ' is-poster' : ''}${reduced ? ' is-reduced' : ''}`}
        data-testid="login-pet"
        data-pet-state={phase}
        data-pet-media={mediaMode}
        data-pet-visible-clip={visibleClip}
        data-login-pet-size={Math.round(charSize.height)}
        data-pet-char-rect={charRectAttr}
        style={{ width: box.width, height: box.height, transform: `translate3d(${origin.x}px, ${origin.y}px, 0)` }}
      >
        {mediaMode === 'video' ? (
          <div className="login-pet__media" aria-hidden="true">
            {PHASES.map((clip) => (
              <video
                key={clip}
                ref={videoRefs[clip]}
                className={`login-pet__video${visibleClip === clip ? ' is-visible' : ''}`}
                data-clip={clip}
                data-testid={`login-pet-video-${clip}`}
                data-visible={visibleClip === clip ? 'true' : 'false'}
                src={sourceFor(clip)}
                muted
                playsInline
                preload={clip === 'idle' ? 'auto' : 'metadata'}
                loop={clip === 'idle'}
                tabIndex={-1}
                disablePictureInPicture
                onTimeUpdate={handleTimeUpdate(clip)}
                onPlaying={() => {
                  if (phaseRef.current === clip) setVisibleClip(clip);
                }}
                onError={() => setMediaFailed(true)}
              />
            ))}
            <video
              ref={actionVideoRef}
              className={`login-pet__video${visibleClip === 'action' ? ' is-visible' : ''}`}
              data-clip="action"
              data-testid="login-pet-video-action"
              data-visible={visibleClip === 'action' ? 'true' : 'false'}
              muted
              playsInline
              preload="none"
              tabIndex={-1}
              disablePictureInPicture
              onTimeUpdate={() => {
                const video = actionVideoRef.current;
                if (!video) return;
                if (video.duration && video.currentTime >= video.duration - 0.05 && phaseRef.current === 'action') setPhase('idle');
              }}
              onPlaying={() => { if (phaseRef.current === 'action') setVisibleClip('action'); }}
              onError={() => setMediaFailed(true)}
            />
          </div>
        ) : (
          <img
            className="login-pet__still"
            data-testid="login-pet-still"
            src={phase === 'action' && manualId ? MANUAL_BY_ID.get(manualId)?.poster : CLIPS[phase === 'action' ? 'idle' : phase].poster}
            alt=""
            draggable={false}
            onError={() => setStillFailed(true)}
          />
        )}
        <div
          className="login-pet__hit"
          role="button"
          tabIndex={0}
          aria-label="登入頁桌寵，按下互動，拖曳可移動位置；右鍵或長按開啟選單"
          aria-haspopup="menu"
          aria-expanded={menu !== null}
          data-testid="login-pet-hit"
          onContextMenu={(event) => {
            event.preventDefault();
            if (dragRef.current?.moved) return;
            openMenu(event.clientX, event.clientY);
          }}
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={onPointerUp}
          onPointerCancel={onPointerCancel}
          onLostPointerCapture={abortDrag}
          onKeyDown={(event) => {
            if (event.key === 'ContextMenu' || (event.shiftKey && event.key === 'F10')) {
              event.preventDefault();
              const rect = event.currentTarget.getBoundingClientRect();
              openMenu(rect.left + rect.width / 2, rect.top + rect.height / 2);
              return;
            }
            if (event.key !== 'Enter' && event.key !== ' ') return;
            event.preventDefault();
            react();
          }}
        />
      </div>

      {menu && createPortal((
        <div ref={menuRef} className="login-pet-menu" role="menu" aria-label="桌寵動作選單" data-testid="login-pet-menu"
          style={{
            left: Math.round(Math.min(Math.max(8, menu.x + 268 + 8 > window.innerWidth ? menu.x - 268 : menu.x), Math.max(8, window.innerWidth - 276))),
            top: Math.round(Math.min(Math.max(8, menu.y + 420 > window.innerHeight ? menu.y - 420 : menu.y), Math.max(8, window.innerHeight - 428))),
          }}
          onContextMenu={(event) => event.preventDefault()}
        >
          <header className="login-pet-menu__head">
            <strong>桌寵</strong>
            <span>{manualId ? MANUAL_BY_ID.get(manualId)?.label : phase === 'look' ? '張望' : phase === 'drag' ? '拖曳中' : phase === 'react' ? '反應' : '待機'}</span>
            <button type="button" aria-label="關閉選單" data-testid="login-pet-menu-close" onClick={() => setMenu(null)}>×</button>
          </header>
          <div className="login-pet-menu__scroll">
            <div className="login-pet-menu__cats" role="group" aria-label="動作分類">
              {MANUAL_CATEGORIES.map(item => (
                <button key={item.id} type="button" aria-pressed={menuCategory === item.id} data-testid={`login-pet-cat-${item.id}`}
                  onClick={() => setMenuCategory(item.id)}>{item.label}</button>
              ))}
            </div>
            <ul className="login-pet-menu__actions">
              {MANUAL_CLIPS.filter(clip => menuCategory === 'all' || clip.category === menuCategory).map(clip => (
                <li key={clip.id}>
                  <button type="button" role="menuitem" data-testid={`login-pet-action-${clip.id}`} onClick={() => playManual(clip)}>
                    <img src={clip.poster} alt="" draggable={false} />
                    <span>{clip.label}</span>
                    <i>{MANUAL_CATEGORY_LABEL[clip.category]}</i>
                  </button>
                </li>
              ))}
            </ul>
            <div className="login-pet-menu__section">
              <label className="login-pet-menu__row">
                <span>隨機動作</span>
                <input type="checkbox" checked={randomEnabled} data-testid="login-pet-random" onChange={event => setRandomEnabled(event.target.checked)} />
              </label>
              <label className="login-pet-menu__row">
                <span>頻率</span>
                <select value={lookFrequency} data-testid="login-pet-frequency" onChange={event => setLookFrequency(event.target.value as 'quiet' | 'normal' | 'lively')}>
                  <option value="quiet">安靜</option><option value="normal">一般</option><option value="lively">活潑</option>
                </select>
              </label>
              <button type="button" role="menuitem" className="login-pet-menu__item" data-testid="login-pet-idle"
                onClick={() => { setPhase('idle'); setManualId(null); setMenu(null); }}>恢復待機</button>
            </div>
            <div className="login-pet-menu__section">
              <button type="button" role="menuitem" className="login-pet-menu__item" data-testid="login-pet-menu-reset" onClick={reset}>重設位置</button>
              <button type="button" role="menuitem" className="login-pet-menu__item" data-testid="login-pet-menu-hide"
                onClick={() => { setMenu(null); onHide?.(); }}>隱藏桌寵</button>
            </div>
            <div className="login-pet-menu__info">
              <button type="button" className="login-pet-menu__info-toggle" aria-expanded={menuInfo} data-testid="login-pet-menu-info"
                onClick={() => setMenuInfo(value => !value)}>素材與授權</button>
              {menuInfo && (
                <div className="login-pet-menu__info-body" data-testid="login-pet-menu-info-body">
                  <p>本機素材，不連線、不讀取登入資料。共 10 支動作（4 支既有 + 6 支新增）；選動作才載入該支影片。</p>
                  <p><a href="https://github.com/PC2005-cloud/dsh-pet" target="_blank" rel="noreferrer noopener">dsh-pet</a> · CC BY-NC-SA 4.0（非商業）· 角色設計 @上善无形 ／ @ZipPipe · 非 Rune 原創。</p>
                </div>
              )}
            </div>
          </div>
        </div>
      ), document.body)}
    </div>
  );
}
