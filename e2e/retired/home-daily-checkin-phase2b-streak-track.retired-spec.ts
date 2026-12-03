/** Retired in Daily Status C.1: this spec targets the unmounted DailyCheckInWelcomePanel.
 * Current check-in data and TodayStatusFloat interactions remain covered by active suites. */
import { expect, test, type Page } from '@playwright/test';
import { unlockWithDefaults } from './helpers/unlock';

const NOW = new Date(2026, 8, 11, 9, 12, 0); // local 2026-09-11
const TODAY = '2026-09-11';
const STORAGE = 'lunartide-check-in';
// Canonical rehydrated default (store init seeds all six milestones; persist's
// shallow merge keeps whatever was persisted, so seeds must mirror production).
const DEFAULT_MILESTONES = [3, 7, 14, 30, 60, 100].map((day) => ({ day, claimed: false, claimedAt: null, rewardType: day <= 7 ? 'stamp' : day <= 30 ? 'asset' : 'explore' }));

function persisted(records: unknown[], milestones: unknown[] = DEFAULT_MILESTONES, dismissedTodayDate: string | null = null) {
  return { version: 1, state: { records, corrections: [], settlements: [], policy: { mode: 'simple', clockInDeadline: '23:59', clockOutDeadline: '23:59', graceMinutes: 30, makeupHours: 48, consequenceLevel: 'standard', requireReport: false }, milestoneRewards: milestones, dismissedTodayDate } };
}

const row = (date: string, status: 'completed' | 'late' = 'completed') => ({
  id: `seed-${date}`, date, kind: 'clock_in', status, clockInAt: `${date}T01:12:00.000Z`, clockOutAt: null,
  isLate: status === 'late', graceMinutesUsed: 0, report: null, makeupReason: null, moonDewAwarded: 0, ticketNumber: `T-${date}`,
  createdAt: `${date}T01:12:00.000Z`, updatedAt: `${date}T01:12:00.000Z`,
});

const run = (...dates: string[]) => dates.map((date) => row(date));

async function boot(page: Page, options: { records?: unknown[]; milestones?: unknown[]; theme?: 'light' | 'dark'; reduced?: boolean } = {}) {
  const errors = { console: [] as string[], page: [] as string[] };
  page.on('console', (message) => { if (message.type() === 'error') errors.console.push(message.text()); });
  page.on('pageerror', (error) => errors.page.push(error.message));
  await page.clock.install({ time: NOW });
  if (options.reduced) await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.addInitScript(({ seed, theme, storageKey }) => {
    if (!localStorage.getItem('lunartide_data')) {
      localStorage.setItem('lunartide_data', JSON.stringify({ state: { auth: { authEnabled: false }, ...(theme ? { theme } : {}) }, version: 0 }));
    }
    if (!sessionStorage.getItem('checkin-phase2b-seeded')) {
      localStorage.setItem(storageKey, JSON.stringify(seed));
      sessionStorage.setItem('checkin-phase2b-seeded', '1');
    }
    (window as Window & { __checkin2bUnhandled?: string[] }).__checkin2bUnhandled = [];
    window.addEventListener('unhandledrejection', (event) => (window as Window & { __checkin2bUnhandled?: string[] }).__checkin2bUnhandled?.push(String(event.reason)));
  }, { seed: persisted(options.records ?? [], options.milestones), theme: options.theme ?? null, storageKey: STORAGE });
  await page.setViewportSize({ width: 390, height: 844 });
  await unlockWithDefaults(page);
  await page.goto('/', { waitUntil: 'commit' });
  await expect(page.locator('#pre-splash')).toHaveCount(0, { timeout: 15_000 });
  await expect(page.getByTestId('moon-glass-clock')).toBeVisible({ timeout: 15_000 });
  return errors;
}

const storedState = (page: Page) => page.evaluate(() => JSON.parse(localStorage.getItem('lunartide-check-in') || '{}').state);
const slotStates = (page: Page) => page.evaluate(() => [...document.querySelectorAll('[data-testid="checkin-streak-track"] [data-slot]')].map((node) => node.getAttribute('data-slot-state')));

