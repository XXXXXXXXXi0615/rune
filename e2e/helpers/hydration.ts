import type { Page } from '@playwright/test';

/**
 * Seed the Phase 1.5A hydration store (v2 shape).
 * Keeps existing discipline-console specs' numeric expectations intact
 * without relying on the removed derived `totalMlToday`.
 */
export function seedHydrationV2(page: Page, today: string, amountMl: number, goalMl = 2000) {
  return page.addInitScript(
    ({ key, value }) => localStorage.setItem(key, JSON.stringify(value)),
    {
      key: 'lunartide-hydration-v1',
      value: {
        version: 2,
        state: {
          entries: amountMl > 0
            ? [{ id: 'm1', dateKey: today, amountMl, recordedAt: Date.now() - 60000, source: 'migration' }]
            : [],
          settings: { dailyGoalMl: goalMl, quickAmounts: [100, 250, 500] },
        },
      },
    },
  );
}

export function hydrationV2Seed(today: string, amountMl: number, goalMl = 2000) {
  return JSON.stringify({
    version: 2,
    state: {
      entries: amountMl > 0
        ? [{ id: 'm1', dateKey: today, amountMl, recordedAt: Date.now() - 60000, source: 'migration' }]
        : [],
      settings: { dailyGoalMl: goalMl, quickAmounts: [100, 250, 500] },
    },
  });
}

/** v1 legacy seed — exercises the idempotent migration path. */
export function hydrationV1Seed(today: string, amountMl: number, goalMl = 2000) {
  return JSON.stringify({
    version: 1,
    state: {
      dailyTargetMl: goalMl,
      totalMlToday: amountMl,
      activeDate: today,
      logs: [{ id: 'legacy-1', amountMl, createdAt: Date.now() - 60000, date: today }],
      lastDrinkAt: Date.now() - 60000,
    },
  });
}
