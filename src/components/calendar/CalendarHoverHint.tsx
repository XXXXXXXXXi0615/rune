import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { calendarMotionMs } from './useCalendarGlassMotion';

/** The month hint stays in flow below the grid so it cannot cover a date. */
export function CalendarHoverHint({ month, range }: { month: string; range: string }) {
  const [hint, setHint] = useState<{ text: string; x: number; y: number } | null>(null);
  useEffect(() => {
    const root = document.getElementById('calendar-view');
    let timer: ReturnType<typeof setTimeout>;
    let current: Element | null = null;
    const clear = () => { clearTimeout(timer); current = null; setHint(null); };
    const over = (event: PointerEvent) => {
      if (event.pointerType !== 'mouse' || !matchMedia('(hover:hover) and (pointer:fine)').matches) return;
      const button = (event.target as Element).closest<HTMLElement>('[data-date-hint]');
      if (button === current) return;
      clear();
      if (!button) return;
      current = button;
      timer = setTimeout(() => {
        const rect = button.getBoundingClientRect();
        setHint({ text: button.dataset.dateHint || '', x: Math.max(126, Math.min(innerWidth - 126, rect.left + rect.width / 2)), y: Math.max(8, rect.top - 34) });
      }, calendarMotionMs('hover-delay'));
    };
    const out = (event: PointerEvent) => { if (!current?.contains(event.relatedTarget as Node | null)) clear(); };
    root?.addEventListener('pointerover', over);
    root?.addEventListener('pointerout', out);
    root?.addEventListener('pointerdown', clear);
    root?.addEventListener('scroll', clear, true);
    return () => {
      clearTimeout(timer);
      root?.removeEventListener('pointerover', over);
      root?.removeEventListener('pointerout', out);
      root?.removeEventListener('pointerdown', clear);
      root?.removeEventListener('scroll', clear, true);
    };
  }, [month, range]);
  if (range === 'month') {
    return <div className="ct-month-hint-slot">
      {hint && <span role="tooltip">{hint.text}</span>}
    </div>;
  }
  return hint && createPortal(<div className="ct-hover-hint" role="tooltip" style={{ left: hint.x, top: hint.y }}>{hint.text}</div>, document.body);
}
