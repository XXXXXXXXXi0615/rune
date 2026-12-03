import { t } from '@/i18n';
import { BrowserRouter, Routes, Route, Navigate, useLocation, useSearchParams } from 'react-router-dom';
import { Suspense, lazy, useEffect, type ReactNode } from 'react';
import { AppShell } from '@/components/layout/AppShell';
import { TerminalTextEffectProvider } from '@/components/tidewatch/TerminalTextEffects';
import { ObjectsLayout } from '@/components/layout/ObjectsLayout';
import { WorksPage } from '@/pages/WorksPage';
import { HomePage } from '@/pages/HomePage';
import { InspirationPage } from '@/pages/InspirationPage';
import { AuthGate } from '@/pages/AuthGate';
import { RuneExitedEntry } from '@/features/auth/RuneExitedEntry';
import { RuneRecoveryPage } from '@/pages/RuneRecoveryPage';
import { HealthHubRedirect } from '@/pages/HealthHubRedirect';
import { requiresRuneAuthGate, runeAuthPhase } from '@/features/auth/authContract';
import { STASH_TOOLS_GROUP_KEY } from '@/features/settings/settingsRegistry';
import { useAppStore } from '@/store/useAppStore';
import { useQuestStore } from '@/store/useQuestStore';
import { BrandMarkPreview } from '@/pages/BrandMarkPreview';
import { migrateCredentials } from '@/ai/credentialMigration';
import { ErrorBoundary } from '@/components/ui/ErrorBoundary';
import { MoonLexRouteBoundary } from '@/components/moonlex/MoonLexRouteBoundary';
import { LEGACY_ROUTE_REDIRECTS } from '@/utils/legacyRouteRedirects';
import { useHydrationStore } from '@/store/useHydrationStore';
import { migrateLifeLedgerFromLocalStorage } from '@/features/lifeLedger/migration';
import { TerminalEventRecorder } from '@/features/tidewatch/terminalEvents';
import { useActivityLedgerLifecycle } from '@/features/tidewatch/useActivityLedgerLifecycle';
import { installLifeLedgerDevAudit } from '@/features/lifeLedger/diagnostics';

const Music = lazy(() => import('@/pages/Music/Music').then(m => ({ default: m.Music })));
const ImmersiveListeningPage = lazy(() => import('@/pages/Music/ImmersiveListeningPage').then(m => ({ default: m.ImmersiveListeningPage })));
const CalendarPage = lazy(() => import('@/pages/CalendarPage').then(m => ({ default: m.CalendarPage })));
const CountdownsPage = lazy(() => import('@/pages/CountdownsPage').then(m => ({ default: m.CountdownsPage })));
const ChatEntry = lazy(() => import('@/pages/ChatEntry').then(m => ({ default: m.ChatEntry })));
const ChatShell = lazy(() => import('@/components/chat/ChatShell').then(m => ({ default: m.ChatShell })));
const ChatMomentsPage = lazy(() => import('@/pages/ChatMomentsPage').then(m => ({ default: m.ChatMomentsPage })));
const ChatMomentDetailPage = lazy(() => import('@/pages/ChatMomentDetailPage').then(m => ({ default: m.ChatMomentDetailPage })));
const SettingsPage = lazy(() => import('@/pages/SettingsPage').then(m => ({ default: m.SettingsPage })));
const ExchangePage = lazy(() => import('@/pages/ExchangePage').then(m => ({ default: m.ExchangePage })));
const SelenePage = lazy(() => import('@/pages/SelenePage').then(m => ({ default: m.SelenePage })));
const LifeRhythmPage = lazy(() => import('@/pages/LifeRhythmPage').then(m => ({ default: m.LifeRhythmPage })));
const TimelinePage = lazy(() => import('@/pages/TimelinePage').then(m => ({ default: m.TimelinePage })));
const EverydayArchivePage = lazy(() => import('@/pages/EverydayArchivePage').then(m => ({ default: m.EverydayArchivePage })));
const GachaPage = lazy(() => import('@/pages/GachaMachine').then(m => ({ default: m.GachaPage })));
const RuneMapPage = lazy(() => import('@/pages/RuneMapPage'));
const ObjectMemoryDashboardPage = lazy(() => import('@/pages/ObjectMemoryDashboardPage').then(m => ({ default: m.ObjectMemoryDashboardPage })));
const ObjectMemoryArchivePage = lazy(() => import('@/pages/ObjectMemoryArchivePage').then(m => ({ default: m.ObjectMemoryArchivePage })));
const ObjectMemoryDetailPage = lazy(() => import('@/pages/ObjectMemoryDetailPage').then(m => ({ default: m.ObjectMemoryDetailPage })));
const QuestPage = lazy(() => import('@/pages/QuestPage').then(m => ({ default: m.QuestPage })));
const TidewatchPage = lazy(() => import('@/pages/TidewatchPage').then(m => ({ default: m.TidewatchPage })));
const SimulatedCallPage = lazy(() => import('@/pages/SimulatedCallPage').then(m => ({ default: m.SimulatedCallPage })));
const MoonLexPage = lazy(() => import('@/pages/MoonLexPage').then(m => ({ default: m.MoonLexPage })));
const TideRailPage = lazy(() => import('@/pages/TideRailPage').then(m => ({ default: m.TideRailPage })));
const MoonGateReceptionPage = lazy(() => import('@/pages/MoonGateReceptionPage').then(m => ({ default: m.MoonGateReceptionPage })));
const InteractiveFrostPrototypePage = import.meta.env.DEV
  ? lazy(() => import('@/features/dev/interactiveFrost/InteractiveFrostPrototypePage'))
  : null;

