import type { Page } from '@playwright/test';

/** Canonical PeriodMood labels (PERIOD_MOODS display labels, in order). */
export const PERIOD_MOOD_ORDER = ['平穩', '輕柔', '明亮', '暗湧', '風暴'];

/** Set the canonical five-segment mood selector to a target label. */
export function setPeriodMoodSlider(page: Page, label: string) {
  if (!PERIOD_MOOD_ORDER.includes(label)) throw new Error(`unknown period mood label: ${label}`);
  return page.getByTestId('period-mood-selector').getByRole('radio', { name: label, exact: true }).click();
}
