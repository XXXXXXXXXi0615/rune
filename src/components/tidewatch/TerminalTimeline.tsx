import { useMemo, useState } from 'react';
import { useAppStore } from '@/store/useAppStore';
import { focusHistoryTime, projectFocusHistory, selectTimelineRows,
  type ActivityTimelineRow, type FocusTimelineFilter } from '@/features/focus/focusHistory';
import { formatRecordedDuration } from '@/features/focus/focusTimerDisplay';
import { terminalTime } from './TerminalCharts';
import './TerminalTimeline.css';

export function TerminalTimeline({ activities, dayStart, filter, onFilter, copy, unavailable }: {
  activities: ActivityTimelineRow[];
  dayStart: number;
  filter: FocusTimelineFilter;
  onFilter: (filter: FocusTimelineFilter) => void;
  copy: (key: string) => string;
  unavailable: boolean;
}) {
  const sessions = useAppStore(state => state.focusSessionLog);
  const history = useMemo(() => projectFocusHistory(sessions), [sessions]);
  const rows = selectTimelineRows({ activities, history, filter, dayStart });
  const [limit, setLimit] = useState(30);
  const shown = rows.slice(0, limit);
  return <section className="terminal-section terminal-timeline" data-testid="terminal-timeline">
    <div className="terminal-timeline-chrome">
      <header><h2>{copy('timeline')}</h2></header>
      <div className="terminal-filter" role="group" aria-label={copy('filter')}>
        {(['all', 'user', 'agent', 'focus'] as const).map(item => <button className="lg-btn" type="button" key={item}
          aria-pressed={filter === item} onClick={() => { setLimit(30); onFilter(item); }}>{item === 'focus' ? '專注' : copy(item)}</button>)}
      </div>
    </div>
    <p className="terminal-note">{filter === 'focus' ? '全部專注紀錄 · 依開始時間排序' : '活動顯示今日；專注紀錄保留全部日期。'}</p>
    {unavailable && <p className="terminal-note" role="status">{copy('unavailable')}</p>}
    {shown.length ? <ol className="terminal-log">{shown.map(row => <li key={`${row.kind}-${row.actor}-${row.id}`}
      data-focus-session={row.kind === 'focus' ? row.id : undefined}>
      {row.kind === 'focus' ? <>
        <time dateTime={new Date(row.ts).toISOString()}>{focusHistoryTime(row.ts)}</time>
        <i data-actor="user" aria-hidden="true" />
        <div className="terminal-focus-record">
          {row.session.timerMode === 'countup'
            ? <strong data-timer-mode="countup">正計時 · 已記錄</strong>
            : <strong>專注 · {row.session.status === 'completed' ? '完成' : '中斷'}</strong>}
          {row.session.task && <span>{row.session.task}</span>}
          <span>實際專注 {row.session.timerMode === 'countup' && typeof row.session.actualFocusSeconds === 'number'
            ? formatRecordedDuration(row.session.actualFocusSeconds)
            : row.actualMinutes === null ? '未記錄' : `${row.actualMinutes} 分鐘`}</span>
          <span>結束：{row.endTime === null ? '未記錄' : <time dateTime={new Date(row.endTime).toISOString()}>{focusHistoryTime(row.endTime)}</time>}</span>
        </div>
      </> : <>
        <time dateTime={new Date(row.ts).toISOString()}>{terminalTime(row.ts)}</time>
        <i data-actor={row.actor} aria-hidden="true" /><span>{copy(row.actor)} · {row.label}</span>
      </>}
    </li>)}</ol> : <p role="status">{filter === 'focus' ? '還沒有專注紀錄；完成或中斷有效專注後會顯示在這裡。' : copy('missing')}</p>}
    {rows.length > shown.length && <button className="lg-btn terminal-timeline-more" type="button" onClick={() => setLimit(value => value + 30)}>顯示更多紀錄</button>}
  </section>;
}
