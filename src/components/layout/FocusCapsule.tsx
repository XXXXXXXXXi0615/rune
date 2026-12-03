import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { motion, useReducedMotion } from 'framer-motion';
import { useLocation, useNavigate } from 'react-router-dom';
import { terminalFocusRoute } from '@/features/focus/focusNavigation';
import { useFocusSessionStore } from '@/store/useFocusSessionStore';
import { COUNTUP_MAX_SECONDS } from '@/features/focus/focusRuntimeConstants';
import { COUNTUP_RECORD_ONLY_NOTE, focusDisplaySeconds, formatFocusClock, isCountupCapped } from '@/features/focus/focusTimerDisplay';
import './FocusIslandCapsule.css';

const COMPACT_HEIGHT = 44;
const PANEL_MAX_WIDTH = 340;

type Geometry = {
  compactLeft: number;
  compactTop: number;
  compactWidth: number;
  panelLeft: number;
  panelTop: number;
  panelWidth: number;
};

/**
 * Global focus capsule.
 *
 * Mounted once in SystemTopBar (outside the Home / non-Home launcher switch), so
 * one surface persists across every AppShell route while a focus session exists.
 * Clicking morphs the same surface into an inline, non-modal panel below the top
 * bar. Timer data comes only from useFocusSessionStore — TopIslandHost keeps the
 * only 1 s tick and no second store/session is created here.
 */
