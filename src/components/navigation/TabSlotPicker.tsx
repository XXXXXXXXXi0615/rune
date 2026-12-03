import { useEffect, useId, useMemo, useRef, useState, type KeyboardEvent } from 'react';
import { createPortal } from 'react-dom';
import { AppIcon } from '@/components/icons/AppIcon';
import {
  TAB_SLOT_ICONS,
  destinationLabel,
  listTabSlotDestinations,
  type TabSlotAssignment,
  type TabSlotIconName,
  type TabSlotId,
  type TabSlotTarget,
} from '@/features/navigation/tabSlotsStorage';
import './TabSlotPicker.css';


function moveListSelection(event: KeyboardEvent<HTMLElement>, columns = 1) {
  const keys = ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Home', 'End'];
  if (!keys.includes(event.key)) return;
  const root = event.currentTarget;
  const items = Array.from(root.querySelectorAll<HTMLElement>('[role="option"]'));
  if (items.length === 0) return;
  const current = items.indexOf(document.activeElement as HTMLElement);
  let next = current < 0 ? 0 : current;
  if (event.key === 'Home') next = 0;
  else if (event.key === 'End') next = items.length - 1;
  else if (event.key === 'ArrowRight' || event.key === 'ArrowDown') {
    const step = event.key === 'ArrowDown' && columns > 1 ? columns : 1;
    next = Math.min(items.length - 1, Math.max(0, current) + step);
  } else {
    const step = event.key === 'ArrowUp' && columns > 1 ? columns : 1;
    next = Math.max(0, (current < 0 ? 0 : current) - step);
  }
  event.preventDefault();
  items[next]?.focus();
}

interface TabSlotPickerProps {
  slotId: TabSlotId;
  current?: TabSlotAssignment;
  onClose: () => void;
  onSave: (assignment: TabSlotAssignment) => void;
  onClear: () => void;
}

export function TabSlotPicker({ slotId, current, onClose, onSave, onClear }: TabSlotPickerProps) {
  const titleId = useId();
  const dialogRef = useRef<HTMLDivElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);
  const destinations = useMemo(() => listTabSlotDestinations(), []);
  const [icon, setIcon] = useState<TabSlotIconName>(current?.icon ?? 'sparkle');
  const [target, setTarget] = useState<TabSlotTarget | undefined>(current?.target);
  const index = Number(slotId) + 1;
  const canSave = !!target;

  useEffect(() => {
    closeRef.current?.focus();
    const onKey = (event: globalThis.KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  useEffect(() => {
    const root = dialogRef.current;
    if (!root) return;
    const focusable = () => Array.from(root.querySelectorAll<HTMLElement>(
      'button:not([disabled]), [href], input, select, textarea, [tabindex]:not([tabindex="-1"])',
    )).filter((el) => !el.hasAttribute('disabled') && el.tabIndex !== -1);
    const onKey = (event: globalThis.KeyboardEvent) => {
      if (event.key !== 'Tab') return;
      const items = focusable();
      if (items.length === 0) return;
      const first = items[0];
      const last = items[items.length - 1];
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    };
    root.addEventListener('keydown', onKey);
    return () => root.removeEventListener('keydown', onKey);
  }, []);

  const chooseDestination = (next: TabSlotTarget, defaultIcon: TabSlotIconName) => {
    setTarget(next);
    if (!current) setIcon(defaultIcon);
  };

  const host = document.getElementById('app') ?? document.body;
  const title = current ? `編輯捷徑，第 ${index} 格` : `新增捷徑，第 ${index} 格`;

  return createPortal(
    <div className="tab-slot-picker" role="presentation">
      <button type="button" className="tab-slot-picker__backdrop" aria-label="關閉捷徑選擇器" onClick={onClose} />
      <div
        ref={dialogRef}
        className="tab-slot-picker__dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
      >
        <header className="tab-slot-picker__header">
          <strong id={titleId}>{title}</strong>
          <button ref={closeRef} type="button" className="tab-slot-picker__icon-btn" aria-label="關閉" onClick={onClose}>×</button>
        </header>
        <div className="tab-slot-picker__body">
          <section className="tab-slot-picker__section" aria-label="選擇目的地">
            <h3>目的地</h3>
            <div className="tab-slot-picker__destinations" role="listbox" aria-label="頁面與動作" onKeyDown={(event) => moveListSelection(event, 1)}>
              {destinations.map((item) => {
                const selected = target
                  && ((item.target.type === 'action' && target.type === 'action' && target.id === item.target.id)
                    || (item.target.type === 'route' && target.type === 'route' && target.moduleId === item.target.moduleId));
                return (
                  <button
                    key={item.id}
                    type="button"
                    role="option"
                    aria-selected={selected}
                    className={`tab-slot-picker__destination${selected ? ' is-selected' : ''}`}
                    onClick={() => chooseDestination(item.target, item.defaultIcon)}
                  >
                    <AppIcon name={item.defaultIcon} size={18} />
                    <span>{item.label}</span>
                  </button>
                );
              })}
            </div>
          </section>
          <section className="tab-slot-picker__section" aria-label="選擇圖示">
            <h3>圖示</h3>
            <div className="tab-slot-picker__icons" role="listbox" aria-label="線條圖示" onKeyDown={(event) => moveListSelection(event, 6)}>
              {TAB_SLOT_ICONS.filter((name) => name !== 'plus').map((name) => (
                <button
                  key={name}
                  type="button"
                  role="option"
                  aria-label={name}
                  aria-selected={icon === name}
                  className={`tab-slot-picker__icon${icon === name ? ' is-selected' : ''}`}
                  onClick={() => setIcon(name)}
                >
                  <AppIcon name={name} size={20} />
                </button>
              ))}
            </div>
          </section>
        </div>
        <footer className="tab-slot-picker__footer">
          {current ? (
            <button type="button" className="tab-slot-picker__clear" onClick={onClear}>清除</button>
          ) : <span />}
          <button type="button" className="tab-slot-picker__cancel" onClick={onClose}>取消</button>
          <button
            type="button"
            className="tab-slot-picker__save"
            disabled={!canSave}
            onClick={() => target && onSave({ icon, target })}
          >
            完成
          </button>
        </footer>
        {target ? <p className="tab-slot-picker__hint">將開啟「{destinationLabel(target)}」</p> : null}
      </div>
    </div>,
    host,
  );
}
