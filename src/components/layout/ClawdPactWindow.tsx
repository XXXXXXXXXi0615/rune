import { useRef, useState, useCallback, useEffect, useMemo } from 'react';
import { createPortal } from 'react-dom';
import { useNavigate } from 'react-router-dom';
import { useFocusWindowStore } from '@/store/useFocusWindowStore';
import { useFocusSessionStore } from '@/store/useFocusSessionStore';
import { useAppStore } from '@/store/useAppStore';
import { useTideboundDraftStore } from '@/store/useTideboundDraftStore';
import { useQuestStore } from '@/store/useQuestStore';
import { selectActiveMainline, useTideRailStore } from '@/store/useTideRailStore';
import { toLocalDateString } from '@/utils/date';
import { FocusSettlement } from '@/components/layout/FocusSettlement';
import { TERMINAL_FOCUS_HISTORY_ROUTE } from '@/features/focus/focusNavigation';
import { FocusRoomPanel } from '@/components/focus/FocusRoomPanel';
import { getFocusRoom } from '@/components/focus/FocusRoomScene';
import '@/styles/moon-focus.css';
import '@/components/focus/tidebound.css';

/* ── Tidebound unified view state ── */
export type TideboundView = 'setup' | 'active' | 'paused' | 'break' | 'settlement' | 'room';

type ResizeEdge = 'n' | 'e' | 's' | 'w' | 'nw' | 'ne' | 'sw' | 'se';
const RESIZE_EDGES: ResizeEdge[] = ['n', 'e', 's', 'w', 'nw', 'ne', 'sw', 'se'];
const MIN_W = 360;
const MIN_H = 440;
const MAX_W = 560;
const MAX_H = 720;

function clamp(value: number, min: number, max: number) {
  return Math.min(Math.max(min, value), max);
}

const VIEWPORT_MARGIN = 14;

function getResizeBounds() {
  const maxWidth = Math.min(MAX_W, Math.max(0, window.innerWidth - VIEWPORT_MARGIN * 2));
  const maxHeight = Math.min(MAX_H, Math.max(0, window.innerHeight - VIEWPORT_MARGIN * 2));
  return {
    minWidth: Math.min(MIN_W, maxWidth),
    minHeight: Math.min(MIN_H, maxHeight),
    maxWidth,
    maxHeight,
  };
}

