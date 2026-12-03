import { CheckInYearHeatmap } from '@/components/home/CheckInYearHeatmap';
import { t } from '@/i18n';
import { useAppStore } from '@/store/useAppStore';
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { createPortal } from 'react-dom';
import { useCheckInStore } from '@/features/tideclock/useCheckInStore';
import { useTideRailStore, type TideRailTab } from '@/store/useTideRailStore';
import { HydrationTabContent } from '@/components/home/HydrationTabContent';
import { DailyMoodBar, type MoodLeaveGuard } from '@/components/home/DailyMoodBar';
import { UsageStatusContent } from '@/components/usage/UsageControlPanel';
import '@/styles/dailytide.css';
import '@/styles/response-protocol.css';
import { LayoutGroup, motion, animate, useMotionValue, useReducedMotion } from 'framer-motion';
import { RuneGlassSurface } from '@/components/ui/rune/RuneGlassSurface';
import { PROTOCOL_SPRING, RESPONSE_COPY } from '@/features/home/responseProtocol';
import { useCheckInReconcile } from '@/features/tideclock/useCheckInReconcile';
import { toLocalDateString } from '@/utils/date';
import { deriveCheckInDayPresentation } from '@/features/tideclock/checkInDayPresentation';
import {
  DEFAULT_WINDOW_WIDTH,
  KEYBOARD_RESIZE_STEP,
  KEYBOARD_RESIZE_STEP_LARGE,
  clampGeometry,
  defaultMaxHeightFor,
  resizeGeometry,
  serializeGeometry,
  supportsFreeWindowViewport,
  type WindowGeometry,
} from '@/features/home/windowGeometry';
import { dailyStatusAnchoredStyle, measureDailyStatusAnchor } from '@/features/home/dailyStatusShell';

/* ── Desktop window geometry runtime (Daily Status Phase C / D) ──
   TodayStatusFloat stays the single runtime geometry owner: `mode` selects the
   presentation, `anchorBox` owns anchored placement and `freeGeometry` owns the
   free-window box. `lunartide-daily-tide-window-position` remains the only key
   and `commitWindowGeometry()` the only writer; anchored mode never touches it.
   Phase D adds the bottom-right corner resize grip on that same owner: one
   free-mode gesture runtime serves both the move grip and the resize grip, and
   the box maths stays in `windowGeometry.ts` (`clampGeometry` / `resizeGeometry`). */
const WINDOW_GEOMETRY_KEY = 'lunartide-daily-tide-window-position';
/** Presentation breakpoint (mobile bottom sheet below it). */
const MOBILE_BREAKPOINT = 600;
const DAILY_STATUS_LABEL = '今日狀態';
/** An anchored press only becomes a resize once the pointer clears this many pixels;
    below it the gesture stays a click, so Anchored is never left by accident. */
const RESIZE_ACTIVATION_THRESHOLD = 4;
const MotionRuneGlassSurface = motion.create(RuneGlassSurface);

type WindowMode = 'anchored' | 'free';

/** Free-mode gestures: the top grip moves the window, the corner grip resizes it. */
type WindowGestureKind = 'move' | 'resize';

interface WindowGestureSession {
  kind: WindowGestureKind;
  pointerId: number;
  handle: HTMLElement;
  startX: number;
  startY: number;
  /** Geometry at pointerdown — every cancel path restores exactly this box. */
  snapshot: WindowGeometry;
  /** Latest clamped box; only a completed gesture commits it. */
  geometry: WindowGeometry;
  /** Presentation the gesture started in; an anchored start cancels back to Anchored. */
  origin: WindowMode;
  /** Free geometry at pointerdown, restored verbatim by every cancellation path. */
  restore: WindowGeometry | null;
  /** True once the gesture owns the free box (free start, or an activated anchored start). */
  promoted: boolean;
  /** Kind-specific projection, always resolved from the pointerdown snapshot. */
  project: (
    session: WindowGestureSession,
    moveEvent: PointerEvent,
    viewport: { width: number; height: number },
  ) => WindowGeometry;
}

/** The single geometry writer. Only a completed free-window drag calls it. */
function commitWindowGeometry(geometry: WindowGeometry): void {
  try {
    window.localStorage.setItem(WINDOW_GEOMETRY_KEY, serializeGeometry(geometry));
  } catch {
    // Persistence is best-effort (private mode / quota); the live window keeps its box.
  }
}

/* ── SVG Icons ── */
function HeatmapIcon(props: React.SVGProps<SVGSVGElement>) {
  return (
    <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" {...props}>
      <rect x="3" y="3" width="7" height="7" rx="1.5" />
      <rect x="13" y="3" width="7" height="7" rx="1.5" />
      <rect x="3" y="13" width="7" height="7" rx="1.5" />
      <rect x="13" y="13" width="7" height="7" rx="1.5" />
      <circle cx="6.5" cy="6.5" r="1" fill="currentColor" stroke="none" />
      <circle cx="16.5" cy="6.5" r="1" fill="currentColor" stroke="none" />
      <circle cx="6.5" cy="16.5" r="1" fill="currentColor" stroke="none" />
    </svg>
  );
}

