import { expect, type Page } from '@playwright/test';
import { test, seedHeader, readyHeader } from './helpers/headerClosure';
import { prepareInteractiveApp } from './helpers/unlock';

/** Approved dual-capsule composition; retired orb and water entry have no mounted owner. */

const SHOTS = 'e2e/screenshots';
const MATRIX = [
  { width: 360, height: 800, theme: 'light' },
  { width: 390, height: 844, theme: 'light' },
  { width: 430, height: 932, theme: 'dark' },
  { width: 1440, height: 900, theme: 'dark' },
] as const;

const CHECK_IN_KEY = 'lunartide-check-in';
const DEFAULT_MILESTONES = [3, 7, 14, 30, 60, 100].map((day) => ({ day, claimed: false, claimedAt: null, rewardType: day <= 7 ? 'stamp' : day <= 30 ? 'asset' : 'explore' }));
const checkInRow = (date: string) => ({
  id: `seed-${date}`, date, kind: 'clock_in', status: 'completed', clockInAt: `${date}T01:12:00.000Z`, clockOutAt: null,
  isLate: false, graceMinutesUsed: 0, report: null, makeupReason: null, moonDewAwarded: 0, ticketNumber: `T-${date}`,
  createdAt: `${date}T01:12:00.000Z`, updatedAt: `${date}T01:12:00.000Z`,
});

async function boot(
  page: Page,
  width: number,
  height: number,
  theme: 'light' | 'dark',
  options: { checkInDates?: string[]; usage?: { totalMs: number; moduleId: string }; lock?: { enabled: boolean; limitMinutes?: number }; reduced?: boolean; clock?: Date } = {},
) {

  await page.setViewportSize({ width, height });
  if (options.clock) await page.clock.install({ time: options.clock });
  if (options.reduced) await page.emulateMedia({ reducedMotion: 'reduce' });
  // The unlock fixture owns the canonical baseline state; seed after it so the
  // shell contract (auth + provider shell) stays intact.
  await seedHeader(page);
  await page.addInitScript(({ theme: requestedTheme, seed, key, usage, lock }) => {
    const raw = localStorage.getItem('lunartide_data');
    const data = raw ? JSON.parse(raw) : { state: {} };
    data.state = data.state || {};
    data.state.theme = requestedTheme;
    localStorage.setItem('lunartide_data', JSON.stringify(data));
    if (!localStorage.getItem(key)) localStorage.setItem(key, JSON.stringify(seed));
    if (usage) {
      const now = new Date();
      const dateKey = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
      localStorage.setItem('lunartide-usage', JSON.stringify({ state: {
        sessions: [],
        dailyRecords: [{ dateKey, moduleDurationsMs: { [usage.moduleId]: usage.totalMs }, totalDurationMs: usage.totalMs }],
        lockSettings: { enabled: lock?.enabled === true, dailyLimitMinutes: lock?.limitMinutes ?? 60, allowTemporaryExtension: false },
        temporaryExtensionMinutes: 0, extensionExpiresAt: 0,
      } }));
    }
  }, {
    theme,
    key: CHECK_IN_KEY,
    seed: {
      version: 1,
      state: {
        records: (options.checkInDates ?? []).map(checkInRow), corrections: [], settlements: [],
        policy: { mode: 'simple', clockInDeadline: '23:59', clockOutDeadline: '23:59', graceMinutes: 30, makeupHours: 48, consequenceLevel: 'standard', requireReport: false },
        milestoneRewards: DEFAULT_MILESTONES, dismissedTodayDate: null,
      },
    },
    usage: options.usage ?? null,
    lock: options.lock ?? null,
  });
  await page.goto('/', { waitUntil: 'domcontentloaded' });
  await expect(page.locator('[data-testid="rune-access-input"], [data-testid="app-shell-ready"]')).toBeVisible();
  await readyHeader(page);
  return;
}

async function geometry(page: Page) {
  return page.evaluate(() => {
    const rect = (selector: string) => {
      const node = document.querySelector<HTMLElement>(selector);
      if (!node) return null;
      const box = node.getBoundingClientRect();
      return { x: Math.round(box.x), y: Math.round(box.y), right: Math.round(box.right), bottom: Math.round(box.bottom), width: Math.round(box.width), height: Math.round(box.height) };
    };
    return {
      app: rect('#app'),
      bar: rect('.system-top-bar'),
      avatar: rect('[data-testid="route-status-island"]'),
      island: rect('.capsule-companion'),
      capsule: rect('.usage-ctrl-capsule'),
      water: rect('.usage-ctrl-water-entry'),
      orb: rect('[data-testid="usage-ctrl-orb"]'),
      theme: rect('.home-theme-toggle'),
      overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
    };
  });
}

const overlapArea = (a: { x: number; y: number; right: number; bottom: number } | null, b: { x: number; y: number; right: number; bottom: number } | null) => {
  if (!a || !b) return null;
  return Math.max(0, Math.min(a.right, b.right) - Math.max(a.x, b.x)) * Math.max(0, Math.min(a.bottom, b.bottom) - Math.max(a.y, b.y));
};

