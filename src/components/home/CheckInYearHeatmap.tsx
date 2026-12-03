import { t } from '@/i18n';
import { useId, useMemo, useRef, useState, useEffect, type CSSProperties } from 'react';
import { motion, useReducedMotion } from 'framer-motion';
import type { CheckInRecord } from '@/features/tideclock/types';
import { toLocalDateString } from '@/utils/date';
import { useDailyMoodStore } from '@/store/useDailyMoodStore';
import { buildCheckInMonth, getCellState, checkInStartDate, isReported, readCheckInWeekStart, checkInHeatmapStatus, checkInHistoryTime, heatmapDateLabel, indexCheckInRecords } from '@/features/home/checkInHeatmap';
import './CheckInYearHeatmap.css';

/** Presentation-only weekday labels, rotated by the same week-start preference the date grid uses. */
const WEEKDAY_LABELS = {
  0: ['日', '一', '二', '三', '四', '五', '六'],
  1: ['一', '二', '三', '四', '五', '六', '日'],
} as const;

/** Presentation padding to a fixed six-week year overview; buildCheckInMonth stays the single date source. */
const YEAR_CELLS = 42;

export function CheckInYearHeatmap({ records, now, selectedDate, onSelect, onYearChange }: {
  records: readonly CheckInRecord[]; now: Date; selectedDate: string | null;
  onSelect: (dateKey: string) => void; onYearChange: () => boolean;
}) {
  const todayKey = toLocalDateString(now);
  const [view, setView] = useState<'month' | 'year'>('month');
  const [period, setPeriod] = useState(() => new Date(now.getFullYear(), now.getMonth(), 1));
  const [activeDate, setActiveDate] = useState(todayKey);
  const [preview, setPreview] = useState<string | null>(null);
  const [direction, setDirection] = useState(1);
  const reduced = useReducedMotion();
  const weekStart = readCheckInWeekStart();
  const weekdayLabels = WEEKDAY_LABELS[weekStart];
  const year = period.getFullYear(), month = period.getMonth();
  const days = useMemo(() => buildCheckInMonth(year, month, weekStart), [year, month, weekStart]);
  const yearMonths = useMemo(() => Array.from({ length: 12 }, (_, m) => {
    const cells = buildCheckInMonth(year, m, weekStart);
    while (cells.length < YEAR_CELLS) cells.push(null);
    return cells;
  }), [year, weekStart]);
  const index = useMemo(() => indexCheckInRecords(records), [records]);
  const start = useMemo(() => checkInStartDate(records), [records]);
  const moods = useDailyMoodStore(s => s.moods);
  const buttons = useRef(new Map<string, HTMLButtonElement>());
  const detailRef = useRef<HTMLElement | null>(null);
  /** D6: only a user-initiated date selection may pull the detail card into view. */
  const pendingDetailScroll = useRef(false);
  const longPress = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pressed = useRef(false);
  const pressOrigin = useRef({ x: 0, y: 0 });
  const [activeMonth, setActiveMonth] = useState(now.getMonth());
  const detailId = useId(), tooltipId = useId();
  const focusDate = days.includes(activeDate) ? activeDate : days.find((key): key is string => !!key) ?? todayKey;
  useEffect(() => () => { if (longPress.current) clearTimeout(longPress.current); }, []);
  useEffect(() => {
    if (!pendingDetailScroll.current || !selectedDate) return;
    pendingDetailScroll.current = false;
    const detail = detailRef.current;
    if (!detail) return;
    const scroller = detail.closest<HTMLElement>('.dt-dock-body');
    if (!scroller) return;
    const detailBox = detail.getBoundingClientRect();
    const scrollerBox = scroller.getBoundingClientRect();
    if (detailBox.top >= scrollerBox.top && detailBox.bottom <= scrollerBox.bottom) return;
    const delta = detailBox.bottom > scrollerBox.bottom
      ? detailBox.bottom - scrollerBox.bottom + 8
      : detailBox.top - scrollerBox.top - 8;
    scroller.scrollTop += delta;
  }, [selectedDate]);
  const change = (amount: number) => {
    if (!onYearChange()) return;
    pendingDetailScroll.current = false;
    setDirection(amount); setPreview(null);
    setPeriod(new Date(year + (view === 'year' ? amount : 0), month + (view === 'month' ? amount : 0), 1));
  };
  const selectMonth = (value: number) => {
    if (!onYearChange()) return;
    pendingDetailScroll.current = false;
    setPeriod(new Date(year, value, 1)); setView('month'); setPreview(null);
    requestAnimationFrame(() => buttons.current.values().next().value?.focus({ preventScroll: true }));
  };
  /** User date selection: mark the scroll intent before the parent-owned selection changes. */
  const selectDate = (key: string) => { pendingDetailScroll.current = true; onSelect(key); };
  const statusLabel = (key: string) => {
    const state = getCellState(key, todayKey, start, index.get(key));
    return state === 'beforeStart' ? t('checkin.beforeStart', 'zh-TW') : isReported(index.get(key)) && key <= todayKey ? t('checkin.done', 'zh-TW') : key > todayKey ? t('checkin.upcoming', 'zh-TW') : key === todayKey ? t('checkin.todayPending', 'zh-TW') : t('checkin.missed', 'zh-TW');
  };
  const pixelClass = (key: string) => `rh-pixel is-${getCellState(key, todayKey, start, index.get(key))}${isReported(index.get(key)) && key <= todayKey ? ' is-done' : ''}`;
  const selectedRecord = selectedDate ? index.get(selectedDate) : undefined;
  const selectedStatus = selectedDate ? { ...checkInHeatmapStatus(selectedDate, todayKey, selectedRecord), label: statusLabel(selectedDate) } : null;
  const selectedTime = checkInHistoryTime(selectedRecord);
  const report = selectedRecord?.report;
  const clockOutAt = selectedRecord?.clockOutAt || records.find(r => r.kind === 'clock_out' && r.date === selectedDate)?.clockOutAt;
  const previewRecord = preview ? index.get(preview) : undefined;
  const previewTime = checkInHistoryTime(previewRecord)?.slice(0, 5);
  return <section className="rh-root" aria-label="簽到紀錄" data-testid="report-year-heatmap" data-year={year} data-view={view}>
    <header className="rh-head">
      <div className="rh-period">
        <button type="button" aria-label={view === 'month' ? '上個月' : '上一年'} disabled={year <= 1900 && (view === 'year' || month === 0)} onClick={() => change(-1)}>‹</button>
        <strong aria-live="polite">{view === 'month' ? `${year} 年 ${month + 1} 月` : year}</strong>
        <button type="button" aria-label={view === 'month' ? '下個月' : '下一年'} disabled={year >= 9999 && (view === 'year' || month === 11)} onClick={() => change(1)}>›</button>
      </div>
      <div className="rh-segment" role="tablist" aria-label="簽到檢視" onKeyDown={event => {
        if (!['ArrowLeft','ArrowRight','Home','End'].includes(event.key)) return;
        event.preventDefault(); const next = event.key === 'Home' || event.key === 'ArrowLeft' ? 'month' : 'year';
        if (onYearChange()) { setView(next); event.currentTarget.querySelectorAll<HTMLButtonElement>('button')[next === 'month' ? 0 : 1]?.focus(); }
      }}>
        {(['month', 'year'] as const).map(value => <button type="button" role="tab" key={value} aria-selected={view === value} tabIndex={view === value ? 0 : -1} onClick={() => { if (onYearChange()) { pendingDetailScroll.current = false; setView(value); setPreview(null); } }}>{t(value === 'month' ? 'checkin.month' : 'checkin.year', 'zh-TW')}</button>)}
      </div>
    </header>
    <div className="rh-scroll" data-testid="report-heatmap-scroll">
    {view === 'year' ? <div className="rh-year" role="group" aria-label={`${year} 年，依月份順序排列`} onKeyDown={event => {
      if (!['ArrowLeft','ArrowRight','ArrowUp','ArrowDown','Home','End'].includes(event.key)) return;
      event.preventDefault(); event.stopPropagation();
      const columns = Math.max(1, getComputedStyle(event.currentTarget).gridTemplateColumns.split(' ').filter(Boolean).length);
      const next = Math.max(0, Math.min(11, event.key === 'Home' ? 0 : event.key === 'End' ? 11 : activeMonth + (event.key === 'ArrowLeft' ? -1 : event.key === 'ArrowRight' ? 1 : event.key === 'ArrowUp' ? -columns : columns)));
      setActiveMonth(next); event.currentTarget.querySelectorAll<HTMLButtonElement>('.rh-mini')[next]?.focus();
    }}>
      {yearMonths.map((cells, m) => {
        const firstKey = cells.find((key): key is string => !!key)!;
        const lastKey = [...cells].reverse().find((key): key is string => !!key)!;
        const notStarted = getCellState(firstKey, todayKey, start, index.get(firstKey)) === 'beforeStart'
          && getCellState(lastKey, todayKey, start, index.get(lastKey)) === 'beforeStart';
        const isCurrent = year === now.getFullYear() && m === now.getMonth();
        const isFuture = firstKey > todayKey;
        return <motion.button layout={reduced ? undefined : 'position'} layoutId={reduced ? undefined : `checkin-month-${year}-${m}`} transition={reduced ? { duration: 0 } : { type: 'spring', stiffness: 400, damping: 35 }} key={m} type="button" tabIndex={activeMonth === m ? 0 : -1} onFocus={() => setActiveMonth(m)} className={`rh-mini${isCurrent ? ' is-current' : ''}${isFuture ? ' is-future' : ''}${notStarted ? ' is-not-started' : ''}`} aria-label={`${year} 年 ${m + 1} 月，開啟月視圖`} aria-current={isCurrent ? 'true' : undefined} onClick={() => selectMonth(m)}>
          <span className="rh-mini-head">
            <span className="rh-mini-label" aria-hidden="true">{`${m + 1}${t('checkin.month', 'zh-TW')}`}</span>
            {notStarted ? <span className="rh-mini-badge" aria-hidden="true">{t('checkin.beforeStart', 'zh-TW')}</span> : isCurrent ? <span className="rh-mini-badge" aria-hidden="true">本月</span> : isFuture ? <span className="rh-mini-badge" aria-hidden="true">未來</span> : null}
          </span>
          <span className="rh-mini-grid">
            {cells.map((key, i) => <span key={key ?? i} className={key ? pixelClass(key) : 'rh-padding'} aria-hidden="true" />)}
          </span>
        </motion.button>;
      })}
    </div> : <motion.div key={`${year}-${month}`} layout={reduced ? undefined : 'position'} layoutId={reduced ? undefined : `checkin-month-${year}-${month}`} transition={reduced ? { duration: 0 } : { type: 'spring', stiffness: 400, damping: 35 }} className="rh-month" role="grid" aria-label={`${year} 年 ${month + 1} 月簽到紀錄`} aria-rowcount={days.length / 7 + 1} aria-colcount={7} data-testid="report-calendar" style={{ '--rh-direction': direction } as CSSProperties}>
      <div role="row" className="rh-weekdays">
        {weekdayLabels.map(label => <span role="columnheader" className="rh-weekday" key={label}>{label}</span>)}
      </div>
      {Array.from({ length: days.length / 7 }, (_, row) => <div role="row" className="rh-row" key={row}>{days.slice(row * 7, row * 7 + 7).map((key, col) => {
        if (!key) return <span role="gridcell" className="rh-padding" aria-hidden="true" key={col} />;
        const i = row * 7 + col, state = getCellState(key, todayKey, start, index.get(key));
        return <div role="gridcell" key={key} aria-selected={selectedDate === key}><button type="button" ref={node => { if (node) buttons.current.set(key, node); else buttons.current.delete(key); }} className={`rh-day${isReported(index.get(key)) && key <= todayKey ? ' is-done-day' : ''}`} data-date-key={key} data-status={state} aria-label={`${Number(key.slice(5,7))}月${Number(key.slice(8))}日，${statusLabel(key)}${key === todayKey ? '，今天' : ''}`} aria-describedby={preview === key ? tooltipId : undefined} tabIndex={focusDate === key ? 0 : -1} style={{ '--rh-delay': `${i * 20}ms` } as CSSProperties}
          onFocus={() => { setActiveDate(key); setPreview(key); }} onBlur={() => setPreview(null)} onMouseEnter={() => setPreview(key)} onMouseLeave={() => setPreview(null)}
          onPointerDown={event => { if (event.pointerType !== 'mouse') { pressed.current = false; pressOrigin.current = { x: event.clientX, y: event.clientY }; longPress.current = setTimeout(() => { pressed.current = true; setPreview(key); }, 450); } }}
          onPointerUp={() => { if (longPress.current) clearTimeout(longPress.current); }} onPointerCancel={() => { if (longPress.current) clearTimeout(longPress.current); setPreview(null); }} onPointerMove={event => { if (event.pointerType !== 'mouse' && longPress.current && Math.hypot(event.clientX - pressOrigin.current.x, event.clientY - pressOrigin.current.y) > 8) clearTimeout(longPress.current); }}
          onContextMenu={event => event.preventDefault()} onClick={() => { if (pressed.current) { pressed.current = false; return; } selectDate(key); }}
          onKeyDown={event => {
            if (event.key === 'Escape') { setPreview(null); event.stopPropagation(); return; }
            if (!['ArrowLeft','ArrowRight','ArrowUp','ArrowDown','Home','End'].includes(event.key)) return;
            event.preventDefault(); event.stopPropagation();
            let target = event.key === 'ArrowLeft' ? i - 1 : event.key === 'ArrowRight' ? i + 1 : event.key === 'ArrowUp' ? i - 7 : event.key === 'ArrowDown' ? i + 7 : event.key === 'Home' ? i - col : i + 6 - col;
            target = Math.max(days.findIndex(Boolean), Math.min(days.findLastIndex(Boolean), target));
            const next = days[target]; if (next) buttons.current.get(next)?.focus({ preventScroll: true });
          }}>
          <span className={pixelClass(key)} aria-hidden="true" />
        </button></div>;
      })}</div>)}
    </motion.div>}
    </div>
    {preview && view === 'month' && <div className="rh-tooltip" id={tooltipId} role="tooltip">{Number(preview.slice(5,7))}月{Number(preview.slice(8))}日 · {statusLabel(preview)}{previewTime ? ` · ${previewTime}` : ''}{moods[preview]?.valence != null ? ` · 心境 ${moods[preview].valence} / 10` : ''}</div>}
    {selectedDate && selectedStatus && <article className="rh-detail" ref={detailRef} data-testid="report-selected-date" aria-labelledby={detailId} aria-live="polite">
      <header><strong id={detailId}>{heatmapDateLabel(selectedDate)}</strong><span>{selectedDate}</span></header>
      <p className="rh-detail-status">{selectedStatus.label}</p>
      {selectedStatus.reported && <>
        <p>簽到時間：{selectedTime ? <time dateTime={selectedRecord!.clockInAt!}>{selectedTime}</time> : <span>原紀錄未提供簽到時間</span>}</p>
        {report?.curfewNote && <p className="rh-note">備註：{report.curfewNote}</p>}
        {report?.mainTask && <p className="rh-note">主要事項：{report.mainTask}</p>}
        {report && <p>睡眠紀錄：{report.sleepOk ? '已勾選' : '未勾選'}</p>}
        {selectedRecord?.makeupReason && <p className="rh-note">補充說明：{selectedRecord.makeupReason}</p>}
        {clockOutAt && !Number.isNaN(+new Date(clockOutAt)) && <p>簽退時間：<time dateTime={clockOutAt}>{new Date(clockOutAt).toLocaleTimeString('zh-TW', { hourCycle: 'h23' })}</time></p>}
      </>}
    </article>}
  </section>;
}