/** Temporary viewport fit for display/drag. Does not rewrite stored preferences unless the user resizes. */
function fitWindowFrame(x: number, y: number, width: number, height: number) {
  const bounds = getResizeBounds();
  const nextWidth = clamp(width, bounds.minWidth, bounds.maxWidth);
  const nextHeight = clamp(height, bounds.minHeight, bounds.maxHeight);
  const maxX = Math.max(VIEWPORT_MARGIN, window.innerWidth - nextWidth - VIEWPORT_MARGIN);
  const maxY = Math.max(VIEWPORT_MARGIN, window.innerHeight - nextHeight - VIEWPORT_MARGIN);
  const safeTop = 64 + (Number.parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--sat') || '0') || 0);
  const minY = Math.min(safeTop, maxY);
  return {
    x: clamp(x, VIEWPORT_MARGIN, maxX),
    y: clamp(y, minY, maxY),
    width: nextWidth,
    height: nextHeight,
  };
}

function useViewportSize() {
  const [viewport, setViewport] = useState(() => ({ width: window.innerWidth, height: window.innerHeight }));
  useEffect(() => {
    const sync = () => setViewport({ width: window.innerWidth, height: window.innerHeight });
    window.addEventListener('resize', sync);
    window.visualViewport?.addEventListener('resize', sync);
    return () => {
      window.removeEventListener('resize', sync);
      window.visualViewport?.removeEventListener('resize', sync);
    };
  }, []);
  return viewport;
}

function clampRounds(n: number): number {
  return Math.max(1, Math.min(12, Number.isFinite(n) ? Math.round(n) : 1));
}

type ClawdPactWindowProps =
  | { presentation?: 'window' }
  | { presentation: 'embedded'; onClose: () => void };

export function ClawdPactWindow(props: ClawdPactWindowProps = {}) {
  const embedded = props.presentation === 'embedded';
  const win = useFocusWindowStore();
  const closeSurface = props.presentation === 'embedded' ? props.onClose : win.closeWindow;
  const viewport = useViewportSize();
  const frame = useMemo(
    () => fitWindowFrame(win.x, win.y, win.width, win.height),
    [viewport.height, viewport.width, win.height, win.width, win.x, win.y],
  );
  const session = useFocusSessionStore((s) => s);
  const startSession = useFocusSessionStore((s) => s.startSession);
  const pauseSession = useFocusSessionStore((s) => s.pauseSession);
  const resumeSession = useFocusSessionStore((s) => s.resumeSession);
  const endSession = useFocusSessionStore((s) => s.endSession);
  const dismissSettlement = useFocusSessionStore((s) => s.dismissSettlement);
  const recoverSettlement = useFocusSessionStore((s) => s.recoverSettlement);
  const updateFocusConfig = useAppStore((s) => s.updateFocusConfig);

  /* ── Shared draft store ── */
  const draft = useTideboundDraftStore((s) => s);
  const setDraft = useTideboundDraftStore((s) => s.setDraft);
  const quests = useQuestStore((s) => s.quests);
  const mainQuestId = useQuestStore((s) => s.mainQuestByDate[toLocalDateString()]);
  const mainQuest = quests.find((quest) => quest.id === mainQuestId);
  const activeMainline = useTideRailStore(selectActiveMainline);
  const navigate = useNavigate();

  useEffect(() => {
    if (!draft.task.trim() && mainQuest?.title) setDraft({ task: mainQuest.title });
  }, [draft.task, mainQuest?.title, setDraft]);

  /* ── TideboundView — sole owner in ClawdPactWindow ── */
  const [tideboundView, setTideboundView] = useState<TideboundView | null>(null);
  const handleViewHistory = useCallback(() => {
    if (!embedded) useFocusWindowStore.getState().closeWindow();
    navigate(TERMINAL_FOCUS_HISTORY_ROUTE);
  }, [embedded, navigate]);

  useEffect(() => {
    const openRoom = () => setTideboundView('room');
    window.addEventListener('tidebound:open-statistics', handleViewHistory);
    window.addEventListener('tidebound:open-room', openRoom);
    return () => {
      window.removeEventListener('tidebound:open-statistics', handleViewHistory);
      window.removeEventListener('tidebound:open-room', openRoom);
    };
  }, [handleViewHistory]);

  const [showSelfReport, setShowSelfReport] = useState(false);
  const [pendingReport, setPendingReport] = useState<string | null>(null);
  const windowRef = useRef<HTMLDivElement>(null);

  const isRunning = session.status === 'running';
  const isPaused = session.status === 'paused';
  const isActive = isRunning || isPaused;
  const isBreak = session.phase === 'break';

  /* ── Effective TideboundView ── */
  /*
   * Priority:
   * 1. Active session (running/paused) — dictated by session state
   * 2. User-navigated view (settlement/setup) — stored in tideboundView
   * 3. Default — lastSettlement exists ? 'settlement' : 'room'
   *
   * marker  = persisted flag: session was settled (idempotent, survives refresh)
   * lastSettlement = in-memory settlement data for display
   * tideboundView  = what page the user is looking at right now
   */
  const effectiveView: TideboundView = (() => {
    if (isRunning) return session.phase === 'break' ? 'break' : 'active';
    if (isPaused) return 'paused';
    if (tideboundView !== null) return tideboundView;
    if (session.lastSettlement) return 'settlement';
    return 'room';
  })();

  /* ── Detect session finalization → auto-show settlement ── */
  const prevSettlementId = useRef<string | null>(session.lastSettlement?.sessionId ?? null);
  useEffect(() => {
    const nextSettlementId = session.lastSettlement?.sessionId ?? null;
    if (nextSettlementId && nextSettlementId !== prevSettlementId.current && session.status === 'idle') {
      setTideboundView('settlement');
    }
    prevSettlementId.current = nextSettlementId;
  }, [session.lastSettlement, session.status]);

  /* ── Detect new session start → reset user view ── */
  const prevSessionRef = useRef<{ status: string; sessionId: string | null }>({
    status: session.status,
    sessionId: session.sessionId,
  });
  useEffect(() => {
    const prev = prevSessionRef.current;
    prevSessionRef.current = { status: session.status, sessionId: session.sessionId };
    const isNowActive = session.status === 'running' || session.status === 'paused';
    const startedFromIdle = prev.status === 'idle' && isNowActive;
    const switchedSession = isNowActive && prev.sessionId !== session.sessionId;
    if (startedFromIdle || switchedSession) {
      setTideboundView(null);
    }
  }, [session.status, session.sessionId]);

  /* ── Settlement recovery ── */
  useEffect(() => {
    if ((embedded || win.isOpen) && session.status === 'idle' && !session.lastSettlement) {
      recoverSettlement();
    }
  }, [embedded, win.isOpen, session.status, session.lastSettlement, recoverSettlement]);

  /* ── Settlement handlers ── */
  const handleSettlementClose = () => {
    /* Only leave this surface — keep settlement data for next open. */
    closeSurface();
  };

  const handleSettlementAgain = () => {
    dismissSettlement();
    setTideboundView('room');
  };

  const handleBackToSetup = () => {
    /* Navigate to setup — keep lastSettlement data, no re-finalize */
    setTideboundView('room');
  };

  /* ── Self-report flow ── */
  const handleEnd = () => {
    setShowSelfReport(true);
    setPendingReport(null);
  };

  const handlePickReport = (report: string) => {
    setPendingReport(report);
  };

  const handleCancelReport = () => {
    setPendingReport(null);
  };

  const handleSubmitReport = () => {
    if (!pendingReport) return;
    useFocusSessionStore.setState({ selfReport: pendingReport });
    setShowSelfReport(false);
    setPendingReport(null);
    endSession();
  };

  const handleSkipReport = () => {
    setShowSelfReport(false);
    setPendingReport(null);
    endSession();
  };

  /* ── Drag ── */
  const dragRef = useRef<{ sx: number; sy: number; wx: number; wy: number } | null>(null);

  const onTitlePointerDown = useCallback((e: React.PointerEvent) => {
    if (win.isMaximized) return;
    dragRef.current = { sx: e.clientX, sy: e.clientY, wx: frame.x, wy: frame.y };
    const el = windowRef.current;
    if (el) el.setPointerCapture(e.pointerId);
  }, [frame.x, frame.y, win.isMaximized]);

  const onDragPointerMove = useCallback((e: React.PointerEvent) => {
    if (!dragRef.current) return;
    const dx = e.clientX - dragRef.current.sx;
    const dy = e.clientY - dragRef.current.sy;
    win.setPosition(dragRef.current.wx + dx, dragRef.current.wy + dy);
  }, [win]);

  const onDragPointerUp = useCallback((e: React.PointerEvent) => {
    dragRef.current = null;
    const el = windowRef.current;
    if (el?.hasPointerCapture(e.pointerId)) el.releasePointerCapture(e.pointerId);
  }, []);

  /* ── Resize ── */
  const resizeRef = useRef<{ edge: ResizeEdge; sx: number; sy: number; x: number; y: number; w: number; h: number } | null>(null);

  const onResizePointerDown = useCallback((edge: ResizeEdge) => (e: React.PointerEvent) => {
    e.stopPropagation();
    if (win.isMaximized) return;
    resizeRef.current = { edge, sx: e.clientX, sy: e.clientY, x: frame.x, y: frame.y, w: frame.width, h: frame.height };
    const el = windowRef.current;
    if (el) el.setPointerCapture(e.pointerId);
  }, [frame.height, frame.width, frame.x, frame.y, win.isMaximized]);

  const onResizeMove = useCallback((e: React.PointerEvent) => {
    const state = resizeRef.current;
    if (!state) return;
    const dx = e.clientX - state.sx;
    const dy = e.clientY - state.sy;
    const bounds = getResizeBounds();

    let nextX = state.x;
    let nextY = state.y;
    let nextW = state.w;
    let nextH = state.h;

    if (state.edge.includes('e')) nextW = clamp(state.w + dx, bounds.minWidth, bounds.maxWidth);
    if (state.edge.includes('s')) nextH = clamp(state.h + dy, bounds.minHeight, bounds.maxHeight);
    if (state.edge.includes('w')) {
      const right = state.x + state.w;
      nextW = clamp(state.w - dx, bounds.minWidth, bounds.maxWidth);
      nextX = right - nextW;
    }
    if (state.edge.includes('n')) {
      const bottom = state.y + state.h;
      nextH = clamp(state.h - dy, bounds.minHeight, bounds.maxHeight);
      nextY = bottom - nextH;
    }

    win.setFrame(nextX, nextY, nextW, nextH);
  }, [win]);

  const onResizeUp = useCallback((e: React.PointerEvent) => {
    resizeRef.current = null;
    const el = windowRef.current;
    if (el?.hasPointerCapture(e.pointerId)) el.releasePointerCapture(e.pointerId);
  }, []);

  const onWindowPointerMove = useCallback((e: React.PointerEvent) => {
    if (resizeRef.current) { onResizeMove(e); return; }
    if (dragRef.current) onDragPointerMove(e);
  }, [onDragPointerMove, onResizeMove]);

  const onWindowPointerUp = useCallback((e: React.PointerEvent) => {
    if (resizeRef.current) { onResizeUp(e); return; }
    if (dragRef.current) onDragPointerUp(e);
  }, [onDragPointerUp, onResizeUp]);

  /* ── Session actions ── */
  const handleStart = () => {
    const room = getFocusRoom(draft.selectedRoom);
    if (draft.timerMode === 'countup') {
      /* 正計時 is always a focus record; room only picks the scene. */
      startSession({
        durationMinutes: 0,
        restMinutes: 0,
        rounds: 1,
        task: draft.task.trim() || undefined,
        category: 'focus',
        roomType: room.id,
        timerMode: 'countup',
      });
      return;
    }
    updateFocusConfig({
      focusMinutes: draft.durationMinutes,
      breakMinutes: draft.breakMinutes,
      targetRounds: draft.rounds,
    });
    startSession({
      durationMinutes: draft.durationMinutes,
      restMinutes: draft.breakMinutes,
      rounds: draft.rounds,
      task: draft.task.trim() || undefined,
      loopMode: draft.loopMode,
      category: room.category,
      roomType: room.id,
    });
  };

  const handleRoomSelect = (roomType: typeof draft.selectedRoom) => {
    setDraft({ selectedRoom: roomType });
  };

  /* ── Window title ── */
  const windowTitle = (() => {
    switch (effectiveView) {
      case 'active': return session.sessionCategory === 'rest' ? 'TIDEBOUND · 恢復中' : session.timerMode === 'countup' ? 'TIDEBOUND · 正計時中' : 'TIDEBOUND · 專注中';
      case 'paused': return 'TIDEBOUND · 休息';
      case 'break': return 'TIDEBOUND · 休息';
      case 'settlement': return 'TIDEBOUND · 本次結算';
      case 'room': return 'TIDEBOUND · 月潮小屋';
      default: return 'TIDEBOUND · 開始這一輪';
    }
  })();

  if (!embedded && !win.isOpen) return null;

  const style: React.CSSProperties = win.isMaximized
    ? { top: 0, left: 0, width: '100vw', height: '100dvh', borderRadius: 0 }
    : { top: frame.y, left: frame.x, width: frame.width, height: frame.height };

  const settlementOutcome = session.lastSettlement?.outcome;

  const content = (
    <div
      ref={windowRef}
      data-focus-view={effectiveView}
      data-testid={embedded ? 'terminal-focus-workspace' : 'focus-floating-window'}
      className={embedded ? 'tidebound-window tidebound-window--embedded' : `tidebound-window ${win.isMaximized ? 'maximized' : ''} ${win.isMinimized ? 'minimized' : ''}`}
      style={embedded ? undefined : style}
      onPointerMove={onWindowPointerMove}
      onPointerUp={onWindowPointerUp}
      onPointerCancel={onWindowPointerUp}
    >
      {/* ── Unified header ── */}
      <div className="tidebound-header" onPointerDown={embedded ? undefined : onTitlePointerDown}>
        {!embedded && <div className="tb-traffic" aria-label="視窗控制">
          <button type="button" className="tb-traffic-btn tb-traffic-btn--close" onPointerDown={(e) => e.stopPropagation()} onClick={win.closeWindow} aria-label="關閉" title="關閉" />
          <button type="button" className="tb-traffic-btn tb-traffic-btn--minimize" onPointerDown={(e) => e.stopPropagation()} onClick={win.minimizeWindow} aria-label="最小化" title="最小化" />
          <button type="button" className="tb-traffic-btn tb-traffic-btn--maximize" onPointerDown={(e) => e.stopPropagation()} onClick={win.toggleMaximized} aria-label={win.isMaximized ? '還原' : '最大化'} title={win.isMaximized ? '還原' : '最大化'} />
        </div>}

        {/* Back button for settlement */}
        {effectiveView === 'settlement' ? (
          <button type="button" className="tidebound-header-btn"
            onClick={handleBackToSetup}
            aria-label="返回設定"
            title="返回設定"
          >
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <polyline points="15 18 9 12 15 6" />
            </svg>
          </button>
        ) : (
          <span className="tidebound-header-side-spacer" aria-hidden="true" />
        )}

        <span className="tidebound-header-title">{windowTitle}</span>

        {embedded && <button type="button" className="tb-btn" onClick={handleViewHistory}>時間線</button>}
        {!embedded && <button type="button" className="tidebound-header-btn tidebound-header-btn--close"
          data-testid="focus-window-close" onPointerDown={(event) => event.stopPropagation()}
          onClick={win.closeWindow} aria-label="關閉專注視窗" title="收起視窗，不結束專注">
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <line x1="18" y1="6" x2="6" y2="18" /><line x1="6" y1="6" x2="18" y2="18" />
          </svg>
        </button>}
      </div>

      {/* ── Single scroll body ── */}
      <div className="tidebound-scroll-body">
        {/* Self-report overlay */}
        {showSelfReport && isActive && (
          <div className="tb-report-overlay">
            {pendingReport ? (
              <div className="tb-report">
                <div className="tb-report-title">
                  {pendingReport === 'completed' ? '確認完成？' :
                   pendingReport === 'partial' ? '只完成了一部分？' :
                   pendingReport === 'none' ? '確認沒做？' : '確認'}
                </div>
                <p className="tb-report-confirm-text">
                  {pendingReport === 'completed' ? '月潮會把這輪記為守約完成。' :
                   pendingReport === 'partial' ? '這不是失敗，但月潮會記下實際進度。' :
                   pendingReport === 'none' ? '至少誠實。這輪會被記為未完成。' : ''}
                </p>
                <div className="tb-report-confirm-btns">
                  <button type="button" className="tb-btn" onClick={handleCancelReport}>返回</button>
                  <button type="button" className="tb-btn" style={{ background: 'var(--tb-accent)', borderColor: 'transparent', color: '#fff', fontWeight: 600 }} onClick={handleSubmitReport}>
                    {pendingReport === 'completed' ? '確認完成' :
                     pendingReport === 'partial' ? '記錄部分完成' :
                     '照實記錄'}
                  </button>
                </div>
              </div>
            ) : (
              <div className="tb-report">
                <div className="tb-report-title">這一輪的結果？</div>
                <div className="tb-report-options">
                  <button className="tb-report-btn" onClick={() => handlePickReport('completed')}>有完成</button>
                  <button className="tb-report-btn" onClick={() => handlePickReport('partial')}>只完成一部分</button>
                  <button className="tb-report-btn" onClick={() => handlePickReport('none')}>沒有</button>
                </div>
                <button className="tb-report-link" onClick={handleSkipReport}>跳過</button>
              </div>
            )}
          </div>
        )}

        {(effectiveView === 'active' || effectiveView === 'paused' || effectiveView === 'break') && !showSelfReport ? (
          <FocusRoomPanel
            selectedRoom={session.roomType}
            onPause={pauseSession}
            onResume={resumeSession}
            onEnd={session.sessionCategory === 'focus' && session.timerMode !== 'countup' ? handleEnd : endSession}
          />
        ) : effectiveView === 'room' || effectiveView === 'setup' ? (
          <FocusRoomPanel
            selectedRoom={draft.selectedRoom}
            timerMode={draft.timerMode}
            onTimerModeChange={(mode) => setDraft({ timerMode: mode })}
            task={draft.task}
            onTaskChange={(t) => setDraft({ task: t })}
            onRoomSelect={handleRoomSelect}
            durationMinutes={draft.durationMinutes}
            onDurationChange={(m) => setDraft({ durationMinutes: m })}
            breakMinutes={draft.breakMinutes}
            onBreakChange={(b) => setDraft({ breakMinutes: b })}
            rounds={draft.rounds}
            onRoundsChange={(r) => setDraft({ rounds: r })}
            loopMode={draft.loopMode}
            onLoopModeChange={(l) => setDraft({ loopMode: l })}
            witnessEnabled={draft.witnessEnabled}
            allowRecall={draft.allowAiReference}
            autoMemory={draft.autoSaveMemory}
            reminderEnabled={draft.completionReminder}
            soundEnabled={draft.focusSoundEnabled}
            onWitnessChange={(v) => setDraft({ witnessEnabled: v })}
            onRecallChange={(v) => setDraft({ allowAiReference: v })}
            onAutoMemoryChange={(v) => setDraft({ autoSaveMemory: v })}
            onReminderChange={(v) => setDraft({ completionReminder: v })}
            onSoundChange={(v) => setDraft({ focusSoundEnabled: v })}
          />
        ) : effectiveView === 'settlement' && settlementOutcome ? (
          <FocusSettlement
            outcome={settlementOutcome}
            onViewStatistics={handleViewHistory}
          />
        ) : null}
      </div>

      {(effectiveView === 'room' || effectiveView === 'setup') && (() => {
        const room = getFocusRoom(draft.selectedRoom);
        return (
          <div className="focus-room-start-footer tidebound-setup-footer">
            <div><span>{room.label} · {room.subtitle}</span><small>{draft.timerMode === 'countup' ? '正計時 · 從 00:00 開始，最長 4 小時' : `專注 ${draft.durationMinutes} 分鐘 · 完成後休息 ${draft.breakMinutes} 分鐘`}</small></div>
            {activeMainline && <button type="button" className="tb-tiderail-entry" onClick={() => { win.closeWindow(); navigate('/quests/tiderail'); }}><small>ACTIVE MAINLINE</small><strong>{activeMainline.title}</strong></button>}
            <button type="button" className="tb-cta" onClick={handleStart}>{draft.timerMode === 'countup' ? '開始正計時' : '開始這一輪'}</button>
          </div>
        );
      })()}

      {/* ── Unified footer — settlement only ── */}
      {effectiveView === 'settlement' && settlementOutcome ? (
        <div className="tidebound-footer">
          <button type="button" className="tb-footer-btn tb-footer-btn--primary" onClick={handleSettlementAgain}>再來一輪</button>
          <button type="button" className="tb-footer-btn" onClick={handleViewHistory}>查看紀錄</button>
          <button type="button" className="tb-footer-btn tb-footer-btn--ghost" onClick={handleSettlementClose}>關閉</button>
        </div>
      ) : null}

      {!embedded && !win.isMaximized && RESIZE_EDGES.map((edge) => (
        <div
          key={edge}
          className={`tb-resize-zone tb-resize-zone--${edge}`}
          onPointerDown={onResizePointerDown(edge)}
          aria-hidden="true"
        />
      ))}
    </div>
  );
  return embedded ? content : createPortal(content, document.body);
}
