import { type KeyboardEvent, type ReactNode, type RefObject } from 'react';

export function calendarMenuKeys(event: KeyboardEvent<HTMLElement>) {
  if (!['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(event.key)) return;
  const items = [...event.currentTarget.querySelectorAll<HTMLButtonElement>('button[role^="menuitem"]:not(:disabled)')];
  if (!items.length) return;
  event.preventDefault();
  const current = items.indexOf(document.activeElement as HTMLButtonElement);
  const next = event.key === 'Home' ? 0
    : event.key === 'End' ? items.length - 1
    : event.key === 'ArrowDown' ? (current + 1) % items.length
    : (current <= 0 ? items.length : current) - 1;
  items[next]?.focus();
}

export function CalendarMenu({ label, children, menuRef, onEscape, className = '', id }: {
  label: string;
  children: ReactNode;
  menuRef?: RefObject<HTMLDivElement | null>;
  onEscape: () => void;
  className?: string;
  id?: string;
}) {
  return (
    <div ref={menuRef} id={id} className={`lg-menu ${className}`} role="menu" aria-label={label} onKeyDown={event => {
      if (event.key === 'Escape') {
        event.preventDefault();
        event.stopPropagation();
        onEscape();
      } else {
        calendarMenuKeys(event);
      }
    }}>
      {children}
    </div>
  );
}
