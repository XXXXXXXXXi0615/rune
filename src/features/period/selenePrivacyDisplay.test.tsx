import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { SeleneView } from '@/components/period/selene/SeleneView';
import { buildCycleStudio, cycleDateKey } from '@/features/calendar/cycleStudioModel';
import { localDateKey } from '@/utils/date';
import type { PeriodRecord } from '@/utils/periodStorage';
import { buildSeleneOverviewMetrics, formatSeleneOverviewCopy, selenePrivacyText } from './seleneOverviewMetrics';

/** Synthetic fixtures only. These are not user health records. */
const NOTE = 'SYNTHETIC_PRIVACY_FIXTURE_ONLY';

function shift(days: number, from = localDateKey()): string {
  const [y, m, d] = from.split('-').map(Number);
  const date = new Date(y, m - 1, d + days);
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function fixture(id: string, startDate: string, endDate: string | null, flowLevel = '中'): PeriodRecord {
  return {
    id: `synthetic-privacy-${id}`,
    startDate,
    endDate,
    flowLevel,
    createdAt: 1,
    symptoms: [],
    notes: NOTE,
  };
}

function secretsIn(haystack: string, secrets: string[]) {
  return secrets.filter((item) => item && haystack.includes(item));
}

describe('selenePrivacyText', () => {
  it('replaces the secret rather than appending a second string', () => {
    expect(selenePrivacyText('第 4 天', false)).toBe('第 4 天');
    expect(selenePrivacyText('第 4 天', true)).toBe('已隱藏');
    expect(selenePrivacyText('第 4 天', true)).not.toContain('4');
  });
});

describe('SeleneView privacy rendering', () => {
  let container: HTMLDivElement;
  let root: Root;
  const today = localDateKey();
  const start = '2024-03-07';
  const qualified = [
    fixture('a', shift(-84), shift(-80)),
    fixture('b', shift(-56), shift(-52)),
    fixture('c', shift(-28), shift(-24)),
  ];
  const ongoing = [fixture('open', start, null)];

  function mount(records: PeriodRecord[], privacy: boolean, showPredictions = true) {
    localStorage.setItem('lunartide_selene_privacy_v1', privacy ? '1' : '0');
    const studio = buildCycleStudio(records, today);
    act(() => {
      root.render(
        <SeleneView
          pageMode
          studio={studio}
          storageError={false}
          onRetry={() => {}}
          showPredictions={showPredictions}
          onTogglePredictions={() => {}}
          onEdit={() => {}}
          onEnd={() => {}}
          onBack={() => {}}
        />,
      );
    });
    return studio;
  }

  beforeEach(() => {
    (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
    localStorage.clear();
  });

  afterEach(() => {
    act(() => root.unmount());
    container.remove();
    localStorage.clear();
  });

  it('keeps start dates, day counts and estimates visible when privacy is off', () => {
    mount(ongoing, false);
    const text = container.textContent ?? '';
    const html = container.innerHTML;
    expect(text).toContain(start);
    expect(text).toMatch(/第 \d+ 天/);
    expect(html).toContain(start);
    expect(text).not.toContain('已隱藏');
  });

  it('omits secret overview, date and prediction text from the document when privacy is on', () => {
    const studio = mount([...qualified, ...ongoing], true, true);
    act(() => {
      container.querySelector<HTMLButtonElement>('button[aria-label="更多"]')?.click();
    });

    const copy = formatSeleneOverviewCopy(buildSeleneOverviewMetrics({ records: [...qualified, ...ongoing], today }));
    const estimateRange = studio.next
      ? [
          cycleDateKey(studio.next.start),
          cycleDateKey(studio.next.end),
          `${Number(cycleDateKey(studio.next.start).slice(5, 7))}月${Number(cycleDateKey(studio.next.start).slice(8, 10))}日`,
          `${Number(cycleDateKey(studio.next.end).slice(5, 7))}月${Number(cycleDateKey(studio.next.end).slice(8, 10))}日`,
        ]
      : [];
    const phaseDates = studio.ranges.flatMap((range) => [cycleDateKey(range.start), cycleDateKey(range.end)]);
    const secrets = [
      start,
      copy.ongoing.value,
      copy.lastCompleted.value,
      copy.referenceInterval.value,
      copy.referenceInterval.detail,
      copy.recordCount.value,
      ...estimateRange,
      ...phaseDates,
    ].filter((item): item is string => Boolean(item));

    const text = container.textContent ?? '';
    const html = container.innerHTML;
    expect(text).toContain('已隱藏');
    expect(secretsIn(text, secrets)).toEqual([]);
    expect(secretsIn(html, secrets)).toEqual([]);
    expect(html).not.toContain('selene-sr-only');
    expect(container.querySelector('[data-testid="selene-metric-ongoing"]')?.textContent).toContain('已隱藏');
    expect(container.querySelector('[data-testid="cycle-studio-estimate"]')?.textContent).toBe('已隱藏');
  });
});
