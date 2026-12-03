import { useLayoutEffect, useRef, useState, type CSSProperties } from 'react';
import { createPortal } from 'react-dom';
import { motion, useReducedMotion } from 'framer-motion';
import { AppIcon, type AppIconName } from '@/components/icons/AppIcon';
import { t } from '@/i18n';
import { CalendarMenu } from './CalendarMenu';

export const calendarLifeEntries = [
  { id: 'period', label: '記錄經期', icon: 'calendarHeart' },
  { id: 'anniversary', label: '紀念日', icon: 'sparkle' },
  { id: 'objects', label: '物品', icon: 'archiveBox' },
] as const;

export type CalendarLifeEntry = typeof calendarLifeEntries[number]['id'];
export type CalendarDateAction = 'event' | 'allDay' | 'day' | CalendarLifeEntry;
export type CalendarDateAnchor = { date: string; button: HTMLButtonElement; x: number; y: number };

export function CalendarDateMenu({ anchor, title, onClose, onAction }: {
  anchor: CalendarDateAnchor;
  title: string;
  onClose: () => void;
  onAction: (action: CalendarDateAction) => void;
}) {
  const reduced = useReducedMotion();
  const surface = useRef<HTMLDivElement>(null);
  const menu = useRef<HTMLDivElement>(null);
  const drag = useRef<number | null>(null);
  const [closing, setClosing] = useState(false);
  const dismiss = () => setClosing(true);
  const [submenu, setSubmenu] = useState(false);
  const [pull, setPull] = useState(0);
  const [position, setPosition] = useState<{ left: number; top: number; sheet: boolean; origin: string }>();

  useLayoutEffect(() => {
    const place = () => {
      const node = surface.current;
      if (!node) return;
      const cell = anchor.button.getBoundingClientRect();
      const frame = document.getElementById('app')?.getBoundingClientRect();
      const height = node.offsetHeight;
      const width = node.offsetWidth;
      const bottom = window.visualViewport?.height ?? window.innerHeight;
      const left = Math.min(Math.max(anchor.x - width / 2, (frame?.left ?? 0) + 8), (frame?.right ?? window.innerWidth) - width - 8);
      const above = cell.top - height - 6;
      const below = cell.bottom + 6;
      const top = below + height < bottom - 8 ? below : above;
      setPosition({ left, top, sheet: top < 8, origin: `${anchor.x - left}px ${Math.min(height, Math.max(0, anchor.y - top))}px` });
    };
    place();
    window.addEventListener('resize', place);
    window.visualViewport?.addEventListener('resize', place);
    return () => {
      window.removeEventListener('resize', place);
      window.visualViewport?.removeEventListener('resize', place);
    };
  }, [anchor, submenu]);

  useLayoutEffect(() => {
    const app = document.getElementById('app');
    const wasInert = app?.inert;
    if (app) app.inert = true;
    return () => {
      if (app && !wasInert) app.inert = false;
      if (anchor.button.isConnected) anchor.button.focus({ preventScroll: true });
    };
  }, [anchor]);

  useLayoutEffect(() => {
    if (position) menu.current?.querySelector('button')?.focus({ preventScroll: true });
  }, [position, submenu]);

  const style: CSSProperties = position?.sheet
    ? { transformOrigin: '50% 100%' }
    : { left: position?.left, top: position?.top, transformOrigin: position?.origin };
  const items: { id: CalendarDateAction; label: string; icon: AppIconName }[] = [
    { id: 'event', label: t('calendar.createTimed'), icon: 'plus' },
    { id: 'allDay', label: t('calendar.createAllDay'), icon: 'calendar' },
    { id: 'day', label: '查看這一天', icon: 'timeline' },
  ];

  return createPortal(
    <motion.div className="ct-date-layer" onPointerDown={event => {
      if (event.target === event.currentTarget) dismiss();
    }}>
      <motion.div ref={surface} className={`ct-date-surface lg-surface${position?.sheet ? ' is-sheet' : ''}`}
        data-ready={!!position} style={style} onKeyDown={event => {
          if (event.key === 'Tab') { event.preventDefault(); dismiss(); }
        }}
        initial={reduced ? { opacity: 0 } : { opacity: 0, scale: .94 }}
        animate={closing ? { opacity: 0, ...(reduced ? {} : { scale: .97 }) }
          : reduced ? { opacity: 1 } : { opacity: 1, scale: 1, y: pull }}
        transition={{ duration: reduced ? .15 : closing ? .14 : .22, ease: closing ? 'easeOut' : [.34, 1.56, .64, 1] }}
        onAnimationComplete={() => { if (closing) onClose(); }}>
        <div className="ct-date-heading" onPointerDown={event => {
          drag.current = event.clientY;
          event.currentTarget.setPointerCapture(event.pointerId);
        }} onPointerMove={event => {
          if (drag.current !== null) setPull(Math.max(0, event.clientY - drag.current));
        }} onPointerUp={() => {
          if (pull >= 60) dismiss();
          drag.current = null;
          setPull(0);
        }} onPointerCancel={() => {
          drag.current = null;
          setPull(0);
        }}>
          <div className="ct-glass-grip" aria-hidden="true" />
          <p className="lg-menu__head">{title}</p>
        </div>
        <CalendarMenu label={submenu ? '在這天記錄' : t('calendar.dateActions')} menuRef={menu}
          onEscape={submenu ? () => setSubmenu(false) : dismiss}>
          {submenu ? (
            <>
              <button className="lg-menu__item" type="button" role="menuitem" onClick={() => setSubmenu(false)}>
                <AppIcon name="arrowLeft" size={20} />返回日期操作
              </button>
              {calendarLifeEntries.map(entry => (
                <button className="lg-menu__item" type="button" role="menuitem" key={entry.id} onClick={() => onAction(entry.id)}>
                  <AppIcon name={entry.icon} size={20} />{entry.label}
                </button>
              ))}
            </>
          ) : (
            <>
              {items.map(item => (
                <button className="lg-menu__item" data-primary={item.id === 'event' || undefined} type="button" role="menuitem"
                  key={item.id} onClick={() => onAction(item.id)}>
                  <AppIcon name={item.icon} size={20} />{item.label}
                </button>
              ))}
              <button className="lg-menu__item" type="button" role="menuitem" aria-haspopup="menu"
                onClick={() => setSubmenu(true)} onKeyDown={event => {
                  if (event.key === 'ArrowRight') { event.preventDefault(); setSubmenu(true); }
                }}>
                <AppIcon name="calendarHeart" size={20} />在這天記錄<span className="ct-menu-chevron" aria-hidden="true">›</span>
              </button>
            </>
          )}
        </CalendarMenu>
      </motion.div>
    </motion.div>, document.body);
}
