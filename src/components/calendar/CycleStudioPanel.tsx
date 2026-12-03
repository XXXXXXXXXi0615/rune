import { useId, useState } from 'react';
import { AppIcon } from '@/components/icons/AppIcon';
import { RuneSwitch } from '@/components/ui/rune';
import { CYCLE_PHASES, cycleDateKey, type CycleMark, type CycleStudio } from '@/features/calendar/cycleStudioModel';
import { PERIOD_MOODS, isOngoingPeriod, listOngoingPeriods, periodDisplayRange, type PeriodRecord } from '@/utils/periodStorage';
import './CycleStudioPanel.css';

export function CycleDayMarks({ marks }: { marks: readonly CycleMark[] }) {
  if (!marks.length) return null;
  return (
    <span className="cycle-day-marks" aria-hidden="true">
      {marks.map(mark => <i key={mark.label} data-cycle-mark={mark.phase} data-actual={mark.actual || undefined} />)}
    </span>
  );
}

const unavailableCopy = {
  insufficient: '尚無足夠資料。至少需要三次可作為週期依據的經期開始紀錄（點滴或無經量不計入），才能估算下次經期。',
  irregular: '近期週期長度變動較大，暫無估算',
  overdue: '上次估算已過期，等待新紀錄',
} as const;

const RECENT_RECORDS = 2;

function dateRange(start: string, end: string) {
  return start === end ? start : `${start} – ${end}`;
}

export function CycleStudioPanel({ studio, showPredictions, onTogglePredictions, onEdit, onEnd }: {
  studio: CycleStudio;
  showPredictions: boolean;
  onTogglePredictions: (show: boolean) => void;
  onEdit: (record: PeriodRecord | null) => void;
  onEnd?: (record: PeriodRecord) => void;
}) {
  const [showAll, setShowAll] = useState(false);
  const historyId = useId();
  const settingsId = useId();
  const visibleRecords = showAll ? studio.records : studio.records.slice(0, RECENT_RECORDS);

  return (
    <div className="cycle-studio" data-testid="cycle-studio-panel">
      <div className="cycle-scroll">
        <section>
          <h3>下次經期預估</h3>
          <p className="cycle-estimate" aria-live="polite" data-testid="cycle-studio-estimate">{!showPredictions
            ? '已隱藏預測'
            : studio.status === 'estimate' && studio.next
              ? dateRange(cycleDateKey(studio.next.start), cycleDateKey(studio.next.end))
              : studio.status !== 'estimate' && unavailableCopy[studio.status]}</p>
          <p className="cycle-note">週期推測僅供個人記錄參考，不能作為可靠避孕或醫療判斷依據。</p>
        </section>

        <div className="cycle-actions">
          <button type="button" className="cycle-action cycle-add" data-testid="cycle-studio-add" onClick={() => onEdit(null)}>
            <AppIcon name="plus" size={16} />新增紀錄
          </button>
          {listOngoingPeriods(studio.records).length > 1 && (
            <p className="cycle-note" role="status" data-testid="cycle-studio-multiple-ongoing">
              發現多筆進行中的紀錄。請先結束或編輯多餘的紀錄，系統不會自動刪除。
            </p>
          )}
        </div>

        <section className="cycle-history">
          <div className="cycle-history-heading">
            <h3>{showAll ? '歷史經期紀錄' : '最近經期紀錄'}</h3>
            {studio.records.length > RECENT_RECORDS &&
              <button type="button" className="cycle-action cycle-history-toggle"
                aria-expanded={showAll} aria-controls={historyId} onClick={() => setShowAll(value => !value)}>
                {showAll ? '收合紀錄' : '查看全部'}
              </button>}
          </div>
          {studio.records.length === 0
            ? <p className="cycle-note">尚無紀錄</p>
            : <ul className="cycle-records" id={historyId} data-testid="cycle-studio-records">
              {visibleRecords.map(record => {
                const dates = periodDisplayRange(record);
                const mood = PERIOD_MOODS.find(item => item.key === record.mood)?.label;
                const details = [record.flowLevel && `經量：${record.flowLevel}`, mood && `情緒：${mood}`].filter(Boolean).join(' · ');
                const ongoing = isOngoingPeriod(record);
                return (
                  <li key={record.id} className={ongoing ? 'cycle-record-item is-ongoing' : 'cycle-record-item'}>
                    <button type="button" className="cycle-action cycle-record" data-testid={`cycle-studio-edit-${record.id}`} aria-label={`編輯紀錄 ${dates}`} onClick={() => onEdit(record)}>
                      <span><strong>{dates}</strong>{details && <small>{details}</small>}</span>
                      <span>編輯</span>
                    </button>
                    {ongoing && onEnd && (
                      <button type="button" className="cycle-action cycle-end" data-testid={`cycle-studio-end-${record.id}`} onClick={() => onEnd(record)}>
                        結束這次經期
                      </button>
                    )}
                  </li>
                );
              })}
            </ul>}
        </section>

        <details className="cycle-settings" data-testid="cycle-studio-settings">
          <summary id={settingsId}>預測設置與圖例</summary>
          <div className="cycle-setting">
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
                    {range && <small className="cycle-phase-date">{dateRange(cycleDateKey(range.start), cycleDateKey(range.end))}</small>}
                  </li>
                );
              })}
            </ul>
            <p className="cycle-key">
              <span><i data-cycle-mark="menstruation" data-actual="true" aria-hidden="true" />實線：實際紀錄</span>
              <span><i data-cycle-mark="menstruation" aria-hidden="true" />虛線：系統預測</span>
            </p>
            <p className="cycle-note">月經期與卵泡期可以重疊。</p>
          </section>
        </details>
      </div>
    </div>
  );
}
