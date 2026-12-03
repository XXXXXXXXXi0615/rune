import type { PointerEvent as ReactPointerEvent } from 'react';

export const CHARACTER_DM_LONG_PRESS_MS = 520;

export function bindLongPress(onLongPress: () => void, onClick?: () => void) {
  let timer: ReturnType<typeof setTimeout> | null = null;
  let didLong = false;
  const clear = () => {
    if (timer) {
      clearTimeout(timer);
      timer = null;
    }
  };
  return {
    onPointerDown: (event: ReactPointerEvent<HTMLElement>) => {
      if (event.button !== 0 && event.pointerType !== 'touch') return;
      didLong = false;
      clear();
      timer = setTimeout(() => {
        didLong = true;
        timer = null;
        try { navigator.vibrate?.(10); } catch { /* optional */ }
        onLongPress();
      }, CHARACTER_DM_LONG_PRESS_MS);
    },
    onPointerUp: () => {
      const wasLong = didLong;
      clear();
      if (!wasLong) onClick?.();
    },
    onPointerCancel: () => { clear(); },
    onPointerLeave: () => { clear(); },
    onContextMenu: (event: { preventDefault: () => void }) => { event.preventDefault(); },
  };
}