function PageLoading() {
  return (
    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', minHeight: '60vh', color: 'var(--text-3)', fontSize: 14 }}>
      載入中…
    </div>
  );
}

function RouteErrorBoundary({ children, fallback }: { children: ReactNode; fallback: string }) {
  const { pathname } = useLocation();

  return (
    <ErrorBoundary
      fallback={fallback}
      resetKeys={[pathname]}
      onReload={() => window.location.reload()}
    >
      {children}
    </ErrorBoundary>
  );
}

/**
 * Phase D: the Tide Ledger product is retired. The legacy `/ledger` URL family survives
 * only as a compatibility redirect — Exchange keeps its own deep link, everything else
 * (Moon Dew / money / subscriptions / views) lands on Home. No ledger shell ever renders.
 */
function LegacyLedgerRedirect() {
  const [searchParams] = useSearchParams();
  if (searchParams.get('tab') === 'exchange') return <Navigate to="/exchange" replace />;
  return <Navigate to="/" replace />;
}

function LegacyStashRedirect({ openChatStudio = false }: { openChatStudio?: boolean }) {
  const location = useLocation();
  const params = new URLSearchParams(location.search);
  if (openChatStudio) params.set('studio', 'chat');
  return <Navigate
    to={{ pathname: '/settings', search: openChatStudio ? params.toString() : location.search, hash: `#${STASH_TOOLS_GROUP_KEY}` }}
    replace
    state={location.state}
  />;
}

