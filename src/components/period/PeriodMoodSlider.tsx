import { useId } from 'react';
import { PERIOD_MOODS, type PeriodMood } from '@/utils/periodStorage';
import { hapticLight } from '@/utils/haptics';
import { softClick } from '@/utils/softClick';

const UNRECORDED_LABEL = '未紀錄';

function isKnownMood(value?: PeriodMood | string): value is PeriodMood {
  return PERIOD_MOODS.some((item) => item.key === value);
}

/**
 * Discrete text choices for mood. `undefined` still means "not recorded".
 * Unknown stored values are not rewritten until the user picks a known option.
 */
export function PeriodMoodSlider({
  value,
  onChange,
  label,
  labelledBy,
}: {
  value?: PeriodMood | string;
  onChange: (value: PeriodMood | undefined) => void;
  label: string;
  labelledBy?: string;
}) {
  const name = useId();
  const known = value == null || isKnownMood(value);

  const choose = (next: PeriodMood | undefined) => {
    if (next === value) return;
    hapticLight();
    softClick();
    onChange(next);
  };

  return (
    <div
      className="period-choice period-choice--mood"
      data-testid="period-mood-scale"
      data-unset={value == null || undefined}
      data-unknown={value != null && !known || undefined}
    >
      <div
        className="period-choice-grid"
        role="radiogroup"
        aria-label={labelledBy ? undefined : label}
        aria-labelledby={labelledBy}
      >
        <label className="period-choice-option">
          <input
            type="radio"
            name={name}
            value=""
            checked={value == null}
            onChange={() => choose(undefined)}
          />
          <span>{UNRECORDED_LABEL}</span>
        </label>
        {PERIOD_MOODS.map((mood) => (
          <label key={mood.key} className="period-choice-option">
            <input
              type="radio"
              name={name}
              value={mood.key}
              checked={value === mood.key}
              onChange={() => choose(mood.key)}
            />
            <span>{mood.label}</span>
          </label>
        ))}
      </div>
    </div>
  );
}
