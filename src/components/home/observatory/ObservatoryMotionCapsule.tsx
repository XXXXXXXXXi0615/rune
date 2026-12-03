import { ObservatoryStarGlyph } from './ObservatoryStarGlyph';
import { useObservatoryConfirmation } from './useObservatoryConfirmation';
import type { CheckInDayPresentation } from '@/features/tideclock/checkInDayPresentation';
import './observatory-capsule.css';

/**
 * Observatory Motion Capsule — inner content of the existing header status
 * button.
 *
 * This component owns **presentation only**. It is mounted inside the
 * canonical `[data-daily-status-anchor]` button that `UsageControlPanel`
 * already renders; that button keeps its own element, `onClick`, refs,
 * `aria-haspopup` / `aria-expanded` / `aria-controls`, focus-visible styling and
 * keyboard behaviour. No second button is created and no check-in action is
 * duplicated here.
 *
 * The capsule is keyed on the local date so a day rollover mounts a fresh
 * instance: the transient confirmation state can never leak into a new day.
 *
 * Preserved DOM contract: `.usage-ctrl-checkin-label` and `<time>` stay in place
 * so the existing header geometry, anti-clipping and text assertions keep
 * holding. The legacy `○` / `✓` marker text is kept verbatim in the DOM (the
 * capsule's status text contract has always carried it, and the daily-status
 * consistency spec asserts it) but it is visually hidden: the star glyph IS the
 * marker now, exactly as the brief specifies ("顯示觀測星芒"), and the visible
 * state truth remains the label plus the real receipt time. It is marked
 * `aria-hidden` because the button's accessible name is the action label.
 */
export function ObservatoryMotionCapsule({ presentation }: { presentation: CheckInDayPresentation }) {
  const { phase, confirming, reducedMotion } = useObservatoryConfirmation(presentation.reported);

  return (
    <span
      className="obs-visual"
      data-phase={phase}
      data-reported={presentation.reported ? 'true' : 'false'}
      data-confirming={confirming ? 'true' : 'false'}
      data-reduced-motion={reducedMotion ? 'true' : 'false'}
      data-testid="observatory-motion-capsule"
    >
      <span className="obs-host" aria-hidden="true">
        <ObservatoryStarGlyph phase={phase} />
        {/* Legacy status character. Visually hidden (the star glyph is the
            marker) but retained in textContent so the capsule's status text
            contract and its assertions keep holding. */}
        <span className="obs-marker">
          {presentation.marker}
          {' '}
        </span>
      </span>
      <span className="usage-ctrl-checkin-label">{presentation.statusLabel}</span>
      <span className="status-dot" aria-hidden="true"> · </span>
      <time>{presentation.timeLabel}</time>
    </span>
  );
}
