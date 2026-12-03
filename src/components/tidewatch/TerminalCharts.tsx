import { useState } from 'react';
import type { TraceDay } from '@/features/tidewatch/traceProjection';

export type TerminalCopy = (key: string) => string;

export function terminalDuration(ms: number, copy: TerminalCopy) {
  const minutes = Math.floor(ms / 60_000);
  const hours = Math.floor(minutes / 60);
  return hours ? `${hours} ${copy('hours')} ${minutes % 60} ${copy('minutes')}` : `${minutes} ${copy('minutes')}`;
}

export function terminalTime(ts: number | undefined) {
  return ts === undefined ? '—' : new Intl.DateTimeFormat([], { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(ts);
}

export function WeekChart({ days, values, copy }: { days: TraceDay[]; values: (number | undefined)[]; copy: TerminalCopy }) {
  const [picked, setPicked] = useState<string>();
  const index = Math.max(0, days.findIndex(day => day.date === picked));
  const top = Math.max(2, Math.ceil(Math.max(0, ...values.map(v => (v ?? 0) / 60_000)) / 2) * 2);
  const summary = (i: number) => `${days[i].date} · ${values[i] === undefined ? copy('missing') : terminalDuration(values[i], copy)}`;

  return <>
    <div className="terminal-week">
      <div className="terminal-axis" aria-hidden="true"><span>{top} {copy('minutes')}</span><span>{top / 2}</span><span>0</span></div>
      {days.map((day, i) => {
        const value = values[i];
        const state = value === undefined ? 'missing' : value === 0 ? 'zero' : 'value';
        return <button type="button" className="lg-btn terminal-day" key={day.date} aria-label={summary(i)}
          aria-pressed={picked === day.date} onClick={() => setPicked(day.date)}>
          <span className="terminal-bar-slot"><span data-state={state} style={{ height: value ? `${value / 60_000 / top * 100}%` : undefined }} /></span>
          <span className="terminal-day-date">{day.date.slice(5)}</span>
        </button>;
      })}
    </div>
    {picked && <output aria-live="polite">{summary(index)}</output>}
    <p className="terminal-note">{copy('legend')}</p>
  </>;
}

export function HourChart({ values, observed, format, copy }: {
  values: number[]; observed: boolean; format: (value: number) => string; copy: TerminalCopy;
}) {
  const max = Math.max(1, ...values);
  const hour = (i: number) => `${String(i).padStart(2, '0')}:00`;
  return <>
    <div className="terminal-hours" role="list" aria-label={copy('hourly')}>
      {values.map((value, i) => {
        const summary = `${hour(i)} · ${observed ? format(value) : copy('missing')}`;
        return <span key={i} role="listitem" title={summary} aria-label={summary}
          style={{ '--hour-intensity': `${Math.round(observed ? value / max * 82 : 0)}%` } as React.CSSProperties} />;
      })}
    </div>
    <div className="terminal-hour-labels" aria-hidden="true">{[0, 6, 12, 18, 23].map(i => <span key={i}>{hour(i)}</span>)}</div>
    <p className="terminal-note">{observed ? copy('hoursHint') : copy('missing')}</p>
  </>;
}

export function WritingChart({ days, copy }: { days: TraceDay[]; copy: TerminalCopy }) {
  const values = days.map(day => day.metrics.userCommittedGraphemes);
  const max = Math.max(1, ...values.map(v => v ?? 0));
  const x = (i: number) => 12 + 46 * i;
  const y = (v: number) => 52 - 42 * v / max;
  return <>
    <svg className="terminal-sparkline" viewBox="0 0 300 60" aria-hidden="true" focusable="false">
      {values.map((value, i) => {
        const previous = values[i - 1];
        return value === undefined ? null : <g key={days[i].date}>
          {previous !== undefined && <line x1={x(i - 1)} y1={y(previous)} x2={x(i)} y2={y(value)} />}
          <circle cx={x(i)} cy={y(value)} r="3" />
        </g>;
      })}
    </svg>
    <div className="terminal-writing-values" role="list" aria-label={copy('writingTrend')}>
      {days.map((day, i) => <span key={day.date} role="listitem" aria-label={`${day.date} · ${values[i] ?? copy('missing')}`}>{values[i] ?? '—'}</span>)}
    </div>
  </>;
}

export function RoutineChart({ days, intervals }: {
  days: TraceDay[]; intervals: ReadonlyMap<string, { first: number; last: number }>;
}) {
  const hourOfDay = (ts: number, day: string) => {
    const date = new Date(ts);
    const localDay = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
    return localDay === day ? date.getHours() + date.getMinutes() / 60 : 24;
  };
  const points = days.map(day => intervals.get(day.date));
  const x = (i: number) => 12 + i * 46;
  const y = (ts: number, i: number) => 52 - hourOfDay(ts, days[i].date) / 24 * 44;

  return <svg className="terminal-sparkline terminal-routine-chart" viewBox="0 0 300 60" aria-hidden="true" focusable="false">
    {(['first', 'last'] as const).flatMap(edge => points.map((point, i) => {
      const previous = points[i - 1];
      return point && <g key={`${edge}-${days[i].date}`} data-edge={edge}>
        {previous && <line x1={x(i - 1)} y1={y(previous[edge], i - 1)} x2={x(i)} y2={y(point[edge], i)} />}
        <circle cx={x(i)} cy={y(point[edge], i)} r="2.5" />
      </g>;
    }))}
  </svg>;
}
