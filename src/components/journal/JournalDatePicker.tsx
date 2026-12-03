import { useEffect, useRef, useState } from 'react';
import { MobileShellOverlay } from '@/components/layout/MobileShellOverlay';
import { WheelPicker } from '@/components/ui/WheelPicker';
import { daysInMonth, splitDate } from '@/components/ui/pickerUtils';
import { isLocalDateKey, toLocalDateString } from '@/utils/date';

/** Opening-local date draft. No record lookup, authorization or persistence. */
export function JournalDatePicker({ value, onCancel, onConfirm }: {
  value: string; onCancel: () => void; onConfirm: (date: string) => void;
}) {
  const [draft, setDraft] = useState(() => splitDate(value));
  const [error, setError] = useState('');
  const root = useRef<HTMLElement>(null);
  const latestCancel = useRef(onCancel); latestCancel.current = onCancel;
  const [lastYear] = useState(() => Math.max(draft.year, new Date().getFullYear() + 1));
  const years = Array.from({ length: lastYear - 999 }, (_, i) => String(i + 1000));
  const months = Array.from({ length: 12 }, (_, i) => String(i + 1).padStart(2, '0'));
  const days = Array.from({ length: daysInMonth(draft.year, draft.month) }, (_, i) => String(i + 1).padStart(2, '0'));
  const date = `${draft.year}-${String(draft.month).padStart(2, '0')}-${String(draft.day).padStart(2, '0')}`;
  const change = (year: number, month: number, day: number) => {
    setError(''); setDraft({ year, month, day: Math.min(day, daysInMonth(year, month)) });
  };
  useEffect(() => {
    root.current?.querySelector<HTMLElement>('[role="listbox"]')?.focus();
    const keyboard = (event: KeyboardEvent) => {
      if (event.isComposing) return;
      if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); latestCancel.current(); }
      if (event.key === 'Tab') {
        const nodes = Array.from(root.current?.querySelectorAll<HTMLElement>('[role="listbox"],button:not(:disabled)') ?? []);
        if (!nodes.length) return;
        event.preventDefault();
        const index = nodes.indexOf(document.activeElement as HTMLElement);
        nodes[(index + (event.shiftKey ? -1 : 1) + nodes.length) % nodes.length]?.focus();
      }
    };
    window.addEventListener('keydown', keyboard);
    return () => window.removeEventListener('keydown', keyboard);
  }, []);
  return <MobileShellOverlay variant="dialog" className="daily-log-overlay journal-date-overlay" onClose={onCancel}>
    <section ref={root} className="journal-date-picker daily-log-moonlit" role="dialog" aria-modal="true" aria-labelledby="journal-date-title">
      <h2 id="journal-date-title">選擇札記日期</h2>
      <output aria-live="polite" aria-label="暫存日期">{date}</output>
      <div className="journal-date-labels" aria-hidden="true"><span>YEAR</span><span>MONTH</span><span>DAY</span></div>
      <WheelPicker height={220} columns={[
        { items: years, selectedIndex: draft.year - 1000, ariaLabel: '年', onChange: i => change(i + 1000, draft.month, draft.day) },
        { items: months, selectedIndex: draft.month - 1, ariaLabel: '月', onChange: i => change(draft.year, i + 1, draft.day) },
        { items: days, selectedIndex: draft.day - 1, ariaLabel: '日', onChange: i => change(draft.year, draft.month, i + 1) },
      ]}/>
      <p>確認後才切換日期；未來日期不提供建立札記。</p>
      {error && <p role="alert">{error}</p>}
      <footer><button type="button" onClick={() => { setDraft(splitDate(toLocalDateString())); setError(''); }}>今天</button><button type="button" onClick={onCancel}>取消</button><button type="button" onClick={() => {
        if (!isLocalDateKey(date) || date > toLocalDateString()) { setError('請選擇今天或過去的有效日期。'); return; }
        onConfirm(date);
      }}>確認日期</button></footer>
    </section>
  </MobileShellOverlay>;
}
