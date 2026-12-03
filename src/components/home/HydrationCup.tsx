import { useCallback, useEffect, useId, useRef, useState } from 'react';
import {
  HYDRATION_CUP_LIQUID_CENTER_X,
  isVesselEmpty,
  liquidPath,
  ripplePath,
  surfaceRadius,
  surfaceY,
} from '@/features/home/hydrationCupGeometry';
import { liquidSwatch } from '@/features/home/hydrationDrinks';
import './HydrationCup.css';

/**
 * Hydration Cup 2.5D — presentation only.
 *
 * Contract:
 * - Renders the *draft* volume. It never reads or writes the hydration store.
 * - Owns one short animation (≤ 1.8 s) and then stops: no resident RAF loop.
 * - Stops on: reduced motion, tab hidden, vessel scrolled out of view, unmount.
 * - No WebGL/Three.js, no backdrop-filter, no global glass renderer change.
 */

const FILL_MS = 450;
const RIPPLE_MS = 1800;
const PULSE_MS = 820;
/** Prototype ripple amplitude, in viewBox units. */
const RIPPLE_AMPLITUDE = 3;
const prefersReducedMotion = () =>
  typeof window !== 'undefined' && typeof window.matchMedia === 'function'
    ? window.matchMedia('(prefers-reduced-motion: reduce)').matches
    : false;

export interface HydrationCupProps {
  /** Draft volume in ml (what the cup is about to record). */
  ml: number;
  /** Vessel capacity in ml — the level that paints the fill line. */
  capacityMl: number;
  /** Increment to replay the success rim highlight. */
  pulse?: number;
  /** Drink fill colour; defaults to water blue. */
  liquidColor?: string;
}