test('A/H: opening, viewing the track and closing (button/Escape) are zero-write', async ({ page }) => {
  await boot(page);
  const before = await page.evaluate((key) => localStorage.getItem(key), STORAGE);
  const panel = page.getByTestId('daily-checkin-welcome');
  await expect(panel).toBeVisible();
  await expect(panel.locator('.daily-checkin-welcome__reaction')).toHaveText('還沒有紀錄。從今天開始算。');
  await page.getByTestId('daily-checkin-close').click();
  await page.clock.runFor(260);
  await expect(panel).toHaveCount(0);
  expect(await page.evaluate((key) => localStorage.getItem(key), STORAGE)).toBe(before);
  await page.getByTestId('home-checkin-entry').click();
  await expect(panel).toBeVisible();
  await page.keyboard.press('Escape');
  await page.clock.runFor(260);
  await expect(panel).toHaveCount(0);
  expect(await page.evaluate((key) => localStorage.getItem(key), STORAGE)).toBe(before);
  expect((await storedState(page)).dismissedTodayDate).toBeNull();
});

test('B: board renders the current streak cycle for seeded runs (cycle model, not calendar week)', async ({ page }) => {
  await boot(page, { records: run('2026-09-08', '2026-09-09', '2026-09-10') });
  const track = page.getByTestId('checkin-streak-track');
  await expect(track).toBeVisible();
  expect(await slotStates(page)).toEqual(['completed', 'completed', 'completed', 'today-available', 'future', 'future', 'future']);
  await expect(track.locator('[data-slot="4"]')).toHaveAttribute('aria-label', 'Day 4，今天可以報備');
  await expect(track.locator('[data-slot="7"]')).toHaveAttribute('aria-label', 'Day 7，尚未解鎖，連續報備獎勵');
  // Broken cycle: the old run is never inferred onto the board.
  expect(await page.evaluate(() => [...document.querySelectorAll('[data-testid="checkin-streak-track"] [data-slot]')].some((node) => (node.getAttribute('aria-label') ?? '').includes('Day 4，已完成')))).toBe(false);
});

test('B/C: checked-in reopen shows today-completed; track nodes are read-only', async ({ page }) => {
  await boot(page, { records: run('2026-09-09', '2026-09-10', TODAY) });
  await expect(page.getByTestId('daily-checkin-welcome')).toHaveCount(0);
  await page.getByTestId('home-checkin-entry').click();
  const panel = page.getByTestId('daily-checkin-welcome');
  await expect(panel.getByRole('status')).toContainText('今日已記錄');
  expect(await slotStates(page)).toEqual(['completed', 'completed', 'today-completed', 'future', 'future', 'future', 'future']);
  const track = page.getByTestId('checkin-streak-track');
  await expect(track.locator('button')).toHaveCount(0);
  expect(await track.locator('li').evaluateAll((nodes) => nodes.every((node) => node.tagName === 'LI' && (node.getAttribute('aria-label') ?? '').length > 0))).toBe(true);
  const successGeometry = await page.evaluate(() => ({
    panelHeight: document.querySelector<HTMLElement>('[data-testid="daily-checkin-welcome"]')!.getBoundingClientRect().height,
    sealWidth: document.querySelector<HTMLElement>('.daily-checkin-welcome__success-mark')!.getBoundingClientRect().width,
    trackHeight: document.querySelector<HTMLElement>('[data-testid="checkin-streak-track"]')!.getBoundingClientRect().height,
  }));
  expect(successGeometry.sealWidth).toBeLessThanOrEqual(32);
  expect(successGeometry.trackHeight).toBeGreaterThan(successGeometry.sealWidth);
  expect(successGeometry.panelHeight).toBeLessThan(240);
});

test('D/E/F/G/M: 報備 writes once, shows exact time, streak and reaction; board settles', async ({ page }) => {
  await boot(page, { records: run('2026-09-09', '2026-09-10') });
  const panel = page.getByTestId('daily-checkin-welcome');
  await expect(panel.locator('.daily-checkin-welcome__metrics dd')).toHaveText(['2天', '2次']);
  await page.getByRole('button', { name: '報備' }).dblclick();
  await expect(panel).toHaveClass(/is-success/);
  await expect(panel.getByRole('status')).toContainText('今日已記錄');
  await expect(panel.getByRole('status')).toContainText(/09:12/);
  await expect(panel.getByRole('status')).toContainText('連續 3 天');
  await expect(panel.locator('.daily-checkin-welcome__reaction')).toHaveText('第3天。先別急著自我感動。');
  expect(await slotStates(page)).toEqual(['completed', 'completed', 'today-completed', 'future', 'future', 'future', 'future']);
  const state = await storedState(page);
  expect(state.records.filter((record: { date: string }) => record.date === TODAY)).toHaveLength(1);
  await page.clock.runFor(2600);
  await expect(panel).toHaveClass(/is-collapsing/);
  await page.clock.runFor(260);
  await expect(panel).toHaveCount(0);
});

