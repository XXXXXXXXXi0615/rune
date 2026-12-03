import { mkdir, writeFile } from 'node:fs/promises';
import { expect, test, type Page } from '@playwright/test';
import { collectErrors, expectClean, isEnvironmentalNoise, prepareInteractiveApp, unlockWithDefaults } from './helpers/unlock';

/**
 * Rune Daily Status — Usage Phase 1.1 · Information Hierarchy Polish.
 *
 * Contract under test (presentation only, no store/schema/behaviour change):
 *  - 最近 7 天 is a fixed 7-slot rhythm: 7 equal slots, a low-contrast track on
 *    every slot (0 activity included), a phosphor-green fill, today emphasised,
 *    no horizontal overflow and no hover-only information.
 *  - 今日使用最多 is a compact ranked summary: name + duration + relative-share
 *    indicator, same ranking data as before.
 *  - TIME LOCK is a compact status block: label, status, daily limit, remaining
 *    (limit/remaining show an explicit dash while the lock is off).
 *  - The desktop TodayStatusFloat declares the canonical companion safe region,
 *    so the companion can never cover the ring, the 7-day chart, the top-usage
 *    summary or the Time Lock CTA; the region is released when the window closes.
 *  - Radial Usage Clock semantics, Time Lock behaviour and every Usage value are
 *    unchanged; zero console.error / pageerror / unhandledrejection.
 */

const EVIDENCE = 'docs/reports/evidence/rune-daily-status-usage-phase1.1';

const TODAY = (() => {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
})();

const daysAgo = (offset: number) => {
  const date = new Date();
  date.setDate(date.getDate() - offset);
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
};

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;

interface UsageSeed {
  records?: Array<{ dateKey: string; moduleDurationsMs: Record<string, number>; totalDurationMs: number }>;
  lock?: { enabled: boolean; dailyLimitMinutes?: number; allowTemporaryExtension?: boolean };
  /** Grant today's temporary extension so the lock gate stays closed while over the limit. */
  extension?: boolean;
}

interface BootOptions {
  width?: number;
  height?: number;
  theme?: 'light' | 'dark';
  usage?: UsageSeed;
  companion?: { x: number; y: number };
}

async function boot(page: Page, options: BootOptions = {}) {
  const errors = collectErrors(page);
  await unlockWithDefaults(page);
  await page.addInitScript(({ usage, companion, today }) => {
    const target = window as typeof window & { __usageUnhandled?: string[] };
    target.__usageUnhandled = [];
    window.addEventListener('unhandledrejection', (event) => target.__usageUnhandled!.push(String(event.reason)));

    if (!localStorage.getItem('lunartide-check-in')) {
      localStorage.setItem('lunartide-check-in', JSON.stringify({
        version: 1,
        state: {
          records: [{
            id: 'p11-checkin', date: today, kind: 'clock_in', status: 'completed',
            clockInAt: `${today}T08:00:00.000Z`, clockOutAt: null, isLate: false, graceMinutesUsed: 0,
            report: null, makeupReason: null, moonDewAwarded: 10, ticketNumber: `P11-${today}`,
            createdAt: `${today}T08:00:00.000Z`, updatedAt: `${today}T08:00:00.000Z`,
          }],
          corrections: [], settlements: [],
          policy: { mode: 'simple', clockInDeadline: '23:59', clockOutDeadline: '23:59', graceMinutes: 30, makeupHours: 48, consequenceLevel: 'standard', requireReport: false },
          milestoneRewards: [3, 7, 14, 30, 60, 100].map((day) => ({ day, claimed: false, claimedAt: null, rewardType: 'stamp' })),
          dismissedTodayDate: null,
        },
      }));
    }
    if (!localStorage.getItem('lunartide-hydration-v1')) {
      localStorage.setItem('lunartide-hydration-v1', JSON.stringify({ state: { entries: [], settings: { dailyGoalMl: 2000, quickAmounts: [100, 250, 500] } }, version: 2 }));
    }
    if (usage) {
      localStorage.setItem('lunartide-usage', JSON.stringify({
        state: {
          sessions: [],
          dailyRecords: usage.records ?? [],
          lockSettings: {
            enabled: usage.lock?.enabled ?? false,
            dailyLimitMinutes: usage.lock?.dailyLimitMinutes ?? 120,
            allowTemporaryExtension: usage.lock?.allowTemporaryExtension ?? false,
          },
          temporaryExtensionMinutes: 0,
          extensionExpiresAt: usage.extension ? Date.now() + 10 * 60_000 : 0,
          extensionGrantedDateKey: usage.extension ? today : undefined,
          passwordBypassExpiresAt: 0,
          usageEvents: [],
          eventHistoryStartedAt: Date.now(),
          lockEpisodeActive: false,
        },
        version: 1,
      }));
    }
    if (companion) {
      localStorage.setItem('lunartide-companion-pet-v1', JSON.stringify({
        state: { preferences: { position: { desktop: { x: companion.x, y: companion.y } } } },
        version: 6,
      }));
    }
  }, { usage: options.usage ?? null, companion: options.companion ?? null, today: TODAY });
  await page.setViewportSize({ width: options.width ?? 1440, height: options.height ?? 900 });
  await page.goto('/', { waitUntil: 'commit' });
  await expect(page.locator('#pre-splash')).toHaveCount(0, { timeout: 20_000 });
  await prepareInteractiveApp(page);
  if (options.theme) await useTheme(page, options.theme);
  return errors;
}

