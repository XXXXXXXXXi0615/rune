import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { useState } from 'react';
import { PeriodMoodSlider } from '@/components/period/PeriodMoodSlider';
import { PERIOD_MOODS, type PeriodMood } from '@/utils/periodStorage';

function Harness({ initial, unknown }: { initial?: PeriodMood; unknown?: string }) {
  const [value, setValue] = useState<PeriodMood | string | undefined>(unknown ?? initial);
  return (
    <div>
      <PeriodMoodSlider value={value} onChange={setValue} label="心緒刻度" />
      <output data-testid="mood-value">{value === undefined ? 'UNSET' : String(value)}</output>
    </div>
  );
}

describe('PeriodMoodSlider', () => {
  let container: HTMLDivElement;
  let root: Root;

  beforeEach(() => {
    (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
  });

  afterEach(() => {
    act(() => root.unmount());
    container.remove();
  });

  function mount(props?: { initial?: PeriodMood; unknown?: string }) {
    act(() => { root.render(<Harness {...props} />); });
  }

  function radio(value: string) {
    return container.querySelector<HTMLInputElement>(`[data-testid="period-mood-scale"] input[type="radio"][value="${value}"]`);
  }

  it('keeps 未紀錄 distinct from 平穩, and 平穩 stores calm', () => {
    mount();
    const radios = container.querySelectorAll<HTMLInputElement>('[data-testid="period-mood-scale"] input[type="radio"]');
    expect([...radios].map((item) => item.value)).toEqual(['', ...PERIOD_MOODS.map((item) => item.key)]);
    expect(radio('')?.checked).toBe(true);
    expect(radio('calm')?.checked).toBe(false);
    expect(container.querySelector('[data-testid="mood-value"]')?.textContent).toBe('UNSET');

    act(() => { radio('calm')?.click(); });
    expect(container.querySelector('[data-testid="mood-value"]')?.textContent).toBe('calm');
    expect(radio('calm')?.checked).toBe(true);

    act(() => { radio('')?.click(); });
    expect(container.querySelector('[data-testid="mood-value"]')?.textContent).toBe('UNSET');
    expect(radio('')?.checked).toBe(true);
  });

  it('does not coerce an unknown stored mood onto 未紀錄 or 平穩', () => {
    mount({ unknown: 'legacy-mood' });
    expect(container.querySelector('[data-testid="period-mood-scale"]')?.hasAttribute('data-unknown')).toBe(true);
    expect(radio('')?.checked).toBe(false);
    expect(radio('calm')?.checked).toBe(false);
    expect(container.querySelector('[data-testid="mood-value"]')?.textContent).toBe('legacy-mood');
  });
});
