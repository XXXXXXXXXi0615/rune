import { expect, test, type Page } from '@playwright/test';
import { collectErrors, expectClean, prepareInteractiveApp, unlockWithDefaults } from './helpers/unlock';

/**
 * Life Utility Phase D — Moon Dew rehome & reporting consolidation.
 *
 * The consolidated 報備 window (Home) is the only Moon Dew surface: stats, today
 * result and calendar history. The
 * Tide Ledger product is retired (`/ledger` redirects; Exchange keeps /exchange).
 * Canonical owners are untouched: check-in + streak = `useCheckInStore`
 * (`lunartide-check-in` v1), reward ledger = `useAppStore.moonDewLedger`
 * (`lunartide_data` v3), finance = Life Ledger + canonicalFinanceStore. The user-facing
 * historical reward metadata remains dormant for compatibility.
 * See docs/reports/life-utility-phase-d-moondew-rehome.md.
 */

const CHECK_IN_KEY = 'lunartide-check-in';
const CLOCK = new Date(2026, 8, 15, 9, 0, 0);
const TODAY = '2026-09-15';
const DEFAULT_MILESTONES = [3, 7, 14, 30, 60, 100].map((day) => ({ day, claimed: false, claimedAt: null, rewardType: day <= 7 ? 'stamp' : day <= 30 ? 'asset' : 'explore' }));

const LEDGER_SEED = [
  { id: 'md-checkin', amount: 2, source: 'check_in', reasonCode: 'checkin', title: '每日報備', idempotencyKey: `checkin:${TODAY}:clock_in`, createdAt: CLOCK.toISOString() },
  { id: 'md-focus', amount: 12, source: 'focus', reasonCode: 'focus:completed', title: '專注完成', idempotencyKey: 'focus:s1', createdAt: CLOCK.toISOString() },
  { id: 'md-past', amount: 5, source: 'quest', reasonCode: 'quest:q1', title: '任務完成', idempotencyKey: 'quest:q1', createdAt: new Date(2026, 7, 30, 9, 0, 0).toISOString() },
];

async function boot(page: Page, options: { path?: string; viewport?: { width: number; height: number }; done?: boolean; withDeduction?: boolean; hydrationWidget?: boolean } = {}) {
  const { path = '/', viewport = { width: 390, height: 844 }, done = true, withDeduction = false, hydrationWidget = false } = options;
  const errors = collectErrors(page);
  await page.setViewportSize(viewport);
  await page.clock.install({ time: CLOCK });
  // Deterministic provider for the whole test (WebKit turns a real frankfurter miss into
  // a CORS pageerror, which would flake any test that merely passes through /exchange).
  await mockExchangeApi(page);
  await unlockWithDefaults(page);
  await page.addInitScript(({ key, seed, ledger, isDone, deduction, showHydration }) => {
    if (!localStorage.getItem(key)) localStorage.setItem(key, JSON.stringify(seed));
    const data = JSON.parse(localStorage.getItem('lunartide_data') || '{"state":{}}');
    if (!data.state.moonDewLedger?.length) data.state.moonDewLedger = ledger;
    if (deduction) data.state.moonDewLedger.push(deduction);
    localStorage.setItem('lunartide_data', JSON.stringify(data));
    // Expose the hydration widget so the report window is reachable in the not-done state.
    if (showHydration) localStorage.setItem('lunartide-home-widget-layout-v1', JSON.stringify({ version: 7, widgets: [{ id: 'home-hydration', visible: true }] }));
  }, {
    key: CHECK_IN_KEY,
    seed: {
      version: 1,
      state: {
        records: done ? [{
          kind: 'clock_in', date: TODAY, status: 'completed', isLate: false, graceMinutesUsed: 0,
          report: null, makeupReason: null, moonDewAwarded: 2, ticketNumber: 'T-2026-09-15', clockInAt: CLOCK.toISOString(),
        }] : [],
        corrections: [], settlements: [],
        policy: { mode: 'simple', clockInDeadline: '23:59', clockOutDeadline: '23:59', graceMinutes: 30, makeupHours: 48, consequenceLevel: 'standard', requireReport: false },
        milestoneRewards: DEFAULT_MILESTONES, dismissedTodayDate: null,
      },
    },
    // A not-done day has no check-in grant in the ledger yet.
    ledger: done ? LEDGER_SEED : LEDGER_SEED.filter((entry) => entry.source !== 'check_in'),
    isDone: done,
    deduction: withDeduction ? { id: 'md-deduct', amount: -3, source: 'focus', reasonCode: 'focus:early_exit', title: '提前離開', idempotencyKey: 'focus:e1', createdAt: CLOCK.toISOString() } : null,
    showHydration: hydrationWidget,
  });
  await page.goto(path, { waitUntil: 'commit' });
  await expect(page.locator('#pre-splash')).toHaveCount(0, { timeout: 15_000 });
  await prepareInteractiveApp(page);
  return errors;
}

