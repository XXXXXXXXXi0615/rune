import { LoginAmbientControl } from '@/components/auth/LoginAmbientControl';
import { LoginPet, type LoginPetHandle } from '@/components/login/LoginPet';
import { LoginPawIcon } from '@/components/auth/LoginLineIcons';
import { Component, useCallback, useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useAppStore } from '@/store/useAppStore';
import { notifyPetSafeRegionsChanged } from '@/features/desktopPet/PetSafeRegionResolver';
import { runeAuthPhase } from '@/features/auth/authContract';
import { generateRuneAccessKey, generateRuneAccountId } from '@/features/auth/runeIdentity';
import { RUNE_LOGIN_ASSETS, resolveRuneWordmarkAsset } from '@/components/branding/runeBrandAssets';
import { EntryChallenge } from '@/components/auth/EntryChallenge';
import { LoginNameField } from '@/components/auth/LoginNameField';
import { LoginMessageBoard } from '@/components/reception/LoginMessageBoard';
import {
  commitLoginGreeting,
  formatLoginGreeting,
  normalizeLoginDisplayName,
  pickLoginGreeting,
  shouldPrefillLoginDisplayName,
} from '@/features/auth/loginGreeting';
import { createEntryChallengeController, type EntryChallengeAnswer, type EntryChallengeState, type EntryChallengeCancellation } from '@/features/auth/entryChallenge';
import './rune-login-gate.css';

/* ── Icons ── */

function CopyIcon() {
  return <svg viewBox="0 0 24 24" aria-hidden="true"><rect x="9" y="9" width="11" height="11" rx="2.5"/><path d="M5 15V6.5A2.5 2.5 0 0 1 7.5 4H15"/></svg>;
}

function CheckIcon() {
  return <svg viewBox="0 0 24 24" aria-hidden="true"><path d="m5 12.5 4.5 4.5L19 7.5"/></svg>;
}

function RefreshIcon() {
  return <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M20 12a8 8 0 1 1-2.4-5.7"/><path d="M20 4v4.5h-4.5"/></svg>;
}

function VisibilityIcon({ revealed }: { revealed: boolean }) {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <path d="M3 12s3.3-5.3 9-5.3S21 12 21 12s-3.3 5.3-9 5.3S3 12 3 12Z" />
      <circle cx="12" cy="12" r="2.4" />
      {revealed ? <path d="m4.5 4.5 15 15" /> : null}
    </svg>
  );
}

function RuneLoginThemeToggle() {
  const theme = useAppStore((state) => state.theme);
  const setTheme = useAppStore((state) => state.setTheme);
  const systemDark = typeof window !== 'undefined' && window.matchMedia('(prefers-color-scheme: dark)').matches;
  const isDark = theme === 'dark' || (theme === 'system' && systemDark);
  const handleThemeToggle = () => {
    const nextTheme = isDark ? 'light' : 'dark';
    setTheme(nextTheme);
    document.documentElement.setAttribute('data-theme', nextTheme);
  };

  return (
    <button
      type="button"
      className="rlg-theme-toggle"
      onClick={handleThemeToggle}
      aria-label={isDark ? '切換至淺色模式' : '切換至深色模式'}
      data-testid="rune-login-theme-toggle"
      data-pet-safe-region="login-theme-toggle"
    >
      {isDark ? (
        <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="4" /><path d="M12 2v2m0 16v2M4.9 4.9l1.4 1.4m11.4 11.4 1.4 1.4M2 12h2m16 0h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4" /></svg>
      ) : (
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M20.5 15.3A8.7 8.7 0 0 1 8.7 3.5 8.8 8.8 0 1 0 20.5 15.3Z" /></svg>
      )}
    </button>
  );
}

/* ── Types ── */

type GateStage = 'preview' | 'challenging' | 'verifying' | 'returning' | 'returning_invalid';

interface RuneGateErrorBoundaryState { error: Error | null; }