for (const { width, height, theme } of MATRIX) {
  test(`${width} ${theme}: dual capsules, avatar identity, status panel contained`, async ({ page }) => {
    await boot(page, width, height, theme);
    await prepareInteractiveApp(page);
    const g = await geometry(page);

    // Only the avatar remains of Rune top branding — no wordmark capsule anywhere.
    await expect(page.locator('.system-top-bar .route-status-wordmark')).toHaveCount(0);
    await expect(page.getByTestId('route-status-island').locator('img')).toBeVisible();
    await expect(page.getByTestId('route-status-island')).toHaveAttribute('aria-label', '開啟 Rune 功能選單');

    // Three groups, no overlap.
    expect(g.avatar, 'avatar').not.toBeNull();
    expect(overlapArea(g.avatar, g.island), 'avatar/island').toBe(0);
    expect(overlapArea(g.avatar, g.theme), 'avatar/theme').toBe(0);
    expect(overlapArea(g.island, g.theme), 'island/theme').toBe(0);
    expect(g.overflow, 'horizontal overflow').toBe(0);

    // Interactive targets.
    expect(g.avatar!.width).toBeGreaterThanOrEqual(44);
    expect(g.avatar!.width).toBeLessThanOrEqual(48);
    expect(g.theme!.width).toBeGreaterThanOrEqual(44);
    await expect(page.locator('.usage-ctrl-orb,.usage-ctrl-water-entry')).toHaveCount(0);
    expect(g.capsule!.height).toBeGreaterThanOrEqual(44);

    // Two independently bounded capsules; status and theme are sibling controls.
    await expect(page.locator('.capsule-companion')).toHaveCount(1);
    await expect(page.locator('.capsule-status > .usage-ctrl-capsule')).toHaveCount(1);
    await expect(page.locator('.capsule-status .home-theme-toggle')).toHaveCount(1);
    expect(g.island!.width).toBeGreaterThanOrEqual(112);

    // Home body stays clean: no retired grid / summary card / identity card.
    await expect(page.locator('.hwg-grid, [data-testid="today-state-strip"], [data-testid="companion-board"]')).toHaveCount(0);
    await expect(page.getByTestId('home-widget-stack')).toBeVisible();
    await expect(page.getByTestId('moon-glass-clock')).toBeVisible();

    await page.screenshot({ path: `${SHOTS}/top-utility-d1-${width}-${theme}-collapsed.png`, fullPage: false });

    // The shared float remains within the viewport.
    await page.getByTestId('top-utility-main').click();
    const panel = page.locator('.dt-window, .dt-sheet');
    await expect(panel).toBeVisible();
    const panelBox = await panel.boundingBox();
    expect(panelBox).not.toBeNull();
    expect(panelBox!.y).toBeGreaterThanOrEqual(0);
    expect(panelBox!.x).toBeGreaterThanOrEqual(-1);
    expect(panelBox!.x + panelBox!.width).toBeLessThanOrEqual(width + 1);
    await page.screenshot({ path: `${SHOTS}/top-utility-d1-${width}-${theme}-expanded.png`, fullPage: false });

    expect(await page.evaluate(() => (window as Window & { __unhandled?: string[] }).__unhandled ?? [])).toEqual([]);
  });
}

test('sole status entry opens one panel, Escape closes and returns focus', async ({ page }) => {
  await boot(page, 390, 844, 'light');
  await prepareInteractiveApp(page);
  const panel = page.locator('.dt-window, .dt-sheet');

  await page.getByTestId('top-utility-main').click();
  await expect(panel).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(panel).toHaveCount(0);
  await expect(page.getByTestId('top-utility-main')).toBeFocused();

  // One trigger destination only: every trigger maps to the same dialog.
  await page.getByTestId('top-utility-main').click();
  await expect(panel).toHaveCount(1);
  await expect(page.getByRole('dialog', { name: '今日狀態' })).toHaveCount(1);
  await page.keyboard.press('Escape');

});

