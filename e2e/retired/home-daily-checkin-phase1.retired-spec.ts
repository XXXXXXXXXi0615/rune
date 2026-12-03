/** Retired in Daily Status C.1: this spec targets the unmounted DailyCheckInWelcomePanel.
 * Current check-in data and TodayStatusFloat interactions remain covered by active suites. */
import { expect, test, type Page } from '@playwright/test';
import { unlockWithDefaults } from './helpers/unlock';

const NOW = new Date(2026, 8, 11, 9, 12, 0);
const VIEWPORTS = [{ width: 360, height: 800 }, { width: 390, height: 844 }, { width: 430, height: 932 }, { width: 1440, height: 900 }];

function persisted(records: unknown[], dismissedTodayDate: string | null = null) {
  return { version: 1, state: { records, corrections: [], settlements: [], policy: { mode: 'simple', clockInDeadline: '23:59', clockOutDeadline: '23:59', graceMinutes: 30, makeupHours: 48, consequenceLevel: 'standard', requireReport: false }, milestoneRewards: [], dismissedTodayDate } };
}

const row = (date: string, status: 'completed' | 'late' | 'makeup_required') => ({
  id: `seed-${date}`, date, kind: 'clock_in', status, clockInAt: status === 'makeup_required' ? null : `${date}T01:00:00.000Z`, clockOutAt: null,
  isLate: status === 'late', graceMinutesUsed: 0, report: null, makeupReason: null, moonDewAwarded: 0, ticketNumber: `T-${date}`,
  createdAt: `${date}T01:00:00.000Z`, updatedAt: `${date}T01:00:00.000Z`,
});

async function boot(page: Page, options: { viewport?: typeof VIEWPORTS[number]; records?: unknown[]; dismissed?: string | null; reduced?: boolean } = {}) {
  const errors = { console: [] as string[], page: [] as string[] };
  page.on('console', (message) => { if (message.type() === 'error') errors.console.push(message.text()); });
  page.on('pageerror', (error) => errors.page.push(error.message));
  await page.clock.install({ time: NOW });
  if (options.reduced) await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.addInitScript((seed) => {
    if (!sessionStorage.getItem('daily-checkin-phase1-seeded')) {
      localStorage.setItem('lunartide-check-in', JSON.stringify(seed));
      sessionStorage.setItem('daily-checkin-phase1-seeded', '1');
    }
    (window as Window & { __checkinUnhandled?: string[] }).__checkinUnhandled = [];
    window.addEventListener('unhandledrejection', (event) => (window as Window & { __checkinUnhandled?: string[] }).__checkinUnhandled?.push(String(event.reason)));
  }, persisted(options.records ?? [], options.dismissed ?? null));
  await page.setViewportSize(options.viewport ?? VIEWPORTS[2]);
  await unlockWithDefaults(page);
  await page.goto('/', { waitUntil: 'commit' });
  await expect(page.locator('#pre-splash')).toHaveCount(0, { timeout: 15_000 });
  await expect(page.getByTestId('moon-glass-clock')).toBeVisible({ timeout: 15_000 });
  return errors;
}

for (const viewport of VIEWPORTS) {
  test(`${viewport.width}x${viewport.height}: welcome is anchored between Clock and Presence without unsafe overlap`, async ({ page }) => {
    const errors = await boot(page, { viewport });
    const panel = page.getByTestId('daily-checkin-welcome');
    await expect(panel).toBeVisible();
    await expect(page.getByTestId('home-checkin-surface')).toBeVisible();
    await expect(page.getByTestId('home-checkin-entry')).toHaveCount(0);
    expect(await page.locator('[data-testid="home-checkin-surface"]:visible').count()).toBe(1);
    await expect(panel).toContainText('報備');
    await expect(panel.locator('button')).toHaveCount(4);
    await panel.evaluate((node) => node.scrollIntoView({ block: 'end' }));
    const geometry = await page.evaluate(() => {
      const clock = document.querySelector('[data-testid="moon-glass-clock"]')!.getBoundingClientRect();
      const panel = document.querySelector('[data-testid="daily-checkin-welcome"]')!.getBoundingClientRect();
      const presence = document.querySelector('[data-testid="home-presence-pill"]')!.getBoundingClientRect();
      const world = document.querySelector('.rune-pixel-world')!.getBoundingClientRect();
      const dock = document.querySelector<HTMLElement>('.mobile-tab-bar')?.getBoundingClientRect();
      return { clockBottom: clock.bottom, panelTop: panel.top, panelBottom: panel.bottom, presenceTop: presence.top, worldTop: world.top, dockTop: dock?.top, overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth, docTop: document.documentElement.scrollTop };
    });
    expect(geometry.panelTop).toBeGreaterThanOrEqual(geometry.clockBottom);
    expect(geometry.panelBottom).toBeLessThanOrEqual(geometry.presenceTop + 1);
    expect(geometry.worldTop).toBeGreaterThanOrEqual(geometry.presenceTop);
    if (geometry.dockTop !== undefined) expect(geometry.panelBottom).toBeLessThan(geometry.dockTop);
    expect(geometry.overflow).toBe(0);
    expect(geometry.docTop).toBe(0);
    const controls = await panel.locator('button').evaluateAll((nodes) => nodes.map((node) => { const rect = node.getBoundingClientRect(); return [rect.width, rect.height]; }));
    expect(controls.every(([width, height]) => width >= 44 && height >= 44)).toBe(true);
    expect(errors).toEqual({ console: [], page: [] });
    expect(await page.evaluate(() => (window as Window & { __checkinUnhandled?: string[] }).__checkinUnhandled ?? [])).toEqual([]);
  });
}

