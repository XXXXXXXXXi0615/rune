import { useLayoutEffect, useRef, useState, type CSSProperties } from 'react';
import { createPortal } from 'react-dom';
import { WheelPicker } from '@/components/ui/WheelPicker';
import { useAppStore } from '@/store/useAppStore';
import { t } from '@/i18n';
import './RoutineTimePicker.css';

export const routineTime = (minute: number) => `${String(Math.floor(minute / 60)).padStart(2, '0')}:${String(minute % 60).padStart(2, '0')}`;
const hours = Array.from({ length: 24 }, (_, i) => String(i).padStart(2, '0'));
const minutes = Array.from({ length: 60 }, (_, i) => String(i).padStart(2, '0'));

/** Opening-local draft. Confirmation updates the rule editor, never persistence. */
export function RoutineTimePicker({ value, label, anchor, onCancel, onConfirm }: {
  value: number; label: string; anchor: HTMLElement; onCancel: () => void; onConfirm: (minute: number) => void;
}) {
  const language = useAppStore(s => s.language);
  const [draft, setDraft] = useState(value);
  const panel = useRef<HTMLElement>(null);
  const latestCancel = useRef(onCancel); latestCancel.current = onCancel;
  const [position, setPosition] = useState<CSSProperties>({});
  const host = anchor.closest<HTMLElement>('[data-routine-picker-host]')
    ?? document.getElementById('daily-status-surface');
  const mobile = window.innerWidth < 768;
  useLayoutEffect(() => {
    if (!host || !panel.current) return;
    // The existing interaction fence requires explicit capability on its event
    // target. These wheel nodes inspect a transient settings draft only.
    panel.current.querySelectorAll<HTMLElement>('.wheel-picker, .wheel-picker *').forEach(node => node.dataset.boundaryAction = 'inspect');
    const background = [...host.children].filter(node => !node.contains(panel.current));
    const prior = background.map(node => [node, node.hasAttribute('inert')] as const);
    background.forEach(node => node.setAttribute('inert', ''));
    panel.current.querySelector<HTMLElement>('[role=listbox]')?.focus();
    const update = () => {
      if (mobile) return;
      const frame = host.getBoundingClientRect(), trigger = anchor.getBoundingClientRect();
      const width = Math.min(280, host.clientWidth - 16);
      const height = panel.current?.offsetHeight ?? 340;
      setPosition({ width, left: Math.max(8, Math.min(trigger.left - frame.left, host.clientWidth - width - 8)), top: Math.max(8, Math.min(trigger.bottom - frame.top + 6, host.clientHeight - height - 8)) });
    };
    update(); window.addEventListener('resize', update); window.visualViewport?.addEventListener('resize', update);
    const key = (event: KeyboardEvent) => {
      if (event.isComposing) return;
      if (event.key === 'Escape') { event.preventDefault(); event.stopImmediatePropagation(); latestCancel.current(); }
      if (event.key === 'Tab') {
        const nodes = [...panel.current!.querySelectorAll<HTMLElement>('[role=listbox],button:not(:disabled)')];
        event.preventDefault(); event.stopImmediatePropagation();
        const index = nodes.indexOf(document.activeElement as HTMLElement);
        nodes[(index + (event.shiftKey ? -1 : 1) + nodes.length) % nodes.length]?.focus();
      }
    };
    document.addEventListener('keydown', key, true);
    return () => {
      prior.forEach(([node, inert]) => { if (!inert) node.removeAttribute('inert'); });
      document.removeEventListener('keydown', key, true); window.removeEventListener('resize', update); window.visualViewport?.removeEventListener('resize', update);
      queueMicrotask(() => { if (anchor.isConnected && !anchor.closest('[inert]')) anchor.focus(); });
    };
  }, [anchor, host, mobile]);
  if (!host) return null;
  return createPortal(<div className={`routine-time-layer ${mobile ? 'is-sheet' : 'is-popover'}`} data-boundary-action="inspect" onClick={event => event.stopPropagation()} onPointerDown={event => { if (event.target === event.currentTarget) onCancel(); }}>
    <section ref={panel} style={position} className="routine-time-picker" role="dialog" aria-modal="true" aria-label={label} data-boundary-action="inspect">
      <h3>{label}</h3><output aria-live="polite" aria-label={t('routine.draftTime', language)}>{routineTime(draft)}</output>
      <WheelPicker height={220} separators={[':']} columns={[
        { items: hours, selectedIndex: Math.floor(draft / 60), ariaLabel: t('routine.hour', language), onChange: hour => setDraft(current => hour * 60 + current % 60) },
        { items: minutes, selectedIndex: draft % 60, ariaLabel: t('routine.minute', language), onChange: minute => setDraft(current => Math.floor(current / 60) * 60 + minute) },
      ]}/>
      <footer><button type="button" data-boundary-action="inspect" onClick={onCancel}>{t('routine.cancel', language)}</button><button type="button" data-boundary-action="inspect" onClick={() => onConfirm(draft)}>{t('routine.confirmTime', language)}</button></footer>
    </section>
  </div>, host);
}