function CheckInIcon(props: React.SVGProps<SVGSVGElement>) {
  return (
    <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" {...props}>
      <path d="M9 5H6.8A1.8 1.8 0 0 0 5 6.8v12.4A1.8 1.8 0 0 0 6.8 21h10.4a1.8 1.8 0 0 0 1.8-1.8V17" />
      <rect x="8.5" y="3" width="7" height="4" rx="1.5" />
      <path d="m10 14 2 2 5-5" />
    </svg>
  );
}

function StreakIcon(props: React.SVGProps<SVGSVGElement>) {
  return <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" {...props}><path d="M13.5 2.8c.7 4-2.8 5.1-2 8.2.4 1.4 1.6 2.1 2.9 1.6 1.6-.7 2-2.8 1.2-4.2 3.2 1.8 5.4 5 4.3 8.7A8 8 0 0 1 4.3 16c-.6-3.5 1.2-6.7 4.4-8.9-.2 2.7.8 4 2 4.5-.9-3.8.4-6.9 2.8-8.8Z" /></svg>;
}

function MoodIcon(props: React.SVGProps<SVGSVGElement>) {
  return <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" {...props}><path d="M12 3.2c3.8 4.4 7 7.7 7 11.1a7 7 0 0 1-14 0c0-3.4 3.2-6.7 7-11.1Z" /><path d="M9 15c1.8 1.4 4.2 1.4 6 0" /></svg>;
}


function ClockIcon(props: React.SVGProps<SVGSVGElement>) {
  return (
    <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" {...props}>
      <circle cx="12" cy="12" r="8.25" />
      <path d="M12 7.5V12l3.2 1.8" />
    </svg>
  );
}

function WaterIcon(props: React.SVGProps<SVGSVGElement>) {
  return <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" {...props}><path d="M12 2.7c3.2 3.9 6 7.2 6 10.3a6 6 0 1 1-12 0c0-3.1 2.8-6.4 6-10.3z" /></svg>;
}

function MoonClockIcon(props: React.SVGProps<SVGSVGElement>) {
  return <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" {...props}><path d="M12.6 3.1a8.5 8.5 0 1 0 8.3 10.6A7 7 0 0 1 12.6 3.1Z" /><circle cx="16.5" cy="15.5" r="4.5" /><path d="M16.5 13v2.8l1.8 1" /></svg>;
}

/* Phase D: the minimal double-diagonal corner grip — strokes only, never a filled button. */
function ResizeCornerIcon() {
  return (
    <svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" aria-hidden="true">
      <line x1="9.5" y1="22" x2="22" y2="9.5" />
      <line x1="16" y1="22" x2="22" y2="16" />
    </svg>
  );
}

/* Mobile retains its existing compact identity decoration. */
function TerminalChrome() {
  return <div className="dt-term-chrome"><span className="dt-term-chrome__title"><span className="dt-term-chrome__led" /><span className="dt-term-chrome__name">RUNE STATUS</span><span className="dt-term-chrome__log">DAILY LOG</span></span></div>;
}

function TerminalScanlines() {
  return <div className="dt-term-scanlines" aria-hidden="true" />;
}