test('I: 「今日不再顯示」 writes the existing dismiss seam only', async ({ page }) => {
  await boot(page, { records: run('2026-09-10') });
  await page.getByRole('button', { name: '今日不再顯示' }).click();
  await page.clock.runFor(260);
  await expect(page.getByTestId('daily-checkin-welcome')).toHaveCount(0);
  const state = await storedState(page);
  expect(state.dismissedTodayDate).toBe(TODAY);
  expect(state.records).toHaveLength(1);
});

test('J/K/L: day-7 reward gates on streak 7, claims via canonical milestone, survives reload', async ({ page }) => {
  await boot(page, { records: run('2026-09-05', '2026-09-06', '2026-09-07', '2026-09-08', '2026-09-09', '2026-09-10') });
  const panel = page.getByTestId('daily-checkin-welcome');
  await expect(page.getByTestId('checkin-streak-track').locator('[data-slot="7"]')).toHaveAttribute('data-slot-state', 'today-available');
  await expect(page.getByTestId('checkin-reward')).toHaveCount(0);
  await page.getByRole('button', { name: '報備' }).click();
  await expect(panel).toHaveClass(/is-success/);
  await expect(panel.getByRole('status')).toContainText('連續 7 天');
  const reward = page.getByTestId('checkin-reward');
  await expect(reward).toBeVisible();
  await expect(reward).toContainText('給自己一個小獎勵');
  await expect(reward).toContainText('連續七天。去選一樣你真的想要的東西。');
  await expect(panel.locator('.daily-checkin-welcome__reaction')).toHaveText('七天。這次可以稍微得意一下。');
  await reward.getByTestId('checkin-reward-claim').click();
  await expect(reward).toContainText('已收下本週的小獎勵');
  await expect(reward.getByTestId('checkin-reward-claim')).toHaveCount(0);
  let state = await storedState(page);
  const day7 = state.milestoneRewards.find((milestone: { day: number }) => milestone.day === 7);
  expect(day7.claimed).toBe(true);
  expect(typeof day7.claimedAt).toBe('string');
  expect(state.milestoneRewards.filter((milestone: { claimed: boolean }) => milestone.claimed)).toHaveLength(1);
  expect(state.records.filter((record: { date: string }) => record.date === TODAY)).toHaveLength(1);
  await page.reload({ waitUntil: 'commit' });
  await expect(page.locator('#pre-splash')).toHaveCount(0, { timeout: 15_000 });
  state = await storedState(page);
  expect(state.records.filter((record: { date: string }) => record.date === TODAY)).toHaveLength(1);
  expect(state.milestoneRewards.find((milestone: { day: number }) => milestone.day === 7).claimed).toBe(true);
  await page.getByTestId('home-checkin-entry').click();
  await expect(page.getByTestId('checkin-reward')).toContainText('已收下本週的小獎勵');
});

test('claimed reward shows acknowledgement only (zero write on view)', async ({ page }) => {
  await boot(page, { records: run('2026-09-10'), milestones: [{ day: 7, claimed: true, claimedAt: '2026-08-30T00:00:00.000Z', rewardType: 'stamp' }] });
  const before = await page.evaluate((key) => localStorage.getItem(key), STORAGE);
  await expect(page.getByTestId('checkin-reward')).toBeVisible();
  await expect(page.getByTestId('checkin-reward')).toContainText('已收下本週的小獎勵');
  await expect(page.getByTestId('checkin-reward-claim')).toHaveCount(0);
  expect(await page.evaluate((key) => localStorage.getItem(key), STORAGE)).toBe(before);
});