export function HydrationCup({ ml, capacityMl, pulse = 0, liquidColor }: HydrationCupProps) {
  const rawId = useId();
  const uid = rawId.replace(/[^a-zA-Z0-9_-]/g, '');
  const liquidRef = useRef<SVGPathElement>(null);
  const surfaceRef = useRef<SVGEllipseElement>(null);
  const rippleRef = useRef<SVGPathElement>(null);
  const liquidLayerRef = useRef<SVGGElement>(null);
  const cupRef = useRef<HTMLDivElement>(null);
  const paintedRef = useRef(ml);
  const rafRef = useRef(0);
  const visibleRef = useRef(true);
  const [pulsing, setPulsing] = useState(false);
  const swatch = liquidSwatch(liquidColor ?? '#6eb6d6');

  const paint = useCallback((value: number, wave: number, phase: number) => {
    const liquid = liquidRef.current;
    const surface = surfaceRef.current;
    const ripple = rippleRef.current;
    if (!liquid || !surface || !ripple) return;
    const y = surfaceY(value, capacityMl);
    liquid.setAttribute('d', liquidPath(value, capacityMl, wave));
    surface.setAttribute('cy', String(y));
    surface.setAttribute('rx', String(surfaceRadius(value, capacityMl)));
    surface.setAttribute('ry', String(10 + Math.abs(wave) * 0.2));
    ripple.setAttribute('d', ripplePath(value, capacityMl, wave, phase));
    if (liquidLayerRef.current) {
      liquidLayerRef.current.style.visibility = isVesselEmpty(value) ? 'hidden' : 'visible';
    }
    cupRef.current?.setAttribute('data-level', y.toFixed(3));
  }, [capacityMl]);

  const stop = useCallback(() => {
    if (rafRef.current) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = 0;
    }
    cupRef.current?.setAttribute('data-animating', 'false');
  }, []);

  const schedule = useCallback((frame: FrameRequestCallback) => {
    rafRef.current = requestAnimationFrame(frame);
    cupRef.current?.setAttribute('data-animating', 'true');
  }, []);

  // Paint the target level: animated when motion is allowed, otherwise instant.
  // A capacity change re-enters with `from === to`, which paints instantly
  // instead of replaying a fake fill.
  useEffect(() => {
    stop();
    const from = paintedRef.current;
    const to = ml;
    paintedRef.current = to;
    if (from === to || prefersReducedMotion() || !visibleRef.current || document.hidden) {
      paint(to, 0, 0);
      return;
    }
    const start = performance.now();
    const frame = (now: number) => {
      if (document.hidden || !visibleRef.current) {
        stop();
        paint(to, 0, 0);
        return;
      }
      const elapsed = now - start;
      const progress = Math.min(1, elapsed / FILL_MS);
      const eased = 1 - Math.pow(1 - progress, 3);
      const value = from + (to - from) * eased;
      const envelope = Math.pow(Math.max(0, 1 - elapsed / RIPPLE_MS), 2);
      paint(value, RIPPLE_AMPLITUDE * envelope, elapsed / 120);
      if (elapsed < RIPPLE_MS) {
        schedule(frame);
      } else {
        rafRef.current = 0;
        cupRef.current?.setAttribute('data-animating', 'false');
        paint(to, 0, 0);
      }
    };
    schedule(frame);
    return stop;
  }, [capacityMl, ml, paint, schedule, stop]);

  // Off-screen stops the animation; visibility and reduced-motion also stop it.
  useEffect(() => {
    const cup = cupRef.current;
    let observer: IntersectionObserver | null = null;
    if (cup && typeof IntersectionObserver === 'function') {
      observer = new IntersectionObserver((entries) => {
        visibleRef.current = entries[0]?.isIntersecting ?? true;
        if (!visibleRef.current) {
          stop();
          paint(paintedRef.current, 0, 0);
        }
      }, { threshold: 0.05 });
      observer.observe(cup);
    }
    const onHidden = () => {
      if (!document.hidden) return;
      stop();
      paint(paintedRef.current, 0, 0);
    };
    const motion = typeof window.matchMedia === 'function' ? window.matchMedia('(prefers-reduced-motion: reduce)') : null;
    const onMotion = () => {
      if (!motion?.matches) return;
      stop();
      paint(paintedRef.current, 0, 0);
    };
    document.addEventListener('visibilitychange', onHidden);
    motion?.addEventListener('change', onMotion);
    const onPageHide = () => stop();
    window.addEventListener('pagehide', onPageHide);
    return () => {
      observer?.disconnect();
      document.removeEventListener('visibilitychange', onHidden);
      motion?.removeEventListener('change', onMotion);
      window.removeEventListener('pagehide', onPageHide);
      stop();
    };
  }, [paint, stop]);

  // Success rim highlight — one shot, then removed.
  useEffect(() => {
    if (!pulse) return undefined;
    setPulsing(true);
    const timer = window.setTimeout(() => setPulsing(false), PULSE_MS);
    return () => window.clearTimeout(timer);
  }, [pulse]);

  const y = surfaceY(ml, capacityMl);
  const radius = surfaceRadius(ml, capacityMl);
  const empty = isVesselEmpty(ml);

  return (
    <div
      ref={cupRef}
      className={`hyd-cup${pulsing ? ' is-pulsing' : ''}${empty ? ' is-empty' : ''}`}
      data-testid="hydration-cup"
      data-drink-color={liquidColor ?? "#6eb6d6"}
      data-ml={String(ml)}
      data-capacity={String(capacityMl)}
      data-level={y.toFixed(3)}
      data-animating="false"
    >
      <svg
        className="hyd-cup__svg"
        viewBox="0 0 300 340"
        role="img"
        aria-labelledby={`${uid}-title`}
      >
        <title id={`${uid}-title`}>{`透明玻璃杯，本次選擇 ${ml} ml`}</title>
        <defs>
          <linearGradient id={`${uid}-glass`} x1="0" x2="1">
            <stop stopColor="#d7f4ff" stopOpacity="0.38" />
            <stop offset="0.16" stopColor="#fff" stopOpacity="0.08" />
            <stop offset="0.72" stopColor="#92c5df" stopOpacity="0.03" />
            <stop offset="1" stopColor="#d4eeff" stopOpacity="0.42" />
          </linearGradient>
          <linearGradient id={`${uid}-water`} x1="0" y1="0" x2="0.8" y2="1">
            <stop stopColor={swatch.top} stopOpacity="0.72" />
            <stop offset="0.6" stopColor={swatch.mid} stopOpacity="0.78" />
            <stop offset="1" stopColor={swatch.deep} stopOpacity="0.9" />
          </linearGradient>
          <linearGradient id={`${uid}-edge`}>
            <stop stopColor="#7696ae" />
            <stop offset="0.2" stopColor="#f2fbff" />
            <stop offset="0.65" stopColor="#7ea4bb" />
            <stop offset="1" stopColor="#d5f4ff" />
          </linearGradient>
          <radialGradient id={`${uid}-shadow`}>
            <stop stopColor="#274f6c" stopOpacity="0.25" />
            <stop offset="1" stopColor="#274f6c" stopOpacity="0" />
          </radialGradient>
          <clipPath id={`${uid}-inside`}>
            <path d="M68 63 Q150 43 232 63 L220 281 Q150 311 80 281Z" />
          </clipPath>
        </defs>
        <g className="hyd-cup__shadow">
          <ellipse cx="153" cy="307" rx="112" ry="20" fill={`url(#${uid}-shadow)`} />
        </g>
        <g className="hyd-cup__body">
          <path
            d="M62 58 Q150 32 238 58 L226 285 Q150 320 74 285Z"
            fill={`url(#${uid}-glass)`}
            stroke={`url(#${uid}-edge)`}
            strokeWidth="1.6"
          />
        </g>
        <g clipPath={`url(#${uid}-inside)`} ref={liquidLayerRef} style={{ visibility: empty ? 'hidden' : 'visible' }}>
          <path
            ref={liquidRef}
            d={liquidPath(ml, capacityMl)}
            fill={`url(#${uid}-water)`}
            data-testid="hydration-cup-liquid"
          />
          <ellipse
            ref={surfaceRef}
            cx={HYDRATION_CUP_LIQUID_CENTER_X}
            cy={y}
            rx={radius}
            ry="10"
            fill={swatch.surface}
            fillOpacity="0.4"
            stroke={swatch.ripple}
            strokeOpacity="0.65"
            data-testid="hydration-cup-surface"
          />
          <path ref={rippleRef} fill="none" stroke={swatch.ripple} strokeWidth="1" opacity="0.5" />
        </g>
        <g className="hyd-cup__reflection" fill="none">
          <ellipse cx="150" cy="58" rx="88" ry="20" stroke={`url(#${uid}-edge)`} strokeWidth="2" />
          <ellipse cx="150" cy="60" rx="82" ry="15" stroke="#effbff" strokeOpacity="0.65" />
          <path d="M74 83 84 266" stroke="#fff" strokeOpacity="0.55" strokeWidth="4" strokeLinecap="round" />
          <path d="M82 90 88 190" stroke="#fff" strokeOpacity="0.7" strokeWidth="1.5" />
          <path d="M226 88 217 266" stroke="#b8e6fa" strokeOpacity="0.6" strokeWidth="3" />
          <path d="M77 282 Q150 312 223 282 M81 291 Q150 320 219 291" stroke={`url(#${uid}-edge)`} strokeWidth="2" />
          <path
            className="hyd-cup__shine"
            d="M66 62 Q150 37 237 61 L226 285 Q150 320 74 285Z"
            stroke="#e2faff"
            strokeWidth="4"
          />
        </g>
        <g className="hyd-cup__decoration" opacity="0.65" fill="none" stroke="currentColor" strokeWidth="1.3">
          <path d="M153 100a9 9 0 1 0 7 14 8 8 0 0 1-7-14Z" />
          <path d="m165 95 1 3 3 1-3 1-1 3-1-3-3-1 3-1Z" />
        </g>
      </svg>
      <b className="hyd-cup__amount" aria-hidden="true">
        {ml}<small>ml</small>
      </b>
    </div>
  );
}