test('Calendar presentation is retired and existing history opens from Home', async ({ page }) => {
  await boot(page);
  await page.goto('/calendar?view=overview', { waitUntil: 'commit' });
  await expect(page.locator('#pre-splash')).toHaveCount(0, { timeout: 15_000 });
  await expect(page.getByText('Rune 打卡', { exact: true })).toHaveCount(0);
  await expect(page.getByRole('button', { name: '回到 Rune' })).toHaveCount(0);
  await page.goto('/', { waitUntil: 'commit' });
  await page.getByRole('button', { name: '查看紀錄' }).click();
  await expect(page.locator('.dt-window, .dt-sheet')).toBeVisible();
});

test('dismiss is presentation-only for the date and eligibility returns next day', async ({ page }) => {
  await boot(page);
  await page.getByRole('button', { name: '今日不再顯示' }).click();
  await page.clock.runFor(260);
  await expect(page.getByTestId('daily-checkin-welcome')).toHaveCount(0);
  let state = await page.evaluate(() => JSON.parse(localStorage.getItem('lunartide-check-in') || '{}').state);
  expect(state.records).toHaveLength(0);
  expect(state.dismissedTodayDate).toBe('2026-09-11');
  await page.reload({ waitUntil: 'commit' });
  await expect(page.locator('#pre-splash')).toHaveCount(0, { timeout: 15_000 });
  await expect(page.getByTestId('daily-checkin-welcome')).toHaveCount(0);
  await page.clock.setSystemTime(new Date(2026, 8, 12, 9, 12, 0));
  await page.reload({ waitUntil: 'commit' });
  await expect(page.locator('#pre-splash')).toHaveCount(0, { timeout: 15_000 });
  await expect(page.getByTestId('daily-checkin-welcome')).toBeVisible();
  state = await page.evaluate(() => JSON.parse(localStorage.getItem('lunartide-check-in') || '{}').state);
  expect(state.records).toHaveLength(0);
});

test('canonical check-in writes once, refreshes metrics, morphs, and remains hidden after reload', async ({ page }) => {
  await boot(page, { records: [row('2026-09-09', 'completed'), row('2026-09-10', 'completed'), row('2026-09-08', 'makeup_required')] });
  const panel = page.getByTestId('daily-checkin-welcome');
  await expect(panel.locator('.daily-checkin-welcome__metrics dd')).toHaveText(['2天', '2次']);
  await page.getByRole('button', { name: '報備' }).dblclick();
  await expect(panel).toHaveClass(/is-success/);
  await expect(panel.getByRole('status')).toContainText('今日已記錄');
  await expect(panel.getByRole('status')).toContainText('連續 3 天');
  await expect(panel.getByRole('status')).toContainText(/09:12/);
  const todayRows = await page.evaluate(() => JSON.parse(localStorage.getItem('lunartide-check-in') || '{}').state.records.filter((record: { date: string; kind: string }) => record.date === '2026-09-11' && record.kind === 'clock_in'));
  expect(todayRows).toHaveLength(1);
  await page.clock.runFor(2600);
  await expect(panel).toHaveClass(/is-collapsing/);
  await page.clock.runFor(260);
  await expect(panel).toHaveCount(0);
  await page.reload({ waitUntil: 'commit' });
  await expect(page.locator('#pre-splash')).toHaveCount(0, { timeout: 15_000 });
  await expect(page.getByTestId('daily-checkin-welcome')).toHaveCount(0);
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem('lunartide-check-in') || '{}').state.records.filter((record: { date: string }) => record.date === '2026-09-11').length)).toBe(1);
});

test('already checked-in and reduced-motion contracts', async ({ page }) => {
  await boot(page, { records: [row('2026-09-11', 'completed')], reduced: true });
  await expect(page.getByTestId('daily-checkin-welcome')).toHaveCount(0);
  await page.evaluate(() => localStorage.setItem('lunartide-check-in', JSON.stringify({ version: 1, state: { ...JSON.parse(localStorage.getItem('lunartide-check-in') || '{}').state, records: [], dismissedTodayDate: null } })));
  await page.reload({ waitUntil: 'commit' });
  await expect(page.locator('#pre-splash')).toHaveCount(0, { timeout: 15_000 });
  const panel = page.getByTestId('daily-checkin-welcome');
  await expect(panel).toBeVisible();
  expect(await panel.evaluate((node) => getComputedStyle(node).animationDuration)).toBe('0.1s');
  await page.keyboard.press('Escape');
  await page.clock.runFor(110);
  await expect(panel).toHaveCount(0);
  await expect(page.getByTestId('home-checkin-entry')).toBeFocused();
});
