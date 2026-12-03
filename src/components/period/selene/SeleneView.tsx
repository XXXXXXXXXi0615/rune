import { useId, useMemo, useState } from 'react';
import { AppIcon } from '@/components/icons/AppIcon';
import { RuneSwitch } from '@/components/ui/rune';
import { CYCLE_PHASES, cycleDateKey, type CycleStudio } from '@/features/calendar/cycleStudioModel';
import type { PeriodRecord } from '@/utils/periodStorage';
import { listOngoingPeriods } from '@/utils/periodStorage';
import { localDateKey } from '@/utils/date';
import {
  buildSeleneOverviewMetrics,
  formatSeleneOverviewCopy,
  selenePrivacyText,
  type SeleneMetricCopy,
} from '@/features/period/seleneOverviewMetrics';
import './selene.css';

const PRIVACY_KEY = 'lunartide_selene_privacy_v1';

const estimateCopy = {
  insufficient: '再記幾次開始日期，就能給你更穩定的預估。',
  irregular: '這幾次節奏不太穩定，先不預估。',
  overdue: '上次的預估已過期，等你記下新的開始。',
} as const;

function dateRange(start: string, end: string) {
  return start === end ? start : `${start} – ${end}`;
}

function shortDate(key: string) {
  const [, month, day] = key.split('-');
  return month && day ? `${Number(month)}月${Number(day)}日` : key;
}

function shortDateRange(start: string, end: string) {
  return start === end ? shortDate(start) : `${shortDate(start)} – ${shortDate(end)}`;
}

function MaskedText({
  value,
  privacy,
  className,
  testId,
}: {
  value: string;
  privacy: boolean;
  className?: string;
  testId?: string;
}) {
  const visible = selenePrivacyText(value, privacy);
  return (
    <span className={className} data-testid={testId}>
      <span className={privacy ? 'selene-redacted' : 'selene-mask'}>{visible}</span>
    </span>
  );
}

/** Display-only split of already-formatted copy. Does not change metric values. */
function splitMetricValue(value: string): { prefix?: string; amount: string; unit: string } | null {
  const prefixed = /^第 (\d+) 天$/.exec(value);
  if (prefixed) return { prefix: '第', amount: prefixed[1], unit: '天' };
  const plain = /^(\d+) (天|筆)$/.exec(value);
  if (plain) return { amount: plain[1], unit: plain[2] };
  return null;
}

function MetricValue({ value, privacy }: { value: string; privacy: boolean }) {
  if (privacy) return <MaskedText value={value} privacy />;
  const parts = splitMetricValue(value);
  if (!parts) return <MaskedText value={value} privacy={false} />;
  return (
    <span className="selene-metric-reading">
      {parts.prefix ? <><span className="selene-metric-prefix">{parts.prefix}</span>{' '}</> : null}
      <span className="selene-metric-amount">{parts.amount}</span>
      {' '}
      <span className="selene-metric-unit">{parts.unit}</span>
    </span>
  );
}

function MetricCell({ item, privacy, testId }: { item: SeleneMetricCopy; privacy: boolean; testId: string }) {
  const showAccent = !privacy && !item.empty && Boolean(splitMetricValue(item.value));
  return (
    <div className={`selene-metric${item.empty ? ' is-empty' : ''}`} data-testid={testId}>
      <p className="selene-metric-label">{item.label}</p>
      <p className="selene-metric-value">
        <MetricValue value={item.value} privacy={privacy} />
      </p>
      {showAccent ? <span className="selene-metric-accent" aria-hidden="true" /> : null}
      {item.detail ? (
        <p className="selene-metric-detail">
          <MaskedText value={item.detail} privacy={privacy} />
        </p>
      ) : null}
    </div>
  );
}