test('N: reduced motion keeps check-in immediate', async ({ page }) => {
  const errors = await boot(page, { records: run('2026-09-10'), reduced: true });
  const panel = page.getByTestId('daily-checkin-welcome');
  await expect(panel).toBeVisible();
  expect(await panel.evaluate((node) => getComputedStyle(node).animationDuration)).toBe('0.1s');
  await page.getByRole('button', { name: '報備' }).click();
  await page.clock.runFor(200);
  await expect(panel).toHaveCount(0);
  expect((await storedState(page)).records.filter((record: { date: string }) => record.date === TODAY)).toHaveLength(1);
  expect(errors).toEqual({ console: [], page: [] });
});

for (const viewport of [{ width: 360, height: 800 }, { width: 390, height: 844 }, { width: 430, height: 932 }, { width: 1440, height: 900 }]) {
  for (const theme of ['light', 'dark'] as const) {
    test(`P/O/Q/R/S/T ${viewport.width}x${viewport.height} ${theme}: track fits, safe insets, orb collision, clean runtime`, async ({ page }, testInfo) => {
      const errors = await boot(page, { records: run('2026-09-09', '2026-09-10'), theme });
      if (theme === 'dark') await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
      const panel = page.getByTestId('daily-checkin-welcome');
      await expect(panel).toBeVisible();
      await expect(page.getByTestId('checkin-streak-track')).toBeVisible();
      const geometry = await page.evaluate(() => {
        const panelRect = document.querySelector('[data-testid="daily-checkin-welcome"]')!.getBoundingClientRect();
        const track = document.querySelector('[data-testid="checkin-streak-track"]')!.getBoundingClientRect();
        const dock = document.querySelector<HTMLElement>('.mobile-tab-bar')?.getBoundingClientRect();
        const orb = document.querySelector<HTMLElement>('[data-testid="rune-orb-host"]');
        const orbRect = orb?.getBoundingClientRect();
        const buttons = [...document.querySelectorAll<HTMLButtonElement>('[data-testid="daily-checkin-welcome"] button')];
        return {
          overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
          trackRight: track.right,
          panelRight: panelRect.right,
          dockTop: dock?.top,
          panelBottom: panelRect.bottom,
          orbOverlaps: orbRect ? buttons.some((button) => {
            const rect = button.getBoundingClientRect();
            return orbRect.right > rect.left && orbRect.left < rect.right && orbRect.bottom > rect.top && orbRect.top < rect.bottom;
          }) : false,
          buttonBoxes: buttons.map((button) => { const rect = button.getBoundingClientRect(); return [rect.width, rect.height]; }),
          panelHeight: panelRect.height,
          backdrop: getComputedStyle(document.querySelector<HTMLElement>('[data-testid="daily-checkin-welcome"]')!).backdropFilter,
          futureOpacity: parseFloat(getComputedStyle(document.querySelector<HTMLElement>('[data-slot-state="future"]')!).opacity),
          rewardBorderStyle: getComputedStyle(document.querySelector<HTMLElement>('[data-slot="7"]')!).borderTopStyle,
          labels: [...document.querySelectorAll<HTMLElement>('.daily-checkin-welcome__day-index')].map((node) => node.textContent),
        };
      });
      expect(geometry.overflow).toBe(0);
      expect(geometry.trackRight).toBeLessThanOrEqual(geometry.panelRight + 1);
      expect(geometry.buttonBoxes.every(([width, height]) => width >= 44 && height >= 44)).toBe(true);
      expect(geometry.panelHeight).toBeLessThan(430);
      expect(geometry.backdrop).not.toBe('none');
      expect(geometry.futureOpacity).toBeGreaterThanOrEqual(.6);
      expect(geometry.rewardBorderStyle).toBe('solid');
      expect(geometry.labels).toEqual(['1', '2', '3', '4', '5', '6', '7']);
      if (geometry.dockTop !== undefined) expect(geometry.panelBottom).toBeLessThan(geometry.dockTop);
      expect(geometry.orbOverlaps).toBe(false);
      expect(errors).toEqual({ console: [], page: [] });
      expect(await page.evaluate(() => (window as Window & { __checkin2bUnhandled?: string[] }).__checkin2bUnhandled ?? [])).toEqual([]);
      await page.screenshot({ path: `artifacts/home-checkin-phase2c/after-${viewport.width}x${viewport.height}-${theme}-${testInfo.project.name}.png`, fullPage: false });
    });
  }
}
