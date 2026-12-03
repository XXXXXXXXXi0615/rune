/** Retired in Daily Status C.1: this spec targets the unmounted DailyCheckInWelcomePanel.
 * Current check-in data and TodayStatusFloat interactions remain covered by active suites. */
import { expect, test, type Page } from '@playwright/test';
import { mkdir } from 'node:fs/promises';
import { resolve } from 'node:path';
import { collectErrors, unlockWithDefaults } from './helpers/unlock';

const EVIDENCE = resolve('artifacts/home-checkin-floating-panel');
const NOW = new Date(2026, 8, 12, 9, 12, 0);
const TODAY = '2026-09-12';

function checkInState(records: unknown[] = [], dismissedTodayDate: string | null = null) {
  return {
    version: 1,
    state: {
      records,
      corrections: [],
      settlements: [],
      policy: { mode: 'simple', clockInDeadline: '23:59', clockOutDeadline: '23:59', graceMinutes: 30, makeupHours: 48, consequenceLevel: 'standard', requireReport: false },
      milestoneRewards: [],
      dismissedTodayDate,
    },
  };
}

function row(date: string) {
  return {
    id: `seed-${date}`, date, kind: 'clock_in', status: 'completed', clockInAt: `${date}T01:12:00.000Z`, clockOutAt: null,
    isLate: false, graceMinutesUsed: 0, report: null, makeupReason: null, moonDewAwarded: 0, ticketNumber: `T-${date}`,
    createdAt: `${date}T01:12:00.000Z`, updatedAt: `${date}T01:12:00.000Z`,
  };
}

async function boot(page: Page, options: { records?: unknown[]; dismissed?: string | null; reduced?: boolean } = {}) {
  const errors = collectErrors(page);
  await page.clock.install({ time: NOW });
  if (options.reduced) await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.addInitScript(({ persisted }) => {
    if (!localStorage.getItem('lunartide-check-in')) localStorage.setItem('lunartide-check-in', JSON.stringify(persisted));
    if (!localStorage.getItem('lunartide_data')) localStorage.setItem('lunartide_data', JSON.stringify({
      version: 0,
      state: {
        auth: { authEnabled: false },
        memoryEntries: [], activityLogs: [], subscriptions: [], agentTools: [], chatContacts: [], providers: [], conversations: [], messages: [], activeConversationId: null,
        aiPrompting: { worldBookEntries: [] },
        profile: { displayName: 'R', status: '', bio: '', signature: '', avatarInitial: 'R', avatarColor: 'user' },
        partner: { id: 'agent-default', name: 'agent', displayName: 'LUNARIS', status: '', bio: '', signature: '', avatarInitial: 'L', avatarColor: 'char' },
      },
    }));
  }, { persisted: checkInState(options.records, options.dismissed) });
  await unlockWithDefaults(page);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/', { waitUntil: 'commit' });
  await expect(page.locator('#pre-splash')).toHaveCount(0, { timeout: 20_000 });
  await expect(page.getByTestId('moon-glass-clock')).toBeVisible({ timeout: 20_000 });
  return errors;
}

const storedDismissed = (page: Page) => page.evaluate(() => JSON.parse(localStorage.getItem('lunartide-check-in') || '{}').state.dismissedTodayDate);
const storedRecords = (page: Page) => page.evaluate(() => JSON.parse(localStorage.getItem('lunartide-check-in') || '{}').state.records.length);

test('floating panel content contract: header, hint, CTA, metadata, close and dismiss', async ({ page }) => {
  const errors = await boot(page);
  const panel = page.getByTestId('daily-checkin-welcome');
  await expect(panel).toBeVisible();
  await expect(panel).toContainText('DAILY CHECK-IN');
  await expect(panel).toContainText('今日報備');
  await expect(page.getByTestId('checkin-streak-track')).toBeVisible();
  await expect(panel.getByRole('button', { name: '報備' })).toBeVisible();
  await expect(panel.getByRole('button', { name: '今日不再顯示' })).toBeVisible();
  await expect(panel.getByTestId('daily-checkin-close')).toBeVisible();
  await expect(panel.locator('.daily-checkin-welcome__metrics dd')).toHaveText(['0天', '0次']);
  const controls = await panel.locator('button').evaluateAll((nodes) => nodes.map((node) => { const rect = node.getBoundingClientRect(); return [rect.width, rect.height]; }));
  expect(controls.every(([width, height]) => width >= 44 && height >= 44)).toBe(true);
  expect(errors.pageErrors).toEqual([]);
});

test('close (×) hides this presentation only and never writes dismissedTodayDate', async ({ page }) => {
  await boot(page);
  const panel = page.getByTestId('daily-checkin-welcome');
  await expect(panel).toBeVisible();
  await page.getByTestId('daily-checkin-close').click();
  await page.clock.runFor(260);
  await expect(panel).toHaveCount(0);
  expect(await storedDismissed(page)).toBeNull();
  expect(await storedRecords(page)).toBe(0);
  // Close does not persist: re-entering Home follows the auto rule again.
  await page.reload({ waitUntil: 'commit' });
  await expect(page.locator('#pre-splash')).toHaveCount(0, { timeout: 20_000 });
  await expect(panel).toBeVisible();
});