class RuneGateErrorBoundary extends Component<{ children: ReactNode }, RuneGateErrorBoundaryState> {
  state: RuneGateErrorBoundaryState = { error: null };
  static getDerivedStateFromError(error: Error) { return { error }; }
  componentDidCatch() {
    if (import.meta.env.DEV) console.error('[RuneLoginGate ErrorBoundary] Login presentation failed.');
  }
  handleReset = () => { this.setState({ error: null }); window.location.reload(); };
  render() {
    if (this.state.error) {
      return <main className="rune-login-gate" data-testid="rune-login-gate" data-rune-gate-state="error-boundary">
        <div className="rlg-veil" aria-hidden="true" />
        <section className="rlg-panel">
          <div className="rlg-greeting"><h1>Rune couldn&apos;t open just yet.</h1></div>
          <p className="rlg-note">Something unexpected happened. Your data was not sent anywhere.</p>
          <button className="rlg-cta" type="button" onClick={this.handleReset}>Reload</button>
        </section>
      </main>;
    }
    return this.props.children;
  }
}

function RuneValidationSlot({ message }: { message: string }) {
  return (
    <div
      id="rune-gate-feedback"
      className="rlg-validation-slot"
      role={message ? 'alert' : undefined}
      aria-atomic="true"
      data-has-message={message ? 'true' : 'false'}
    >
      {message ? <p className="rlg-error">{message}</p> : null}
    </div>
  );
}

function RuneLoadingLabel({ loading, idle, busy = 'Opening…' }: { loading: boolean; idle: string; busy?: string }) {
  return (
    <span className="rlg-button-label">
      {/* Always mounted: toggling an attribute never runs insertBefore/removeChild
          against siblings that an external DOM mutator (browser translate /
          extensions) may have replaced. */}
      <span className="rlg-loading-mark" aria-hidden="true" hidden={!loading} />
      {loading ? busy : idle}
    </span>
  );
}

async function copyText(value: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(value);
    return true;
  } catch {
    try {
      const textarea = document.createElement('textarea');
      textarea.value = value;
      textarea.setAttribute('readonly', '');
      textarea.style.position = 'fixed';
      textarea.style.opacity = '0';
      document.body.appendChild(textarea);
      textarea.select();
      const ok = document.execCommand('copy');
      textarea.remove();
      return ok;
    } catch {
      return false;
    }
  }
}

/* ── Main Component ── */