export default function App() {
  const auth = useAppStore((state) => state.auth);
  const todos = useAppStore((state) => state.todos || []);
  const legacyWater = useAppStore((state) => state.water);
  const migrateLegacyAppWater = useHydrationStore((state) => state.migrateLegacyAppWater);
  const migrateLegacyTodos = useQuestStore((state) => state.migrateLegacyTodos);
  const needsAuth = requiresRuneAuthGate(auth);
  const unreadableIdentity = ['unsupported', 'corrupt'].includes(runeAuthPhase(auth));

  // Global error instrumentation for debugging route transitions
  useEffect(() => {
    const onError = (e: ErrorEvent) => {
      console.error('[window.error]', e.message, '\n', e.error?.stack || '(no stack)');
    };
    const onRejection = (e: PromiseRejectionEvent) => {
      console.error('[unhandledrejection]', e.reason?.message || e.reason, '\n', e.reason?.stack || '(no stack)');
    };
    window.addEventListener('error', onError);
    window.addEventListener('unhandledrejection', onRejection);
    return () => {
      window.removeEventListener('error', onError);
      window.removeEventListener('unhandledrejection', onRejection);
    };
  }, []);

  useEffect(() => {
    migrateLegacyTodos(todos);
  }, [migrateLegacyTodos, todos]);

  useEffect(() => {
    migrateLegacyAppWater(legacyWater);
  }, [legacyWater, migrateLegacyAppWater]);

  useEffect(() => {
    migrateCredentials().catch(() => {});
  }, []);

  useEffect(() => {
    if (import.meta.env.DEV) {
      installLifeLedgerDevAudit();
    }
    if (!window.location.pathname.endsWith('/life-ledger')) {
      void migrateLifeLedgerFromLocalStorage().catch(() => {});
    }
  }, []);

  // Canonical semantic persistence lifecycle; never observes message hydration.
  useActivityLedgerLifecycle();

  if (needsAuth) {
    return (
      <BrowserRouter basename={import.meta.env.BASE_URL}>
        <Routes>
          <Route path="/login" element={<AuthGate />} />
          <Route path="/reception" element={<Suspense fallback={<PageLoading />}><MoonGateReceptionPage ownerAuthorized={false} /></Suspense>} />
          {/* Existing recovery stays reachable; unreadable identities retain the
              same protected Login presentation instead of offering creation. */}
          <Route path="/recovery" element={unreadableIdentity ? <AuthGate /> : <ErrorBoundary fallback="恢復頁載入失敗"><RuneRecoveryPage /></ErrorBoundary>} />
          <Route path="*" element={<Navigate to="/login" replace />} />
        </Routes>
      </BrowserRouter>
    );
  }

  return <TerminalTextEffectProvider>
    <BrowserRouter basename={import.meta.env.BASE_URL}>
      <Routes>
        {import.meta.env.DEV && <Route path="/__dev/brand-mark" element={<BrandMarkPreview />} />}
        {InteractiveFrostPrototypePage && (
          <Route
            path="/__dev/interactive-frost"
            element={<Suspense fallback={<PageLoading />}><InteractiveFrostPrototypePage /></Suspense>}
          />
        )}
        <Route path="/login" element={auth.authEnabled === false ? <RuneExitedEntry /> : <Navigate to="/" replace />} />
        <Route path="/reception" element={<Suspense fallback={<PageLoading />}><MoonGateReceptionPage ownerAuthorized={runeAuthPhase(auth) === 'unlocked'} /></Suspense>} />
        <Route path="/recovery" element={<ErrorBoundary fallback="恢復頁載入失敗"><RuneRecoveryPage /></ErrorBoundary>} />
        <Route path="/objects" element={<ErrorBoundary fallback="物品檔案載入失敗"><ObjectsLayout><Suspense fallback={null}><ObjectMemoryDashboardPage /></Suspense></ObjectsLayout></ErrorBoundary>} />
        <Route path="/objects/archive" element={<ErrorBoundary fallback="物品檔案載入失敗"><ObjectsLayout><Suspense fallback={null}><ObjectMemoryArchivePage /></Suspense></ObjectsLayout></ErrorBoundary>} />
        <Route path="/objects/:id" element={<ErrorBoundary fallback="物品檔案載入失敗"><ObjectsLayout><Suspense fallback={null}><ObjectMemoryDetailPage /></Suspense></ObjectsLayout></ErrorBoundary>} />
        <Route path="/*" element={(
          <AppShell>
            <TerminalEventRecorder />
            <Routes>
              <Route path="/" element={<RouteErrorBoundary fallback="首頁載入失敗"><HomePage /></RouteErrorBoundary>} />
              <Route path="/music/listen/:trackId" element={<ErrorBoundary fallback="播放頁載入失敗"><Suspense fallback={<PageLoading />}><ImmersiveListeningPage /></Suspense></ErrorBoundary>} />
              <Route path="/music/*" element={<ErrorBoundary fallback="音訊頁載入失敗"><Suspense fallback={<PageLoading />}><Music /></Suspense></ErrorBoundary>} />
              <Route path="/calendar" element={<ErrorBoundary fallback="日曆頁載入失敗"><Suspense fallback={<PageLoading />}><CalendarPage /></Suspense></ErrorBoundary>} />
              <Route path="/calendar/countdowns" element={<ErrorBoundary fallback="倒數頁載入失敗"><Suspense fallback={<PageLoading />}><CountdownsPage /></Suspense></ErrorBoundary>} />
              <Route path="/quests" element={<ErrorBoundary fallback="任務欄載入失敗"><Suspense fallback={<PageLoading />}><QuestPage /></Suspense></ErrorBoundary>} />
              {/* Phase D.1: the 潮軌 entry renders the canonical TideRail page again
                  (the retired /usage dashboard redirect had no navigation owner). */}
              <Route path="/quests/tiderail" element={<ErrorBoundary fallback="潮軌載入失敗"><Suspense fallback={<PageLoading />}><TideRailPage /></Suspense></ErrorBoundary>} />
              <Route path="/tidewatch" element={<ErrorBoundary fallback={t('terminal.loadError')}><Suspense fallback={<PageLoading />}><TidewatchPage /></Suspense></ErrorBoundary>} />
              {/* Phase D.1: the legacy /usage analytics dashboard was retired (no
                  navigation owner); the Utility Island palette owns today-state now. */}
              <Route path="/usage" element={<Navigate to="/" replace />} />
              <Route path="/focus" element={<Navigate to={LEGACY_ROUTE_REDIRECTS['/focus']} replace />} />
              <Route path="/focus/traces" element={<Navigate to={LEGACY_ROUTE_REDIRECTS['/focus/traces']} replace />} />
              <Route path="/works" element={<ErrorBoundary fallback="作品頁載入失敗"><WorksPage /></ErrorBoundary>} />
              <Route path="/inspiration" element={<ErrorBoundary fallback="靈感頁載入失敗"><InspirationPage /></ErrorBoundary>} />
              <Route path="/period" element={<ErrorBoundary fallback="Selene 頁載入失敗"><Suspense fallback={<PageLoading />}><SelenePage /></Suspense></ErrorBoundary>} />
              <Route path="/period/tickets" element={<Navigate to="/period" replace />} />
              <Route path="/health" element={<HealthHubRedirect />} />
              <Route path="/health/*" element={<HealthHubRedirect />} />
              <Route path="/life-rhythm" element={<ErrorBoundary fallback="生活節奏頁載入失敗"><Suspense fallback={<PageLoading />}><LifeRhythmPage /></Suspense></ErrorBoundary>} />
              <Route path="/todo" element={<Navigate to={LEGACY_ROUTE_REDIRECTS['/todo']} replace />} />
              <Route path="/todos" element={<Navigate to={LEGACY_ROUTE_REDIRECTS['/todos']} replace />} />
              <Route path="/chat/journal" element={<Navigate to="/chat" replace />} />
              <Route path="/chat/theme-studio" element={<LegacyStashRedirect openChatStudio />} />
              <Route path="/chat/luna" element={<Navigate to="/chat" replace />} />
              <Route path="/chat" element={<RouteErrorBoundary fallback="聊天頁載入失敗"><Suspense fallback={<PageLoading />}><ChatShell /></Suspense></RouteErrorBoundary>}>
                <Route index element={<ChatEntry />} />
                <Route path="moments" element={<RouteErrorBoundary fallback="朋友圈載入失敗"><ChatMomentsPage /></RouteErrorBoundary>} />
                <Route path="moments/:postId" element={<RouteErrorBoundary fallback="動態詳情載入失敗"><ChatMomentDetailPage /></RouteErrorBoundary>} />
                <Route path=":conversationId" element={<ChatEntry />} />
              </Route>
              <Route path="/clawd" element={<Navigate to={LEGACY_ROUTE_REDIRECTS['/clawd']} replace />} />
              <Route path="/pet-appearance" element={<Navigate to="/settings" replace />} />
              <Route path="/call" element={<ErrorBoundary fallback="通話頁載入失敗"><Suspense fallback={<PageLoading />}><SimulatedCallPage /></Suspense></ErrorBoundary>} />
              <Route path="/settings" element={<ErrorBoundary fallback="設定頁載入失敗"><Suspense fallback={<PageLoading />}><SettingsPage /></Suspense></ErrorBoundary>} />
              <Route path="/settings/*" element={<ErrorBoundary fallback="設定頁載入失敗"><Suspense fallback={<PageLoading />}><SettingsPage /></Suspense></ErrorBoundary>} />
              {/* Phase D: the Tide Ledger product is retired — Moon Dew lives in the Home
                  報備 window and Exchange is the standalone /exchange utility. The legacy
                  ledger URL survives only as a compatibility redirect; no ledger shell is
                  ever rendered. Finance data (moneyTransactions / Life Ledger entries and
                  receipts) is untouched by this retirement. */}
              <Route path="/subscriptions" element={<Navigate to="/" replace />} />
              <Route path="/ledger" element={<LegacyLedgerRedirect />} />
              <Route path="/exchange" element={<ErrorBoundary fallback="換匯頁載入失敗"><Suspense fallback={<PageLoading />}><ExchangePage /></Suspense></ErrorBoundary>} />
              <Route path="/map" element={<ErrorBoundary fallback="Rune Map 載入失敗"><Suspense fallback={<PageLoading />}><RuneMapPage /></Suspense></ErrorBoundary>} />
              <Route path="/everyday-archive" element={<ErrorBoundary fallback="日常檔案載入失敗"><Suspense fallback={<PageLoading />}><EverydayArchivePage /></Suspense></ErrorBoundary>} />
              <Route path="/life-ledger" element={<Navigate to="/everyday-archive" replace />} />
              <Route path="/profile" element={<Navigate to="/chat?openIdentitySettings=1" replace />} />
              <Route path="/diet" element={<Navigate to="/calendar" replace />} />
              <Route path="/stash" element={<LegacyStashRedirect />} />
              <Route path="/moonlex" element={<MoonLexRouteBoundary><Suspense fallback={<PageLoading />}><MoonLexPage /></Suspense></MoonLexRouteBoundary>} />
              <Route path="/moonread/*" element={<LegacyStashRedirect />} />
              <Route path="/reading/*" element={<LegacyStashRedirect />} />
              <Route path="/timekeeper" element={<Navigate to="/calendar?tab=timekeeper" replace />} />
              <Route path="/timeline" element={<ErrorBoundary fallback="時間軸載入失敗"><Suspense fallback={<PageLoading />}><TimelinePage /></Suspense></ErrorBoundary>} />
              <Route path="/gacha" element={<ErrorBoundary fallback="月潮回饋載入失敗"><Suspense fallback={<PageLoading />}><GachaPage /></Suspense></ErrorBoundary>} />
            </Routes>
          </AppShell>
        )} />
      </Routes>
    </BrowserRouter>
  </TerminalTextEffectProvider>;
}
