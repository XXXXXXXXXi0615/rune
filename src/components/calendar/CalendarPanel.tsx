import { useLayoutEffect, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { useReducedMotion } from 'framer-motion';

type CalendarPanelProps = {
  title: string;
  onClose: () => void;
  children: ReactNode;
  surfaceClassName?: string;
  kind?: 'settings' | 'search';
};

export function CalendarPanel({ title, onClose, children, kind, surfaceClassName }: CalendarPanelProps) {
  const reduced = useReducedMotion();
  const ref = useRef<HTMLDivElement>(null);
  const layerRef = useRef<HTMLDivElement>(null);
  const drag = useRef<number | null>(null);
  const [pull, setPull] = useState(0);

  useLayoutEffect(() => {
    const previous = document.activeElement as HTMLElement | null;
    const app = document.getElementById('app');
    const wasInert = app?.inert;
    if (app) app.inert = true;
    const initial = kind === 'search' ? ref.current?.querySelector('input') : ref.current;
    initial?.focus({ preventScroll: true });
    return () => {
      if (app && !wasInert) app.inert = false;
      if (previous?.isConnected) previous.focus({ preventScroll: true });
    };
  }, [kind]);

  const handleKeyDown = (event: KeyboardEvent<HTMLElement>) => {
    if ((event.target as HTMLElement).closest('[role="dialog"]') !== ref.current) return;
    if (event.key === 'Escape') {
      event.stopPropagation();
      onClose();
    }
    if (event.key === 'Tab') {
      const nodes = [...event.currentTarget.querySelectorAll<HTMLElement>('button:not(:disabled),input,select,a[href],[tabindex="0"]')]
        .filter(node => node.getClientRects().length > 0 && node.tabIndex >= 0);
      const index = nodes.indexOf(document.activeElement as HTMLElement);
      if (event.shiftKey && index <= 0) {
        event.preventDefault();
        nodes.at(-1)?.focus();
      } else if (!event.shiftKey && (index === -1 || index === nodes.length - 1)) {
        event.preventDefault();
        nodes[0]?.focus();
      }
    }
  };
  const dialog = { tabIndex: -1, role: 'dialog', 'aria-modal': true, 'aria-label': title, onKeyDown: handleKeyDown };

  return createPortal(
    <div ref={layerRef} className="ct-panel-overlay" onPointerDown={event => {
      if (event.target !== event.currentTarget) return;
      onClose();
    }}>
      <section ref={ref} {...dialog} className={`ct-utility-sheet lg-surface lg-sheet${kind ? ` ct-sheet-${kind}` : ''}${surfaceClassName ? ` ${surfaceClassName}` : ''}`}
        style={pull && !reduced ? { translate: `0 ${pull}px` } : undefined}>
        <div className="ct-glass-grip" aria-hidden="true" onPointerDown={event => {
          drag.current = event.clientY;
          event.currentTarget.setPointerCapture(event.pointerId);
        }} onPointerMove={event => {
          if (drag.current !== null) setPull(Math.max(0, event.clientY - drag.current));
        }} onPointerUp={() => {
          if (pull >= 60) onClose();
          drag.current = null;
          setPull(0);
        }} onPointerCancel={() => {
          drag.current = null;
          setPull(0);
        }} />
        <header className="lg-sheet__head">
          <h2 className="lg-sheet__title">{title}</h2>
          <button type="button" onClick={onClose} aria-label={`關閉${title}`}>完成</button>
        </header>
        {children}
      </section>
    </div>, document.body);
}
