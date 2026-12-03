import { useLayoutEffect, useState } from 'react';

/** Bounds for character portals, measured from the mounted Chat workspace. */
export function useCharacterFrame(active = true) {
  const [frame, setFrame] = useState(() => ({ left: 0, right: window.innerWidth, top: 0, bottom: window.innerHeight }));

  useLayoutEffect(() => {
    const owner = document.querySelector<HTMLElement>('#chat-view .cw-main');
    if (!owner) return;
    const measure = () => {
      const rect = owner.getBoundingClientRect();
      const next = {
        left: Math.max(0, rect.left),
        right: Math.min(window.innerWidth, rect.right),
        top: Math.max(0, rect.top),
        bottom: Math.min(window.innerHeight, rect.bottom),
      };
      setFrame((current) => Object.keys(next).every((key) => current[key as keyof typeof next] === next[key as keyof typeof next]) ? current : next);
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(owner);
    window.addEventListener('resize', measure);
    window.addEventListener('scroll', measure, true);
    return () => {
      observer.disconnect();
      window.removeEventListener('resize', measure);
      window.removeEventListener('scroll', measure, true);
    };
  }, [active]);

  return frame;
}