async function useTheme(page: Page, theme: 'light' | 'dark') {
  if (await page.locator('html').getAttribute('data-theme') === theme) return;
  const toggle = page.getByRole('button', { name: theme === 'dark' ? '切換至深色模式' : '切換至淺色模式' });
  if (await toggle.isVisible().catch(() => false)) await toggle.click();
  else {
    await page.evaluate(async (next) => {
      const module = await import('/src/store/useAppStore.ts');
      module.useAppStore.getState().setTheme(next);
    }, theme);
  }
  await expect(page.locator('html')).toHaveAttribute('data-theme', theme);
}

const shell = (page: Page) => page.locator('.dt-window, .dt-sheet');

async function openFloat(page: Page, tab: 'checkin' | 'hydration' | 'usage' = 'usage') {
  if (tab === 'checkin') await page.getByTestId('top-utility-main').click();
  else if (tab === 'hydration') await page.getByRole('button', { name: '開啟今日飲水' }).click();
  else await page.getByTestId('usage-ctrl-orb').click();
  await expect(shell(page)).toBeVisible({ timeout: 15_000 });
  if (tab === 'usage') await expect(shell(page).locator('.usage-ctrl-chart')).toBeVisible({ timeout: 15_000 });
}

/** Presentation audit of the four Phase 1.1 surfaces. */
const audit = (page: Page) => page.evaluate(() => {
  const win = document.querySelector<HTMLElement>('.dt-window, .dt-sheet')!;
  const body = win.querySelector<HTMLElement>('.dt-dock-body')!;
  const chart = win.querySelector<HTMLElement>('.usage-ctrl-chart')!;
  const ring = win.querySelector<HTMLElement>('.usage-ring');
  const progress = win.querySelector<SVGCircleElement>('.usage-ring-progress');
  const rectOf = (element: Element | null) => {
    const rect = element?.getBoundingClientRect();
    return rect ? { left: rect.left, top: rect.top, right: rect.right, bottom: rect.bottom, width: rect.width, height: rect.height } : null;
  };
  return {
    docOverflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
    bodyOverflow: body.scrollWidth - body.clientWidth,
    chartOverflow: chart.scrollWidth - chart.clientWidth,
    slots: [...chart.querySelectorAll<HTMLElement>('.usage-ctrl-chart-slot')].map((slot) => {
      const track = slot.querySelector<HTMLElement>('.usage-ctrl-chart-track')!;
      const fill = slot.querySelector<HTMLElement>('.usage-ctrl-chart-fill')!;
      const trackRect = track.getBoundingClientRect();
      const fillRect = fill.getBoundingClientRect();
      return {
        width: Math.round(trackRect.width * 100) / 100,
        trackHeight: Math.round(trackRect.height * 100) / 100,
        fillHeight: Math.round(fillRect.height * 100) / 100,
        fillRatio: trackRect.height > 0 ? fillRect.height / trackRect.height : 0,
        today: slot.classList.contains('is-today'),
        label: slot.querySelector('.usage-ctrl-chart-day')?.textContent ?? null,
        trackBackground: getComputedStyle(track).backgroundColor,
        fillBackground: getComputedStyle(fill).backgroundColor,
        left: trackRect.left,
        right: trackRect.right,
      };
    }),
    chartRect: rectOf(chart),
    rows: [...win.querySelectorAll<HTMLElement>('.usage-ctrl-module-row')].map((row) => {
      const bar = row.querySelector<HTMLElement>('.usage-ctrl-module-share');
      const fill = row.querySelector<HTMLElement>('.usage-ctrl-module-share-fill');
      const barRect = bar?.getBoundingClientRect();
      const fillRect = fill?.getBoundingClientRect();
      return {
        name: row.querySelector('.usage-ctrl-module-name')?.textContent ?? null,
        duration: row.querySelector('.usage-ctrl-module-duration')?.textContent ?? null,
        shareRatio: barRect && fillRect && barRect.width > 0 ? fillRect.width / barRect.width : 0,
        hasBar: Boolean(bar && fill),
      };
    }),
    empty: win.querySelector('.usage-ctrl-empty')?.textContent ?? null,
    lock: {
      title: win.querySelector('.usage-ctrl-lock-title')?.textContent ?? null,
      status: win.querySelector('.usage-ctrl-lock-status')?.textContent ?? null,
      state: win.querySelector('.usage-ctrl-lock-state')?.textContent ?? null,
      keys: [...win.querySelectorAll('.usage-ctrl-lock-metric-key')].map((node) => node.textContent),
      values: [...win.querySelectorAll('.usage-ctrl-lock-metric-value')].map((node) => node.textContent),
      cta: win.querySelector('[data-testid="usage-ctrl-lock-settings"]')?.textContent ?? null,
    },
    ring: {
      box: rectOf(ring),
      value: win.querySelector('.usage-ring-value')?.textContent ?? null,
      label: win.querySelector('.usage-ring-label')?.textContent ?? null,
      caption: [...win.querySelectorAll('.usage-ring-caption > span')].map((node) => node.textContent),
      aria: ring?.getAttribute('aria-label') ?? null,
      dasharray: progress?.getAttribute('stroke-dasharray') ?? null,
      over: ring?.classList.contains('is-over') ?? null,
    },
    anchors: {
      ring: rectOf(ring),
      chart: rectOf(win.querySelector('.usage-ctrl-chart-section')),
      modules: rectOf(win.querySelector('.usage-ctrl-modules')),
      cta: rectOf(win.querySelector('[data-testid="usage-ctrl-lock-settings"]')),
    },
  };
});

