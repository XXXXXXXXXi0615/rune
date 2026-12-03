/** Retired in Daily Status C.1: all scenarios are anchored to the unmounted
 * HomeCheckInEntry / DailyCheckInWelcomePanel presentation and its geometry. */
import { expect, test, type Page } from '@playwright/test';
import { collectErrors, unlockWithDefaults } from './helpers/unlock';

const NOW = new Date(2026, 8, 12, 9, 12, 0);
const TODAY = '2026-09-12';
const VIEWPORTS = [
  { width: 360, height: 800 },
  { width: 390, height: 844 },
  { width: 430, height: 932 },
  { width: 1440, height: 900 },
];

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
    id: `seed-${date}`,
    date,
    kind: 'clock_in',
    status: 'completed',
    clockInAt: `${date}T01:12:00.000Z`,
    clockOutAt: null,
    isLate: false,
    graceMinutesUsed: 0,
    report: null,
    makeupReason: null,
    moonDewAwarded: 0,
    ticketNumber: `T-${date}`,
    createdAt: `${date}T01:12:00.000Z`,
    updatedAt: `${date}T01:12:00.000Z`,
  };
}

async function boot(page: Page, options: {
  viewport?: { width: number; height: number };
  records?: unknown[];
  dismissed?: string | null;
  userIntro?: string;
  charIntro?: string;
} = {}) {
  const errors = collectErrors(page);
  await page.clock.install({ time: NOW });
  await page.addInitScript(({ persisted, userIntro, charIntro }) => {
    // Only seed on first load so UI-driven writes survive a reload.
    if (!localStorage.getItem('lunartide-check-in')) localStorage.setItem('lunartide-check-in', JSON.stringify(persisted));
    if (!localStorage.getItem('lunartide_data')) localStorage.setItem('lunartide_data', JSON.stringify({
      version: 0,
      state: {
        auth: { authEnabled: false },
        memoryEntries: [], activityLogs: [], subscriptions: [], agentTools: [], chatContacts: [], providers: [], conversations: [], messages: [], activeConversationId: null,
        aiPrompting: { worldBookEntries: [] },
        profile: { displayName: 'R', status: '', bio: '', signature: userIntro, avatarInitial: 'R', avatarColor: 'user' },
        partner: { id: 'agent-default', name: 'agent', displayName: 'LUNARIS', status: '', bio: '', signature: charIntro, avatarInitial: 'L', avatarColor: 'char' },
      },
    }));
    (window as Window & { __presenceUnhandled?: string[] }).__presenceUnhandled = [];
    window.addEventListener('unhandledrejection', (event) => {
      (window as Window & { __presenceUnhandled?: string[] }).__presenceUnhandled?.push(String(event.reason));
    });
  }, {
    persisted: checkInState(options.records, options.dismissed),
    userIntro: options.userIntro ?? '這是一段刻意很長的使用者存在狀態文字，用來驗證窄螢幕只顯示一行省略',
    charIntro: options.charIntro ?? '這是一段刻意很長的智能體陪伴狀態文字，用來驗證垂直身份區塊不會橫向溢出',
  });
  await unlockWithDefaults(page);
  await page.setViewportSize(options.viewport ?? VIEWPORTS[2]);
  await page.goto('/', { waitUntil: 'commit' });
  await expect(page.locator('#pre-splash')).toHaveCount(0, { timeout: 20_000 });
  await expect(page.getByTestId('moon-glass-clock')).toBeVisible({ timeout: 20_000 });
  return errors;
}

