import type { PointerEvent as ReactPointerEvent, KeyboardEvent as ReactKeyboardEvent } from 'react';

const PRESS_MS = 280;

function prefersReducedMotion(): boolean {
  return typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

export function tactileVibrate(): void {
  try {
    const vibrate = navigator.vibrate?.bind(navigator);
    if (typeof vibrate === 'function') vibrate(8);
  } catch {
    /* unsupported, denied, or missing */
  }
}

export function beginTactilePress(el: HTMLElement | null, haptic: boolean): void {
  if (!el) return;
  el.classList.remove('is-releasing');
  el.classList.add('is-pressed');
  if (haptic) tactileVibrate();
}

export function endTactilePress(el: HTMLElement | null): void {
  if (!el || !el.classList.contains('is-pressed')) return;
  el.classList.remove('is-pressed');
  if (prefersReducedMotion()) return;
  el.classList.remove('is-releasing');
  // Force a reflow so the spring can restart if the user taps quickly.
  void el.offsetWidth;
  el.classList.add('is-releasing');
  window.setTimeout(() => el.classList.remove('is-releasing'), PRESS_MS + 40);
}

export function tactilePointerHandlers(getEl: () => HTMLElement | null) {
  return {
    onPointerDown: (event: ReactPointerEvent<HTMLElement>) => {
      if (event.button !== 0) return;
      const el = getEl();
      el?.classList.add('is-pointer-intent');
      beginTactilePress(el, true);
    },
    onPointerUp: () => endTactilePress(getEl()),
    onPointerCancel: () => endTactilePress(getEl()),
    onLostPointerCapture: () => endTactilePress(getEl()),
    onPointerLeave: (event: ReactPointerEvent<HTMLElement>) => {
      if (event.buttons !== 0) endTactilePress(getEl());
    },
    onKeyDown: (event: ReactKeyboardEvent<HTMLElement>) => {
      if (event.key === 'Tab') getEl()?.classList.remove('is-pointer-intent');
      if (event.key !== 'Enter' && event.key !== ' ') return;
      getEl()?.classList.remove('is-pointer-intent');
      beginTactilePress(getEl(), false);
    },
    onKeyUp: (event: ReactKeyboardEvent<HTMLElement>) => {
      if (event.key !== 'Enter' && event.key !== ' ') return;
      endTactilePress(getEl());
    },
    onBlur: () => {
      const el = getEl();
      el?.classList.remove('is-pointer-intent');
      endTactilePress(el);
    },
  };
}