const unhandled = (page: Page) => page.evaluate(() =>
  ((window as typeof window & { __usageUnhandled?: string[] }).__usageUnhandled ?? []).filter((reason) => !isEnvironmentalNoise(reason)));

const reservedRegions = (page: Page) => page.evaluate(async () => {
  const module = await import('/src/features/desktopPet/PetSafeRegionResolver.ts');
  return module.resolvePetReservedRegions().map((rect) => ({ left: rect.left, top: rect.top, right: rect.right, bottom: rect.bottom }));
});

const overlaps = (page: Page, selector: string, rect: { left: number; top: number; right: number; bottom: number }) =>
  page.evaluate(({ selector: target, box }) => {
    const node = document.querySelector(target)?.getBoundingClientRect();
    if (!node) return 0;
    const width = Math.max(0, Math.min(node.right, box.right) - Math.max(node.left, box.left));
    const height = Math.max(0, Math.min(node.bottom, box.bottom) - Math.max(node.top, box.top));
    return Math.round(width * height);
  }, { selector, box: rect });

const windowRect = (page: Page) => page.evaluate(() => {
  const node = document.querySelector('.dt-window')?.getBoundingClientRect();
  return node ? { left: node.left, top: node.top, right: node.right, bottom: node.bottom } : null;
});

test.beforeAll(async () => { await mkdir(EVIDENCE, { recursive: true }); });

