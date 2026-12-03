import type { CheckInDayPresentation } from '@/features/tideclock/checkInDayPresentation';
import { ObservatoryStar } from '@/components/icons/ObservatoryStar';
import { useObservatoryConfirmation } from '@/components/home/observatory/useObservatoryConfirmation';

interface ObservatoryStatusContentProps {
  presentation: CheckInDayPresentation;
  status: string;
  /** Static kicker. Defaults to the hydration owner's label; callers may pass a
   *  route-scoped label without changing the button, state owner or interaction. */
  label?: string;
}

/**
 * Presentation-only Observatory identity for Capsule ②.
 *
 * The canonical check-in record owns the star's resting state. Transient phases are
 * driven only by the post-commit completion event, so reload/hydration never
 * replays success and this component never writes business state.
 */
export function ObservatoryStatusContent({ presentation, status, label = 'DAILY STATUS' }: ObservatoryStatusContentProps) {
  const { phase, confirming, reducedMotion } = useObservatoryConfirmation(presentation.reported);

  return (
    <>
      <span
        className="obs-anchor"
        data-phase={phase}
        data-confirming={confirming ? 'true' : 'false'}
        data-reduced-motion={reducedMotion ? 'true' : 'false'}
        data-testid="observatory-status-anchor"
        aria-hidden="true"
      >
        <ObservatoryStar size={13} className="obs-star-icon" />
        <span className="obs-check">✓</span>
      </span>
      <span className="obs-text">
        <span className="obs-label">{label}</span>
        <span className="obs-value" lang="zh-Hant">{status}</span>
      </span>
    </>
  );
}