test('dismiss suppresses auto-show while the manual entry still reopens the same panel', async ({ page }) => {
  await boot(page);
  await page.getByRole('button', { name: '今日不再顯示' }).click();
  await page.clock.runFor(260);
  await expect(page.getByTestId('daily-checkin-welcome')).toHaveCount(0);
  expect(await storedDismissed(page)).toBe(TODAY);
  await expect(page.getByTestId('home-checkin-entry')).toBeVisible();
  await page.reload({ waitUntil: 'commit' });
  await expect(page.locator('#pre-splash')).toHaveCount(0, { timeout: 20_000 });
  await expect(page.getByTestId('daily-checkin-welcome')).toHaveCount(0);
  await page.getByTestId('home-checkin-entry').click();
  await expect(page.getByTestId('daily-checkin-welcome')).toBeVisible();
});

test('checked-in user reopens the success presentation with no clock-in CTA', async ({ page }) => {
  await boot(page, { records: [row('2026-09-10'), row('2026-09-11'), row(TODAY)] });
  const entry = page.getByTestId('home-checkin-entry');
  await expect(entry).toHaveAttribute('data-state', 'completed');
  await expect(page.getByTestId('daily-checkin-welcome')).toHaveCount(0);
  await entry.click();
  const panel = page.getByTestId('daily-checkin-welcome');
  await expect(panel.getByRole('status')).toContainText('今日已記錄');
  await expect(panel.getByRole('button', { name: '報備' })).toHaveCount(0);
  expect(await storedRecords(page)).toBe(3);
});

test('reduced motion keeps the floating panel usable', async ({ page }) => {
  const errors = await boot(page, { reduced: true });
  const panel = page.getByTestId('daily-checkin-welcome');
  await expect(panel).toBeVisible();
  expect(await panel.evaluate((node) => getComputedStyle(node).animationDuration)).toBe('0.1s');
  await page.getByTestId('daily-checkin-close').click();
  await page.clock.runFor(120);
  await expect(panel).toHaveCount(0);
  expect(errors.pageErrors).toEqual([]);
});

const VIEWPORTS = [
  { width: 360, height: 800 },
  { width: 390, height: 844 },
  { width: 430, height: 932 },
  { width: 1440, height: 900 },
];

test.beforeAll(async () => mkdir(EVIDENCE, { recursive: true }));

for (const viewport of VIEWPORTS) {
  test(`${viewport.width}x${viewport.height}: floating panel stays anchored with zero collision`, async ({ page }) => {
    const errors = await boot(page);
    await page.setViewportSize(viewport);
    const panel = page.getByTestId('daily-checkin-welcome');
    await expect(panel).toBeVisible();
    await panel.evaluate((node) => node.scrollIntoView({ block: 'end' }));
    const geometry = await page.evaluate(() => {
      const rect = (selector: string) => {
        const node = document.querySelector<HTMLElement>(selector);
        return node ? node.getBoundingClientRect() : null;
      };
      const dock = rect('.mobile-tab-bar');
      const orb = rect('[data-testid="rune-orb-host"]');
      const controls = [...document.querySelectorAll<HTMLElement>('[data-testid="daily-checkin-welcome"] button')]
        .map((node) => node.getBoundingClientRect());
      const asPlain = (r: DOMRect | null) => r && { left: r.left, top: r.top, right: r.right, bottom: r.bottom };
      return {
        clock: asPlain(rect('[data-testid="moon-glass-clock"]')),
        panel: asPlain(rect('[data-testid="daily-checkin-welcome"]')),
        presence: asPlain(rect('[data-testid="home-presence-pill"]')),
        world: asPlain(rect('[data-testid="rune-pixel-world"]')),
        dock: asPlain(dock),
        orb: asPlain(orb),
        orbOverlapsControl: orb ? controls.some((control) => orb.left < control.right && orb.right > control.left && orb.top < control.bottom && orb.bottom > control.top) : false,
        overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
      };
    });
    expect(geometry.panel!.top).toBeGreaterThanOrEqual(geometry.clock!.bottom - 1);
    expect(geometry.panel!.bottom).toBeLessThanOrEqual(geometry.presence!.top + 1);
    expect(geometry.world!.top).toBeGreaterThanOrEqual(geometry.presence!.top);
    expect(geometry.overflow).toBe(0);
    for (const obstacle of [geometry.dock]) {
      if (!obstacle) continue;
      const overlaps = geometry.panel!.left < obstacle.right && geometry.panel!.right > obstacle.left && geometry.panel!.top < obstacle.bottom && geometry.panel!.bottom > obstacle.top;
      expect(overlaps).toBe(false);
    }
    expect(geometry.orbOverlapsControl).toBe(false);
    await page.screenshot({ path: resolve(EVIDENCE, `${viewport.width}x${viewport.height}.png`), fullPage: false });
    expect(errors.pageErrors).toEqual([]);
  });
}