/* ── A. Matrix: 1440 / 430 / 390 / 360 × light / dark ── */
for (const view of [
  { width: 1440, height: 900, tag: '1440' },
  { width: 430, height: 932, tag: '430' },
  { width: 390, height: 844, tag: '390' },
  { width: 360, height: 800, tag: '360' },
] as const) {
  for (const theme of ['light', 'dark'] as const) {
    test(`A. usage hierarchy at ${view.tag} ${theme} — 7-slot rhythm, ranked summary, Time Lock block`, async ({ page }, testInfo) => {
      const errors = await boot(page, {
        width: view.width,
        height: view.height,
        theme,
        usage: {
          records: [
            { dateKey: TODAY, moduleDurationsMs: { chat: 5 * HOUR, music: 108 * MINUTE }, totalDurationMs: 408 * MINUTE },
            { dateKey: daysAgo(2), moduleDurationsMs: { home: 42 * MINUTE }, totalDurationMs: 42 * MINUTE },
            { dateKey: daysAgo(5), moduleDurationsMs: { moonread: 18 * MINUTE }, totalDurationMs: 18 * MINUTE },
          ],
          lock: { enabled: false },
        },
      });
      await openFloat(page, 'usage');
      const result = await audit(page);

      // No overflow anywhere, and the 7-slot grid stays inside its container.
      expect(result.docOverflow).toBeLessThanOrEqual(0);
      expect(result.bodyOverflow).toBeLessThanOrEqual(0);
      expect(result.chartOverflow).toBeLessThanOrEqual(0);

      // Fixed 7-slot rhythm.
      expect(result.slots).toHaveLength(7);
      const widths = result.slots.map((slot) => slot.width);
      expect(Math.min(...widths)).toBeGreaterThan(0);
      expect(Math.max(...widths) - Math.min(...widths)).toBeLessThanOrEqual(1);
      // Every slot keeps a visible low-contrast track, even with zero activity.
      for (const slot of result.slots) {
        expect(slot.trackHeight).toBeGreaterThanOrEqual(28);
        expect(slot.trackBackground).not.toBe('rgba(0, 0, 0, 0)');
        expect(slot.label, 'a weekday label is always present (no hover needed)').toBeTruthy();
      }
      // Exactly the three seeded days carry activity; the other four keep 0% fill.
      expect(result.slots.filter((slot) => slot.fillRatio > 0.01)).toHaveLength(3);
      expect(result.slots.filter((slot) => slot.fillRatio <= 0.01)).toHaveLength(4);
      // Today is the emphasised slot and uses the phosphor green fill.
      const todaySlots = result.slots.filter((slot) => slot.today);
      expect(todaySlots).toHaveLength(1);
      expect(todaySlots[0].fillRatio).toBeGreaterThan(0.9);
      expect(result.slots.filter((slot) => slot.fillRatio > 0.01).every((slot) => slot.fillBackground === todaySlots[0].fillBackground)).toBe(true);

      // Ranked top-usage summary: name + duration + a non-increasing share bar.
      expect(result.rows.length).toBeGreaterThanOrEqual(2);
      expect(result.rows[0].name).toBe('聊天');
      expect(result.rows[0].duration).toBe('5 小時');
      expect(result.rows[1].name).toBe('音樂');
      expect(result.rows[1].duration).toBe('1 時 48 分');
      for (const row of result.rows) {
        expect(row.hasBar).toBe(true);
        expect(row.shareRatio).toBeGreaterThan(0);
        expect(row.shareRatio).toBeLessThanOrEqual(1.001);
      }
      expect(result.rows[0].shareRatio).toBeGreaterThanOrEqual(result.rows[1].shareRatio);

      // Compact Time Lock block, lock disabled → explicit off state with dashes.
      expect(result.lock.title).toBe('TIME LOCK');
      expect(result.lock.status).toContain('時間鎖');
      expect(result.lock.state).toBe('關閉');
      expect(result.lock.keys).toEqual(['每日上限', '剩餘']);
      expect(result.lock.values).toEqual(['—', '—']);
      expect(result.lock.cta).toBe('設定時間鎖');

      // Radial Usage Clock semantics untouched.
      expect(Math.round(result.ring.box!.width)).toBe(176);
      expect(Math.round(result.ring.box!.height)).toBe(176);
      expect(result.ring.label).toBe('今日使用');
      expect(result.ring.value).toBe('6:48');
      expect(result.ring.caption).toEqual(['尚未設定', '時間鎖上限']);
      expect(result.ring.dasharray).toBe('0 100');
      expect(result.ring.aria).toContain('未設定每日上限');

      if (testInfo.project.name === 'chromium') {
        await writeFile(`${EVIDENCE}/metrics-${view.tag}-${theme}.json`, `${JSON.stringify(result, null, 2)}\n`);
        await page.screenshot({ path: `${EVIDENCE}/usage-${view.tag}-${theme}.png` });
      }
      expectClean(errors.pageErrors, errors.consoleErrors);
      expect(await unhandled(page)).toEqual([]);
    });
  }
}