/* ── Check-in Tab (month heatmap + streak + receipt) ── */
export function CheckInTabContent({ leaveGuard, compact = false, onDetailsChange }: {
  leaveGuard: MoodLeaveGuard;
  compact?: boolean;
  onDetailsChange?: (expanded: boolean) => void;
}) {
  const getCurrentPerfectStreak = useCheckInStore((s) => s.getCurrentPerfectStreak);
  const records = useCheckInStore((s) => s.records);
  const clockIn = useCheckInStore((s) => s.clockIn);
  const now = new Date();
  const todayPresentation = deriveCheckInDayPresentation(records, now);
  const todayRecord = todayPresentation.record;
  const isDone = todayPresentation.reported;
  const streak = getCurrentPerfectStreak();
  const [reporting, setReporting] = useState(false);
  const [selectedDate, setSelectedDate] = useState<string | null>(null);
  const [moodExpanded, setMoodExpanded] = useState(false);
  const [detailsExpanded, setDetailsExpanded] = useState(!compact);
  const handleReport = useCallback(() => {
    if (isDone || reporting) return;
    setReporting(true);
    try {
      clockIn();
    } finally {
      setReporting(false);
    }
  }, [isDone, reporting, clockIn]);

  const todayKey = toLocalDateString(now);
  const moodDateKey = selectedDate ?? todayKey;
  // The monthly fraction/progress and missed-day count were removed: the selected
  // month grid is now the only date summary, with no second counting rule.
  // Canonical perfect streak walks backward from today (or yesterday until today's
  // report), excluding makeup_required and makeupReason records; no new counter.
  const streakRule = '連續簽到：從今天往前計算；今天尚未簽到時從昨天起算，補報不計入。';
  const runeLine = isDone
    ? '收到。今天的簽到已經存入紀錄。'
    : '今天尚未建立簽到紀錄。';


  return (
    <LayoutGroup id="response-calendar"><div className="dt-dock-content dt-checkin-content rp-content" data-mood-focus={moodExpanded} data-details-expanded={detailsExpanded}>
      <section className="dt-status-overview" data-testid="status-overview" hidden={compact && detailsExpanded}>
        <div className="dt-status-summary" data-testid={isDone && todayRecord ? 'report-today-result' : 'report-today-pending'} aria-label={isDone ? RESPONSE_COPY.done : RESPONSE_COPY.pending}>
          <motion.strong key={isDone ? 'done' : 'pending'} initial={{ opacity: .5 }} animate={{ opacity: 1 }} transition={PROTOCOL_SPRING}><CheckInIcon />{isDone ? RESPONSE_COPY.shortDone : RESPONSE_COPY.shortPending}</motion.strong>
          <time><small>{isDone ? RESPONSE_COPY.time : RESPONSE_COPY.now}</small>{todayPresentation.timeLabel}</time>
          <span data-testid="report-streak" aria-label={`${RESPONSE_COPY.streak} ${streak} 天`} title={streakRule}><StreakIcon />連續 {streak} 天</span>
        </div>
        {!isDone && <button type="button" className="dt-report-btn dt-status-overview__action" aria-label={RESPONSE_COPY.action} title={RESPONSE_COPY.action} onClick={handleReport} disabled={reporting} data-testid="report-action"><CheckInIcon />{reporting ? RESPONSE_COPY.submitting : '簽到'}</button>}
        <div className="rp-rune-copy" aria-live="polite">
          <p>{runeLine}</p>
        </div>
      </section>
      <div className="rp-mood-slot"><MoodIcon /><DailyMoodBar key={moodDateKey} dateKey={moodDateKey} todayKey={todayKey} onFocusChange={setMoodExpanded} leaveGuard={leaveGuard} /></div>
      <button
        type="button"
        className="rp-details-toggle"
        aria-expanded={detailsExpanded}
        aria-controls="daily-checkin-details"
        aria-label={compact ? (detailsExpanded ? '返回今日簽到' : '查看完整簽到紀錄') : (detailsExpanded ? '收合詳細紀錄' : '查看詳細紀錄')}
        title={compact ? undefined : (detailsExpanded ? '收合詳細紀錄' : '查看詳細紀錄')}
        onClick={() => {
          if (compact && leaveGuard.current?.() === false) return;
          const next = !detailsExpanded;
          if (compact && !next) setSelectedDate(null);
          setDetailsExpanded(next);
          onDetailsChange?.(next);
        }}
        hidden={moodExpanded}
      ><HeatmapIcon /><span>{compact ? (detailsExpanded ? '返回今日簽到' : '查看完整簽到紀錄') : '簽到紀錄'}</span><svg className="rp-details-chevron" viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true"><path d="m6 9 6 6 6-6" /></svg></button>
      {(!compact || detailsExpanded) && <div
        id="daily-checkin-details"
        className="rp-calendar-region"
        data-expanded={!moodExpanded && detailsExpanded}
        aria-hidden={moodExpanded || !detailsExpanded}
        inert={moodExpanded || !detailsExpanded}
      ><div className="rp-calendar-region__inner">
      <CheckInYearHeatmap
        records={records}
        now={now}
        selectedDate={selectedDate}
        onSelect={(dateKey) => { if (leaveGuard.current?.() !== false) setSelectedDate(dateKey); }}
        onYearChange={() => {
          if (leaveGuard.current?.() === false) return false;
          setSelectedDate(null);
          return true;
        }}
      />
      </div></div>}
    </div></LayoutGroup>
  );
}