for (const viewport of VIEWPORTS) {
  test(`${viewport.width}x${viewport.height}: manual entry and vertical presence preserve Home geometry`, async ({ page }) => {
    const errors = await boot(page, { viewport, dismissed: TODAY });
    const entry = page.getByTestId('home-checkin-entry');
    await expect(entry).toBeVisible();
    await expect(entry).toHaveAttribute('data-state', 'pending');
    await expect(entry).toContainText('今日打卡');
    await expect(entry).toContainText('尚未完成');
    await expect(page.getByTestId('daily-checkin-welcome')).toHaveCount(0);

    const geometry = await page.evaluate(() => {
      const rect = (selector: string) => document.querySelector(selector)!.getBoundingClientRect();
      const clock = rect('[data-testid="moon-glass-clock"]');
      const entry = rect('[data-testid="home-checkin-entry"]');
      const presence = rect('[data-testid="home-presence-pill"]');
      const world = rect('[data-testid="rune-pixel-world"]');
      const utility = document.querySelector<HTMLElement>('[aria-label="開啟 Rune 快捷工具"]')?.getBoundingClientRect();
      const identities = [...document.querySelectorAll<HTMLElement>('.home-presence-pill__identity')].map((identity) => {
        const avatar = identity.querySelector<HTMLElement>('.capsule-avatar')!.getBoundingClientRect();
        const name = identity.querySelector<HTMLElement>('.home-presence-pill__name')!.getBoundingClientRect();
        const intro = identity.querySelector<HTMLElement>('.home-presence-pill__intro')!;
        const introRect = intro.getBoundingClientRect();
        const style = getComputedStyle(intro);
        return { avatarTop: avatar.top, avatarBottom: avatar.bottom, nameTop: name.top, nameBottom: name.bottom, introTop: introRect.top, introHeight: introRect.height, clientWidth: intro.clientWidth, scrollWidth: intro.scrollWidth, whiteSpace: style.whiteSpace, textOverflow: style.textOverflow };
      });
      return {
        entry: { width: entry.width, height: entry.height, top: entry.top, bottom: entry.bottom },
        clockBottom: clock.bottom,
        presence: { top: presence.top, height: presence.height },
        worldTop: world.top,
        utilityBottom: utility?.bottom ?? 0,
        identities,
        overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
      };
    });
    expect(geometry.entry.height).toBeGreaterThanOrEqual(44);
    expect(geometry.entry.height).toBeLessThanOrEqual(56);
    expect(geometry.entry.top).toBeGreaterThan(geometry.clockBottom);
    expect(geometry.entry.top).toBeGreaterThanOrEqual(geometry.utilityBottom);
    expect(geometry.presence.top).toBeGreaterThanOrEqual(geometry.entry.bottom - 1);
    expect(geometry.worldTop).toBeGreaterThanOrEqual(geometry.presence.top);
    // Phase 1.1 — bigger canonical avatar (56–64) inside a compact glass card.
    expect(geometry.presence.height).toBeLessThanOrEqual(viewport.width < 640 ? 126 : 132);
    expect(geometry.overflow).toBe(0);
    for (const identity of geometry.identities) {
      expect(identity.nameTop).toBeGreaterThan(identity.avatarTop + 30);
      expect(identity.introTop).toBeGreaterThanOrEqual(identity.nameBottom - 1);
      // No stray intro may sit beside the avatar (must live below it).
      expect(identity.introTop).toBeGreaterThanOrEqual(identity.avatarBottom - 1);
      expect(identity.textOverflow).toBe('ellipsis');
      // Signature is a single clamped line at every breakpoint (§5).
      expect(identity.whiteSpace).toBe('nowrap');
      expect(identity.introHeight).toBeLessThanOrEqual(15);
      expect(identity.scrollWidth).toBeGreaterThan(identity.clientWidth);
    }
    expect(errors.consoleErrors).toEqual([]);
    expect(errors.pageErrors).toEqual([]);
    expect(await page.evaluate(() => (window as Window & { __presenceUnhandled?: string[] }).__presenceUnhandled ?? [])).toEqual([]);
  });
}

test('dismiss only blocks auto-show; manual reopen uses the existing panel and writes one record', async ({ page }) => {
  await boot(page);
  const panel = page.getByTestId('daily-checkin-welcome');
  await expect(panel).toBeVisible();
  await page.getByRole('button', { name: '今日不再顯示' }).click();
  await page.clock.runFor(260);
  await expect(panel).toHaveCount(0);
  await expect(page.getByTestId('home-checkin-entry')).toBeVisible();
  await page.getByTestId('home-checkin-entry').click();
  await expect(panel).toBeVisible();
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem('lunartide-check-in') || '{}').state.dismissedTodayDate)).toBe(TODAY);
  await page.getByRole('button', { name: '報備' }).dblclick();
  await expect(page.getByTestId('home-checkin-entry')).toHaveAttribute('data-state', 'completed');
  const records = await page.evaluate(() => JSON.parse(localStorage.getItem('lunartide-check-in') || '{}').state.records);
  expect(records.filter((record: { date: string; kind: string }) => record.date === TODAY && record.kind === 'clock_in')).toHaveLength(1);
});

