import { t } from '@/i18n';
import { useLocation } from 'react-router-dom';
import { useAppStore } from '@/store/useAppStore';
import { useState, useEffect, useMemo } from 'react';
import type { ReactNode } from 'react';
import { useUsageStore } from '@/store/useUsageStore';
import { projectUsageRecords } from '@/utils/usageSplit';
import { toLocalDateString } from '@/utils/date';
import { MODULE_LABELS_SHORT, type UsageModuleId } from '@/types/usage';
import { useCheckInStore } from '@/features/tideclock/useCheckInStore';
import { getDailyTotal, useHydrationStore } from '@/store/useHydrationStore';
import { hydrationStatusCopy } from '@/features/home/hydrationStatusCopy';
import { useTideRailStore } from '@/store/useTideRailStore';
import { PairIdentityCapsule } from '@/components/layout/PairIdentityCapsule';
import { ObservatoryStatusContent } from './ObservatoryStatusContent';
import { deriveCheckInDayPresentation } from '@/features/tideclock/checkInDayPresentation';
import './UsageControlPanel.css';
import { BoundaryRules, boundaryLabels, getExceededCopy } from './BoundaryContent';
import { AppAccordion } from '@/components/ui/AppPrimitives';
import { ActivityHeatmap } from '@/components/arc/activity-heatmap/activity-heatmap';

function formatDuration(ms: number): string {
  if (ms <= 0) return '0 分';
  const minutes = Math.round(ms / 60000);
  if (minutes < 60) return `${minutes} 分`;
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return m > 0 ? `${h} 時 ${m} 分` : `${h} 小時`;
}

function formatClockMinutes(ms: number): string {
  const totalMin = Math.floor(ms / 60000);
  const h = Math.floor(totalMin / 60);
  const m = totalMin % 60;
  return `${h}:${String(m).padStart(2, '0')}`;
}

