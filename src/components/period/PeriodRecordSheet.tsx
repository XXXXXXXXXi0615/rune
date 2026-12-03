import { useEffect, useMemo, useRef, useState } from 'react';
import {
  createPeriodRecord, deletePeriodRecord, isFuturePeriodDate, isOngoingPeriod,
  listOngoingPeriods, loadPeriodRecords, PeriodRecordConflictError, savePeriodRecord,
  validatePeriodBounds, type PeriodMood, type PeriodRecord,
} from '@/utils/periodStorage';
import { CalendarCreateSheet } from '@/components/calendar/CalendarCreateSheet';
import { PeriodFlowOrbSelector } from '@/components/period/PeriodFlowOrbSelector';
import { PeriodMoodSlider } from '@/components/period/PeriodMoodSlider';
import { DateWheelPicker } from '@/components/ui/DateWheelPicker';
import { PickerField } from '@/components/ui/PickerField';
import { formatDateLabel } from '@/components/ui/pickerUtils';
import { localDateKey } from '@/utils/date';
import { useToastStore } from '@/store/useToastStore';
import '@/styles/period-composer.css';

type DuplicateChoice = 'update-existing' | 'force-create' | 'merge-edit' | 'keep-both';
type DateTarget = 'start' | 'end';
export type PeriodRecordIntent = 'edit' | 'end';