export function SeleneView({ studio, storageError, onRetry, showPredictions, onTogglePredictions, onEdit, onEnd, onBack, onRecordsChange: _onRecordsChange, pageMode = false }: {
  studio: CycleStudio | null;
  storageError: boolean;
  onRetry: () => void;
  showPredictions: boolean;
  onTogglePredictions: (show: boolean) => void;
  onEdit: (record: PeriodRecord | null) => void;
  onEnd: (record: PeriodRecord) => void;
  onBack: () => void;
  /** Retained for the retired CycleStudio popover harness; the route page has no
   *  inline record list, so nothing emits through it any more. */
  onRecordsChange?: (records: PeriodRecord[]) => void;
  pageMode?: boolean;
}) {
  const [privacy, setPrivacy] = useState(() => localStorage.getItem(PRIVACY_KEY) === '1');
  const [moreOpen, setMoreOpen] = useState(false);
  const moreId = useId();
  const overviewId = useId();
  const episodeId = useId();
  const today = localDateKey();

  const togglePrivacy = () => {
    const next = !privacy;
    setPrivacy(next);
    localStorage.setItem(PRIVACY_KEY, next ? '1' : '0');
  };

  const records = studio?.records ?? [];
  const ongoingList = listOngoingPeriods(records);
  const ongoing = ongoingList[0] ?? null;
  const stateCopy = ongoing ? '記錄中'
    : records.length === 0 ? '等待記錄'
      : studio?.status === 'insufficient' ? '還在熟悉你的節奏'
        : '本次已結束';
  const lastStart = (ongoing ?? records[0])?.startDate ?? null;
  const estimate = !showPredictions ? '已隱藏預測'
    : studio?.status === 'estimate' && studio.next
      ? shortDateRange(cycleDateKey(studio.next.start), cycleDateKey(studio.next.end))
      : studio && studio.status !== 'estimate' ? estimateCopy[studio.status] : '';

  const metricCopy = useMemo(
    () => formatSeleneOverviewCopy(buildSeleneOverviewMetrics({ records, today })),
    [records, today],
  );

  return (
    <div className={`selene${pageMode ? ' selene--page' : ''}`} data-testid="cycle-studio-panel" data-private={privacy || undefined}>
      <header className="selene-header">
        <button type="button" className="selene-icon-btn" aria-label="返回 Rune" onClick={onBack}>
          <AppIcon name="arrowLeft" size={18} />
        </button>
        <div className="selene-title-block">
          <h1 className="selene-title">Selene</h1>
          <p className="selene-subtitle">輕輕記下身體的月相</p>
        </div>
        <button
          type="button"
          className="selene-icon-btn"
          aria-label="隱私遮罩"
          aria-pressed={privacy}
          onClick={togglePrivacy}
        >
          <AppIcon name="circleSlash" size={17} />
        </button>
        <button
          type="button"
          className="selene-icon-btn"
          aria-label="更多"
          aria-expanded={moreOpen}
          aria-controls={moreId}
          onClick={() => setMoreOpen(value => !value)}
        >
          <AppIcon name="moreHorizontal" size={18} />
        </button>
      </header>

      <div className="selene-scroll cycle-scroll">
        {storageError ? (
          <div className="selene-error" role="alert">
            <p>紀錄暫時讀不到。</p>
            <p className="selene-error-note">資料沒有被更動。重試一次看看。</p>
            <button type="button" className="selene-cta" onClick={onRetry}>重試</button>
          </div>
        ) : !studio ? (
          <div className="selene-skeleton" role="status" aria-label="載入中">
            <div className="selene-skeleton-card" />
            <div className="selene-skeleton-row" />
            <div className="selene-skeleton-row" />
            <div className="selene-skeleton-row" />
          </div>
        ) : (
          <>
            <section id={moreId} className="selene-more" hidden={!moreOpen} data-testid="cycle-studio-settings">
              <div className="selene-setting">
                <span>顯示週期預測</span>
                <RuneSwitch label="顯示週期預測" checked={showPredictions} onChange={onTogglePredictions} />
              </div>
              <section aria-label="週期階段圖例">
                <ul className="cycle-phase-list">
                  {CYCLE_PHASES.map(phase => {
                    const range = showPredictions ? studio.ranges.find(item => item.phase === phase.id) : undefined;
                    return (
                      <li key={phase.id}>
                        <span><i data-cycle-mark={phase.id} aria-hidden="true" />{phase.label}</span>
                        {range && <small className="cycle-phase-date"><MaskedText value={dateRange(cycleDateKey(range.start), cycleDateKey(range.end))} privacy={privacy} /></small>}
                      </li>
                    );
                  })}
                </ul>
                <p className="cycle-key">
                  <span><i data-cycle-mark="menstruation" data-actual="true" aria-hidden="true" />實線：實際紀錄</span>
                  <span><i data-cycle-mark="menstruation" aria-hidden="true" />虛線：系統預測</span>
                </p>
                <p className="selene-more-note">月經期與卵泡期可以重疊。</p>
              </section>
              <details className="selene-disclaimer">
                <summary>關於預估</summary>
                <p>週期推測僅供個人記錄參考，不能作為可靠避孕或醫療判斷依據。</p>
              </details>
            </section>

            <section className="selene-overview" aria-live="polite">
              <p className="selene-state">{stateCopy}</p>

              {ongoingList.length > 1 && (
                <p className="selene-warning" role="status" data-testid="cycle-studio-multiple-ongoing">
                  發現多筆進行中的紀錄。先結束或編輯多餘的紀錄，系統不會自動刪除。
                </p>
              )}

              <section className="selene-group" aria-labelledby={overviewId}>
                <h2 id={overviewId} className="selene-group-label">當前概覽</h2>
                <div
                  className="selene-metrics"
                  role="group"
                  aria-label={privacy ? '隱私遮罩已開啟，數值已隱藏' : '當前數值概覽'}
                >
                  <MetricCell item={metricCopy.ongoing} privacy={privacy} testId="selene-metric-ongoing" />
                  <MetricCell item={metricCopy.lastCompleted} privacy={privacy} testId="selene-metric-completed" />
                  <MetricCell item={metricCopy.referenceInterval} privacy={privacy} testId="selene-metric-interval" />
                  <MetricCell item={metricCopy.recordCount} privacy={privacy} testId="selene-metric-count" />
                </div>
              </section>

              <section className="selene-group" aria-labelledby={episodeId}>
                <h2 id={episodeId} className="selene-group-label">紀錄資訊</h2>
                <dl className="selene-facts">
                  <div>
                    <dt>{ongoing ? '本次開始' : '上次開始'}</dt>
                    <dd>
                      <MaskedText value={lastStart ?? '—'} privacy={privacy} />
                    </dd>
                  </div>
                  <div>
                    <dt>下次預估</dt>
                    <dd className="is-long">
                      <MaskedText value={estimate} privacy={privacy} testId="cycle-studio-estimate" />
                    </dd>
                  </div>
                </dl>
              </section>

              <div className="selene-cta-row">
                <button
                  type="button"
                  className="selene-cta"
                  data-testid="cycle-studio-add"
                  onClick={event => { event.currentTarget.focus({ preventScroll: true }); if (ongoing) onEnd(ongoing); else onEdit(null); }}
                >
                  {ongoing ? '結束這次' : <><AppIcon name="plus" size={15} />記一下</>}
                </button>
                {ongoing ? (
                  <button
                    type="button"
                    className="selene-cta selene-cta--ghost"
                    data-testid="cycle-studio-edit-ongoing"
                    onClick={event => { event.currentTarget.focus({ preventScroll: true }); onEdit(ongoing); }}
                  >
                    補充狀態
                  </button>
                ) : records.length > 0 ? (
                  <button
                    type="button"
                    className="selene-mini-action"
                    data-testid="cycle-studio-edit-last"
                    onClick={event => { event.currentTarget.focus({ preventScroll: true }); onEdit(records[0]); }}
                  >
                    編輯上次
                  </button>
                ) : null}
              </div>
            </section>
          </>
        )}
      </div>
    </div>
  );
}
