import { useEffect, useMemo, useRef } from 'react';
import type { DailyLogLibraryRow } from '@/features/journal/dailyLogLibrary';

interface JournalLibraryProps {
  titleText: string;
  welcome: string;
  rows: readonly DailyLogLibraryRow[];
  today: string;
  recentlySaved: { id: string; date: string } | null;
  focusId: string | null;
  anomalyCount: number;
  onOpen: (date: string, id: string) => void;
  onWriteToday: () => void;
  onChooseDate: () => void;
  onLock: () => void;
}

const dateFormatter = new Intl.DateTimeFormat('zh-TW', {
  year: 'numeric',
  month: 'long',
  day: 'numeric',
  weekday: 'short',
});

function formatDate(date: string): string {
  return dateFormatter.format(new Date(`${date}T12:00:00`));
}

function excerpt(content: string): string {
  const normalized = content.replace(/\s+/gu, ' ').trim();
  return normalized || '這一頁尚未寫入內容';
}

export function JournalLibrary({
  titleText,
  welcome,
  rows,
  today,
  recentlySaved,
  focusId,
  anomalyCount,
  onOpen,
  onWriteToday,
  onChooseDate,
  onLock,
}: JournalLibraryProps) {
  const actions = useRef(new Map<string, HTMLButtonElement>());
  const title = useRef<HTMLHeadingElement>(null);
  const todayRow = useMemo(() => rows.find(row => row.date === today), [rows, today]);

  useEffect(() => {
    const target = recentlySaved?.id ?? focusId;
    const frame = requestAnimationFrame(() => {
      const action = target ? actions.current.get(target) : null;
      if (action) {
        action.scrollIntoView({ block: 'nearest' });
        action.focus({ preventScroll: true });
      } else {
        title.current?.scrollIntoView({ block: 'start' });
        title.current?.focus({ preventScroll: true });
      }
    });
    return () => cancelAnimationFrame(frame);
  }, [focusId, recentlySaved, rows]);

  return <section className="daily-log-library" aria-labelledby="daily-log-library-title">
    <header className="daily-log-library-header">
      <div>
        <p>PRIVATE JOURNAL</p>
        <h2 id="daily-log-library-title" ref={title} tabIndex={-1}>{titleText}</h2>
        <p className="daily-log-welcome">{welcome}</p>
      </div>
      <button className="daily-log-library-lock" type="button" aria-label="鎖定私人札記" onClick={onLock}>
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" aria-hidden="true"><rect x="5" y="10" width="14" height="11" rx="3"/><path d="M8 10V7a4 4 0 0 1 8 0v3m4 5h-4"/></svg>
      </button>
    </header>

    <div className="daily-log-library-actions">
      <button type="button" className="daily-log-library-primary" onClick={todayRow ? () => onOpen(todayRow.date, todayRow.id) : onWriteToday}>
        {todayRow ? '開啟今天的札記' : '撰寫今天'}
      </button>
      <button type="button" onClick={onChooseDate}>選擇日期</button>
    </div>

    {recentlySaved && <p className="daily-log-library-status" role="status" aria-live="polite">{recentlySaved.date.replaceAll('-', '.')} 已儲存</p>}
    {anomalyCount > 0 && <p className="daily-log-library-integrity" role="status">有 {anomalyCount} 筆異常日期資料未列入索引；原始資料未被修改。</p>}

    {rows.length === 0 ? <div className="daily-log-library-empty">
      <svg width="52" height="52" viewBox="0 0 52 52" fill="none" stroke="currentColor" strokeWidth="1.2" aria-hidden="true"><path d="M12 8h23a5 5 0 0 1 5 5v31H17a5 5 0 0 1-5-5V8Z"/><path d="M17 8v36M23 18h11M23 25h9"/></svg>
      <p>索引裡還沒有已保存的札記。</p>
    </div> : <ol className="daily-log-library-list" aria-label="已保存札記">
      {rows.map(row => <li key={row.id} className={recentlySaved?.id === row.id ? 'is-recently-saved' : undefined} data-entry-id={row.id}>
        <div className="daily-log-library-row-copy">
          <time dateTime={row.date}>{formatDate(row.date)}</time>
          <p>{excerpt(row.content)}</p>
          <div className="daily-log-library-meta">
            {row.archived && <span>已封存</span>}
            {row.duplicates && <span>此日期有多筆紀錄，目前顯示最早建立的一筆</span>}
          </div>
        </div>
        <button
          ref={node => { if (node) actions.current.set(row.id, node); else actions.current.delete(row.id); }}
          type="button"
          aria-label={`閱讀或編輯 ${row.date} 札記`}
          onClick={() => onOpen(row.date, row.id)}
        >閱讀／編輯</button>
      </li>)}
    </ol>}
  </section>;
}
