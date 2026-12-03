import type { ObservatoryPhase } from './useObservatoryConfirmation';

/**
 * Observatory observation star — inline SVG port of the reference geometry.
 *
 * The reference builds one four-point star with an inner radius of 19% of the
 * outer radius (`starPath(cx, cy, r, r*0.19)`), rotated so a point faces up.
 * The same primitive is reused at a larger radius as a soft halo instead of a
 * canvas radial gradient, which keeps the glyph crisp at 18px in both themes
 * and costs no canvas context.
 *
 * Nothing here animates on its own; every transform/opacity change is driven by
 * the `data-phase` attribute the capsule publishes, so reduced-motion users see
 * a static state with no `animation` or `transition` left to finish.
 */

/** Alternating four-point star, inner radius = 19% of outer (reference ratio). */
function starPoints(cx: number, cy: number, outerRadius: number, rotation = -Math.PI / 2): string {
  const innerRadius = outerRadius * 0.19;
  const points: string[] = [];
  for (let i = 0; i < 8; i += 1) {
    const angle = rotation + (i * Math.PI) / 4;
    const radius = i % 2 === 0 ? outerRadius : innerRadius;
    points.push(`${(cx + Math.cos(angle) * radius).toFixed(2)},${(cy + Math.sin(angle) * radius).toFixed(2)}`);
  }
  return points.join(' ');
}

const CENTER_X = 12;
const CENTER_Y = 12;
/* Geometry is authored in a 24-unit viewBox rendered into an 18px box, so one
   unit is 0.75px: the star spans 16.5px, the seal ring 17.4px, and the orbit
   sits just outside the star as a subtle surrounding track. */
const HALO_POINTS = starPoints(CENTER_X, CENTER_Y, 12.0);
const STAR_POINTS = starPoints(CENTER_X, CENTER_Y, 11.0);
const SEAL_RADIUS = 11.6;
const ORBIT_RADIUS = SEAL_RADIUS + 1.0;
/** `pathLength` normalises the seal sweep so the dash math is theme-independent. */
const SEAL_PATH_LENGTH = 100;

export function ObservatoryStarGlyph({ phase }: { phase: ObservatoryPhase }) {
  const sealReady = phase === 'seal' || phase === 'confirmed';

  return (
    <svg
      className="obs-glyph"
      viewBox="0 0 24 24"
      width="18"
      height="18"
      aria-hidden="true"
      focusable="false"
    >
      <polygon className="obs-glyph__halo" points={HALO_POINTS} />
      <polygon className="obs-glyph__star" points={STAR_POINTS} />
      <circle className="obs-glyph__orbit" cx={CENTER_X} cy={CENTER_Y} r={ORBIT_RADIUS} />
      <circle
        className="obs-glyph__seal"
        cx={CENTER_X}
        cy={CENTER_Y}
        r={SEAL_RADIUS}
        pathLength={SEAL_PATH_LENGTH}
        strokeDasharray={`${SEAL_PATH_LENGTH} 6`}
        data-ready={sealReady ? 'true' : 'false'}
      />
    </svg>
  );
}
