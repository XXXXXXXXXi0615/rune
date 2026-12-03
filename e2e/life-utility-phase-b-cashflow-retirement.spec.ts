import { expect, test, type Page } from '@playwright/test';
import { collectErrors, expectClean, prepareInteractiveApp, unlockWithDefaults } from './helpers/unlock';

/**
 * Life Utility Phase B — Cashflow UI retirement (contract carried forward).
 *
 * Cashflow no longer exists as a product surface anywhere in the app. Phase D retired
 * the whole Tide Ledger product: `/ledger` renders no shell at all — every legacy tab
 * redirects (Exchange → `/exchange`, everything else → Home) — and Moon Dew lives in
 * the Home 報備 window. The canonical finance layer (Life Ledger entries,
 * canonicalFinanceStore, moneyTransactions cache, chat expense ingestion) is untouched.
 * See docs/reports/life-utility-phase-b-cashflow-retirement.md and
 * docs/reports/life-utility-phase-d-moondew-rehome.md.
 */

const CHECK_IN_KEY = 'lunartide-check-in';
const CLOCK = new Date(2026, 8, 15, 9, 0, 0);
const DEFAULT_MILESTONES = [3, 7, 14, 30, 60, 100].map((day) => ({ day, claimed: false, claimedAt: null, rewardType: day <= 7 ? 'stamp' : day <= 30 ? 'asset' : 'explore' }));

/** Structural markers of the retired cashflow presentation (must never exist). */
const CASHFLOW_MARKERS = [
  '[data-domain="money"]',
  '[data-domain="exchange"]',
  '.money-hero-card',
  '.ledger-tx-list',
  '.ledger-quick-actions',
  '.ledger-budget-view',
  '.ledger-sub-card',
  '.ledger-window',
  '.ledger-segmented-switch',
];

async function boot(page: Page, path = '/', viewport: { width: number; height: number } = { width: 390, height: 844 }) {
  const errors = collectErrors(page);
  await page.setViewportSize(viewport);
  await page.clock.install({ time: CLOCK });
  await unlockWithDefaults(page);
  await page.addInitScript(({ key, seed }) => {
    if (!localStorage.getItem(key)) localStorage.setItem(key, JSON.stringify(seed));
  }, {
    key: CHECK_IN_KEY,
    seed: {
      version: 1,
      state: {
        records: [{
          kind: 'clock_in', date: '2026-09-15', status: 'completed', isLate: false, graceMinutesUsed: 0,
          report: null, makeupReason: null, moonDewAwarded: 2, ticketNumber: 'T-2026-09-15', clockInAt: CLOCK.toISOString(),
        }],
        corrections: [], settlements: [],
        policy: { mode: 'simple', clockInDeadline: '23:59', clockOutDeadline: '23:59', graceMinutes: 30, makeupHours: 48, consequenceLevel: 'standard', requireReport: false },
        milestoneRewards: DEFAULT_MILESTONES, dismissedTodayDate: null,
      },
    },
  });
  await page.goto(path, { waitUntil: 'commit' });
  await expect(page.locator('#pre-splash')).toHaveCount(0, { timeout: 15_000 });
  await prepareInteractiveApp(page);
  return errors;
}

async function expectNoCashflow(page: Page) {
  for (const marker of CASHFLOW_MARKERS) {
    expect(await page.locator(marker).count(), `cashflow marker ${marker} must not exist`).toBe(0);
  }
  await expect(page.getByText('現金流', { exact: true })).toHaveCount(0);
  await expect(page.getByText('Cashflow', { exact: true })).toHaveCount(0);
}

test('the Tide Ledger shell is gone — legacy tabs land on Home without cashflow markup', async ({ page }) => {
  const errors = await boot(page, '/ledger?tab=moon_dew');
  await expect(page).toHaveURL(/\/$/, { timeout: 15_000 });
  await expect(page.getByTestId('tide-ledger-shell')).toHaveCount(0);
  await expectNoCashflow(page);

  // Money / subscriptions / legacy views follow the same redirect.
  for (const path of ['/ledger?tab=money', '/ledger?tab=subscriptions&view=budget', '/ledger?view=overview', '/ledger', '/subscriptions']) {
    await page.goto(path, { waitUntil: 'commit' });
    await expect(page.locator('#pre-splash')).toHaveCount(0, { timeout: 15_000 });
    await expect(page).toHaveURL(/\/$/, { timeout: 15_000 });
    await expect(page.getByTestId('tide-ledger-shell')).toHaveCount(0);
    await expectNoCashflow(page);
  }
  expectClean(errors.pageErrors, errors.consoleErrors);
});

test('the legacy exchange deep link still reaches the standalone utility', async ({ page }) => {
  const errors = await boot(page, '/ledger?tab=exchange');
  await expect(page).toHaveURL(/\/exchange$/, { timeout: 15_000 });
  await expect(page.getByTestId('exchange-layout')).toBeVisible({ timeout: 15_000 });
  await expect(page.getByTestId('tide-ledger-shell')).toHaveCount(0);
  await expectNoCashflow(page);
  expectClean(errors.pageErrors, errors.consoleErrors);
});

test('報備 window has no achievement or cashflow UI', async ({ page }) => {
  const errors = await boot(page, '/');
  await page.getByTestId('top-utility-main').click();
  const panel = page.locator('.dt-window, .dt-sheet');
  await expect(panel).toContainText('今日已報備');
  // C.2: the month calendar is permanent content — the history toggle is gone.
  await expect(panel.getByRole('button', { name: '查看歷史' })).toHaveCount(0);
  await expect(panel.getByTestId('report-calendar')).toBeVisible();
  await expect(page.getByTestId('report-stats')).toBeVisible({ timeout: 15_000 });
  await expect(page.getByTestId('report-moon-balance')).toHaveCount(0);
  await expectNoCashflow(page);

  await expect(page.getByTestId('report-growth-open')).toHaveCount(0);
  await expect(page.getByTestId('report-growth-sheet')).toHaveCount(0);
  await expectNoCashflow(page);
  expectClean(errors.pageErrors, errors.consoleErrors);
});

test('desktop viewport keeps the same retired contract', async ({ page }) => {
  const errors = await boot(page, '/ledger?tab=money', { width: 1440, height: 900 });
  await expect(page).toHaveURL(/\/$/, { timeout: 15_000 });
  await expectNoCashflow(page);
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
  expectClean(errors.pageErrors, errors.consoleErrors);
});
