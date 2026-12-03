import { useLayoutEffect, useRef, type RefObject } from 'react';
import {
  ISLAND_MOTION,
  clamp01,
  collapseSwell,
  contentStagger,
  quartOut,
} from './musicIslandMotion';

export type IslandProgressInput = {
  expanded: boolean;
  /** Reduced motion: land on the target before paint, no tween, no swell. */
  instant: boolean;
  /** False while the island is unmounted (`/music`, Focus Island, no session). */
  attached: boolean;
};

/**
 * Drives `--island-p`, `--island-late` and `--island-swell` on the island node.
 *
 * Why CSS variables and not React state: the tween runs at frame rate while the
 * island already re-renders on every store tick (`timeupdate` → `currentTime`).
 * Writing three custom properties avoids a reconciliation pass per frame and
 * keeps every geometric value reading from one number.
 *
 * Interruption: each run cancels the in-flight frame and resumes from the last
 * painted value, so rapid toggles neither queue nor replay.
 *
 * useLayoutEffect, not useEffect: on re-attach (the island unmounts on `/music`
 * and under Focus) the first paint must already be at the right size, otherwise
 * an expanded island flashes compact for one frame.
 */
export function useIslandProgress(
  ref: RefObject<HTMLElement | null>,
  { expanded, instant, attached }: IslandProgressInput,
) {
  const progress = useRef(expanded ? 1 : 0);
  const frame = useRef(0);
  const owner = useRef<HTMLElement | null>(null);

  useLayoutEffect(() => {
    const element = ref.current;
    if (frame.current) {
      cancelAnimationFrame(frame.current);
      frame.current = 0;
    }
    if (!attached || !element) return undefined;

    const target = expanded ? 1 : 0;

    const paint = (value: number, swell: number) => {
      element.style.setProperty('--island-p', value.toFixed(4));
      element.style.setProperty('--island-late', contentStagger(value).toFixed(4));
      element.style.setProperty('--island-swell', swell.toFixed(4));
    };

    const settle = () => {
      progress.current = target;
      paint(target, 1);
    };

    /* First attach, re-attach after being hidden, reduced motion, or already at
       the target: land exactly, never animate. */
    if (owner.current !== element || instant || progress.current === target) {
      owner.current = element;
      settle();
      return undefined;
    }

    const from = progress.current;
    const started = performance.now();

    const step = (now: number) => {
      const k = clamp01((now - started) / ISLAND_MOTION.durationMs);
      const value = from + (target - from) * quartOut(k);
      progress.current = value;
      paint(value, target === 0 ? collapseSwell(value) : 1);
      if (k < 1) {
        frame.current = requestAnimationFrame(step);
      } else {
        frame.current = 0;
        settle();
      }
    };

    frame.current = requestAnimationFrame(step);

    return () => {
      if (frame.current) {
        cancelAnimationFrame(frame.current);
        frame.current = 0;
      }
    };
  }, [ref, expanded, instant, attached]);
}