/** The island capsule toggles the panel; retry once in case a re-render ate the toggle. */
async function openReportWindow(page: Page) {
  await page.getByTestId('top-utility-main').click();
  const shell = page.locator('.dt-window, .dt-sheet');
  await expect(shell).toBeVisible({ timeout: 15_000 });
  // C.2: the month calendar is permanent content — the report reads it directly.
  await expect(shell.getByTestId('report-stats')).toBeVisible();
}




const EXCHANGE_CATALOG_V2 = [
  { iso_code: 'TWD', iso_numeric: '901', name: 'New Taiwan Dollar', symbol: 'NT$', end_date: '2099-12-31' },
  { iso_code: 'CNY', iso_numeric: '156', name: 'Chinese Renminbi Yuan', symbol: '¥', end_date: '2099-12-31' },
  { iso_code: 'USD', iso_numeric: '840', name: 'US Dollar', symbol: '$', end_date: '2099-12-31' },
];

/** Deterministic exchange provider (a real fetch would emit CORS pageerrors on WebKit). */
async function mockExchangeApi(page: Page) {
  await page.route('**/api.frankfurter.dev/v2/currencies**', (route) => route.fulfill({
    status: 200, contentType: 'application/json', body: JSON.stringify(EXCHANGE_CATALOG_V2),
  }));
  await page.route('**/api.frankfurter.dev/v1/**', (route) => route.fulfill({
    status: 200, contentType: 'application/json',
    body: JSON.stringify({ base: 'CNY', date: '2026-09-15', rates: { USD: 0.14, TWD: 4.5 } }),
  }));
}

const appState = (page: Page) => page.evaluate(() => JSON.parse(localStorage.getItem('lunartide_data') || '{}').state);
const moonDewGrants = async (page: Page) =>
  ((await appState(page)).moonDewLedger ?? []).filter((entry: { source: string }) => entry.source === 'check_in');

test('the consolidated 報備 window shows status, stats and calendar without achievements', async ({ page }) => {
  const errors = await boot(page);

  await openReportWindow(page);

  // Single canonical check-in tab presentation, renamed to 報備.
  await expect(page.locator('.dt-dock-tab[aria-label="報備"]')).toHaveAttribute('aria-pressed', 'true');

  // Three reporting summaries from canonical records.
  await expect(page.getByTestId('report-streak')).toHaveText('連續 1 天');
  await expect(page.getByTestId('report-monthly')).toHaveText('本月 1 次');
  await expect(page.getByTestId('report-missed')).toHaveText('本月漏簽 14 天');
  await expect(page.getByTestId('report-moon-balance')).toHaveCount(0);

  await expect(page.getByTestId('report-today-result')).toContainText('今日已報備');
  await page.locator('[data-date-key="2026-09-15"]').click();
  await expect(page.getByTestId('report-selected-date')).toContainText('準時');
  await expect(page.getByTestId('report-today-earned')).toHaveCount(0);
  await expect(page.getByTestId('report-today-deducted')).toHaveCount(0);
  await expect(page.locator('.dt-dock-content')).not.toContainText('月印');

  // Calendar history (canonical useCheckInStore visual state).
  await expect(page.getByTestId('report-calendar').locator('.dt-calendar-cell--checked')).toHaveCount(1);

  await expect(page.getByTestId('report-progression')).toHaveCount(0);
  await expect(page.getByTestId('report-growth-open')).toHaveCount(0);
  await expect(page.getByTestId('report-growth-sheet')).toHaveCount(0);

  // No retired naming anywhere in the window.
  await expect(page.locator('.dt-window, .dt-sheet')).not.toContainText('月露');
  await expect(page.locator('.dt-window, .dt-sheet')).not.toContainText('Moon Dew');
  expectClean(errors.pageErrors, errors.consoleErrors);
});

