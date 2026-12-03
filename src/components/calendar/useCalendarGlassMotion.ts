import { useEffect, type RefObject } from 'react';

/** CSS owns timing; Motion and Web Animations consume the same millisecond tokens. */
export function calendarMotionMs(name: string) {
  const node = document.getElementById('calendar-view');
  return node ? parseFloat(getComputedStyle(node).getPropertyValue(`--lg-motion-${name}`)) || 150 : 150;
}

const animatedAgendas = new WeakSet<HTMLElement>();

/** Play only on entry to the month view, using the rows already present. */
export function animateCalendarAgenda(node: HTMLElement | null) {
  if (!node || animatedAgendas.has(node) || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  animatedAgendas.add(node);

  const duration = calendarMotionMs('fade');
  node.querySelectorAll('.ct-month-agenda-event').forEach((row, index) => {
    if (index >= 3) return;
    row.animate(
      [{ opacity: 0.6, translate: '0 4px' }, { opacity: 1, translate: 'none' }],
      { duration, delay: index * 20, easing: 'ease-out', fill: 'backwards' },
    );
  });
}

export function calendarSelectionHaptic() {
  try { if (typeof navigator.vibrate === 'function') navigator.vibrate(8); } catch { /* Optional web feedback. */ }
}

/** Bounded, event-driven rAF: no render per frame, no idle animation loop. */
export function useCalendarHighlight(ref: RefObject<HTMLDivElement | null>, active: boolean, reduced: boolean) {
  useEffect(() => {
    const node = ref.current;
    if (!active || !node || reduced) return;
    let frame = 0;
    const current = { x: 18, y: -6 }, target = { ...current };
    const tick = () => {
      current.x += (target.x - current.x) * .14;
      current.y += (target.y - current.y) * .14;
      node.style.setProperty('--mx', `${current.x.toFixed(2)}%`);
      node.style.setProperty('--my', `${current.y.toFixed(2)}%`);
      if (Math.abs(target.x - current.x) + Math.abs(target.y - current.y) > .08) frame = requestAnimationFrame(tick);
      else frame = 0;
    };
    const wake = () => { if (!frame) frame = requestAnimationFrame(tick); };
    const point = (event: PointerEvent) => {
      const rect = node.getBoundingClientRect();
      target.x = Math.max(0, Math.min(100, (event.clientX - rect.left) / rect.width * 100));
      target.y = Math.max(0, Math.min(100, (event.clientY - rect.top) / rect.height * 100));
      wake();
    };
    const reset = () => { target.x = 18; target.y = -6; wake(); };
    const scroll = () => {
      target.y = Math.min(90, -6 + (node.parentElement?.scrollTop || 0) * .12);
      wake();
    };
    const ripple = (event: PointerEvent) => {
      point(event);
      const button = (event.target as Element).closest<HTMLButtonElement>('button[data-date]');
      const light = button?.querySelector<HTMLElement>('.ct-touch-highlight');
      if (!button || !light) return;
      const rect = button.getBoundingClientRect();
      light.style.left = `${event.clientX - rect.left}px`;
      light.style.top = `${event.clientY - rect.top}px`;
      light.getAnimations().forEach(animation => animation.cancel());
      light.animate([{ opacity: .6, transform: 'translate(-50%,-50%) scale(.1)' }, { opacity: 0, transform: 'translate(-50%,-50%) scale(2)' }], { duration: calendarMotionMs('select'), easing: 'ease-out' });
    };
    const scroller = node.parentElement;
    node.addEventListener('pointermove', point, { passive: true });
    node.addEventListener('pointerdown', ripple, { passive: true });
    node.addEventListener('pointerleave', reset);
    scroller?.addEventListener('scroll', scroll, { passive: true });
    return () => {
      cancelAnimationFrame(frame);
      node.removeEventListener('pointermove', point);
      node.removeEventListener('pointerdown', ripple);
      node.removeEventListener('pointerleave', reset);
      scroller?.removeEventListener('scroll', scroll);
      node.style.removeProperty('--mx');
      node.style.removeProperty('--my');
    };
  }, [ref, active, reduced]);
}
