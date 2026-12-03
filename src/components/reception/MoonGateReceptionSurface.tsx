import { useCallback, useEffect, useRef, useState, type FormEvent, type KeyboardEvent } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import {
  RECEPTION_LOCAL_STATUS,
  appendReceptionMessage,
  clearReceptionSession,
  endReceptionSession,
  ensureReceptionSession,
  initializeReceptionPasscode,
  isReceptionPasscodeInitialized,
  verifyReceptionPasscode,
} from '@/features/reception/receptionOfflineRepository';
import type { ReceptionLocalSession } from '@/features/reception/receptionTypes';
import './MoonGateReceptionSurface.css';

type ReceptionPhase = 'owner-setup-required' | 'owner-setup' | 'locked' | 'open';
type LeaveRequest = (continueAction?: () => void) => void;

interface MoonGateReceptionSurfaceProps {
  ownerAuthorized: boolean;
  presentation: 'page' | 'panel';
  onRequestClose?: () => void;
  onCancelClearConfirmationReady?: (cancel: () => void) => void;
  onLeaveRequestReady?: (request: LeaveRequest) => void;
}

const timeFormatter = new Intl.DateTimeFormat('zh-TW', { hour: '2-digit', minute: '2-digit' });

export function MoonGateReceptionSurface({
  ownerAuthorized,
  presentation,
  onRequestClose,
  onCancelClearConfirmationReady,
  onLeaveRequestReady,
}: MoonGateReceptionSurfaceProps) {
  const location = useLocation();
  const navigate = useNavigate();
  const [phase, setPhase] = useState<ReceptionPhase>(() => (
    isReceptionPasscodeInitialized() ? 'locked' : ownerAuthorized ? 'owner-setup' : 'owner-setup-required'
  ));
  const [passcode, setPasscode] = useState('');
  const [confirmPasscode, setConfirmPasscode] = useState('');
  const [passcodeError, setPasscodeError] = useState('');
  const [draft, setDraft] = useState('');
  const [session, setSession] = useState<ReceptionLocalSession | null>(null);
  const [confirmClear, setConfirmClear] = useState(false);
  const [confirmLeave, setConfirmLeave] = useState(false);
  const [saving, setSaving] = useState(false);
  const [saveFeedback, setSaveFeedback] = useState<'saved' | 'error' | null>(null);
  const [composing, setComposing] = useState(false);
  const [draftError, setDraftError] = useState('');
  const [characterUnavailable, setCharacterUnavailable] = useState(false);
  const draftRef = useRef(draft);
  const composingRef = useRef(false);
  const savingRef = useRef(false);
  const leaveDialogRef = useRef<HTMLDialogElement>(null);
  const leaveFocusRef = useRef<HTMLElement | null>(null);
  const pendingLeaveRef = useRef<(() => void) | null>(null);
  const currentHrefRef = useRef(`${location.pathname}${location.search}${location.hash}`);
  const bypassPopGuardRef = useRef(false);
  const pageBackSentinelRef = useRef(false);
  const restoreBackSentinelRef = useRef(false);
  const restoreBackEntryRef = useRef<() => void>(() => {});

  useEffect(() => { draftRef.current = draft; }, [draft]);

  const cancelClearConfirmation = useCallback(() => setConfirmClear(false), []);
  useEffect(() => {
    onCancelClearConfirmationReady?.(cancelClearConfirmation);
  }, [cancelClearConfirmation, onCancelClearConfirmationReady]);

  const finishLeaveConfirmation = useCallback((discard: boolean) => {
    const dialog = leaveDialogRef.current;
    if (dialog?.open) dialog.close();
    setConfirmLeave(false);
    if (!discard) {
      const focusTarget = leaveFocusRef.current;
      requestAnimationFrame(() => (document.getElementById('reception-message-input') ?? (focusTarget?.isConnected ? focusTarget : null))?.focus());
      pendingLeaveRef.current = null;
      if (restoreBackSentinelRef.current) {
        restoreBackSentinelRef.current = false;
        restoreBackEntryRef.current();
      }
      return;
    }
    setDraft('');
    setDraftError('');
    setSaveFeedback(null);
    const continueAction = pendingLeaveRef.current;
    pendingLeaveRef.current = null;
    continueAction?.();
  }, []);

  useEffect(() => {
    const dialog = leaveDialogRef.current;
    if (!dialog) return;
    if (confirmLeave && !dialog.open) dialog.showModal();
    if (!confirmLeave && dialog.open) dialog.close();
  }, [confirmLeave]);

  const requestLeave = useCallback((continueAction?: () => void) => {
    if (confirmClear) {
      setConfirmClear(false);
      return;
    }
    if (!draftRef.current.length) {
      continueAction?.();
      return;
    }
    if (savingRef.current || composingRef.current) return;
    pendingLeaveRef.current = continueAction ?? onRequestClose ?? (() => navigate('/login'));
    leaveFocusRef.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    setConfirmLeave(true);
  }, [confirmClear, navigate, onRequestClose]);

  useEffect(() => {
    onLeaveRequestReady?.(requestLeave);
  }, [onLeaveRequestReady, requestLeave]);

  useEffect(() => {
    currentHrefRef.current = `${location.pathname}${location.search}${location.hash}`;
  }, [location.pathname, location.search, location.hash]);

  useEffect(() => {
    if (draft.length === 0) return;
    const handleBeforeUnload = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = '';
    };
    window.addEventListener('beforeunload', handleBeforeUnload);
    return () => window.removeEventListener('beforeunload', handleBeforeUnload);
  }, [draft.length]);

  const pushPageBackSentinel = () => {
    if (presentation !== 'page' || pageBackSentinelRef.current) return;
    const state = window.history.state && typeof window.history.state === 'object' ? window.history.state : {};
    const nextState = {
      ...state,
      __receptionBackGuard: true,
      idx: typeof state.idx === 'number' ? state.idx + 1 : 1,
      key: `${typeof state.key === 'string' ? state.key : 'reception'}-message-box-guard`,
    };
    window.history.pushState(nextState, '', currentHrefRef.current);
    pageBackSentinelRef.current = true;
  };
  useEffect(() => {
    restoreBackEntryRef.current = pushPageBackSentinel;
  });

  useEffect(() => {
    if (presentation !== 'page') return;
    if (window.history.state?.__receptionBackGuard) pageBackSentinelRef.current = true;
    else pushPageBackSentinel();
  // The page gets exactly one same-URL history sentinel per mount.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [presentation]);

  useEffect(() => {
    if (presentation !== 'page') return;
    const handlePopState = () => {
      if (bypassPopGuardRef.current) {
        bypassPopGuardRef.current = false;
        pageBackSentinelRef.current = false;
        return;
      }
      if (!pageBackSentinelRef.current) return;
      pageBackSentinelRef.current = false;
      if (!draftRef.current.length) {
        bypassPopGuardRef.current = true;
        window.history.back();
        return;
      }
      restoreBackSentinelRef.current = true;
      requestLeave(() => {
        restoreBackSentinelRef.current = false;
        bypassPopGuardRef.current = true;
        window.history.back();
      });
    };
    window.addEventListener('popstate', handlePopState, true);
    return () => window.removeEventListener('popstate', handlePopState, true);
  }, [presentation, requestLeave]);

  const handlePasscodeSetup = async (event: FormEvent) => {
    event.preventDefault();
    setPasscodeError('');
    if (passcode !== confirmPasscode) {
      setPasscodeError('兩次輸入的通行密碼不一致。');
      return;
    }
    try {
      await initializeReceptionPasscode(passcode, ownerAuthorized);
      setPasscode('');
      setConfirmPasscode('');
      setPhase('locked');
    } catch {
      setPasscodeError('無法設定通行密碼。請確認長度至少為 8 個字元。');
    }
  };

  const handleUnlock = async (event: FormEvent) => {
    event.preventDefault();
    setPasscodeError('');
    if (!await verifyReceptionPasscode(passcode)) {
      setPasscodeError('留言箱通行密碼不正確。');
      return;
    }
    setPasscode('');
    setSession(ensureReceptionSession());
    setPhase('open');
  };

  const handleSend = (event: FormEvent) => {
    event.preventDefault();
    if (savingRef.current || composingRef.current) return;
    const content = draft.trim();
    if (!content || !session) {
      setDraftError('請先寫下留言內容。');
      return;
    }
    savingRef.current = true;
    setSaving(true);
    setDraftError('');
    setSaveFeedback(null);
    try {
      const savedSession = appendReceptionMessage(content);
      setSession(savedSession);
      setDraft('');
      draftRef.current = '';
      setSaveFeedback('saved');
    } catch {
      setSaveFeedback('error');
      setDraftError('保存失敗。留言仍保留在輸入框中，請檢查裝置空間後重試。');
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
  };

  const handleEnd = () => requestLeave(() => {
    endReceptionSession();
    setDraft('');
    draftRef.current = '';
    setSession(null);
    setConfirmClear(false);
    setPhase('locked');
  });

  const handleClear = () => {
    if (!session) return;
    requestLeave(() => {
      clearReceptionSession(session.id);
      setDraft('');
      draftRef.current = '';
      setSession(null);
      setConfirmClear(false);
      setPhase('locked');
    });
  };

  const handleCompositionStart = () => {
    composingRef.current = true;
    setComposing(true);
  };

  const handleCompositionEnd = () => {
    composingRef.current = false;
    setComposing(false);
  };

  const handleSurfaceKeyDown = (event: KeyboardEvent<HTMLElement>) => {
    const target = event.target;
    const inLeaveConfirmation = target instanceof Element && target.closest('.reception-leave-dialog');
    // The native floating dialog owns Escape so its clear-confirmation and
    // draft-leave priorities are handled exactly once.
    if (presentation === 'panel' && event.key === 'Escape') return;
    if (event.key === 'Escape' && !inLeaveConfirmation && !event.nativeEvent.isComposing && !composingRef.current) {
      event.preventDefault();
      requestLeave(presentation === 'page' ? () => navigate('/login') : onRequestClose);
    }
  };

  const exitControl = (className?: string) => presentation === 'panel' ? (
    <button type="button" className={className ? `${className} reception-secondary` : 'reception-secondary'} onClick={() => requestLeave(onRequestClose)} data-testid="reception-panel-close">
      關閉留言箱
    </button>
  ) : (
    <button type="button" className={className} onClick={() => requestLeave(() => navigate('/login'))} data-testid="reception-page-return">返回登入</button>
  );

  return (
    <section className="reception-card reception-surface" aria-labelledby="reception-title" data-testid="moon-gate-reception" data-phase={phase} data-presentation={presentation} onKeyDown={handleSurfaceKeyDown}>
      <img
        className="reception-rune-perch"
        src={`${import.meta.env.BASE_URL}assets/message-box/rune-message-box-perch-v1.png`}
        alt=""
        aria-hidden="true"
        draggable="false"
        onError={() => setCharacterUnavailable(true)}
        hidden={characterUnavailable}
      />
      <header className="reception-header">
        <div className="reception-heading">
          <p>MESSAGE BOX</p>
          <div className="reception-title-row">
            <svg className="reception-envelope" viewBox="0 0 28 22" aria-hidden="true"><rect x="1.5" y="1.5" width="25" height="19" rx="4" fill="none" stroke="currentColor" strokeWidth="1.5"/><path d="m3 4 11 8 11-8" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"/></svg>
            <h1 id="reception-title">留言箱</h1>
          </div>
          <span>Message Box</span>
        </div>
        <span className="reception-mode">本機接待</span>
      </header>

      {phase === 'owner-setup-required' ? (
        <div className="reception-gate" data-testid="reception-owner-required">
          <h2>等待主人初始化</h2>
          <p>留言箱尚未初始化。請先由主人登入 Rune，再直接開啟此頁完成首次設定。</p>
          <p className="reception-security-note">此頁不會要求或代收 Rune Access Key。</p>
          {exitControl()}
        </div>
      ) : null}

      {phase === 'owner-setup' ? (
        <form className="reception-gate" onSubmit={handlePasscodeSetup} data-testid="reception-passcode-setup">
          <h2>設定留言箱通行密碼</h2>
          <p>目前 Rune 會話已解鎖，可為本機留言箱設定獨立通行密碼。</p>
          <label>新的通行密碼<input type="password" minLength={8} maxLength={128} autoComplete="new-password" value={passcode} onChange={event => setPasscode(event.target.value)} /></label>
          <label>再次輸入<input type="password" minLength={8} maxLength={128} autoComplete="new-password" value={confirmPasscode} onChange={event => setConfirmPasscode(event.target.value)} /></label>
          {passcodeError ? <p className="reception-error" role="alert">{passcodeError}</p> : null}
          <button type="submit" disabled={passcode.length < 8 || confirmPasscode.length < 8}>完成設定</button>
          <p className="reception-security-note">本機存取限制不代表公開部署安全性。</p>
        </form>
      ) : null}

      {phase === 'locked' ? (
        <form className="reception-gate" onSubmit={handleUnlock} data-testid="reception-passcode-gate">
          <h2>訪客通行</h2>
          <p>輸入留言箱通行密碼，開啟本機留言。</p>
          <label>留言箱通行密碼<input autoFocus type="password" maxLength={128} autoComplete="current-password" value={passcode} onChange={event => { setPasscode(event.target.value); setPasscodeError(''); }} /></label>
          {passcodeError ? <p className="reception-error" role="alert">{passcodeError}</p> : null}
          <button type="submit" disabled={!passcode}>開啟留言箱</button>
          {exitControl()}
        </form>
      ) : null}

      {phase === 'open' && session ? (
        <div className="reception-conversation" data-testid="reception-conversation">
          <div className="reception-notice" role="status">
            <strong>保存在此裝置</strong>
            <span>留言只寫入目前裝置，不會傳送至其他裝置或接待服務。</span>
          </div>
          <div className="reception-messages" aria-live="polite" data-testid="reception-messages">
            {session.messages.length === 0 ? (
              <div className="reception-empty"><p>寫下留言後，可保存在這台裝置。</p><span>{RECEPTION_LOCAL_STATUS}</span></div>
            ) : session.messages.map(message => (
              <article key={message.id} className="reception-message" data-testid="reception-message">
                <p>{message.content}</p>
                <footer><time dateTime={new Date(message.createdAt).toISOString()}>{timeFormatter.format(message.createdAt)}</time><span>{RECEPTION_LOCAL_STATUS}</span></footer>
              </article>
            ))}
          </div>
          <form className="reception-composer" onSubmit={handleSend}>
            <label htmlFor="reception-message-input">寫下留言</label>
            <textarea
              autoFocus
              id="reception-message-input"
              data-testid="reception-message-input"
              rows={3}
              maxLength={2000}
              value={draft}
              onCompositionStart={handleCompositionStart}
              onCompositionEnd={handleCompositionEnd}
              onChange={event => { setDraft(event.target.value); draftRef.current = event.target.value; setDraftError(''); setSaveFeedback(null); }}
              placeholder="在便箋上寫下留言…"
              aria-describedby="reception-message-count reception-save-feedback"
              aria-invalid={Boolean(draftError)}
            />
            <div className="reception-composer-meta">
              <span id="reception-message-count">{draft.length} / 2000 字元</span>
              <span>Enter 換行</span>
            </div>
            {draftError ? <p id="reception-save-feedback" className="reception-error" role="alert" data-testid="reception-save-error">{draftError}</p> : null}
            {saveFeedback === 'saved' ? <p id="reception-save-feedback" className="reception-save-success" role="status" data-testid="reception-save-success">已保存在此裝置 · 尚未送達</p> : null}
            {!draftError && saveFeedback !== 'saved' ? <span id="reception-save-feedback" className="reception-visually-hidden" aria-live="polite" /> : null}
            <div className="reception-composer-actions">
              <button type="button" className="reception-secondary" onClick={handleEnd} disabled={saving}>結束會話</button>
              <button type="submit" disabled={!draft.trim() || saving || composing}>{saving ? '保存中…' : '保存留言'}</button>
            </div>
          </form>
          <div className="reception-clear">
            {confirmClear ? <><p>這會永久刪除目前會話的所有本機留言。</p><button type="button" className="reception-danger" onClick={handleClear}>確認清除</button><button type="button" className="reception-secondary" onClick={() => setConfirmClear(false)}>取消</button></> : <button type="button" className="reception-secondary" onClick={() => setConfirmClear(true)}>清除本機會話</button>}
          </div>
          {exitControl('reception-return')}
        </div>
      ) : null}

      <dialog
        ref={leaveDialogRef}
        className="reception-leave-dialog"
        aria-labelledby="reception-leave-title"
        onCancel={event => { event.preventDefault(); finishLeaveConfirmation(false); }}
        onKeyDown={event => {
          if (event.key !== 'Tab') return;
          const controls = Array.from(event.currentTarget.querySelectorAll<HTMLButtonElement>('button:not(:disabled)'));
          const index = controls.indexOf(document.activeElement as HTMLButtonElement);
          event.preventDefault();
          controls[(index + (event.shiftKey ? -1 : 1) + controls.length) % controls.length]?.focus();
        }}
      >
        <h2 id="reception-leave-title">放棄尚未保存的留言？</h2>
        <p>這段文字還沒有保存在裝置上。離開後將無法恢復。</p>
        <div className="reception-leave-actions">
          <button type="button" className="reception-secondary" autoFocus onClick={() => finishLeaveConfirmation(false)}>繼續編輯</button>
          <button type="button" className="reception-danger" onClick={() => finishLeaveConfirmation(true)}>放棄留言並離開</button>
        </div>
      </dialog>
    </section>
  );
}