test('checked-in state does not auto-show; manual entry opens read-only success presentation', async ({ page }) => {
  await boot(page, { records: [row('2026-09-10'), row('2026-09-11'), row(TODAY)] });
  const entry = page.getByTestId('home-checkin-entry');
  await expect(entry).toHaveAttribute('data-state', 'completed');
  await expect(entry).toContainText('今日已簽到');
  await expect(entry).toContainText('連續 3 天');
  await expect(page.getByTestId('daily-checkin-welcome')).toHaveCount(0);
  await entry.click();
  const panel = page.getByTestId('daily-checkin-welcome');
  await expect(panel.getByRole('status')).toContainText('今日已記錄');
  await expect(panel.getByRole('button', { name: '報備' })).toHaveCount(0);
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem('lunartide-check-in') || '{}').state.records.length)).toBe(3);
});

test('close button is presentation-only and leaves auto-dismiss state untouched', async ({ page }) => {
  await boot(page);
  await page.getByTestId('daily-checkin-close').click();
  await page.clock.runFor(260);
  await expect(page.getByTestId('daily-checkin-welcome')).toHaveCount(0);
  await expect(page.getByTestId('home-checkin-entry')).toBeVisible();
  const state = await page.evaluate(() => JSON.parse(localStorage.getItem('lunartide-check-in') || '{}').state);
  expect(state.dismissedTodayDate).toBeNull();
  expect(state.records).toHaveLength(0);
});

test('empty canonical intros render names without invented presence copy', async ({ page }) => {
  await boot(page, { dismissed: TODAY, userIntro: '', charIntro: '' });
  await expect(page.locator('.home-presence-pill__name')).toHaveText(['LUNARIS', 'R']);
  await expect(page.locator('.home-presence-pill__intro')).toHaveCount(0);
  await expect(page.getByText('你好你好', { exact: true })).toHaveCount(0);
  await expect(page.getByText('正在陪著你', { exact: true })).toHaveCount(0);
});

test('dismiss survives a reload and manual entry still reopens the same panel', async ({ page }) => {
  const errors = await boot(page);
  const panel = page.getByTestId('daily-checkin-welcome');
  await expect(panel).toBeVisible();
  await page.getByRole('button', { name: '今日不再顯示' }).click();
  await page.clock.runFor(260);
  await expect(panel).toHaveCount(0);
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem('lunartide-check-in') || '{}').state.dismissedTodayDate)).toBe(TODAY);

  await page.reload({ waitUntil: 'commit' });
  await expect(page.locator('#pre-splash')).toHaveCount(0, { timeout: 20_000 });
  await expect(page.getByTestId('moon-glass-clock')).toBeVisible({ timeout: 20_000 });
  await expect(page.getByTestId('daily-checkin-welcome')).toHaveCount(0);
  const entry = page.getByTestId('home-checkin-entry');
  await expect(entry).toBeVisible();
  await expect(entry).toHaveAttribute('data-state', 'pending');

  await entry.click();
  await expect(page.getByTestId('daily-checkin-welcome')).toBeVisible();
  await expect(page.getByRole('button', { name: '報備' })).toBeVisible();
  expect(errors.consoleErrors).toEqual([]);
  expect(errors.pageErrors).toEqual([]);
});

test('manual clock-in writes exactly one record and never duplicates across reload', async ({ page }) => {
  await boot(page);
  await expect(page.getByTestId('daily-checkin-welcome')).toBeVisible();
  await page.getByRole('button', { name: '報備' }).dblclick();
  await expect(page.getByTestId('home-checkin-entry')).toHaveAttribute('data-state', 'completed');
  const countOf = () => page.evaluate(() => JSON.parse(localStorage.getItem('lunartide-check-in') || '{}').state.records.filter((r: { date: string; kind: string }) => r.date === '2026-09-12' && r.kind === 'clock_in').length);
  expect(await countOf()).toBe(1);

  await page.reload({ waitUntil: 'commit' });
  await expect(page.locator('#pre-splash')).toHaveCount(0, { timeout: 20_000 });
  await expect(page.getByTestId('moon-glass-clock')).toBeVisible({ timeout: 20_000 });
  expect(await countOf()).toBe(1);
  await expect(page.getByTestId('daily-checkin-welcome')).toHaveCount(0);
  await expect(page.getByTestId('home-checkin-entry')).toHaveAttribute('data-state', 'completed');
});