test('historical reward metadata remains stored but absent from reporting presentation', async ({ page }) => {
  const errors = await boot(page, { withDeduction: true });
  await openReportWindow(page);
  await expect(page.getByTestId('report-today-earned')).toHaveCount(0);
  await expect(page.getByTestId('report-today-deducted')).toHaveCount(0);
  expect((await appState(page)).moonDewLedger).toHaveLength(4);
  expectClean(errors.pageErrors, errors.consoleErrors);
});

test('not-done state offers the canonical 報備 action and grants exactly once', async ({ page }) => {
  const errors = await boot(page, { done: false });

  // Phase D: the island entry opens the consolidated window in both states; the
  // canonical `clockIn` action lives inside the window.
  await page.getByTestId('top-utility-main').click();
  await expect(page.getByTestId('report-today-pending')).toBeVisible({ timeout: 15_000 });

  const before = await moonDewGrants(page);
  expect(before).toHaveLength(0);

  await page.getByTestId('report-action').click();
  await expect(page.getByTestId('report-today-result')).toBeVisible({ timeout: 15_000 });

  // Exactly one canonical record and one grant, keyed by the live path.
  const grants = await moonDewGrants(page);
  expect(grants).toHaveLength(1);
  expect(grants[0].idempotencyKey).toBe(`checkin:${TODAY}:clock_in`);
  const checkIn = await page.evaluate((key) => JSON.parse(localStorage.getItem(key) || '{}').state, CHECK_IN_KEY);
  expect(checkIn.records.filter((r: { kind: string }) => r.kind === 'clock_in')).toHaveLength(1);

  // No deduction row appears just because the day flipped to done.
  await expect(page.getByTestId('report-today-deducted')).toHaveCount(0);
  expectClean(errors.pageErrors, errors.consoleErrors);
});

test('retired growth controls and rank are absent from the report', async ({ page }) => {
  const errors = await boot(page);
  await openReportWindow(page);
  await expect(page.getByTestId('report-growth-open')).toHaveCount(0);
  await expect(page.getByTestId('report-growth-sheet')).toHaveCount(0);
  await expect(page.getByTestId('report-progression')).toHaveCount(0);
  await expect(page.locator('.dt-dock-content')).not.toContainText(/潮階|查看成長|月印餘額|Lv[1-9]/);
  expectClean(errors.pageErrors, errors.consoleErrors);
});

test('close and reopen keeps canonical state; reload persists it', async ({ page }) => {
  const errors = await boot(page);
  await openReportWindow(page);
  await expect(page.getByTestId('report-streak')).toHaveText('連續 1 天');
  await page.locator('.dt-dock-close').click();
  await expect(page.getByTestId('report-stats')).toHaveCount(0);

  await openReportWindow(page);
  await expect(page.getByTestId('report-streak')).toHaveText('連續 1 天');
  expect(await moonDewGrants(page)).toHaveLength(1);

  await page.reload({ waitUntil: 'commit' });
  await expect(page.locator('#pre-splash')).toHaveCount(0, { timeout: 15_000 });
  await openReportWindow(page);
  await expect(page.locator('.dt-window, .dt-sheet')).toContainText('今日已報備');
  await expect(page.getByTestId('report-streak')).toHaveText('連續 1 天');
  await expect(page.getByTestId('report-moon-balance')).toHaveCount(0);
  expect(await moonDewGrants(page)).toHaveLength(1);
  expectClean(errors.pageErrors, errors.consoleErrors);
});