export function PeriodRecordSheet({ open, date, record, intent = 'edit', onClose, onChanged }: {
  open: boolean;
  date: string;
  record?: PeriodRecord | null;
  intent?: PeriodRecordIntent;
  onClose: () => void;
  onChanged: (records: PeriodRecord[]) => void;
}) {
  const today = localDateKey();
  const defaultStart = date && date <= today ? date : today;
  const [startDate, setStartDate] = useState(defaultStart);
  const [endDate, setEndDate] = useState<string | null>(null);
  const [ended, setEnded] = useState(false);
  const [flowLevel, setFlowLevel] = useState('');
  const [mood, setMood] = useState<PeriodMood | undefined>();
  const [error, setError] = useState('');
  const [duplicate, setDuplicate] = useState<PeriodRecord | null>(null);
  const [deleteConfirm, setDeleteConfirm] = useState(false);
  const [datePickerTarget, setDatePickerTarget] = useState<DateTarget | null>(null);
  const [triggerRect, setTriggerRect] = useState<DOMRect | undefined>();
  const startDateRef = useRef<HTMLButtonElement>(null);
  const endDateRef = useRef<HTMLButtonElement>(null);
  const showToast = useToastStore(state => state.showToast);
  const ending = Boolean(record && intent === 'end');

  useEffect(() => {
    if (!open) return;
    const start = record?.startDate ?? (date && date <= today ? date : today);
    const existingEnd = record && !isOngoingPeriod(record) ? record.endDate ?? null : null;
    setStartDate(start);
    if (ending) {
      const lastBleed = !existingEnd || existingEnd > today ? today : existingEnd;
      const safeEnd = lastBleed < start ? start : lastBleed;
      setEndDate(safeEnd);
      setEnded(true);
    } else {
      setEndDate(existingEnd);
      setEnded(Boolean(existingEnd));
    }
    setFlowLevel(record?.flowLevel ?? '');
    setMood(record?.mood);
    setError(''); setDuplicate(null); setDeleteConfirm(false);
    setDatePickerTarget(null);
  }, [date, ending, open, record, today]);

  const resolvedEnd = ended ? (endDate ?? today) : null;
  const baseline = {
    startDate: record?.startDate ?? defaultStart,
    endDate: ending ? (record && !isOngoingPeriod(record) ? record.endDate ?? today : today) : (record && !isOngoingPeriod(record) ? record.endDate ?? null : null),
    flowLevel: record?.flowLevel ?? '',
    mood: record?.mood,
    ended: ending ? true : Boolean(record && !isOngoingPeriod(record)),
  };
  const dirty = useMemo(() => JSON.stringify({ startDate, endDate: resolvedEnd, flowLevel, mood, ended }) !== JSON.stringify({
    startDate: baseline.startDate, endDate: ending ? resolvedEnd : baseline.endDate, flowLevel: baseline.flowLevel, mood: baseline.mood, ended: baseline.ended,
  }), [baseline.endDate, baseline.ended, baseline.flowLevel, baseline.mood, baseline.startDate, ended, ending, flowLevel, mood, resolvedEnd, startDate]);

  if (!open) return null;

  const validate = () => {
    if (isFuturePeriodDate(startDate, today)) return '開始日期不能是未來';
    const end = ended ? (endDate ?? today) : null;
    if (ended && isFuturePeriodDate(end ?? '', today)) return '結束日期不能是未來';
    return validatePeriodBounds(startDate, end);
  };
  const finish = () => {
    const next = loadPeriodRecords();
    window.dispatchEvent(new CustomEvent('period-records-updated'));
    onChanged(next);
    onClose();
  };
  const commit = (choice?: DuplicateChoice) => {
    const validation = validate();
    if (validation) { setError(validation); return; }
    const nextEnd = ended ? (endDate ?? today) : null;
    if (!record && nextEnd == null) {
      const existing = listOngoingPeriods(loadPeriodRecords());
      if (existing.length) {
        setError('已有進行中的經期紀錄。先結束或編輯它，再記新的。');
        return;
      }
    }
    const records = loadPeriodRecords();
    const collision = records.find((item) => item.startDate === startDate && (item.endDate ?? null) === nextEnd && item.id !== record?.id);
    if (collision && !choice && nextEnd != null) { setDuplicate(collision); return; }
    const next = { startDate, endDate: nextEnd, flowLevel, mood, tideLevel: record?.tideLevel ?? '平潮' };
    let committed: PeriodRecord | null = null;
    try {
      if (choice === 'update-existing' && collision) savePeriodRecord({ ...collision, ...next });
      else if (choice === 'merge-edit' && collision && record) { savePeriodRecord({ ...collision, ...next }); deletePeriodRecord(record.id); }
      else if (record) savePeriodRecord({ ...record, ...next });
      else {
        const created = createPeriodRecord(startDate, nextEnd, [], '', mood, '平潮', flowLevel);
        savePeriodRecord(created);
        committed = created;
      }
    } catch (err) {
      if (err instanceof PeriodRecordConflictError) {
        setError('已有進行中的經期紀錄。先結束或編輯它，再記新的。');
        return;
      }
      setError(err instanceof Error ? err.message : '無法儲存這筆紀錄');
      return;
    }
    showToast(committed ? '已經替你記下了' : ending ? '已經替你記下結束日' : '已經替你更新了');
    finish();
  };
  const remove = () => {
    if (!record) return;
    deletePeriodRecord(record.id);
    showToast('已刪除這筆紀錄');
    finish();
  };

  const dateInvalid = Boolean(validate());
  const openDatePicker = (target: DateTarget) => {
    setTriggerRect((target === 'start' ? startDateRef.current : endDateRef.current)?.getBoundingClientRect());
    setDatePickerTarget(target);
  };
  const applyDate = (nextDate: string, target: DateTarget) => {
    if (isFuturePeriodDate(nextDate, today)) {
      setError(target === 'end' ? '結束日期不能是未來' : '開始日期不能是未來');
      return;
    }
    const nextStart = target === 'start' ? nextDate : startDate;
    const nextEnd = target === 'end' ? nextDate : (ended ? endDate ?? today : null);
    if (target === 'end') { setEndDate(nextDate); setEnded(true); }
    else setStartDate(nextDate);
    setError(validatePeriodBounds(nextStart, nextEnd) ?? (isFuturePeriodDate(nextStart, today) ? '開始日期不能是未來' : ''));
    setDatePickerTarget(null);
  };

  const title = ending ? 'Selene · 結束這次' : record ? 'Selene · 編輯紀錄' : 'Selene · 記一下';
  const confirmLabel = ending ? '確認結束' : (record || ended) ? '儲存' : '記錄開始';

  return (
    <CalendarCreateSheet
      isOpen
      onClose={onClose}
      onConfirm={() => commit()}
      typeLabel="Selene"
      title={title}
      subtitle={ending ? '選實際結束的那一天就好。' : record ? '慢慢改，不用急。' : '今天的身體，記一下就好。'}
      confirmLabel={confirmLabel}
      confirmDisabled={dateInvalid || (Boolean(record) && !ending && !dirty)}
      dirty={dirty}
      showClose
      testId="period-record-sheet"
      className="period-composer"
    >
      {duplicate && (
        <div className="pc-duplicate" role="alert">
          <p>{record ? '已有另一筆相同日期範圍的紀錄。' : '已存在相同日期範圍的紀錄。'}</p>
          <div className="pc-duplicate-actions">
            {record ? (
              <>
                <button type="button" className="cal-create-confirm-btn" onClick={() => commit('merge-edit')}>合併並更新</button>
                <button type="button" className="cal-create-cancel-btn" onClick={() => commit('keep-both')}>保留兩筆</button>
              </>
            ) : (
              <>
                <button type="button" className="cal-create-confirm-btn" onClick={() => commit('update-existing')}>更新原紀錄</button>
                <button type="button" className="cal-create-cancel-btn" onClick={() => commit('force-create')}>仍然新增</button>
              </>
            )}
            <button type="button" className="cal-create-cancel-btn" onClick={() => setDuplicate(null)}>取消</button>
          </div>
        </div>
      )}

      {ending ? (
        <div className="pc-section">
          <span className="pc-label" id="pc-end-label">最後出血日</span>
          <p className="pc-note">選實際結束的那一天。可以改，但不能早於開始或晚於今天。</p>
          <PickerField label="最後出血日" value={formatDateLabel(endDate ?? today)} onOpen={() => openDatePicker('end')} expanded={datePickerTarget === 'end'} buttonRef={endDateRef} />
        </div>
      ) : (
        <>
          <div className="pc-section">
            <span className="pc-label" id="pc-date-label">日期</span>
            <div className="pc-date-row" role="group" aria-labelledby="pc-date-label">
              <PickerField label="開始日期" value={formatDateLabel(startDate)} onOpen={() => openDatePicker('start')} expanded={datePickerTarget === 'start'} buttonRef={startDateRef} />
              {ended && (
                <>
                  <span className="pc-date-arrow" aria-hidden="true">→</span>
                  <PickerField label="結束日期" value={formatDateLabel(endDate ?? today)} onOpen={() => openDatePicker('end')} expanded={datePickerTarget === 'end'} buttonRef={endDateRef} />
                </>
              )}
            </div>
            {!record && (
              <label className="pc-switch">
                <span className="pc-switch-label">這次已經結束</span>
                <input
                  type="checkbox"
                  data-testid="period-ended-toggle"
                  checked={ended}
                  onChange={(event) => {
                    const next = event.currentTarget.checked;
                    setEnded(next);
                    if (next && !endDate) setEndDate(today < startDate ? startDate : today);
                    if (!next) setEndDate(null);
                    setError('');
                  }}
                />
                <span className="pc-switch-track" aria-hidden="true"><span className="pc-switch-knob" /></span>
              </label>
            )}
            {record && isOngoingPeriod(record) && (
              <label className="pc-switch">
                <span className="pc-switch-label">這次已經結束</span>
                <input
                  type="checkbox"
                  data-testid="period-ended-toggle"
                  checked={ended}
                  onChange={(event) => {
                    const next = event.currentTarget.checked;
                    setEnded(next);
                    if (next && !endDate) setEndDate(today < startDate ? startDate : today);
                    if (!next) setEndDate(null);
                    setError('');
                  }}
                />
                <span className="pc-switch-track" aria-hidden="true"><span className="pc-switch-knob" /></span>
              </label>
            )}
            {!ended && <p className="pc-note">還在這次裡的話，結束日不用填。</p>}
          </div>

          <div className="pc-section">
            <span className="pc-label" id="pc-flow-label">量感</span>
            <PeriodFlowOrbSelector value={flowLevel} onChange={setFlowLevel} label="量感" labelledBy="pc-flow-label" />
          </div>

          <div className="pc-section">
            <span className="pc-label" id="pc-mood-label">心緒刻度</span>
            <PeriodMoodSlider value={mood} onChange={setMood} label="心緒刻度" labelledBy="pc-mood-label" />
            <p className="pc-note">量感與心緒是這一次的整體感覺。</p>
          </div>
        </>
      )}

      {!ending && record && (
        <div className="pc-delete-zone">
          {deleteConfirm ? (
            <div className="pc-delete-confirm" role="alert">
              <span>刪掉這筆紀錄？</span>
              <button type="button" className="pc-delete-confirm-btn" onClick={remove}>確認刪除</button>
              <button type="button" className="pc-delete-keep-btn" onClick={() => setDeleteConfirm(false)}>保留</button>
            </div>
          ) : (
            <button type="button" className="pc-delete-link" onClick={() => setDeleteConfirm(true)}>
              刪除這筆紀錄
            </button>
          )}
        </div>
      )}

      <DateWheelPicker
        isOpen={datePickerTarget !== null}
        value={datePickerTarget === 'end' ? (endDate ?? today) : startDate}
        title={datePickerTarget === 'end' ? (ending ? '選擇最後出血日' : '選擇結束日期') : '選擇開始日期'}
        triggerRect={triggerRect}
        onConfirm={(nextDate) => applyDate(nextDate, datePickerTarget ?? 'start')}
        onCancel={() => setDatePickerTarget(null)}
      />

      {error && <p role="alert" className="pc-error">{error}</p>}
    </CalendarCreateSheet>
  );
}