test('status panel preserves check-in streak, single canonical write, and live usage', async ({ page }) => {
  const today = new Date();
  const key = (offset: number) => {
    const date = new Date(today);
    date.setDate(date.getDate() + offset);
    return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
  };
  await boot(page, 430, 932, 'light', {
    checkInDates: [key(-2), key(-1)],
    usage: { totalMs: 90 * 60_000, moduleId: 'home' },
    // Enabled but under the limit: the island reports lock status without
    // raising the canonical lock gate.
    lock: { enabled: true, limitMinutes: 120 },
  });
  await prepareInteractiveApp(page);

  const capsule = page.getByTestId('top-utility-main');
  // Unchecked today, but the canonical streak still shows the last two days.
  await expect(capsule).toContainText('今日未報備');
  await expect(capsule.locator('time')).toHaveText(/\d{2}:\d{2}/);

  // Daily status opens check-in; usage remains available via its canonical tab.
  await capsule.click();
  const panel = page.locator('.dt-window, .dt-sheet');
  await expect(panel.getByRole('button', { name: '報備', exact: true }).first()).toHaveAttribute('aria-pressed', 'true');

  // Checking in from the island writes exactly one canonical record and reflects it.
  await panel.locator('.dt-dock-tab[aria-label="報備"]').click();
  await panel.getByTestId('report-action').click();
  await expect(panel).toContainText('今日已報備');
  await expect(panel).toContainText('連續 3 天');
  const records = await page.evaluate((storageKey) => JSON.parse(localStorage.getItem(storageKey) || '{}').state.records as unknown[], 'lunartide-check-in');
  expect(records.filter((record) => (record as { kind: string }).kind === 'clock_in')).toHaveLength(3);
  await expect(capsule).toContainText('今日已報備');

  // Usage is read from the running tracker inside Boundary, not the retired header timer.
  await panel.getByRole('button', { name: '作息', exact: true }).click();
  await expect(panel.locator('.usage-ring-value')).toBeVisible();
  const initialTotal = await panel.locator('.usage-ring-value').textContent();
  // The canonical display has minute precision. Advance the browser clock
  // across a minute boundary rather than expecting a per-second label change.
  await page.clock.install({ time: new Date() });
  await page.clock.fastForward(65_000);
  await expect(panel.locator('.usage-ring-value')).not.toHaveText(initialTotal ?? '');
  await page.keyboard.press('Escape');
  await expect(panel).toHaveCount(0);

});

test('dwell tracking pauses while the document is hidden', async ({ page }) => {
  await boot(page, 390, 844, 'light', { usage: { totalMs: 0, moduleId: 'home' }, clock: new Date(2026, 8, 14, 9, 0, 0) });
  await prepareInteractiveApp(page);
  await page.clock.fastForward(60_000);
  await page.evaluate(() => window.dispatchEvent(new Event('blur')));
  const accrued = await page.evaluate(() => JSON.parse(localStorage.getItem('lunartide-usage') || '{}').state.dailyRecords?.[0]?.totalDurationMs ?? 0);
  expect(accrued).toBeGreaterThanOrEqual(60_000);

  await page.evaluate(() => {
    Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'hidden' });
    document.dispatchEvent(new Event('visibilitychange'));
  });
  const beforeHidden = await page.evaluate(() => JSON.parse(localStorage.getItem('lunartide-usage') || '{}').state.dailyRecords);
  await page.clock.fastForward(300_000);
  const afterHidden = await page.evaluate(() => JSON.parse(localStorage.getItem('lunartide-usage') || '{}').state.dailyRecords);
  expect(afterHidden).toEqual(beforeHidden);

});

test('retired /usage route degrades canonically and the 潮軌 entry renders TideRail', async ({ page }) => {
  await boot(page, 430, 932, 'light');
  await prepareInteractiveApp(page);

  // The legacy analytics dashboard is retired: /usage redirects Home and never
  // renders the retired surface.
  await page.goto('/usage', { waitUntil: 'domcontentloaded' });
  await prepareInteractiveApp(page);
  await expect(page).toHaveURL(/\/$/);
  await expect(page.locator('[data-testid="usage-dashboard-page"]')).toHaveCount(0);
  await expect(page.locator('[data-testid="usage-report-dialog"]')).toHaveCount(0);
  await expect(page.getByTestId('home-widget-stack')).toBeVisible();

  // The 潮軌 entry renders its canonical page again instead of the retired route.
  await page.goto('/quests/tiderail', { waitUntil: 'domcontentloaded' });
  await prepareInteractiveApp(page);
  await expect(page.getByTestId('tiderail-page')).toBeVisible();
  await expect(page.locator('.tiderail-page__title')).toContainText('主線 · 偏航');
  await expect(page).toHaveURL(/\/quests\/tiderail$/);
  await page.screenshot({ path: `${SHOTS}/top-utility-d1-tiderail-route.png`, fullPage: false });

});

test('Top Rune Launcher stays below the utility island header', async ({ page }) => {
  await boot(page, 1440, 900, 'dark');
  await prepareInteractiveApp(page);
  const g = await geometry(page);
  await expect(page.getByTestId('rune-orb-host')).toHaveCount(0);
  await page.getByTestId('route-status-island').click();
  const actions = await page.locator('.rune-launcher-action').all();
  expect(actions).toHaveLength(7);
  for (const action of actions) {
    const rect = await action.boundingBox();
    expect(rect).not.toBeNull();
    expect(rect!.y).toBeGreaterThanOrEqual(g.bar!.bottom);
  }

});

test('reduced motion keeps the dual-capsule composition intact', async ({ page }) => {
  await boot(page, 390, 844, 'light', { reduced: true });
  await prepareInteractiveApp(page);
  const g = await geometry(page);
  expect(overlapArea(g.avatar, g.island)).toBe(0);
  expect(overlapArea(g.island, g.theme)).toBe(0);
  expect(g.overflow).toBe(0);
  await page.getByTestId('top-utility-main').click();
  const panel = page.locator('.dt-window, .dt-sheet');
  await expect(panel).toBeVisible();
  const animation = await panel.evaluate((node) => getComputedStyle(node).animationName);
  expect(animation === 'none' || animation === '').toBe(true);
  await page.keyboard.press('Escape');
  await expect(panel).toHaveCount(0);

});
