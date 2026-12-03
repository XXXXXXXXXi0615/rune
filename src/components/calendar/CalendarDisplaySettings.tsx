import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { RuneSwitch } from '@/components/ui/rune';
import { CALENDAR_CATEGORIES } from '@/features/calendar/timelineModel';
import { t } from '@/i18n';
import { CalendarMenu } from './CalendarMenu';

function DisplayChoice({ label, value, options, onChange }: {
  label: string;
  value: string;
  options: { value: string; label: string }[];
  onChange: (value: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const row = useRef<HTMLDivElement>(null);
  const menu = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const id = useId();
  const close = () => {
    setOpen(false);
    trigger.current?.focus({ preventScroll: true });
  };

  useLayoutEffect(() => {
    if (open) menu.current?.querySelector<HTMLButtonElement>('[aria-checked="true"]')?.focus({ preventScroll: true });
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const dismiss = (event: PointerEvent) => {
      if (!row.current?.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener('pointerdown', dismiss);
    return () => document.removeEventListener('pointerdown', dismiss);
  }, [open]);

  return (
    <div className="lg-row ct-choice-row" ref={row}>
      <span>{label}</span>
      <button ref={trigger} type="button" className="lg-row__value" aria-label={`${label} · ${options.find(option => option.value === value)?.label ?? ''}`}
        aria-haspopup="menu" aria-expanded={open} aria-controls={open ? id : undefined} onClick={() => setOpen(!open)}
        onKeyDown={event => { if (event.key === 'ArrowDown') { event.preventDefault(); setOpen(true); } }}>
        {options.find(option => option.value === value)?.label}<span aria-hidden="true">⌄</span>
      </button>
      {open && <CalendarMenu id={id} label={label} menuRef={menu} className="ct-choice-menu" onEscape={close}>
        {options.map(option => (
          <button className="lg-menu__item" type="button" role="menuitemradio" aria-checked={option.value === value}
            key={option.value} onClick={() => { onChange(option.value); close(); }}>
            {option.label}{option.value === value && <span className="ct-menu-chevron" aria-hidden="true">✓</span>}
          </button>
        ))}
      </CalendarMenu>}
    </div>
  );
}

export function CalendarDisplaySettings({ hidden, weekStart, secondary, ganzhi, onChange }: {
  hidden: string[];
  weekStart: 0 | 1;
  secondary: string;
  ganzhi: boolean;
  onChange: (patch: Record<string, unknown>) => void;
}) {
  return (
    <div className="ct-settings">
      <section aria-label="顯示的日曆">
        <h3 className="lg-section-title">顯示的日曆</h3>
        {CALENDAR_CATEGORIES.map(category => (
          <div className="lg-row" key={category.id}>
            <i className="ct-calendar-color" aria-hidden="true" style={{ background: `var(${category.colorToken})` }} />
            <span className="lg-row__label">{category.name}</span>
            <RuneSwitch label={`顯示${category.name}日曆`} checked={!hidden.includes(category.id)}
              onChange={visible => onChange({ hidden: visible ? hidden.filter(id => id !== category.id) : [...hidden, category.id] })} />
          </div>
        ))}
      </section>
      <section aria-label="顯示方式">
        <h3 className="lg-section-title">顯示方式</h3>
        <DisplayChoice label={t('calendar.mobile.21')} value={String(weekStart)} onChange={value => onChange({ weekStart: Number(value) })}
          options={[{ value: '1', label: t('calendar.mobile.22') }, { value: '0', label: t('calendar.mobile.23') }]} />
        <DisplayChoice label={t('calendar.mobile.24')} value={secondary} onChange={value => onChange({ secondary: value })}
          options={[{ value: 'lunar', label: t('calendar.mobile.25') }, { value: 'ganzhi', label: t('calendar.mobile.26') }, { value: 'none', label: t('calendar.mobile.27') }]} />
        <div className="lg-row">
          <span className="lg-row__label">{t('calendar.mobile.28')}</span>
          <RuneSwitch label={t('calendar.mobile.28')} checked={ganzhi} onChange={value => onChange({ ganzhi: value })} />
        </div>
      </section>
    </div>
  );
}