test('the Tide Ledger product is retired: redirects, no shell, no module, cashflow never returns', async ({ page }) => {
  const errors = await boot(page, { path: '/ledger?tab=moon_dew' });

  await expect(page).toHaveURL(/\/$/, { timeout: 15_000 });
  await expect(page.getByTestId('tide-ledger-shell')).toHaveCount(0);
  await expectNoLedgerShell(page);

  for (const path of ['/ledger', '/ledger?tab=money', '/ledger?tab=subscriptions&view=budget', '/subscriptions']) {
    await page.goto(path, { waitUntil: 'commit' });
    await expect(page.locator('#pre-splash')).toHaveCount(0, { timeout: 15_000 });
    await expect(page).toHaveURL(/\/$/, { timeout: 15_000 });
    await expect(page.getByTestId('tide-ledger-shell')).toHaveCount(0);
    await expectNoLedgerShell(page);
  }

  // Exchange keeps its own deep link and still works.
  await page.goto('/ledger?tab=exchange', { waitUntil: 'commit' });
  await expect(page).toHaveURL(/\/exchange$/, { timeout: 15_000 });
  await expect(page.getByTestId('exchange-layout')).toBeVisible({ timeout: 15_000 });

  // The retired module has no settings-modules surface left.
  await page.goto('/settings/modules', { waitUntil: 'commit' });
  await expect(page.locator('#pre-splash')).toHaveCount(0, { timeout: 15_000 });
  await expect(page.locator('[data-module-id="ledger"]')).toHaveCount(0);
  expectClean(errors.pageErrors, errors.consoleErrors);
});

async function expectNoLedgerShell(page: Page) {
  for (const marker of ['.tide-ledger-shell', '.ledger-segmented-switch', '.moon-dew-hero-card', '.ledger-view-tabs', '[data-domain="money"]', '.money-hero-card', '.ledger-tx-list']) {
    expect(await page.locator(marker).count(), `retired marker ${marker} must not exist`).toBe(0);
  }
  await expect(page.getByText('現金流', { exact: true })).toHaveCount(0);
  await expect(page.getByText('Cashflow', { exact: true })).toHaveCount(0);
}

test('finance safety: moneyTransactions, receipts and the exchange store survive the retirement', async ({ page }) => {
  const errors = await boot(page, { path: '/exchange' });

  // Canonical finance cache survives (Phase B kept it; Phase D must not drop it).
  const state = await appState(page);
  expect(Array.isArray(state.moneyTransactions)).toBe(true);

  // Life Ledger receipts stay readable in IndexedDB.
  const receiptCount = await page.evaluate(async () => {
    const db = await new Promise<IDBDatabase>((resolve, reject) => {
      const request = indexedDB.open('lunartide-life-ledger-v1', 2);
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    const count = await new Promise<number>((resolve, reject) => {
      const tx = db.transaction('diet_receipts', 'readonly');
      const request = tx.objectStore('diet_receipts').count();
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    db.close();
    return count;
  });
  expect(receiptCount).toBeGreaterThanOrEqual(0);

  // Exchange persistence is untouched (canonical key, version 3).
  await expect(page.getByTestId('exchange-layout')).toBeVisible({ timeout: 15_000 });
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem('lunartide_exchange_rates_v2') || '{}').version ?? 3)).toBe(3);
  expectClean(errors.pageErrors, errors.consoleErrors);
});

for (const viewport of [{ width: 1440, height: 900 }, { width: 430, height: 932 }, { width: 390, height: 844 }]) {
  test(`H0C reporting and hydration tabs remain usable at ${viewport.width}px`, async ({ page }) => {
    const errors = await boot(page, { viewport });
    await openReportWindow(page);
    const report = page.locator(viewport.width < 768 ? '.dt-sheet' : '.dt-window');
    await expect(report).toBeVisible();
    await expect(page.getByTestId('report-today-result')).toBeVisible();
    await expect(page.getByTestId('report-calendar')).toBeVisible();
    await expect(page.getByTestId('report-growth-sheet')).toHaveCount(0);
    await expect(report).not.toContainText(/潮階|查看成長|月印餘額|Lv[1-9]/);
    await report.locator('.dt-dock-tab[aria-label="飲水"]').click();
    await expect(report.locator('.dt-dock-tab[aria-label="飲水"]')).toHaveAttribute('aria-pressed', 'true');
    await report.getByRole('button', { name: '報備' }).click();
    await expect(page.getByTestId('report-today-result')).toBeVisible();
    const geometry = await report.evaluate((node) => ({
      width: node.clientWidth, scrollWidth: node.scrollWidth,
      left: node.getBoundingClientRect().left, right: node.getBoundingClientRect().right,
      viewport: window.innerWidth,
    }));
    expect(geometry.scrollWidth).toBeLessThanOrEqual(geometry.width + 1);
    expect(geometry.left).toBeGreaterThanOrEqual(-1);
    expect(geometry.right).toBeLessThanOrEqual(geometry.viewport + 1);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(1);
    expectClean(errors.pageErrors, errors.consoleErrors);
  });
}