function formatTimer(ms: number): string {
  if (ms <= 0) return '0:00';
  const totalSec = Math.floor(ms / 1000);
  const h = Math.floor(totalSec / 3600);
  const m = Math.floor((totalSec % 3600) / 60);
  const s = totalSec % 60;
  if (h > 0) return `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  return `${m}:${String(s).padStart(2, '0')}`;
}

interface Props {
  showTrigger?: boolean;
  showPairIdentity?: boolean;
  /** Appearance toggle slot — rendered inside capsule ② after the divider. */
  themeSlot?: ReactNode;
  /** Focus capsule slot — rendered between the pair capsule and Daily Status. */
  focusSlot?: ReactNode;
}

export function UsageControlPanel({ showTrigger = true, showPairIdentity = false, themeSlot, focusSlot }: Props) {
  const [now, setNow] = useState(() => Date.now());
  const records = useCheckInStore((s) => s.records);
  const openDailyTide = useTideRailStore((s) => s.openWindow);
  const isOpen = useTideRailStore((s) => s.isWindowOpen);
  const closeDailyTide = useTideRailStore((s) => s.closeWindow);
  const hydrationEntries = useHydrationStore((s) => s.entries);
  const today = toLocalDateString(new Date(now));
  const totalMl = useMemo(() => getDailyTotal(hydrationEntries, today), [hydrationEntries, today]);
  /**
   * Route-scoped copy only. Inside the Selene / period surface the same capsule
   * speaks in the E.V. monitoring register instead of the hydration reminder.
   * The state owner, button, aria-controls and Daily Status panel are unchanged.
   */
  const { pathname } = useLocation();
  const periodSurface = pathname === '/period' || pathname.startsWith('/period/');
  const status = periodSurface ? 'SYSTEM · 生理期同步' : hydrationStatusCopy(totalMl);
  const checkInPresentation = useMemo(
    () => deriveCheckInDayPresentation(records, new Date(now)),
    [records, now],
  );
  useEffect(() => { const timer = window.setInterval(() => setNow(Date.now()), 1000); return () => window.clearInterval(timer); }, []);

  const openFloat = (tab: 'checkin' | 'hydration' | 'usage', trigger: HTMLButtonElement) => {
    window.dispatchEvent(new CustomEvent('today-status-open', { detail: { tab, trigger } }));
    openDailyTide(tab === 'hydration' ? 'hydration' : 'checkin');
  };
  return (
    <div className="usage-ctrl-panel" data-pet-safe-region data-testid="top-utility-island">
      {showTrigger && <div className="usage-ctrl-island-family">
      {showPairIdentity && <PairIdentityCapsule />}
      {focusSlot}
      {/* Capsule ② — Daily Status + appearance toggle. The status copy stays a
          single native button so the existing Daily Status entry/aria contract
          is unchanged; the divider and the toggle are siblings, never nested
          inside it. */}
      <div className="capsule-status" data-testid="capsule-status" data-open={isOpen || undefined}>
        {/* Capsule ② Daily Status entry. Its existing button, state owner and
            interaction contract stay intact; Observatory only changes the static
            inner presentation. */}
        <button type="button" className="usage-ctrl-capsule" data-daily-status-anchor
          aria-label="開啟每日狀態" aria-description={status} aria-haspopup="dialog" aria-expanded={isOpen} aria-controls="daily-status-surface"
          onClick={event => isOpen ? closeDailyTide() : openFloat('hydration', event.currentTarget)} data-boundary-action="inspect" data-testid="top-utility-main">
          <ObservatoryStatusContent
            key={checkInPresentation.dateKey}
            presentation={checkInPresentation}
            status={status}
            label={periodSurface ? 'E.V. MONITOR' : 'DAILY STATUS'}
          />
        </button>
        <div className="capsule-divider" aria-hidden="true" />
        {themeSlot}
      </div></div>}

    </div>
  );
}

export function UsageStatusContent() {
  const language = useAppStore(s => s.language);
  const [now, setNow] = useState(() => Date.now());
  const [selectedUsageDate, setSelectedUsageDate] = useState<string | null>(null);
  const dailyRecords = useUsageStore((s) => s.dailyRecords);
  const currentSession = useUsageStore((s) => s.currentSession);
  const today = toLocalDateString(new Date(now));
  useEffect(() => { const timer = window.setInterval(() => setNow(Date.now()), 1000); return () => window.clearInterval(timer); }, []);
  const projectedRecords = useMemo(() => projectUsageRecords(dailyRecords, currentSession, now), [dailyRecords, currentSession, now]);
  const todayRecord = projectedRecords.find(record => record.dateKey === today);
  const todayTotalMs = todayRecord?.totalDurationMs ?? 0;
  const last7Days = useMemo(() => Array.from({ length: 7 }, (_, index) => {
    const date = new Date(now); date.setDate(date.getDate() - (6 - index));
    const dateKey = toLocalDateString(date);
    return {
      dateKey,
      totalMs: dateKey === today ? todayTotalMs : projectedRecords.find((record) => record.dateKey === dateKey)?.totalDurationMs ?? 0,
    };
  }), [projectedRecords, now, today, todayTotalMs]);
  const boundary = useUsageStore((s) => s.boundary);
  const enforcement = useUsageStore.getState().getEnforcement();
  const lockSettings = { enabled: boundary.rules.dailyLimitMinutes !== null, dailyLimitMinutes: boundary.rules.dailyLimitMinutes ?? 0 };
  const topModules = useMemo(() => todayRecord ? Object.entries(todayRecord.moduleDurationsMs).filter(([, ms]) => ms > 0).sort(([, a], [, b]) => b - a).slice(0, 5) : [], [todayRecord]);
  const limitMs = lockSettings.dailyLimitMinutes * 60000;
  const isOverLimit = enforcement.reliable && lockSettings.enabled && todayTotalMs >= limitMs;

  /* Radial usage clock (Phase 1) — summary semantics only. The ring visualises
     used vs daily limit when a Time Lock limit exists; without one it stays an
     idle track and says so. It never starts/pauses anything. */
  const ringPercent = enforcement.reliable && lockSettings.enabled ? Math.min(100, Math.max(0, (todayTotalMs / limitMs) * 100)) : 0;
  const ringLabel = lockSettings.enabled ? '每日上限' : '今日使用時間';
  const ringCaptionLines = isOverLimit
    ? [getExceededCopy(Math.max(1, Math.floor((todayTotalMs - limitMs) / 60000)))]
    : lockSettings.enabled
      ? [`/ ${formatDuration(limitMs)}`, `剩餘 ${formatDuration(Math.max(0, limitMs-todayTotalMs))}`]
      : ['尚未設定上限'];
  const ringAriaLabel = lockSettings.enabled
    ? `今日使用 ${formatDuration(todayTotalMs)}，每日上限 ${formatDuration(limitMs)}，已用 ${Math.round(ringPercent)}%`
    : `今日使用 ${formatDuration(todayTotalMs)}，尚未設定上限`;

  return <div className="usage-ctrl-content" aria-label={t('routine.status', language)}>

          <div className="usage-ring-block">
            <div
              className={`usage-ring${isOverLimit ? ' is-over' : ''}${lockSettings.enabled ? '' : ' is-unbounded'}`}
              role="img"
              aria-label={enforcement.reliable ? ringAriaLabel : '界限狀態暫時無法可靠確認'}
            >
              <svg viewBox="0 0 128 128" aria-hidden="true" focusable="false">
                <circle className="usage-ring-ticks" cx="64" cy="64" r="60" pathLength={60} />
                <circle className="usage-ring-track" cx="64" cy="64" r="52" />
                <circle
                  className="usage-ring-progress"
                  cx="64" cy="64" r="52"
                  pathLength={100}
                  strokeDasharray={lockSettings.enabled ? `${ringPercent} ${100 - ringPercent}` : '0 100'}
                  transform="rotate(-90 64 64)"
                />
              </svg>
              <div className="usage-ring-center" aria-hidden="true">
                <span className="usage-ring-label">{ringLabel}</span>
                <span className="usage-ring-value">{enforcement.reliable ? formatClockMinutes(todayTotalMs) : '—'}</span>
                <span className="usage-ring-caption">
                  {(enforcement.reliable ? ringCaptionLines : ['狀態暫不可確認']).map((line) => <span key={line}>{line}</span>)}
                </span>
              </div>
            </div>
          </div>

          <p className="boundary-status" data-state={enforcement.reason} role="status">{boundaryLabels[enforcement.reason]}</p>
          <BoundaryRules now={now}/>
          {/* Arc Activity Heatmap is presentation-only. It receives exactly the
              seven real projected records already owned by useUsageStore; no
              wider history, synthetic days, or second aggregation is created. */}
          <AppAccordion
            className="usage-ctrl-accordion"
            id="usage-last-7-days"
            title={t('routine.last7Days', language)}
            summary={`今日 ${formatDuration(todayTotalMs)}`}
          >
            <ActivityHeatmap
              className="usage-activity-heatmap"
              days={last7Days.map(day => ({ date: day.dateKey, count: Math.round(day.totalMs / 60000) }))}
              label="最近七天每日使用分鐘"
              period="最近 7 天"
              unit={{ one: '分鐘', other: '分鐘' }}
              weekStartsOn={1}
              locale="zh-TW"
              selectedDate={selectedUsageDate}
              onSelectDate={setSelectedUsageDate}
            />
          </AppAccordion>

          {/* Top usage — compact ranked summary. Same ranking data as before. */}
          <AppAccordion
            className="usage-ctrl-accordion"
            id="usage-today-record"
            title="今日使用紀錄"
            summary={topModules.length > 0 ? `${topModules.length} 個模組` : '今天尚無使用記錄'}
          >
            <div className="usage-ctrl-modules">
              {topModules.length > 0 ? (
                topModules.map(([modId, ms]) => {
                  const share = todayTotalMs > 0 ? Math.min(1, ms / todayTotalMs) : 0;
                  return (
                    <div key={modId} className="usage-ctrl-module-row">
                      <div className="usage-ctrl-module-head">
                        <span className="usage-ctrl-module-name">{MODULE_LABELS_SHORT[modId as UsageModuleId] ?? modId}</span>
                        <span className="usage-ctrl-module-duration">{formatDuration(ms)}</span>
                      </div>
                      <span className="usage-ctrl-module-share" aria-hidden="true">
                        <span className="usage-ctrl-module-share-fill" style={{ width: `${Math.round(share * 100)}%` }} />
                      </span>
                    </div>
                  );
                })
              ) : (
                <div className="usage-ctrl-empty">今天尚無使用記錄</div>
              )}
            </div>
          </AppAccordion>
    </div>;
}