export function AuthGate() {
  const auth = useAppStore((state) => state.auth);
  const establishRuneLocalIdentity = useAppStore((state) => state.establishRuneLocalIdentity);
  const unlockAuth = useAppStore((state) => state.unlockAuth);
  const profile = useAppStore((state) => state.profile);
  const updateProfile = useAppStore((state) => state.updateProfile);
  const navigate = useNavigate();

  const phase = runeAuthPhase(auth);
  const isProtectedState = phase === 'unsupported' || phase === 'corrupt' || phase === 'recovering';
  const isLegacyIdentity = !isProtectedState && Boolean(auth.passwordHash)
    && auth.localIdentity?.verifierScheme !== 'pbkdf2-sha256-v1';
  const isFirstRun = !isProtectedState && !auth.onboardingComplete
    && !auth.passwordHash && !auth.localIdentity;
  const credentialLabel = isLegacyIdentity ? '舊版憑證（相容登入）' : 'Rune Access Key';

  const [stage, setStage] = useState<GateStage>(isFirstRun ? 'preview' : 'returning');
  /* First Run identity draft: the Account ID is minted once; Regenerate re-rolls the key only. */
  const [draftAccountId] = useState(() => (isFirstRun ? generateRuneAccountId() : ''));
  const [draftAccessKey, setDraftAccessKey] = useState(() => (isFirstRun ? generateRuneAccessKey() : ''));
  const [copied, setCopied] = useState(false);
  const [commitError, setCommitError] = useState('');
  const [returningAccess, setReturningAccess] = useState('');
  const [returningAccessVisible, setReturningAccessVisible] = useState(false);
  const [returningError, setReturningError] = useState('');
  /* Display name draft — never authentication input; committed only after a
     successful unlock / identity creation. The legacy seed name is not treated
     as a chosen name. */
  const [displayNameDraft, setDisplayNameDraft] = useState(() => (
    isFirstRun ? '' : shouldPrefillLoginDisplayName(profile.displayName) ? normalizeLoginDisplayName(profile.displayName) : ''
  ));
  /* One sentence per login attempt; kept stable for the page session. */
  const [loginGreeting] = useState(() => pickLoginGreeting());

  const panelRef = useRef<HTMLElement>(null);
  const submittingRef = useRef(false);
  const returningInputRef = useRef<HTMLInputElement>(null);
  const receptionTriggerRef = useRef<HTMLButtonElement>(null);
  const copyTimerRef = useRef<number | undefined>(undefined);
  const [focusRequest, setFocusRequest] = useState(0);
  const controllerRef = useRef<ReturnType<typeof createEntryChallengeController> | null>(null);
  const [challengeState, setChallengeState] = useState<EntryChallengeState | null>(null);
  const [challengeNotice, setChallengeNotice] = useState('');
  const [receptionOpen, setReceptionOpen] = useState(false);
  const [messageBoardDraft, setMessageBoardDraft] = useState('');
  /* Login pet: session-scoped visibility + a reset signal for the settings entry. */
  const [petHidden, setPetHidden] = useState(false);
  const loginPetRef = useRef<LoginPetHandle>(null);
  const challengeOpen = challengeState?.phase === 'active';
  const cancelEntry = useCallback((reason: EntryChallengeCancellation, restoreFocus = true) => {
    controllerRef.current?.cancel(reason);
    setChallengeState(controllerRef.current?.getState() ?? null);
    submittingRef.current = false;
    setStage(isFirstRun ? 'preview' : 'returning');
    if (restoreFocus) setFocusRequest(request => request + 1);
  }, [isFirstRun]);
  const handleReceptionEntry = useCallback(() => {
    cancelEntry('route-leave', false);
    setReceptionOpen(true);
  }, [cancelEntry]);
  const handleReceptionClose = useCallback(() => {
    setReceptionOpen(false);
    let attempts = 0;
    const restoreFocus = () => {
      const target = receptionTriggerRef.current?.isConnected
        ? receptionTriggerRef.current
        : document.querySelector<HTMLButtonElement>('[data-testid="guest-lounge-trigger"]');
      target?.focus();
      attempts += 1;
      if (attempts < 10) window.setTimeout(restoreFocus, 50);
    };
    window.setTimeout(restoreFocus, 0);
    window.setTimeout(() => {
      const target = document.querySelector<HTMLButtonElement>('[data-testid="guest-lounge-trigger"]');
      target?.focus();
    }, 750);
  }, []);

  useEffect(() => {
    const controller = createEntryChallengeController({
      getAuthSnapshot: () => useAppStore.getState().auth,
      accessibleAlternativeAvailable: true,
    });
    controllerRef.current = controller;
    setChallengeState(controller.getState());
    const leave = () => {
      controller.cancel('route-leave');
      if (controllerRef.current !== controller) return;
      setChallengeState(controller.getState()); submittingRef.current = false;
      setStage(isFirstRun ? 'preview' : 'returning');
    };
    window.addEventListener('pagehide', leave);
    window.addEventListener('beforeunload', leave);
    return () => {
      window.removeEventListener('pagehide', leave);
      window.removeEventListener('beforeunload', leave);
      controller.dispose();
      if (controllerRef.current === controller) controllerRef.current = null;
    };
  }, []);

  useEffect(() => {
    const controller = controllerRef.current;
    if (!controller) return;
    controller.checkLifecycle();
    if (challengeOpen && controller.getState().phase === 'idle') cancelEntry('auth-change', false);
  }, [auth, challengeOpen, cancelEntry]);

  useEffect(() => {
    if (!challengeOpen) return;
    const controller = controllerRef.current;
    const refresh = () => {
      if (!controller || controllerRef.current !== controller) return;
      controller.checkLifecycle();
      const state = controller.getState();
      if (state.phase === 'expired') {
        controller.regenerate();
        setChallengeNotice('本題已到期，已換一題。');
        setChallengeState(controller.getState());
      } else if (state.phase === 'idle') cancelEntry('auth-change', false);
    };
    const timer = window.setInterval(refresh, 1000);
    document.addEventListener('visibilitychange', refresh);
    return () => { window.clearInterval(timer); document.removeEventListener('visibilitychange', refresh); };
  }, [challengeOpen, challengeState?.challenge?.generationId, cancelEntry]);

  useEffect(() => {
    const panel = panelRef.current;
    if (!panel) return;
    // Presentation bounds changed; reuse the existing Companion resolver notification.
    const observer = new ResizeObserver(notifyPetSafeRegionsChanged);
    observer.observe(panel);
    panel.addEventListener('animationend', notifyPetSafeRegionsChanged);
    notifyPetSafeRegionsChanged();
    return () => {
      observer.disconnect();
      panel.removeEventListener('animationend', notifyPetSafeRegionsChanged);
    };
  }, []);

  useEffect(() => {
    return () => { if (copyTimerRef.current) window.clearTimeout(copyTimerRef.current); };
  }, []);

  /* Focus restoration runs after the commit (WebKit drops a raw rAF focus while
     the field is still disabled in the DOM). */
  useEffect(() => {
    if (focusRequest === 0) return;
    if (isFirstRun) document.querySelector<HTMLElement>('[data-testid="rune-create"]')?.focus();
    else { returningInputRef.current?.focus(); returningInputRef.current?.select(); }
  }, [focusRequest]);

  const requestReturningFocus = () => setFocusRequest((request) => request + 1);

  /* Retains the pre-S1B pacing: the verifying state stays visible (controls
     disabled, CTA busy) before the commit resolves and the shell appears. */
  const holdVerifying = () => new Promise<void>((resolve) => {
    const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
    window.setTimeout(resolve, reduced ? 150 : 340);
  });

  const transitionNavigate = () => {
    const run = () => navigate('/', { replace: true });
    const transition = (document as Document & { startViewTransition?: (callback: () => void) => void }).startViewTransition;
    if (transition) transition.call(document, run);
    else run();
  };

  const handleCopy = async () => {
    if (!draftAccessKey) return;
    const ok = await copyText(draftAccessKey);
    if (ok) {
      setCopied(true);
      if (copyTimerRef.current) window.clearTimeout(copyTimerRef.current);
      copyTimerRef.current = window.setTimeout(() => setCopied(false), 2000);
    }
  };

  const handleRegenerate = () => {
    if (submittingRef.current) return;
    setDraftAccessKey(generateRuneAccessKey());
    setCopied(false);
    setCommitError('');
  };

  const beginEntry = (intent: 'login' | 'first-run') => {
    const controller = controllerRef.current;
    if (!controller || submittingRef.current || isProtectedState) return;
    submittingRef.current = true;
    setCommitError(''); setReturningError('');
    controller.begin(intent);
    setChallengeNotice('請完成這次入境挑戰。');
    setChallengeState(controller.getState());
    setStage('challenging');
  };
  const handleCreateRune = () => { if (draftAccessKey) beginEntry('first-run'); };
  const handleReturningSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (submittingRef.current || isProtectedState) return;
    if (!returningAccess.trim()) {
      setStage('returning_invalid');
      setReturningError(isLegacyIdentity ? '請輸入舊版憑證。' : '請輸入 Access Key。');
      requestReturningFocus();
      return;
    }
    beginEntry('login');
  };
  /* The single profile write seam. Never called before verification succeeds. */
  const commitLoginDisplayName = useCallback(() => {
    const name = normalizeLoginDisplayName(displayNameDraft);
    if (name && name !== profile.displayName) updateProfile({ displayName: name });
    commitLoginGreeting(loginGreeting, name);
  }, [displayNameDraft, loginGreeting, profile.displayName, updateProfile]);

  const handleAlternative = () => {
    const controller = controllerRef.current;
    const state = controller?.getState();
    if (!controller || state?.phase !== 'active' || !state.challenge) return;
    controller.regenerate({ excludeType: state.challenge.type });
    setChallengeNotice('已換一種入境挑戰。');
    setChallengeState(controller.getState());
  };
  const handleChallengeRestart = useCallback(() => {
    const controller = controllerRef.current;
    const state = controller?.getState();
    if (!controller || state?.phase !== 'active' || !state.challenge) return;
    controller.regenerate({ eligibleTypes: [state.challenge.type] });
    setChallengeNotice('頁面已恢復，請完成新的節拍。');
    setChallengeState(controller.getState());
  }, []);
  const handleChallengeAnswer = async (generationId: string, answer: EntryChallengeAnswer) => {
    const controller = controllerRef.current;
    if (!controller || !submittingRef.current) return;
    const current = controller.getState();
    if (!current.challenge || current.challenge.generationId !== generationId || (current.phase !== 'active' && current.phase !== 'expired')) return;
    const intent = current.intent;
    const permit = controller.submit(generationId, answer);
    if (!permit) {
      const state = controller.getState();
      if (state.phase === 'failed' || state.phase === 'expired') {
        controller.regenerate();
        setChallengeNotice(state.phase === 'expired' ? '本題已到期，已換一題。' : '未通過，請再試一次。');
        setChallengeState(controller.getState());
      } else if (state.phase === 'idle') cancelEntry('auth-change', false);
      return;
    }
    const currentAuth = useAppStore.getState().auth;
    if (intent === 'first-run') {
      if (!controller.consumePermit(permit)) return;
      // No await between consumption and the existing canonical action.
      const result = establishRuneLocalIdentity({ username: useAppStore.getState().userName?.trim() || 'user', accessKey: draftAccessKey, accountId: draftAccountId });
      setChallengeState(controller.getState()); setStage('verifying'); setChallengeNotice('挑戰已完成。');
      try {
        await Promise.all([result, holdVerifying()]);
        /* Commit before the controller-identity guard: creating the identity
           itself changes auth and may replace the controller, but the name is
           only written on this verified success path. */
        commitLoginDisplayName();
        if (controllerRef.current === controller) transitionNavigate();
      } catch {
        if (controllerRef.current !== controller || useAppStore.getState().auth !== currentAuth) return;
        submittingRef.current = false; setStage('preview');
        setCommitError('Rune 無法在此裝置完成建立，請再試一次。');
      }
    } else if (intent === 'login') {
      if (!controller.consumePermit(permit)) return;
      const result = unlockAuth(returningAccess);
      setChallengeState(controller.getState()); setStage('verifying'); setChallengeNotice('挑戰已完成。');
      try {
        const [valid] = await Promise.all([result, holdVerifying()]);
        if (!valid) {
          if (controllerRef.current !== controller || useAppStore.getState().auth !== currentAuth) return;
          submittingRef.current = false; setStage('returning_invalid');
          setReturningError(isLegacyIdentity ? '舊版憑證不正確' : 'Access Key 不正確');
          requestReturningFocus(); return;
        }
        commitLoginDisplayName();
        if (controllerRef.current === controller) transitionNavigate();
      } catch {
        if (controllerRef.current !== controller || useAppStore.getState().auth !== currentAuth) return;
        submittingRef.current = false; setStage('returning');
        setReturningError('驗證失敗，請再試一次。'); requestReturningFocus();
      }
    }
  };

  const stateLabel = isProtectedState ? phase : stage === 'challenging' ? 'challenging' : isFirstRun
    ? stage === 'verifying' ? 'verifying' : 'preview'
    : stage === 'returning_invalid' ? 'returning_invalid'
      : stage === 'verifying' ? 'verifying'
        : 'returning';

  const isVerifying = stage === 'verifying';
  const controlsBusy = isVerifying || challengeOpen;
  const banner = isFirstRun ? commitError : returningError;
  const shortAccountId = draftAccountId.replace(/-/g, '').slice(0, 8).toUpperCase();

  return (
    <RuneGateErrorBoundary>
      <>
        <main
          className="rune-login-gate has-curious-wallpaper"
          translate="no"
          data-testid="rune-login-gate"
          data-rune-gate-state={stateLabel}
          data-auth-phase={phase}
          data-rune-mode={isProtectedState ? 'protected' : isFirstRun ? 'first_run' : 'returning'}
          aria-label={isProtectedState ? 'Rune 身份受保護' : isFirstRun ? '建立 Rune 身份' : '解鎖 Rune'}
          aria-busy={isVerifying || phase === 'recovering' || undefined}
        >
        <div className="rlg-curious-wallpaper" aria-hidden="true">
          {/* Dark stays mounted underneath; the light layer crossfades over it so a
              theme switch can never flash white/black, even mid-load. */}
          <img className="rlg-wallpaper-layer rlg-wallpaper-layer--dark" src={RUNE_LOGIN_ASSETS.desktopWallpaper} alt="" draggable={false} data-testid="login-wallpaper-dark" />
          <img className="rlg-wallpaper-layer rlg-wallpaper-layer--light" src={RUNE_LOGIN_ASSETS.desktopWallpaperLight} alt="" draggable={false} data-testid="login-wallpaper-light" />
        </div>
        <RuneLoginThemeToggle />

        <div className="rlg-composition">

          <LoginPet ref={loginPetRef} hidden={petHidden || challengeOpen || receptionOpen} onHide={() => setPetHidden(true)} />

          <section
            ref={panelRef}
            className={`rlg-panel${challengeOpen ? ' has-entry-challenge' : ''}`}
            aria-labelledby={challengeOpen ? 'rune-entry-title' : 'rune-login-title'}
            data-screen={isFirstRun ? 'identity' : 'returning'}
            data-pet-safe-region="login-panel"
          >
            <header className="rlg-brand" aria-label="Rune">
              <img
                className="rlg-brand-wordmark"
                src={resolveRuneWordmarkAsset()}
                alt=""
                aria-hidden="true"
                data-testid="rune-wordmark"
              />
            </header>

            <div className="rlg-entry-underlay" hidden={challengeOpen}>
            {isProtectedState ? (
              <div className="rlg-flow rlg-protected-state" data-testid="rune-auth-protected-state" role="status" aria-live="polite">
                <div className="rlg-greeting">
                  <h1 id="rune-login-title">{phase === 'recovering' ? '正在更新 Rune 身份' : 'Rune 身份資料暫時無法讀取'}</h1>
                </div>
                <p className="rlg-note">{phase === 'recovering'
                  ? '本機恢復正在處理，請稍候。'
                  : '既有身份資料已保留，Rune 尚未解鎖。此處不會覆寫或重設資料。'}</p>
              </div>
            ) : isFirstRun ? (
              <div className="rlg-flow">
                <div className="rlg-greeting rlg-first-run-copy">
                  <h1 id="rune-login-title">建立你的 Rune</h1>
                  <p>這是一個只存在於這台裝置的本地身份。</p>
                </div>

                <div className="rlg-identity">
                  <div className="rlg-identity-row">
                    <span className="rlg-identity-label" id="rune-account-id-label">Account ID</span>
                    <code
                      className="rlg-identity-value"
                      data-testid="rune-account-id"
                      data-account-id={draftAccountId}
                      aria-labelledby="rune-account-id-label"
                    >
                      RUNE · {shortAccountId}
                    </code>
                  </div>

                  <LoginNameField
                    value={displayNameDraft}
                    onChange={setDisplayNameDraft}
                    disabled={controlsBusy}
                    onEnter={() => void handleCreateRune()}
                  />

                  <div className="rlg-key-block">
                    <div className="rlg-key-head">
                      <span className="rlg-identity-label" id="rune-access-key-label">Access Key</span>
                      <button
                        type="button"
                        className="rlg-key-copy"
                        data-testid="rune-copy"
                        aria-label={copied ? 'Access Key 已複製' : '複製 Access Key'}
                        onClick={() => void handleCopy()}
                        disabled={controlsBusy}
                      >
                        {copied ? <CheckIcon /> : <CopyIcon />}
                        <span>{copied ? '已複製' : '複製'}</span>
                      </button>
                    </div>
                    <output
                      className="rlg-key-value"
                      data-testid="rune-access-key"
                      aria-labelledby="rune-access-key-label"
                    >
                      <code>{draftAccessKey}</code>
                    </output>
                  </div>

                  <p className="rlg-key-note">請保存 Access Key。Rune 不會替你保存可讀明文。</p>
                  <span className="rlg-sr-only" role="status" aria-live="polite" data-testid="rune-copy-status">
                    {copied ? 'Access Key 已複製' : ''}
                  </span>
                </div>

                <RuneValidationSlot message={banner} />

                <div className="rlg-actions-row">
                  <button
                    type="button"
                    className="rlg-action rlg-action--regenerate"
                    data-testid="rune-regenerate"
                    onClick={handleRegenerate}
                    disabled={controlsBusy}
                  >
                    <RefreshIcon /> 重新生成
                  </button>
                  <button
                    type="button"
                    className="rlg-cta rlg-cta--create"
                    data-testid="rune-create"
                    onClick={() => void handleCreateRune()}
                    disabled={controlsBusy}
                  >
                    <RuneLoadingLabel loading={isVerifying} idle="建立 Rune" busy="建立中…" />
                  </button>
                </div>
              </div>
            ) : (
              <form className="rlg-form" onSubmit={handleReturningSubmit} noValidate aria-busy={isVerifying || undefined}>
                <div className="rlg-greeting rlg-returning-copy">
                  <h1 id="rune-login-title" data-testid="login-greeting" data-greeting-id={loginGreeting.id}>{formatLoginGreeting(loginGreeting, displayNameDraft)}</h1>
                  <p className="rlg-returning-support">{isLegacyIdentity ? '這是保留舊版憑證的本機身份。' : '以 Access Key 解鎖目前會話。'}</p>
                </div>

                <LoginNameField
                  value={displayNameDraft}
                  onChange={setDisplayNameDraft}
                  disabled={controlsBusy}
                />

                <label className="rlg-field" htmlFor="rune-access-input">
                  <span>{credentialLabel}</span>
                  <span className="rlg-input-shell">
                    <input
                      ref={returningInputRef}
                      id="rune-access-input"
                      name="accessKey"
                      type={returningAccessVisible ? 'text' : 'password'}
                      autoComplete="off"
                      autoCorrect="off"
                      autoCapitalize="none"
                      spellCheck={false}
                      value={returningAccess}
                      onChange={(event) => {
                        setReturningAccess(event.target.value);
                        setReturningError('');
                        if (stage === 'returning_invalid') setStage('returning');
                      }}
                      placeholder={isLegacyIdentity ? '輸入舊版密碼或 Access String' : '輸入 Access Key'}
                      aria-invalid={stage === 'returning_invalid' || undefined}
                      aria-describedby="rune-gate-feedback"
                      disabled={controlsBusy}
                      data-testid="rune-access-input"
                      autoFocus
                    />
                    <button
                      type="button"
                      className="rlg-access-visibility"
                      aria-label={returningAccessVisible ? `隱藏${credentialLabel}` : `顯示${credentialLabel}`}
                      aria-pressed={returningAccessVisible}
                      data-testid="rune-access-visibility"
                      disabled={controlsBusy}
                      onClick={() => setReturningAccessVisible((visible) => !visible)}
                    >
                      <VisibilityIcon revealed={returningAccessVisible} />
                    </button>
                  </span>
                </label>
                <RuneValidationSlot message={banner} />
                <button
                  className="rlg-cta"
                  type="submit"
                  aria-label="解鎖 Rune"
                  disabled={controlsBusy || !returningAccess.trim()}
                  data-testid="rune-enter"
                >
                  <RuneLoadingLabel loading={isVerifying} idle="解鎖 Rune" busy="驗證中…" />
                </button>
                {/* S1C entry point (login-gate freeze amendment): the only addition to
                    the frozen surface — one link, no control rearranged. */}
                <Link
                  className="rlg-recovery-link"
                  to="/recovery"
                  onClick={() => cancelEntry('route-leave', false)}
                  data-testid="rune-login-recovery-link"
                  aria-describedby="rune-local-recovery-note"
                >
                  {isLegacyIdentity ? '改用 Access Key · 本機恢復' : '忘記 Access Key？本機恢復'}
                </Link>
                <p className="rlg-recovery-note" id="rune-local-recovery-note">
                  {isLegacyIdentity ? '本機恢復會建立新 Access Key，舊憑證將失效。' : '使用此裝置的身份資料恢復，並非伺服器身份驗證。'}
                </p>
              </form>
            )}

            </div>
            <span className="rlg-sr-only" role="status" aria-live="polite" aria-atomic="true"><span key={challengeState?.challenge?.generationId ?? 'idle'}>{challengeNotice}</span></span>
            {challengeOpen && challengeState.challenge ? <>
              <EntryChallenge key={challengeState.challenge.generationId} definition={challengeState.challenge}
                notice={challengeNotice} alternativeRecommended={challengeState.alternativeRecommended}
                onAnswer={(id, answer) => void handleChallengeAnswer(id, answer)} onAlternative={handleAlternative} onRestart={handleChallengeRestart}
                onCancel={() => cancelEntry('cancel')} />
              {!isFirstRun ? <Link className="rlg-recovery-link" to="/recovery" data-testid="entry-recovery"
                onClick={() => cancelEntry('route-leave', false)}>本機恢復</Link> : null}
            </> : null}
            {!isProtectedState ? (
              <button
                type="button"
                ref={receptionTriggerRef}
                className="guest-lounge-trigger"
                aria-haspopup="dialog"
                aria-label="留言板"
                data-testid="guest-lounge-trigger"
                onClick={handleReceptionEntry}
              >
                留言板
              </button>
            ) : null}
          </section>
        </div>
        {!receptionOpen && !challengeOpen ? <LoginAmbientControl /> : null}
        {receptionOpen ? (
          <LoginMessageBoard draft={messageBoardDraft} onDraftChange={setMessageBoardDraft} onClose={handleReceptionClose} />
        ) : null}
        </main>
        {!challengeOpen && !receptionOpen ? (
          <button
            type="button"
            className="rlg-pet-paw"
            data-testid="login-pet-trigger"
            aria-haspopup="menu"
            aria-label={petHidden ? '召喚桌寵' : '桌寵選單'}
            title={petHidden ? '召喚桌寵' : '桌寵選單'}
            onClick={() => {
              if (petHidden) setPetHidden(false);
              else loginPetRef.current?.openMenuAtPaw();
            }}
          >
            <LoginPawIcon />
          </button>
        ) : null}
      </>
    </RuneGateErrorBoundary>
  );
}
