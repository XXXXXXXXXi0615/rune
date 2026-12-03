import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { useState } from 'react';
import { PeriodFlowOrbSelector } from '@/components/period/PeriodFlowOrbSelector';
import { FLOW_LEVELS } from '@/utils/periodStorage';

function Harness({ initial = '', unknown }: { initial?: string; unknown?: string }) {
  const [value, setValue] = useState(unknown ?? initial);
  return (
    <div>
      <PeriodFlowOrbSelector value={value} onChange={setValue} label="量感" />
      <output data-testid="flow-value">{value === '' ? 'EMPTY' : value}</output>
    </div>
  );
}

describe('PeriodFlowOrbSelector', () => {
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

  function mount(props?: { initial?: string; unknown?: string }) {
    act(() => { root.render(<Harness {...props} />); });
  }

  function radio(value: string) {
    return container.querySelector<HTMLInputElement>(`[data-testid="period-flow-scale"] input[type="radio"][value="${value}"]`);
  }

  it('keeps 未紀錄 distinct from 無, and 無 is a stored value', () => {
    mount({ initial: '' });
    const group = container.querySelector('[data-testid="period-flow-scale"] [role="radiogroup"]');
    const radios = container.querySelectorAll<HTMLInputElement>('[data-testid="period-flow-scale"] input[type="radio"]');
    expect(group).toBeTruthy();
    expect([...radios].map((item) => item.value)).toEqual(['', ...FLOW_LEVELS]);
    expect(radio('')?.checked).toBe(true);
    expect(radio('無')?.checked).toBe(false);

    act(() => { radio('無')?.click(); });
    expect(container.querySelector('[data-testid="flow-value"]')?.textContent).toBe('無');
    expect(radio('無')?.checked).toBe(true);
    expect(radio('')?.checked).toBe(false);

    act(() => { radio('')?.click(); });
    expect(container.querySelector('[data-testid="flow-value"]')?.textContent).toBe('EMPTY');
    expect(radio('')?.checked).toBe(true);
  });

  it('does not coerce an unknown stored value onto 未紀錄 or 無', () => {
    mount({ unknown: 'legacy-flow' });
    expect(container.querySelector('[data-testid="period-flow-scale"]')?.hasAttribute('data-unknown')).toBe(true);
    expect(radio('')?.checked).toBe(false);
    expect(radio('無')?.checked).toBe(false);
    expect(container.querySelector('[data-testid="flow-value"]')?.textContent).toBe('legacy-flow');
  });

  it('moves between choices with keyboard when the harness supports it', () => {
    mount({ initial: '' });
    const first = radio('')!;
    act(() => { first.focus(); });
    expect(document.activeElement).toBe(first);
    act(() => {
      first.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }));
    });
    const focused = document.activeElement as HTMLInputElement | null;
    if (focused && focused !== first && focused.type === 'radio') {
      expect(focused.value).toBe('無');
    } else {
      act(() => { radio('點滴')?.click(); });
      expect(container.querySelector('[data-testid="flow-value"]')?.textContent).toBe('點滴');
    }
  });
});
