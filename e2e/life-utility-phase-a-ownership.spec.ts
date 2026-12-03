import { expect, test, type Page } from '@playwright/test';
import { collectErrors, expectClean, prepareInteractiveApp, unlockWithDefaults } from './helpers/unlock';

/**
 * Life Utility Phase A — ownership closure (check-in / streak / 月露 grant).
 *
 * Canonical check-in owner: `useCheckInStore` (`lunartide-check-in` v1).
 * Canonical reward ledger: `useAppStore.moonDewLedger` (persist `lunartide_data`).
 * The legacy `tideCheckIn` mirror writers are fenced; Moon Dew presentation reads
 * the canonical streak. See docs/reports/life-utility-phase-a-ownership-closure.md.
 */

const CHECK_IN_KEY = 'lunartide-check-in';
const TODAY = '2026-09-15';
const CLOCK = new Date(2026, 8, 15, 9, 0, 0);
const DEFAULT_MILESTONES = [3, 7, 14, 30, 60, 100].map((day) => ({ day, claimed: false, claimedAt: null, rewardType: day <= 7 ? 'stamp' : day <= 30 ? 'asset' : 'explore' }));

async function boot(page: Page) {
  const errors = collectErrors(page);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.clock.install({ time: CLOCK });
  await unlockWithDefaults(page);
  await page.addInitScript(({ key, seed }) => {
    if (!localStorage.getItem(key)) localStorage.setItem(key, JSON.stringify(seed));
  }, {
    key: CHECK_IN_KEY,
    seed: {
      version: 1,
      state: {
        records: [], corrections: [], settlements: [],
        policy: { mode: 'simple', clockInDeadline: '23:59', clockOutDeadline: '23:59', graceMinutes: 30, makeupHours: 48, consequenceLevel: 'standard', requireReport: false },
        milestoneRewards: DEFAULT_MILESTONES, dismissedTodayDate: null,
      },
    },
  });
  await page.goto('/', { waitUntil: 'commit' });
  await expect(page.locator('#pre-splash')).toHaveCount(0, { timeout: 15_000 });
  await prepareInteractiveApp(page);
  return errors;
}

const appState = (page: Page) => page.evaluate(() => JSON.parse(localStorage.getItem('lunartide_data') || '{}').state);
const checkInState = (page: Page) => page.evaluate((key) => JSON.parse(localStorage.getItem(key) || '{}').state, CHECK_IN_KEY);
const moonDewGrants = async (page: Page) =>
  ((await appState(page)).moonDewLedger ?? []).filter((entry: { source: string }) => entry.source === 'check_in');

async function openReport(page: Page) {
  await page.getByTestId('top-utility-main').click();
  await expect(page.locator('.dt-window, .dt-sheet')).toBeVisible({ timeout: 15_000 });
}

test('check-in grants 月露 once through the canonical ledger and Moon Dew reads the canonical streak', async ({ page }) => {
  const errors = await boot(page);

  // The legacy mirror starts empty (no active writer feeds it).
  expect((await appState(page)).tideCheckIn?.currentStreak ?? 0).toBe(0);

  // Phase D: the island 報備 entry opens the consolidated window; the canonical
  // useCheckInStore.clockIn action lives inside the window.
  await openReport(page);
  const panel = page.locator('.dt-window, .dt-sheet');
  await expect(panel).toContainText('今日未報備');
  await expect(page.getByTestId('report-today-pending')).toBeVisible({ timeout: 15_000 });
  await page.getByTestId('report-action').click();
  await expect(page.getByTestId('report-today-result')).toBeVisible({ timeout: 15_000 });
  await page.locator('.dt-dock-close').click();
  await openReport(page);
  await expect(panel).toContainText('今日已報備');
  await expect(panel).toContainText('連續 1 天');

  // Exactly one canonical check-in record and exactly one 月露 grant, keyed by the live path.
  const records = (await checkInState(page)).records as Array<{ kind: string; date: string }>;
  expect(records.filter((record) => record.kind === 'clock_in')).toHaveLength(1);
  expect(records[0].date).toBe(TODAY);
  const grants = await moonDewGrants(page);
  expect(grants).toHaveLength(1);
  expect(grants[0].idempotencyKey).toBe(`checkin:${TODAY}:clock_in`);
  expect(grants[0].amount).toBeGreaterThanOrEqual(1);

  // The fenced legacy mirror stays unwritten.
  const after = await appState(page);
  expect(after.tideCheckIn?.currentStreak ?? 0).toBe(0);
  expect((after.tideCheckIn?.checkIns ?? []).length).toBe(0);

  // Repeat visit the same day: no second record, no second grant, no re-check-in affordance.
  await page.reload({ waitUntil: 'commit' });
  await expect(page.locator('#pre-splash')).toHaveCount(0, { timeout: 15_000 });
  await openReport(page);
  await expect(page.locator('.dt-window, .dt-sheet')).toContainText('今日已報備');
  // The not-done CTA is gone once the day is reported; only 查看 remains.
  await expect(page.getByTestId('report-action')).toHaveCount(0);
  expect(await moonDewGrants(page)).toHaveLength(1);
  expect(((await checkInState(page)).records as unknown[]).length).toBe(1);

  // The report reads the canonical streak without achievement presentation.
  await expect(page.getByTestId('report-stats')).toBeVisible({ timeout: 15_000 });
  await expect(page.getByTestId('report-streak')).toHaveText('連續 1 天');
  await expect(page.getByTestId('report-growth-open')).toHaveCount(0);
  await expect(page.getByTestId('moondew-achievements')).toHaveCount(0);

  expectClean(errors.pageErrors, errors.consoleErrors);
});