export function FocusCapsule() {
  const navigate = useNavigate();
  const location = useLocation();
  const status = useFocusSessionStore((state) => state.status);
  const phase = useFocusSessionStore((state) => state.phase);
  const remainingSeconds = useFocusSessionStore((state) => state.remainingSeconds);
  const elapsedFocusSeconds = useFocusSessionStore((state) => state.elapsedFocusSeconds);
  const timerMode = useFocusSessionStore((state) => state.timerMode);
  const durationMinutes = useFocusSessionStore((state) => state.durationMinutes);
  const restMinutes = useFocusSessionStore((state) => state.restMinutes);
  const task = useFocusSessionStore((state) => state.task);
  const currentRound = useFocusSessionStore((state) => state.currentRound);
  const rounds = useFocusSessionStore((state) => state.rounds);
  const sessionId = useFocusSessionStore((state) => state.sessionId);
  const pauseSession = useFocusSessionStore((state) => state.pauseSession);
  const resumeSession = useFocusSessionStore((state) => state.resumeSession);
  const endSession = useFocusSessionStore((state) => state.endSession);
  const transitionPhase = useFocusSessionStore((state) => state.transitionPhase);
  const resetSession = useFocusSessionStore((state) => state.resetSession);
  const wasActive = useRef(status === 'running' || status === 'paused');
  const [showCompleted, setShowCompleted] = useState(false);
  const [openFor, setOpenFor] = useState<{ sessionId: string; pathname: string } | null>(null);
  const [geometry, setGeometry] = useState<Geometry>({
    compactLeft: 0, compactTop: 0, compactWidth: 88,
    panelLeft: 8, panelTop: 64, panelWidth: PANEL_MAX_WIDTH,
  });
  const [panelHeight, setPanelHeight] = useState(0);
  const spacerRef = useRef<HTMLButtonElement>(null);
  const islandRef = useRef<HTMLDivElement>(null);
  const compactRef = useRef<HTMLButtonElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);
  const panelRef = useRef<HTMLElement>(null);
  const prefersReduced = useReducedMotion();

  const active = status === 'running' || status === 'paused';
  const visible = active || showCompleted;
  const open = active && openFor !== null && openFor.sessionId === sessionId && openFor.pathname === location.pathname;
  const paused = status === 'paused';
  const isBreak = active && phase === 'break';
  const completed = showCompleted && !active;
  const countup = timerMode === 'countup';
  const capped = active && isCountupCapped({ timerMode, elapsedFocusSeconds });
  const corrupt = active && (!sessionId || (countup
    ? !Number.isFinite(elapsedFocusSeconds) || elapsedFocusSeconds < 0
    : !Number.isFinite(remainingSeconds) || remainingSeconds < 0));
  /** 正計時 shows elapsed (MM:SS / HH:MM:SS); countdown shows remaining. */
  const clock = formatFocusClock(focusDisplaySeconds({ timerMode, remainingSeconds, elapsedFocusSeconds }));
  const mode = completed ? 'focus-completed'
    : !active ? 'idle'
      : isBreak ? 'focus-break'
        : paused ? 'focus-paused'
          : 'focus-active';
  const label = completed ? '完成'
    : active ? `${isBreak ? '休息' : paused ? 'Ⅱ' : '◷'} ${clock}`
      : 'Rune';


  useEffect(() => {
    if (wasActive.current && status === 'idle') {
      setShowCompleted(true);
      const timeout = window.setTimeout(() => setShowCompleted(false), 1800);
      wasActive.current = false;
      return () => window.clearTimeout(timeout);
    }
    wasActive.current = active;
  }, [active, status]);

  useLayoutEffect(() => {
    const measure = () => {
      // While expanded the spacer yields its width; keep the last compact
      // geometry so the collapse animation still returns to the right pill.
      if (open) return;
      const spacer = spacerRef.current;
      const header = spacer?.closest('.system-top-bar') as HTMLElement | null;
      // The capsule lives inside the daily-status capsule family (position:
      // relative), so absolute coordinates resolve against that ancestor.
      const parent = (islandRef.current?.offsetParent as HTMLElement | null) ?? header;
      if (!spacer || !header || !parent) return;
      const spacerRect = spacer.getBoundingClientRect();
      const headerRect = header.getBoundingClientRect();
      const parentRect = parent.getBoundingClientRect();
      const originX = parentRect.left + parent.clientLeft;
      const originY = parentRect.top + parent.clientTop;
      const panelWidth = Math.min(PANEL_MAX_WIDTH, Math.round(headerRect.width) - 16);
      setGeometry({
        compactLeft: Math.round(spacerRect.left - originX),
        compactTop: Math.round(spacerRect.top - originY),
        compactWidth: Math.max(44, Math.round(spacerRect.width)),
        panelLeft: Math.round(headerRect.left + (headerRect.width - panelWidth) / 2 - originX),
        panelTop: Math.round(headerRect.bottom + 8 - originY),
        panelWidth,
      });
    };
    measure();
    const observer = new ResizeObserver(measure);
    if (spacerRef.current) observer.observe(spacerRef.current);
    const header = spacerRef.current?.closest('.system-top-bar');
    if (header) observer.observe(header);
    window.addEventListener('resize', measure);
    return () => { observer.disconnect(); window.removeEventListener('resize', measure); };
  }, [visible, status, phase, label, open]);

  useLayoutEffect(() => {
    const panel = panelRef.current;
    if (!panel) return;
    const measure = () => setPanelHeight(panel.offsetHeight);
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(panel);
    return () => observer.disconnect();
  }, [active, sessionId]);

  const collapse = useCallback((restoreFocus = true) => {
    setOpenFor(null);
    if (restoreFocus) requestAnimationFrame(() => compactRef.current?.focus({ preventScroll: true }));
  }, []);

  // A collapsing panel must never keep keyboard focus: hand it back to the pill in the same
  // commit (before the browser blurs the now-inert panel) so no focused element is ever hidden.
  const wasOpen = useRef(false);
  useLayoutEffect(() => {
    if (wasOpen.current && !open && active) {
      const panel = panelRef.current;
      if (panel && document.activeElement instanceof Node && panel.contains(document.activeElement)) {
        compactRef.current?.focus({ preventScroll: true });
      }
    }
    wasOpen.current = open;
  }, [open, active]);

  const handleCompact = useCallback(() => {
    // The completed flash is not expandable and must never open the legacy modal.
    if (!active || !sessionId) return;
    setOpenFor({ sessionId, pathname: location.pathname });
  }, [active, sessionId, location.pathname]);

  useEffect(() => {
    if (!open) return;
    const focusTimer = requestAnimationFrame(() => closeRef.current?.focus({ preventScroll: true }));
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      if (event.defaultPrevented) return;
      event.stopPropagation();
      collapse();
    };
    const onPointer = (event: PointerEvent) => {
      const island = islandRef.current;
      if (island && event.target instanceof Node && island.contains(event.target)) return;
      collapse(false);
    };
    document.addEventListener('keydown', onKey, true);
    document.addEventListener('pointerdown', onPointer, true);
    return () => {
      cancelAnimationFrame(focusTimer);
      document.removeEventListener('keydown', onKey, true);
      document.removeEventListener('pointerdown', onPointer, true);
    };
  }, [open, collapse]);

  const goToTerminal = useCallback((history = false) => {
    setOpenFor(null);
    // history → /tidewatch?shelf=timeline&filter=focus (專注 records live in the timeline).
    navigate(terminalFocusRoute(history));
  }, [navigate]);

  const handleEnd = useCallback(() => {
    setOpenFor(null);
    endSession();
  }, [endSession]);

  const totalSeconds = Math.max(1, (isBreak ? restMinutes : durationMinutes) * 60);
  const progress = !active ? 0
    : countup ? Math.min(100, Math.max(0, (elapsedFocusSeconds / COUNTUP_MAX_SECONDS) * 100))
      : Math.min(100, Math.max(0, ((totalSeconds - remainingSeconds) / totalSeconds) * 100));
  const headline = isBreak ? '休息中' : capped ? '已達 4 小時' : paused ? '已暫停' : countup ? '正計時中' : '專注中';

  const islandGeometry = open
    ? {
      left: geometry.panelLeft,
      top: geometry.panelTop,
      width: geometry.panelWidth,
      height: panelHeight || COMPACT_HEIGHT + 160,
      borderRadius: 26,
    }
    : {
      left: geometry.compactLeft,
      top: geometry.compactTop,
      width: geometry.compactWidth,
      height: COMPACT_HEIGHT,
      borderRadius: COMPACT_HEIGHT / 2,
    };
  const spring = prefersReduced
    ? { duration: 0 }
    : { type: 'spring' as const, stiffness: 380, damping: 32, mass: 0.9 };

  if (!visible) return null;

  return <>
    <span className="focus-capsule-anchor" aria-hidden="true" data-open={open ? 'true' : 'false'}>
      <button ref={spacerRef} type="button" className="route-focus-status focus-capsule-spacer" tabIndex={-1}>{label}</button>
    </span>
    <motion.div
      ref={islandRef}
      className="focus-capsule"
      data-testid="focus-capsule"
      data-expanded={open ? 'true' : 'false'}
      data-state={isBreak ? 'break' : paused ? 'paused' : completed ? 'completed' : 'active'}
      data-mode={mode}
      data-timer-mode={countup ? 'countup' : 'countdown'}
      initial={false}
      animate={islandGeometry}
      transition={spring}
      style={{ borderRadius: islandGeometry.borderRadius }}
    >
      <motion.div
        className="focus-capsule-compact-layer"
        aria-hidden={open ? true : undefined}
        style={{ pointerEvents: open ? 'none' : 'auto' }}
        initial={false}
        animate={{ opacity: open ? 0 : 1 }}
        transition={{ duration: prefersReduced ? 0 : 0.12 }}
      >
        <button
          ref={compactRef}
          type="button"
          className="route-focus-status focus-capsule-compact-button"
          data-testid="route-focus-status"
          data-pet-safe-region="interactive"
          onClick={handleCompact}
          aria-expanded={open}
          aria-controls="focus-capsule-panel"
          aria-label={active ? `展開專注鐘，${isBreak ? '休息' : capped ? '已達 4 小時' : paused ? '已暫停' : countup ? '正計時' : '專注'} ${clock}` : label}
          tabIndex={open ? -1 : 0}
        >
          <span className="route-status-timer">{label}</span>
        </button>
      </motion.div>

      {active && <section
        ref={panelRef}
        id="focus-capsule-panel"
        className="focus-capsule-panel"
        role="region"
        aria-label="專注鐘控制"
        inert={!open}
        data-testid="focus-capsule-panel"
        style={{ width: geometry.panelWidth, visibility: open ? 'visible' : 'hidden', pointerEvents: open ? 'auto' : 'none' }}
      >
        <div className="focus-capsule-head">
          <span className="focus-capsule-kicker">TIDEBOUND</span>
          <strong>{headline}</strong>
          <button ref={closeRef} type="button" className="focus-capsule-close" onClick={() => collapse()} aria-label="收合專注鐘" data-testid="focus-capsule-close">×</button>
        </div>

        <p className="focus-capsule-task">{task || '未命名任務'}</p>

        <div className="focus-capsule-time-row">
          <span className="focus-capsule-time" data-testid="focus-capsule-time">{clock}</span>
          {!countup && <span className="focus-capsule-round">第 {Math.min(currentRound, Math.max(1, rounds))}/{Math.max(1, rounds)} 輪</span>}
        </div>
        {countup && <p className="focus-capsule-policy" data-testid="focus-capsule-policy">{capped ? '已達 4 小時上限，已自動暫停' : COUNTUP_RECORD_ONLY_NOTE}</p>}

        <div className="focus-capsule-progress" aria-hidden="true"><span style={{ width: `${progress}%` }} /></div>

        {corrupt ? <div className="focus-capsule-alert" role="alert" data-testid="focus-capsule-error">
          <strong>專注狀態異常</strong>
          <p>計時資料不完整。你可以結束這段狀態並重新開始；已完成的紀錄不受影響。</p>
          <div>
            <button type="button" onClick={() => { setOpenFor(null); resetSession(); }}>重新開始</button>
            <button type="button" onClick={() => { setOpenFor(null); endSession(); }}>結束</button>
          </div>
        </div> : <div className="focus-capsule-actions">
          {/* A capped 正計時 cannot resume: only 結束並記錄 remains. */}
          {!capped && <button
            type="button"
            className="focus-capsule-btn focus-capsule-btn--primary"
            data-testid="focus-capsule-toggle"
            onClick={isBreak ? transitionPhase : paused ? resumeSession : pauseSession}
          >{isBreak ? '跳過休息' : paused ? '繼續' : '暫停'}</button>}
          {!isBreak && <button type="button" className="focus-capsule-btn focus-capsule-btn--danger" data-testid="focus-capsule-end" onClick={handleEnd}>{countup ? '結束並記錄' : '結束這一輪'}</button>}
        </div>}

        <div className="focus-capsule-links">
          <button type="button" data-testid="focus-capsule-settings" onClick={() => goToTerminal(false)}>完整設定</button>
          <button type="button" data-testid="focus-capsule-history" onClick={() => goToTerminal(true)}>時間線紀錄</button>
        </div>
      </section>}
    </motion.div>
  </>;
}