test('reduced motion keeps check-in usable without spring/enter animation regression', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  const errors = await boot(page, { dismissed: TODAY });
  const entry = page.getByTestId('home-checkin-entry');
  await expect(entry).toBeVisible();
  await entry.click();
  const panel = page.getByTestId('daily-checkin-welcome');
  await expect(panel).toBeVisible();
  await page.getByRole('button', { name: '報備' }).click();
  await page.clock.runFor(200);
  await expect(entry).toHaveAttribute('data-state', 'completed');
  await expect(panel).toHaveCount(0);
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem('lunartide-check-in') || '{}').state.records.filter((r: { date: string; kind: string }) => r.date === '2026-09-12' && r.kind === 'clock_in').length)).toBe(1);
  expect(errors.consoleErrors).toEqual([]);
  expect(errors.pageErrors).toEqual([]);
});

test('closing the manual panel restores Rune World geometry (no permanent push)', async ({ page }) => {
  await boot(page, { dismissed: TODAY });
  const worldTop = () => page.evaluate(() => document.querySelector('[data-testid="rune-pixel-world"]')!.getBoundingClientRect().top);
  const before = await worldTop();
  await page.getByTestId('home-checkin-entry').click();
  await expect(page.getByTestId('daily-checkin-welcome')).toBeVisible();
  await page.keyboard.press('Escape');
  await page.clock.runFor(260);
  await expect(page.getByTestId('daily-checkin-welcome')).toHaveCount(0);
  const after = await worldTop();
  expect(Math.abs(after - before)).toBeLessThanOrEqual(2);
});

test('direct Clock keeps the launcher as a visible sibling with strict geometry', async ({ page }) => {
  await boot(page, { dismissed: TODAY });
  const geometry = () => page.evaluate(() => {
    const box = (selector: string) => document.querySelector(selector)!.getBoundingClientRect();
    const clock = box('[data-testid="moon-glass-clock"]');
    const entry = box('[data-testid="home-checkin-entry"]');
    const presence = box('[data-testid="home-presence-pill"]');
    const details = document.querySelector('[data-testid="moon-glass-clock"]')!;
    return {
      clock: { top: clock.top, bottom: clock.bottom, height: clock.height },
      entry: { top: entry.top, bottom: entry.bottom, height: entry.height },
      presence: { top: presence.top, bottom: presence.bottom },
      siblingAfterClock: details.nextElementSibling?.getAttribute('data-testid') === 'home-checkin-surface',
      nestedInClock: details.contains(document.querySelector('[data-testid="home-checkin-entry"]')),
    };
  });
  const direct = await geometry();
  expect(direct.siblingAfterClock).toBe(false);
  expect(direct.nestedInClock).toBe(false);
  expect(direct.entry.height).toBeGreaterThan(0);
  expect(direct.clock.bottom).toBeLessThan(direct.entry.top);
  expect(direct.entry.bottom).toBeLessThan(direct.presence.top);
});

test('every collapsed, expanded, success and completed state exposes exactly one check-in surface', async ({ page }) => {
  await boot(page, { dismissed: TODAY });
  const visibleSurfaceCount = () => page.locator('[data-testid="home-checkin-surface"]:visible').count();
  expect(await visibleSurfaceCount()).toBe(1);
  await expect(page.getByTestId('home-checkin-entry')).toBeVisible();
  await expect(page.getByTestId('daily-checkin-welcome')).toHaveCount(0);

  await page.getByTestId('home-checkin-entry').click();
  expect(await visibleSurfaceCount()).toBe(1);
  await expect(page.getByTestId('home-checkin-entry')).toHaveCount(0);
  await expect(page.getByTestId('daily-checkin-welcome')).toBeVisible();

  await page.getByRole('button', { name: '報備', exact: true }).click();
  expect(await visibleSurfaceCount()).toBe(1);
  await expect(page.getByTestId('daily-checkin-welcome').getByRole('status')).toBeVisible();
  await page.clock.runFor(2900);
  expect(await visibleSurfaceCount()).toBe(1);
  await expect(page.getByTestId('home-checkin-entry')).toBeVisible();
  await expect(page.getByTestId('home-checkin-entry')).toHaveAttribute('data-state', 'completed');
});