/* ── B. Time Lock enabled: limit + remaining stay truthful ── */
test('B. an enabled Time Lock shows limit and remaining, and keeps its CTA behaviour', async ({ page }) => {
  const errors = await boot(page, {
    usage: {
      records: [{ dateKey: TODAY, moduleDurationsMs: { chat: 6 * HOUR }, totalDurationMs: 408 * MINUTE }],
      lock: { enabled: true, dailyLimitMinutes: 600 },
    },
  });
  await openFloat(page, 'usage');
  const result = await audit(page);

  expect(result.lock.state).toBe('開啟');
  expect(result.lock.values[0]).toBe('10 小時');
  expect(result.lock.values[1]).toBe('3 時 12 分');
  expect(result.ring.caption).toEqual(['已用 68%', '上限 10 小時']);
  // The live tracking session advances the ring by milliseconds, so the arc is
  // asserted on its resolved share rather than on an exact string.
  const [used, rest] = (result.ring.dasharray ?? '').split(' ').map(Number);
  expect(used).toBeGreaterThan(67.9);
  expect(used).toBeLessThan(68.5);
  expect(used + rest).toBeCloseTo(100, 5);

  // CTA still opens the canonical Time Lock dialog and returns focus on close.
  const trigger = shell(page).getByTestId('usage-ctrl-lock-settings');
  await trigger.click();
  const dialog = page.getByRole('dialog', { name: '時間鎖設定' });
  await expect(dialog).toBeVisible();
  // The sheet focuses its close control on mount; Escape is handled by the
  // dialog itself, so wait for that focus before sending the key.
  await expect(page.getByRole('button', { name: '關閉時間鎖設定' })).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(dialog).toHaveCount(0);
  await expect(trigger).toBeFocused();
  await expect(shell(page)).toBeVisible();

  expectClean(errors.pageErrors, errors.consoleErrors);
  expect(await unhandled(page)).toEqual([]);
});

/* ── C. Over-limit ring semantics stay frozen ── */
test('C. the over-limit ring keeps its miss semantics', async ({ page }) => {
  const errors = await boot(page, {
    usage: {
      records: [{ dateKey: TODAY, moduleDurationsMs: { chat: 11 * HOUR }, totalDurationMs: 660 * MINUTE }],
      // Today's extension is active so the lock gate stays closed (isLocked()
      // is false) while the day is still over its limit — the ring must still
      // report the miss state.
      lock: { enabled: true, dailyLimitMinutes: 600, allowTemporaryExtension: true },
      extension: true,
    },
  });
  await openFloat(page, 'usage');
  const result = await audit(page);
  expect(result.ring.over).toBe(true);
  expect(result.ring.caption).toEqual(['已超過每日上限']);
  expect(result.ring.dasharray).toBe('100 0');
  expect(result.lock.state).toBe('開啟');
  expect(result.lock.values[1]).toMatch(/^延長中 · \d+ 分$/);
  expectClean(errors.pageErrors, errors.consoleErrors);
  expect(await unhandled(page)).toEqual([]);
});

/* ── D. Fresh day: seven tracks, no fabricated data ── */
test('D. a fresh day keeps all seven tracks and shows no fabricated usage', async ({ page }) => {
  const errors = await boot(page, { usage: { records: [], lock: { enabled: false } } });
  await openFloat(page, 'usage');
  const result = await audit(page);
  expect(result.slots).toHaveLength(7);
  expect(result.slots.every((slot) => slot.trackHeight >= 28)).toBe(true);
  expect(result.slots.every((slot) => slot.trackBackground !== 'rgba(0, 0, 0, 0)')).toBe(true);
  // With nothing seeded, only today (the live tracking session) may carry a fill.
  expect(result.slots.filter((slot) => !slot.today).every((slot) => slot.fillRatio <= 0.01)).toBe(true);
  const active = result.slots.filter((slot) => slot.fillRatio > 0.01);
  expect(active.length).toBeLessThanOrEqual(1);
  if (active.length === 1) expect(active[0].today).toBe(true);
  // The only ranked row can be the live session, and it still rounds to 0 分.
  expect(result.rows.length).toBeLessThanOrEqual(1);
  if (result.rows.length === 1) {
    expect(result.rows[0].name).toBe('首頁');
    expect(result.rows[0].duration).toBe('0 分');
  }
  expect(result.lock.values).toEqual(['—', '—']);
  expect(result.ring.value).toMatch(/^0:0\d$/);
  expectClean(errors.pageErrors, errors.consoleErrors);
  expect(await unhandled(page)).toEqual([]);
});

