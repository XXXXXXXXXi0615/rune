import { useId } from 'react';
import { FLOW_LEVELS } from '@/utils/periodStorage';
import { hapticLight } from '@/utils/haptics';
import { softClick } from '@/utils/softClick';

/** Canonical values stay the repo enum: 無/點滴/輕/中/重 (stored as-is). */
export const PERIOD_FLOW_VALUES = FLOW_LEVELS;

const UNRECORDED_LABEL = '未紀錄';

function isKnownFlow(value: string): boolean {
  return value === '' || FLOW_LEVELS.includes(value);
}

/**
 * Discrete text choices for flow. Empty string still means "not recorded".
 * Unknown stored values are left selected as none of the known choices,
 * and are not rewritten until the user picks a known option.
 */
export function PeriodFlowOrbSelector({
  value,
  onChange,
  label,
  labelledBy,
}: {
  value: string;
  onChange: (value: string) => void;
  label: string;
  labelledBy?: string;
}) {
  const name = useId();
  const known = isKnownFlow(value);

  const choose = (next: string) => {
    if (next === value) return;
    hapticLight();
    softClick();
    onChange(next);
  };

  return (
    <div
      className="period-choice period-choice--flow"
      data-testid="period-flow-scale"
      data-unset={value === '' || undefined}
      data-unknown={value !== '' && !known || undefined}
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
            checked={value === ''}
            onChange={() => choose('')}
          />
          <span>{UNRECORDED_LABEL}</span>
        </label>
        {FLOW_LEVELS.map((item) => (
          <label key={item} className="period-choice-option">
            <input
              type="radio"
              name={name}
              value={item}
              checked={value === item}
              onChange={() => choose(item)}
            />
            <span>{item}</span>
          </label>
        ))}
      </div>
    </div>
  );
}