test('visual proof: launcher remains visible in collapsed, expanded, dismissed and completed states', async ({ page }) => {
  const outline = async () => page.addStyleTag({ content: `
    [data-testid="moon-glass-clock"]{outline:3px solid #6f8cff!important;outline-offset:2px}
    [data-testid="home-checkin-entry"]{outline:3px solid #00b894!important;outline-offset:2px}
    [data-testid="daily-checkin-welcome"]{outline:3px solid #ff9f43!important;outline-offset:2px}
    [data-testid="home-presence-pill"]{outline:3px solid #a55eea!important;outline-offset:2px}
    [data-testid="rune-pixel-world"]{outline:3px solid #eb3b5a!important;outline-offset:-3px}
  ` });
  await boot(page, { viewport: { width: 430, height: 932 } });
  await page.getByTestId('daily-checkin-close').click();
  await page.clock.runFor(260);
  await outline();
  await expect(page.getByTestId('home-checkin-entry')).toBeVisible();
  await page.screenshot({ path: 'docs/reports/evidence/home-identity/home-checkin-live-collapsed-pending.png', fullPage: true });

  await expect(page.getByTestId('moon-glass-clock')).toBeVisible();

  await page.evaluate((today) => {
    const value = JSON.parse(localStorage.getItem('lunartide-check-in') || '{}');
    value.state.dismissedTodayDate = today;
    localStorage.setItem('lunartide-check-in', JSON.stringify(value));
  }, TODAY);
  await page.reload({ waitUntil: 'commit' });
  await expect(page.locator('#pre-splash')).toHaveCount(0, { timeout: 20_000 });
  await outline();
  await expect(page.getByTestId('daily-checkin-welcome')).toHaveCount(0);
  await expect(page.getByTestId('home-checkin-entry')).toBeVisible();
  await page.screenshot({ path: 'docs/reports/evidence/home-identity/home-checkin-live-dismissed.png', fullPage: true });

  await page.evaluate(({ record }) => {
    const value = JSON.parse(localStorage.getItem('lunartide-check-in') || '{}');
    value.state.records = [record];
    value.state.dismissedTodayDate = null;
    localStorage.setItem('lunartide-check-in', JSON.stringify(value));
  }, { record: row(TODAY) });
  await page.reload({ waitUntil: 'commit' });
  await expect(page.locator('#pre-splash')).toHaveCount(0, { timeout: 20_000 });
  await outline();
  await expect(page.getByTestId('home-checkin-entry')).toHaveAttribute('data-state', 'completed');
  await expect(page.getByTestId('home-checkin-entry')).toBeVisible();
  await page.screenshot({ path: 'docs/reports/evidence/home-identity/home-checkin-live-completed.png', fullPage: true });
});

test('manual entry and presence presentation never write canonical identity or layout stores', async ({ page }) => {
  await boot(page, { dismissed: TODAY });
  const snapshot = () => page.evaluate(() => {
    const data = JSON.parse(localStorage.getItem('lunartide_data') || '{}').state;
    const checkIn = JSON.parse(localStorage.getItem('lunartide-check-in') || '{}').state;
    return {
      records: JSON.stringify(checkIn.records),
      corrections: JSON.stringify(checkIn.corrections),
      settlements: JSON.stringify(checkIn.settlements),
      dismissed: checkIn.dismissedTodayDate,
      profile: data.profile,
      partner: data.partner,
    };
  });
  const before = await snapshot();
  await page.getByTestId('home-checkin-entry').click();
  await expect(page.getByTestId('daily-checkin-welcome')).toBeVisible();
  await page.getByTestId('user-avatar').hover();
  await page.keyboard.press('Escape');
  await page.clock.runFor(300);
  await expect(page.getByTestId('daily-checkin-welcome')).toHaveCount(0);
  const after = await snapshot();
  expect(after).toEqual(before);
});