/* ── E. Companion safe region ── */
test('E. the float is a companion safe region while open and releases it on close', async ({ page }) => {
  const errors = await boot(page, {
    width: 1440,
    height: 900,
    usage: { records: [{ dateKey: TODAY, moduleDurationsMs: { chat: 5 * HOUR }, totalDurationMs: 5 * HOUR }], lock: { enabled: false } },
    companion: { x: 0.94, y: 0.5 },
  });
  const pet = page.locator('.companion-pet');
  await expect(pet).toBeVisible({ timeout: 15_000 });

  await openFloat(page, 'usage');
  const box = await windowRect(page);
  expect(box).not.toBeNull();

  // The shell declares the canonical safe region, and the resolver sees its bounds.
  await expect(page.locator('.dt-window')).toHaveAttribute('data-pet-safe-region', 'daily-status-float');
  await expect.poll(async () => (await reservedRegions(page)).some((region) =>
    Math.abs(region.left - box!.left) < 2 && Math.abs(region.top - box!.top) < 2), {
    timeout: 5000,
    message: 'the float bounds join the canonical reserved regions',
  }).toBe(true);

  // The companion is relocated out of the float and never covers a protected anchor.
  await expect.poll(async () => overlaps(page, '.companion-pet', box!), { timeout: 8000 }).toBe(0);
  for (const anchor of ['.usage-ring', '.usage-ctrl-chart-section', '.usage-ctrl-modules', '[data-testid="usage-ctrl-lock-settings"]']) {
    expect(await overlaps(page, '.companion-pet', await page.evaluate((selector) => {
      const rect = document.querySelector(selector)!.getBoundingClientRect();
      return { left: rect.left, top: rect.top, right: rect.right, bottom: rect.bottom };
    }, anchor))).toBe(0);
  }

  // Closing releases the region: the window bounds are no longer reserved.
  await shell(page).getByRole('button', { name: '關閉' }).click();
  await expect(shell(page)).toHaveCount(0);
  await expect.poll(async () => (await reservedRegions(page)).some((region) =>
    Math.abs(region.left - box!.left) < 2 && Math.abs(region.top - box!.top) < 2), {
    timeout: 5000,
    message: 'the float bounds leave the reserved regions after close',
  }).toBe(false);

  expectClean(errors.pageErrors, errors.consoleErrors);
  expect(await unhandled(page)).toEqual([]);
});

/* ── F. Evidence: hierarchy metrics + screenshots (chromium) ── */
test('F. evidence — usage hierarchy screenshots and metrics', async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== 'chromium', 'usage hierarchy evidence is captured on chromium');
  const errors = await boot(page, {
    usage: {
      records: [
        { dateKey: TODAY, moduleDurationsMs: { chat: 5 * HOUR, music: 108 * MINUTE, moonread: 26 * MINUTE }, totalDurationMs: 434 * MINUTE },
        { dateKey: daysAgo(1), moduleDurationsMs: { home: 96 * MINUTE }, totalDurationMs: 96 * MINUTE },
        { dateKey: daysAgo(3), moduleDurationsMs: { focus: 64 * MINUTE }, totalDurationMs: 64 * MINUTE },
        { dateKey: daysAgo(6), moduleDurationsMs: { calendar: 30 * MINUTE }, totalDurationMs: 30 * MINUTE },
      ],
      lock: { enabled: true, dailyLimitMinutes: 600 },
    },
  });
  await openFloat(page, 'usage');
  await useTheme(page, 'light');
  await page.screenshot({ path: `${EVIDENCE}/hierarchy-1440-light.png` });
  await useTheme(page, 'dark');
  await page.screenshot({ path: `${EVIDENCE}/hierarchy-1440-dark.png` });
  await writeFile(`${EVIDENCE}/metrics-hierarchy.json`, `${JSON.stringify(await audit(page), null, 2)}\n`);
  expectClean(errors.pageErrors, errors.consoleErrors);
});