export function TodayStatusFloat() {
  const reducedMotion = useReducedMotion();
  const surfaceScaleX = useMotionValue(1), surfaceScaleY = useMotionValue(1);
  const surfaceOpacity = useMotionValue(1);
  const entranceInitialized = useRef(false);
  const sheetDragStart = useRef<number | null>(null);
  const surfaceMotion = { scaleX: surfaceScaleX, scaleY: surfaceScaleY, opacity: surfaceOpacity };

  // Idempotent day-close reconcile — independent of whether this window is open.
  useCheckInReconcile();
  const isOpen = useTideRailStore((s) => s.isWindowOpen);
  const storedTab = useTideRailStore((s) => s.activeTab);
  const [tab, setTab] = useState<'checkin' | 'hydration' | 'usage'>('hydration');
  const [visitedTabs, setVisitedTabs] = useState<Array<'checkin' | 'hydration' | 'usage'>>(['hydration']);
  const openingTriggerRef = useRef<HTMLElement | null>(null);
  const wasOpenRef = useRef(false);
  const [rendered, setRendered] = useState(isOpen);
  const [motionState, setMotionState] = useState<'opening' | 'open' | 'closing'>(isOpen ? 'opening' : 'open');
  useEffect(() => { if (isOpen) setVisitedTabs((previous) => previous.includes(tab) ? previous : [...previous, tab]); }, [isOpen, tab]);
  useEffect(() => {
    const onOpen = (event: Event) => {
      const { tab: initialTab, trigger } = (event as CustomEvent<{ tab: 'checkin' | 'hydration' | 'usage'; trigger: HTMLElement }>).detail;
      openingTriggerRef.current = trigger;
      if (initialTab === 'checkin' || initialTab === 'hydration' || initialTab === 'usage') setTab(initialTab);
    };
    window.addEventListener('today-status-open', onOpen);
    return () => window.removeEventListener('today-status-open', onOpen);
  }, []);
  useEffect(() => {
    if (isOpen) {
      if (!wasOpenRef.current && !openingTriggerRef.current) openingTriggerRef.current = document.activeElement as HTMLElement;
      wasOpenRef.current = true;
      setRendered(true);
      setMotionState('opening');
      return;
    }
    if (wasOpenRef.current) setMotionState('closing');
  }, [isOpen]);
  useEffect(() => {
    if (rendered || !wasOpenRef.current) return;
    wasOpenRef.current = false;
    const trigger = openingTriggerRef.current;
    openingTriggerRef.current = null;
    requestAnimationFrame(() => {
      if (document.activeElement === document.body && trigger?.isConnected && trigger.getClientRects().length && !trigger.matches(':disabled') && !trigger.closest('[hidden], [inert], [aria-hidden="true"]')) trigger.focus();
    });
  }, [rendered]);
  useEffect(() => { if (isOpen && (storedTab === 'hydration' || storedTab === 'checkin')) setTab(storedTab); }, [isOpen, storedTab]);
  const closeWindow = useTideRailStore((s) => s.closeWindow);
  const leaveGuard = useRef<(() => boolean) | null>(null);
  const onClose = useCallback(() => { if (leaveGuard.current?.() !== false) closeWindow(); }, [closeWindow]);
  const setActiveTab = useTideRailStore((s) => s.setActiveTab);
  const switchTab = (next: 'checkin' | 'hydration' | 'usage') => { if (leaveGuard.current?.() === false) return; setTab(next); if (next !== 'usage') setActiveTab(next); };
  const tabContent = <>
    {visitedTabs.includes('checkin') && <div hidden={tab !== 'checkin'}><CheckInTabContent leaveGuard={leaveGuard} /></div>}
    {visitedTabs.includes('hydration') && <div hidden={tab !== 'hydration'}><HydrationTabContent /></div>}
    {visitedTabs.includes('usage') && <div hidden={tab !== 'usage'}><UsageStatusContent /></div>}
  </>;
  const [isMobile, setIsMobile] = useState(() => typeof window !== 'undefined' && window.innerWidth < MOBILE_BREAKPOINT);
  const location = useLocation();
  const surfaceRef = useRef<HTMLDivElement>(null);
  const closeButtonRef = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!rendered || !isOpen) return;
    closeButtonRef.current?.focus({ preventScroll: true });
    const dismissOutside = (event: PointerEvent) => {
      const target = event.target;
      if (target instanceof Node && !surfaceRef.current?.contains(target) && !openingTriggerRef.current?.contains(target)) onClose();
    };
    const dismissOnEscape = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || event.defaultPrevented) return;
      event.preventDefault();
      onClose();
    };
    document.addEventListener('pointerdown', dismissOutside, true);
    window.addEventListener('keydown', dismissOnEscape);
    return () => {
      document.removeEventListener('pointerdown', dismissOutside, true);
      window.removeEventListener('keydown', dismissOnEscape);
    };
  }, [rendered, isOpen, onClose]);
  const [anchorBox, setAnchorBox] = useState({ left: 12, top: 64, maxHeight: 500, width: 420, origin: 210 });
  /* Phase C: one geometry runtime owner. `mode` is transient presentation state
     (never persisted — a reopened window is anchored until the user switches) and
     `freeGeometry` is the committed free-window box. */
  const [mode, setMode] = useState<WindowMode>('anchored');
  const [freeGeometry, setFreeGeometry] = useState<WindowGeometry | null>(null);
  const [viewport, setViewport] = useState(() => (
    typeof window === 'undefined' ? { width: 1280, height: 800 } : { width: window.innerWidth, height: window.innerHeight }
  ));
  const canFree = !isMobile && supportsFreeWindowViewport(viewport);
  /** Exactly one presentation owns the box: free positioning never coexists with anchor positioning. */
  const presentation: WindowMode = mode === 'free' && canFree ? 'free' : 'anchored';
  const gestureRef = useRef<WindowGestureSession | null>(null);
  const gestureTeardownRef = useRef<(() => void) | null>(null);

  const finishGesture = useCallback((commit: boolean) => {
    const session = gestureRef.current;
    if (!session) return;
    gestureRef.current = null;
    gestureTeardownRef.current?.();
    gestureTeardownRef.current = null;
    document.body.classList.remove('dt-window-dragging', 'dt-window-resizing');
    try {
      if (session.handle.hasPointerCapture(session.pointerId)) session.handle.releasePointerCapture(session.pointerId);
    } catch {
      // The capture can already be gone (pointercancel / element teardown).
    }
    if (commit) {
      // Only a completed resize commits, and only once it owns the free box: a plain
      // click on the grip never writes and never leaves Anchored.
      if (session.promoted) commitWindowGeometry(session.geometry);
      return;
    }
    // Cancellation restores the presentation the gesture started in, verbatim.
    if (session.origin === 'anchored') {
      if (session.promoted) setMode('anchored');
      setFreeGeometry((current) => (current === session.restore ? current : session.restore));
      return;
    }
    setFreeGeometry(session.snapshot);
  }, []);

  /** The live anchored box expressed in the canonical free-geometry shape, so an anchored
      resize hands off to Free without moving the window a single pixel and never resumes a
      stale stored payload. */
  const measureAnchoredGeometry = useCallback((viewport: { width: number; height: number }): WindowGeometry => {
    const rect = surfaceRef.current?.getBoundingClientRect();
    if (!rect || !rect.width || !rect.height) {
      return clampGeometry(
        { x: anchorBox.left, y: anchorBox.top, width: DEFAULT_WINDOW_WIDTH, maxHeight: null },
        viewport,
      );
    }
    return clampGeometry({
      x: rect.left,
      y: rect.top,
      width: rect.width,
      maxHeight: Math.round(rect.height),
    }, viewport);
  }, [anchorBox.left, anchorBox.top]);

  const startGesture = useCallback((
    kind: WindowGestureKind,
    event: React.PointerEvent<HTMLElement>,
    project: WindowGestureSession['project'],
    options: { fromAnchored?: boolean } = {},
  ) => {
    const fromAnchored = presentation === 'anchored' && !!options.fromAnchored;
    if (!fromAnchored && presentation !== 'free') return;
    if (gestureRef.current || event.button !== 0) return;
    const startViewport = { width: window.innerWidth, height: window.innerHeight };
    const start = fromAnchored
      ? measureAnchoredGeometry(startViewport)
      : freeGeometry ?? clampGeometry(
        { x: anchorBox.left, y: anchorBox.top, width: DEFAULT_WINDOW_WIDTH, maxHeight: null },
        startViewport,
      );
    gestureRef.current = {
      kind,
      pointerId: event.pointerId,
      handle: event.currentTarget,
      startX: event.clientX,
      startY: event.clientY,
      snapshot: start,
      geometry: start,
      origin: presentation,
      restore: freeGeometry,
      promoted: !fromAnchored,
      project,
    };
    event.preventDefault();
    event.stopPropagation();
    try {
      event.currentTarget.setPointerCapture(event.pointerId);
    } catch {
      // Capture is best-effort; the window listeners still receive the gesture.
    }
    document.body.classList.add(kind === 'resize' ? 'dt-window-resizing' : 'dt-window-dragging');

    const move = (moveEvent: PointerEvent) => {
      const session = gestureRef.current;
      if (!session || moveEvent.pointerId !== session.pointerId) return;
      const liveViewport = { width: window.innerWidth, height: window.innerHeight };
      if (!session.promoted) {
        const offsetX = moveEvent.clientX - session.startX;
        const offsetY = moveEvent.clientY - session.startY;
        // Below the activation threshold this is still a click: stay Anchored, touch nothing.
        if (Math.max(Math.abs(offsetX), Math.abs(offsetY)) < RESIZE_ACTIVATION_THRESHOLD) return;
        // Hand the live gesture to the free runtime from the anchored box: same element,
        // same pointer capture, same tab content — and the projection below already
        // carries the full pointer offset, so nothing jumps.
        session.promoted = true;
        setMode('free');
      }
      // Always resolved from the pointerdown snapshot: no accumulated drift, and the
      // live box can never leave the viewport.
      const next = session.project(session, moveEvent, liveViewport);
      session.geometry = next;
      setViewport((current) => current.width === liveViewport.width && current.height === liveViewport.height ? current : liveViewport);
      setFreeGeometry(next);
    };
    const end = (endEvent: PointerEvent) => {
      const session = gestureRef.current;
      if (!session || endEvent.pointerId !== session.pointerId) return;
      finishGesture(true);
    };
    const cancel = () => finishGesture(false);
    const key = (keyEvent: KeyboardEvent) => {
      if (keyEvent.key !== 'Escape' || !gestureRef.current) return;
      // Escape cancels the gesture instead of closing the window.
      keyEvent.preventDefault();
      keyEvent.stopPropagation();
      finishGesture(false);
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', end);
    window.addEventListener('pointercancel', cancel);
    window.addEventListener('blur', cancel);
    window.addEventListener('keydown', key, true);
    gestureTeardownRef.current = () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', end);
      window.removeEventListener('pointercancel', cancel);
      window.removeEventListener('blur', cancel);
      window.removeEventListener('keydown', key, true);
    };
  }, [anchorBox.left, anchorBox.top, finishGesture, freeGeometry, measureAnchoredGeometry, presentation]);

  /** Top grip: move the free window (Phase C contract, unchanged). */
  const beginDrag = useCallback((event: React.PointerEvent<HTMLElement>) => {
    startGesture('move', event, (session, moveEvent, viewport) => clampGeometry({
      ...session.snapshot,
      x: session.snapshot.x + (moveEvent.clientX - session.startX),
      y: session.snapshot.y + (moveEvent.clientY - session.startY),
    }, viewport));
  }, [startGesture]);

  /** Bottom-right corner grip: dx drives the width, dy drives the height cap. In Anchored
      mode the press only activates past the threshold, then hands the live gesture to the
      free runtime from the anchored box. */
  const beginResize = useCallback((event: React.PointerEvent<HTMLElement>) => {
    startGesture('resize', event, (session, moveEvent, viewport) => resizeGeometry(
      session.snapshot,
      { dx: moveEvent.clientX - session.startX, dy: moveEvent.clientY - session.startY },
      viewport,
    ), { fromAnchored: true });
  }, [startGesture]);

  /** Keyboard equivalent on the focused grip. Anchored mode enters Free on Enter/Space
      (explicit, uncommitted) or on an arrow press (a completed size gesture), always from
      the live anchored box; in Free mode every step commits through the single writer. */
  const resizeWithKeyboard = useCallback((event: React.KeyboardEvent<HTMLButtonElement>) => {
    const enterKey = event.key === 'Enter' || event.key === ' ';
    const step = event.shiftKey ? KEYBOARD_RESIZE_STEP_LARGE : KEYBOARD_RESIZE_STEP;
    const dx = event.key === 'ArrowRight' ? step : event.key === 'ArrowLeft' ? -step : 0;
    const dy = event.key === 'ArrowDown' ? step : event.key === 'ArrowUp' ? -step : 0;
    if (!enterKey && dx === 0 && dy === 0) return;
    event.preventDefault();
    const liveViewport = { width: window.innerWidth, height: window.innerHeight };
    if (presentation === 'anchored') {
      const base = measureAnchoredGeometry(liveViewport);
      const next = enterKey ? base : resizeGeometry(base, { dx, dy }, liveViewport);
      setViewport(liveViewport);
      setFreeGeometry(next);
      setMode('free');
      // Enter/Space only switches presentation; an arrow press is a completed resize.
      if (!enterKey) commitWindowGeometry(next);
      return;
    }
    if (!freeGeometry) return;
    const next = resizeGeometry(freeGeometry, { dx, dy }, liveViewport);
    setViewport(liveViewport);
    setFreeGeometry(next);
    commitWindowGeometry(next);
  }, [freeGeometry, measureAnchoredGeometry, presentation]);

  // A reopened window starts anchored.
  useEffect(() => { if (isOpen) setMode('anchored'); }, [isOpen]);

  // Leaving Free mode (or closing the window) cancels a live gesture without writing.
  useEffect(() => {
    if (isOpen && presentation === 'free') return;
    finishGesture(false);
  }, [finishGesture, isOpen, presentation]);

  // Unmount cleanup: listeners, pointer capture and the body gesture classes are released.
  useEffect(() => () => {
    gestureRef.current = null;
    gestureTeardownRef.current?.();
    gestureTeardownRef.current = null;
    document.body.classList.remove('dt-window-dragging', 'dt-window-resizing');
  }, []);

  const routeRef = useRef(location.pathname);
  useEffect(() => {
    if (routeRef.current !== location.pathname) onClose();
    routeRef.current = location.pathname;
  }, [location.pathname, onClose]);
  useLayoutEffect(() => {
    if (!isOpen) return;
    const update = () => {
      const nextViewport = { width: window.innerWidth, height: window.innerHeight };
      const mobile = nextViewport.width < MOBILE_BREAKPOINT;
      setIsMobile(mobile);
      setViewport((current) => current.width === nextViewport.width && current.height === nextViewport.height ? current : nextViewport);
      const frame = document.getElementById('app');
      const bounds = frame?.getBoundingClientRect();
      if (!bounds) return;
      const frameTop = Math.max(0, bounds.top);
      const frameBottom = Math.min(window.visualViewport?.height ?? window.innerHeight, bounds.bottom);
      if (presentation === 'free') {
        // Free positioning owns the window box; the anchor must not drive it.
        if (supportsFreeWindowViewport(nextViewport)) {
          setFreeGeometry((current) => {
            if (!current) return current;
            const next = clampGeometry(current, nextViewport);
            return next.x === current.x && next.y === current.y && next.width === current.width && next.maxHeight === current.maxHeight
              ? current
              : next;
          });
        }
        return;
      }
      const anchor = document.querySelector<HTMLElement>('[data-daily-status-anchor]');
      if (!anchor?.isConnected || !anchor.getClientRects().length) { onClose(); return; }
      openingTriggerRef.current = anchor;
      const rect = anchor.getBoundingClientRect();
      const header = anchor.closest('.system-top-bar')?.getBoundingClientRect();
      const dock = document.querySelector('.mobile-tab-bar, .mobile-dock-reveal')?.getBoundingClientRect();
      const nextBox = measureDailyStatusAnchor({
        viewport: nextViewport,
        frameTop,
        frameBottom,
        headerBottom: header?.bottom ?? rect.bottom,
        dockTop: dock?.top ?? null,
        anchorLeft: rect.left,
        anchorWidth: rect.width,
        mobile,
      });
      setAnchorBox(nextBox);
    };
    update();
    window.addEventListener('resize', update);
    window.visualViewport?.addEventListener('resize', update);
    window.addEventListener('scroll', update, true);
    const observer = new ResizeObserver(update);
    const anchor = document.querySelector('[data-daily-status-anchor]');
    if (anchor) observer.observe(anchor);
    const frame = document.getElementById('app');
    if (frame) observer.observe(frame);
    const dock = document.querySelector('.mobile-tab-bar, .mobile-dock-reveal');
    if (dock) observer.observe(dock);
    return () => { observer.disconnect(); window.visualViewport?.removeEventListener('resize', update); window.removeEventListener('resize', update); window.removeEventListener('scroll', update, true); };
  }, [isOpen, onClose, presentation]);
  useLayoutEffect(() => {
    if (!rendered || motionState === 'open') return;
    const surface = surfaceRef.current;
    const anchor = openingTriggerRef.current?.isConnected
      ? openingTriggerRef.current
      : document.querySelector<HTMLElement>('[data-daily-status-anchor]');
    if (!surface || !anchor) {
      if (motionState === 'closing') setRendered(false);
      else setMotionState('open');
      return;
    }

    const closing = motionState === 'closing';
    const scale = reducedMotion ? 1 : .92;
    if (!entranceInitialized.current) {
      entranceInitialized.current = true;
      surfaceScaleX.set(scale); surfaceScaleY.set(scale); surfaceOpacity.set(0);
    }
    const options = { duration: reducedMotion ? .15 : closing ? .16 : .26, ease: reducedMotion || closing ? 'easeOut' as const : [.34, 1.3, .64, 1] as const };
    const animations = [
      animate(surfaceScaleX, closing ? scale : 1, options),
      animate(surfaceScaleY, closing ? scale : 1, options),
      animate(surfaceOpacity, closing ? 0 : 1, options),
    ];
    let active = true;
    Promise.all(animations).then(() => {
      if (!active) return;
      if (closing) { entranceInitialized.current = false; setRendered(false); }
      else setMotionState('open');
    });
    return () => { active = false; animations.forEach(animation => animation.stop()); };
  }, [motionState, rendered, reducedMotion, surfaceScaleX, surfaceScaleY, surfaceOpacity]);
  if (!rendered) return null;

  const tabs: { key: TideRailTab | 'usage'; label: string; icon: React.ReactNode }[] = [
    { key: 'checkin', label: '報備', icon: <ClockIcon /> },
    { key: 'hydration', label: '喝水', icon: <WaterIcon /> },
    { key: 'usage', label: '使用', icon: <MoonClockIcon /> },
  ];
  const handleTabKeyDown = (event: React.KeyboardEvent<HTMLDivElement>) => {
    if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return;
    const buttons = Array.from(event.currentTarget.querySelectorAll<HTMLButtonElement>('[role="tab"]'));
    const current = buttons.indexOf(document.activeElement as HTMLButtonElement);
    const next = event.key === 'Home' ? 0
      : event.key === 'End' ? buttons.length - 1
      : (Math.max(0, current) + (event.key === 'ArrowRight' ? 1 : -1) + buttons.length) % buttons.length;
    event.preventDefault();
    buttons[next]?.click();
    buttons[next]?.focus();
  };

  const header = (
    <div
      className="dt-dock-header"
      onPointerDown={event => {
        if (!isMobile || event.pointerType === 'mouse') return;
        if (event.target instanceof Element && event.target.closest('button')) return;
        sheetDragStart.current = event.clientY;
        event.currentTarget.setPointerCapture(event.pointerId);
      }}
      onPointerUp={event => {
        const start = sheetDragStart.current;
        sheetDragStart.current = null;
        if (start !== null && event.clientY - start >= 60) onClose();
      }}
      onPointerCancel={() => { sheetDragStart.current = null; }}
    >
      {isMobile && <TerminalChrome />}
      <div className="dt-dock-header-row" data-hyd-header="tabs">
        <div className="dt-dock-tabs lg-seg" role="tablist" aria-label="今日狀態分頁" onKeyDown={handleTabKeyDown}>
          {tabs.map(item => (
            <button
              key={item.key}
              type="button"
              role="tab"
              className={`dt-dock-tab${tab === item.key ? ' is-active' : ''}`}
              data-testid={`daily-status-tab-${item.key}`}
              data-boundary-action={item.key === 'usage' ? 'inspect' : undefined}
              onClick={() => switchTab(item.key)}
              aria-label={item.label}
              title={item.label}
              aria-selected={tab === item.key}
              tabIndex={tab === item.key ? 0 : -1}
            >
              {tab === item.key && <motion.span className="rp-tab-indicator" layoutId="protocol-tab" transition={reducedMotion ? { duration: 0 } : PROTOCOL_SPRING} />}
              {item.icon}
              <span className="dt-dock-tab-label">{item.label}</span>
            </button>
          ))}
        </div>
        <button ref={closeButtonRef} className="dt-dock-close" type="button" onClick={onClose} aria-label="關閉" title="關閉">×</button>
      </div>
    </div>
  );

  const anchoredStyle = dailyStatusAnchoredStyle(anchorBox);

  /* ── Mobile: Anchored Sheet ── */
  if (isMobile) {
    return createPortal(
      <MotionRuneGlassSurface variant="moon" scrim="local" style={{ ...surfaceMotion, ...anchoredStyle, transformOrigin: `${anchorBox.origin}px top` }} ref={surfaceRef} id="daily-status-surface" data-hyd-shell="phase1" className={`dt-sheet rp-surface notranslate dt-crystal-checkin${tab === 'checkin' ? '' : ` dt-crystal-${tab}`}`} data-motion={motionState} translate="no" role="dialog" inert={motionState === 'closing'} aria-label={DAILY_STATUS_LABEL} tabIndex={-1}>
        {header}
        <motion.div layoutScroll className="dt-dock-body">
          {tabContent}
        </motion.div>
        <TerminalScanlines />
      </MotionRuneGlassSurface>,
      document.body,
    );
  }

  // One box, one source: anchored placement or the free-window geometry.
  const windowStyle = presentation === 'free' && freeGeometry
    ? {
        left: freeGeometry.x,
        top: freeGeometry.y,
        width: freeGeometry.width,
        maxHeight: freeGeometry.maxHeight ?? defaultMaxHeightFor(viewport.height),
      }
    : anchoredStyle;

  return createPortal(
    <MotionRuneGlassSurface variant="moon" scrim="local" id="daily-status-surface" data-hyd-shell="phase1" className={`dt-window rp-surface dt-status-popover notranslate dt-crystal-checkin${tab === 'checkin' ? '' : ` dt-crystal-${tab}`}${presentation === 'free' ? ' dt-window--free' : ''}`} data-motion={motionState} data-window-mode={presentation} translate="no" role="dialog" inert={motionState === 'closing'} aria-label={DAILY_STATUS_LABEL} tabIndex={-1} ref={surfaceRef}
      style={{ ...windowStyle, ...surfaceMotion, transformOrigin: presentation === 'anchored' ? `${anchorBox.origin}px top` : undefined }}>
      {presentation === 'free' && (
        /* The explicit drag handle: the only pointer entry for moving the window.
           Tabs, calendar cells, the mood editor, hydration and boundary controls
           and the scroll body are never drag targets. */
        <div
          key="dt-window-grip"
          className="dt-window-grip"
          data-testid="daily-status-drag-handle"
          data-dt-drag-handle
          aria-hidden="true"
          onPointerDown={beginDrag}
        />
      )}
      {presentation === 'free' && (
        /* Resizing stays available in the explicitly floated desktop window. */
        <button
          key="dt-window-resize"
          type="button"
          className="dt-window-resize"
          data-testid="daily-status-resize-handle"
          data-dt-resize
          aria-label="調整視窗大小"
          title="調整視窗大小"
          onPointerDown={beginResize}
          onKeyDown={resizeWithKeyboard}
        >
          <ResizeCornerIcon />
        </button>
      )}
      {header}
      <motion.div layoutScroll className="dt-dock-body">{tabContent}</motion.div>
    </MotionRuneGlassSurface>, document.body,
  );
}
