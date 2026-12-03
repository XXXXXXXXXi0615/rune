import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { expect, test, type Page } from '@playwright/test';
import { collectErrors, expectClean, isEnvironmentalNoise, prepareInteractiveApp, unlockWithDefaults } from './helpers/unlock';

/**
 * Rune Daily Status — Usage Phase 1.1 · FINAL ACCEPTANCE / FREEZE GATE.
 *
 * Acceptance only. No production visual is modified by this spec; it exists to
 * prove the frozen Phase 1.1 contract:
 *
 *   1. every Usage value still comes from the existing `useUsageStore`
 *   2. no new usage schema / store / migration / persistence key
 *   3. the 7-day rhythm is in correct chronological date order
 *   4. a zero-activity day produces no fabricated data
 *   5. 今日使用最多 lists only items that really exist today
 *   6. Time Lock disabled / enabled semantics are correct
 *   7. the companion never covers the float content bounds
 *   8. no horizontal overflow at Desktop / 430 / 390 / 360
 *   9-12. Chromium + WebKit, console.error = 0, pageerror = 0, unhandledrejection = 0
 *
 * 13 (tsc) and 14 (production build) are CLI gates recorded in the phase report.
 */

const EVIDENCE = 'docs/reports/evidence/rune-daily-status-usage-phase1.1-freeze';
const WEEKDAYS = ['日', '一', '二', '三', '四', '五', '六'] as const;

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;

const dayKey = (offset: number) => {
  const date = new Date();
  date.setDate(date.getDate() - offset);
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
};

const TODAY = dayKey(0);

/** Expected weekday initials for the last 7 days, oldest → today. */
const expectedWeekdays = Array.from({ length: 7 }, (_, index) => {
  const date = new Date();
  date.setDate(date.getDate() - (6 - index));
  return WEEKDAYS[date.getDay()];
});

interface UsageSeed {
  records?: Array<{ dateKey: string; moduleDurationsMs: Record<string, number>; totalDurationMs: number }>;
  lock?: { enabled: boolean; dailyLimitMinutes?: number; allowTemporaryExtension?: boolean };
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
    const target = window as typeof window & { __freezeUnhandled?: string[] };
    target.__freezeUnhandled = [];
    window.addEventListener('unhandledrejection', (event) => target.__freezeUnhandled!.push(String(event.reason)));

    if (!localStorage.getItem('lunartide-check-in')) {
      localStorage.setItem('lunartide-check-in', JSON.stringify({
        version: 1,
        state: {
          records: [{
            id: 'freeze-checkin', date: today, kind: 'clock_in', status: 'completed',
            clockInAt: `${today}T08:00:00.000Z`, clockOutAt: null, isLate: false, graceMinutesUsed: 0,
            report: null, makeupReason: null, moonDewAwarded: 10, ticketNumber: `FRZ-${today}`,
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

async function openUsage(page: Page) {
  await page.getByTestId('usage-ctrl-orb').click();
  await expect(shell(page)).toBeVisible({ timeout: 15_000 });
  await expect(shell(page).locator('.usage-ctrl-chart')).toBeVisible({ timeout: 15_000 });
}

const audit = (page: Page) => page.evaluate(() => {
  const win = document.querySelector<HTMLElement>('.dt-window, .dt-sheet')!;
  const body = win.querySelector<HTMLElement>('.dt-dock-body')!;
  const chart = win.querySelector<HTMLElement>('.usage-ctrl-chart')!;
  const ring = win.querySelector<HTMLElement>('.usage-ring');
  const progress = win.querySelector<SVGCircleElement>('.usage-ring-progress');
  const box = (element: Element | null) => {
    const rect = element?.getBoundingClientRect();
    return rect ? { left: rect.left, top: rect.top, right: rect.right, bottom: rect.bottom, width: rect.width, height: rect.height } : null;
  };
  return {
    overflow: {
      doc: document.documentElement.scrollWidth - document.documentElement.clientWidth,
      body: body.scrollWidth - body.clientWidth,
      chart: chart.scrollWidth - chart.clientWidth,
    },
    slots: [...chart.querySelectorAll<HTMLElement>('.usage-ctrl-chart-slot')].map((slot) => {
      const track = slot.querySelector<HTMLElement>('.usage-ctrl-chart-track')!;
      const fill = slot.querySelector<HTMLElement>('.usage-ctrl-chart-fill')!;
      const trackRect = track.getBoundingClientRect();
      const fillRect = fill.getBoundingClientRect();
      return {
        label: slot.querySelector('.usage-ctrl-chart-day')?.textContent ?? null,
        today: slot.classList.contains('is-today'),
        trackHeight: Math.round(trackRect.height * 100) / 100,
        fillRatio: trackRect.height > 0 ? fillRect.height / trackRect.height : 0,
        trackVisible: getComputedStyle(track).backgroundColor !== 'rgba(0, 0, 0, 0)',
      };
    }),
    rows: [...win.querySelectorAll<HTMLElement>('.usage-ctrl-module-row')].map((row) => ({
      name: row.querySelector('.usage-ctrl-module-name')?.textContent ?? null,
      duration: row.querySelector('.usage-ctrl-module-duration')?.textContent ?? null,
    })),
    lock: {
      title: win.querySelector('.usage-ctrl-lock-title')?.textContent ?? null,
      state: win.querySelector('.usage-ctrl-lock-state')?.textContent ?? null,
      status: win.querySelector('.usage-ctrl-lock-status')?.textContent ?? null,
      keys: [...win.querySelectorAll('.usage-ctrl-lock-metric-key')].map((node) => node.textContent),
      values: [...win.querySelectorAll('.usage-ctrl-lock-metric-value')].map((node) => node.textContent),
      cta: win.querySelector('[data-testid="usage-ctrl-lock-settings"]')?.textContent ?? null,
    },
    ring: {
      box: box(ring),
      value: win.querySelector('.usage-ring-value')?.textContent ?? null,
      caption: [...win.querySelectorAll('.usage-ring-caption > span')].map((node) => node.textContent),
      aria: ring?.getAttribute('aria-label') ?? null,
      dasharray: progress?.getAttribute('stroke-dasharray') ?? null,
      over: ring?.classList.contains('is-over') ?? null,
    },
    windowBox: box(win),
  };
});

const unhandled = (page: Page) => page.evaluate(() =>
  ((window as typeof window & { __freezeUnhandled?: string[] }).__freezeUnhandled ?? []).filter((reason) => !isEnvironmentalNoise(reason)));

const overlaps = (page: Page, selector: string, rect: { left: number; top: number; right: number; bottom: number }) =>
  page.evaluate(({ selector: target, box }) => {
    const node = document.querySelector(target)?.getBoundingClientRect();
    if (!node) return 0;
    const width = Math.max(0, Math.min(node.right, box.right) - Math.max(node.left, box.left));
    const height = Math.max(0, Math.min(node.bottom, box.bottom) - Math.max(node.top, box.top));
    return Math.round(width * height);
  }, { selector, box: rect });

const reservedRegions = (page: Page) => page.evaluate(async () => {
  const module = await import('/src/features/desktopPet/PetSafeRegionResolver.ts');
  return module.resolvePetReservedRegions().map((rect) => ({ left: rect.left, top: rect.top, right: rect.right, bottom: rect.bottom }));
});

test.beforeAll(async () => { await mkdir(EVIDENCE, { recursive: true }); });

/* ── 1 + 5. Usage values reconcile with useUsageStore; only real items listed ── */
test('1/5. every usage value reconciles with the seeded useUsageStore record', async ({ page }) => {
  const errors = await boot(page, {
    usage: {
      records: [
        { dateKey: TODAY, moduleDurationsMs: { chat: 180 * MINUTE, music: 60 * MINUTE }, totalDurationMs: 240 * MINUTE },
        // Other-day modules must never leak into 今日使用最多.
        { dateKey: dayKey(1), moduleDurationsMs: { focus: 120 * MINUTE }, totalDurationMs: 120 * MINUTE },
      ],
      lock: { enabled: false },
    },
  });
  await openUsage(page);
  const result = await audit(page);

  // Ring value = formatClockMinutes(store total) = 240 min.
  expect(result.ring.value).toBe('4:00');
  expect(result.ring.aria).toContain('今日使用 4 小時');

  // Top usage = exactly the store's today modules, in store order.
  expect(result.rows[0]).toEqual({ name: '聊天', duration: '3 小時' });
  expect(result.rows[1]).toEqual({ name: '音樂', duration: '1 小時' });
  // Only today's real modules (plus the live tracking session on 首頁) may appear.
  expect(result.rows.every((row) => ['聊天', '音樂', '首頁'].includes(row.name!))).toBe(true);
  // A module that only exists on another day is never listed.
  expect(result.rows.some((row) => row.name === '專注')).toBe(false);

  expectClean(errors.pageErrors, errors.consoleErrors);
  expect(await unhandled(page)).toEqual([]);
});

/* ── 2. No new persistence key and no write from the usage surface ── */
test('2. the usage surface writes nothing and adds no persistence key', async ({ page }) => {
  const errors = await boot(page, {
    usage: { records: [{ dateKey: TODAY, moduleDurationsMs: { chat: HOUR }, totalDurationMs: HOUR }], lock: { enabled: false } },
  });
  const snapshot = () => page.evaluate(() => JSON.stringify(Object.entries(localStorage).sort()));
  const tour = async () => {
    await openUsage(page);
    await shell(page).locator('.dt-dock-tab[aria-label="報備"]').click();
    await expect(shell(page).getByTestId('report-calendar')).toBeVisible();
    await shell(page).locator('.dt-dock-tab[aria-label="使用"]').click();
    await expect(shell(page).locator('.usage-ctrl-chart')).toBeVisible();
    await shell(page).getByRole('button', { name: '關閉' }).click();
    await expect(shell(page)).toHaveCount(0);
    await page.waitForTimeout(400);
  };
  // Warm-up: canonical owners may bootstrap once on first mount.
  await tour();
  const before = await snapshot();
  await tour();
  const after = await snapshot();
  expect(after).toBe(before);
  // No key is added inside the usage namespace, and the canonical store keeps
  // its v1 envelope with no unknown persisted field.
  const keys = await page.evaluate(() => Object.keys(localStorage).filter((key) => /^lunartide-usage/.test(key)));
  expect(keys).toEqual(['lunartide-usage']);
  const envelope = await page.evaluate(() => JSON.parse(localStorage.getItem('lunartide-usage') || 'null'));
  expect(envelope.version).toBe(1);
  const canonical = [
    'sessions', 'dailyRecords', 'lockSettings', 'temporaryExtensionMinutes',
    'extensionExpiresAt', 'extensionGrantedDateKey', 'passwordBypassExpiresAt',
    'usageEvents', 'eventHistoryStartedAt', 'lockEpisodeActive',
  ];
  expect(Object.keys(envelope.state).filter((key) => !canonical.includes(key))).toEqual([]);
  expect(Object.keys(envelope.state)).toEqual(expect.arrayContaining(['dailyRecords', 'lockSettings']));
  expectClean(errors.pageErrors, errors.consoleErrors);
  expect(await unhandled(page)).toEqual([]);
});

/* ── 2. Static audit: no store / schema / migration in the changed surface ── */
test('2. the Phase 1.1 surface declares no store, schema, migration or direct write', async () => {
  // Files Phase 1.1 owns outright: they must contain no store, schema, migration
  // or direct persistence at all.
  const owned = [
    'src/components/usage/UsageControlPanel.tsx',
    'src/components/usage/UsageControlPanel.css',
    'src/styles/dailytide.css',
  ];
  const forbidden = [
    /\bcreate\s*\(/,
    /\bpersist\s*\(/,
    /\bmigrate\s*:/,
    /\bpartialize\s*:/,
    /localStorage/,
    /\bversion\s*:\s*\d/,
  ];
  for (const file of owned) {
    const source = await readFile(file, 'utf8');
    for (const pattern of forbidden) {
      expect(pattern.test(source), `${file} must not declare ${pattern}`).toBe(false);
    }
  }

  // The float host is a pre-existing owner of the geometry key; Phase 1.1 only
  // added the canonical safe-region attribute (exactly once) and no store.
  const host = await readFile('src/components/home/DailyTideFloatingWindow.tsx', 'utf8');
  expect(host.match(/data-pet-safe-region=/g) ?? []).toHaveLength(1);
  expect(host).toContain('data-pet-safe-region="daily-status-float"');
  for (const pattern of [/\bcreate\s*\(/, /\bpersist\s*\(/, /\bmigrate\s*:/, /\bpartialize\s*:/, /\bversion\s*:\s*\d/]) {
    expect(pattern.test(host), `DailyTideFloatingWindow.tsx must not declare ${pattern}`).toBe(false);
  }
});

/* ── 3. The 7-day rhythm is in correct chronological date order ── */
test('3. the 7-day rhythm maps each slot to the correct date', async ({ page }) => {
  const errors = await boot(page, {
    usage: {
      records: [
        // today 240 → 100% | -1 120 → 50% | -3 60 → 25% | -5 30 → 12.5%
        { dateKey: TODAY, moduleDurationsMs: { chat: 240 * MINUTE }, totalDurationMs: 240 * MINUTE },
        { dateKey: dayKey(1), moduleDurationsMs: { home: 120 * MINUTE }, totalDurationMs: 120 * MINUTE },
        { dateKey: dayKey(3), moduleDurationsMs: { home: 60 * MINUTE }, totalDurationMs: 60 * MINUTE },
        { dateKey: dayKey(5), moduleDurationsMs: { home: 30 * MINUTE }, totalDurationMs: 30 * MINUTE },
      ],
      lock: { enabled: false },
    },
  });
  await openUsage(page);
  const result = await audit(page);

  // The weekday sequence uniquely identifies seven consecutive days, oldest → today.
  expect(result.slots.map((slot) => slot.label)).toEqual([...expectedWeekdays]);
  // Today is the last slot, and the only emphasised one.
  expect(result.slots[6].today).toBe(true);
  expect(result.slots.slice(0, 6).every((slot) => !slot.today)).toBe(true);
  // Each seeded day lands in its own slot: today, -1, -3, -5.
  expect(result.slots[6].fillRatio).toBeGreaterThan(0.95);
  expect(result.slots[5].fillRatio).toBeGreaterThan(0.45);
  expect(result.slots[5].fillRatio).toBeLessThan(0.55);
  expect(result.slots[3].fillRatio).toBeGreaterThan(0.22);
  expect(result.slots[3].fillRatio).toBeLessThan(0.28);
  expect(result.slots[1].fillRatio).toBeGreaterThan(0.1);
  expect(result.slots[1].fillRatio).toBeLessThan(0.16);
  // The remaining days (-2, -4, -6) are untouched.
  for (const index of [0, 2, 4]) expect(result.slots[index].fillRatio).toBeLessThanOrEqual(0.01);
  expectClean(errors.pageErrors, errors.consoleErrors);
  expect(await unhandled(page)).toEqual([]);
});

/* ── 4. Zero-activity days produce no fabricated data ── */
test('4. a zero-activity day keeps its track but fabricates nothing', async ({ page }) => {
  const errors = await boot(page, {
    usage: {
      records: [{ dateKey: TODAY, moduleDurationsMs: { chat: 90 * MINUTE }, totalDurationMs: 90 * MINUTE }],
      lock: { enabled: false },
    },
  });
  await openUsage(page);
  const result = await audit(page);
  const idle = result.slots.slice(0, 6);
  expect(idle).toHaveLength(6);
  // All six idle days keep a visible low-contrast track…
  expect(idle.every((slot) => slot.trackVisible && slot.trackHeight >= 28)).toBe(true);
  // …but carry no fill at all (no invented value).
  expect(idle.every((slot) => slot.fillRatio <= 0.01)).toBe(true);
  // The idle days never appear as ranked rows.
  expect(result.rows.every((row) => ['聊天', '首頁'].includes(row.name!))).toBe(true);
  expectClean(errors.pageErrors, errors.consoleErrors);
  expect(await unhandled(page)).toEqual([]);
});

/* ── 6. Time Lock disabled / enabled semantics ── */
test('6a. Time Lock disabled reports an explicit off state', async ({ page }) => {
  const errors = await boot(page, {
    usage: { records: [{ dateKey: TODAY, moduleDurationsMs: { chat: 90 * MINUTE }, totalDurationMs: 90 * MINUTE }], lock: { enabled: false } },
  });
  await openUsage(page);
  const result = await audit(page);
  expect(result.lock.title).toBe('TIME LOCK');
  expect(result.lock.status).toContain('時間鎖');
  expect(result.lock.state).toBe('關閉');
  expect(result.lock.keys).toEqual(['每日上限', '剩餘']);
  expect(result.lock.values).toEqual(['—', '—']);
  expect(result.lock.cta).toBe('設定時間鎖');
  // Ring stays an idle unbounded track.
  expect(result.ring.caption).toEqual(['尚未設定', '時間鎖上限']);
  expect(result.ring.dasharray).toBe('0 100');
  expect(result.ring.over).toBe(false);
  expectClean(errors.pageErrors, errors.consoleErrors);
  expect(await unhandled(page)).toEqual([]);
});

test('6b. Time Lock enabled reports the limit, the remaining time and a bounded ring', async ({ page }) => {
  const errors = await boot(page, {
    usage: {
      records: [{ dateKey: TODAY, moduleDurationsMs: { chat: 408 * MINUTE }, totalDurationMs: 408 * MINUTE }],
      lock: { enabled: true, dailyLimitMinutes: 600 },
    },
  });
  await openUsage(page);
  const result = await audit(page);
  expect(result.lock.state).toBe('開啟');
  expect(result.lock.values).toEqual(['10 小時', '3 時 12 分']);
  expect(result.ring.caption).toEqual(['已用 68%', '上限 10 小時']);
  const [used, rest] = (result.ring.dasharray ?? '').split(' ').map(Number);
  expect(used).toBeGreaterThan(67.9);
  expect(used).toBeLessThan(68.5);
  expect(used + rest).toBeCloseTo(100, 5);
  expect(result.ring.over).toBe(false);
  // The CTA still opens the canonical dialog and returns focus.
  const trigger = shell(page).getByTestId('usage-ctrl-lock-settings');
  await trigger.click();
  const dialog = page.getByRole('dialog', { name: '時間鎖設定' });
  await expect(dialog).toBeVisible();
  await expect(page.getByRole('button', { name: '關閉時間鎖設定' })).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(dialog).toHaveCount(0);
  await expect(trigger).toBeFocused();
  expectClean(errors.pageErrors, errors.consoleErrors);
  expect(await unhandled(page)).toEqual([]);
});

test('6c. over-limit keeps the frozen miss semantics', async ({ page }) => {
  const errors = await boot(page, {
    usage: {
      records: [{ dateKey: TODAY, moduleDurationsMs: { chat: 660 * MINUTE }, totalDurationMs: 660 * MINUTE }],
      lock: { enabled: true, dailyLimitMinutes: 600, allowTemporaryExtension: true },
      extension: true,
    },
  });
  await openUsage(page);
  const result = await audit(page);
  expect(result.ring.over).toBe(true);
  expect(result.ring.caption).toEqual(['已超過每日上限']);
  expect(result.ring.dasharray).toBe('100 0');
  expect(result.lock.values[1]).toMatch(/^延長中 · \d+ 分$/);
  expectClean(errors.pageErrors, errors.consoleErrors);
  expect(await unhandled(page)).toEqual([]);
});

/* ── 7. Companion never covers the float content bounds ── */
test('7. the companion never covers the float content bounds', async ({ page }) => {
  const errors = await boot(page, {
    width: 1440,
    height: 900,
    usage: { records: [{ dateKey: TODAY, moduleDurationsMs: { chat: 5 * HOUR }, totalDurationMs: 5 * HOUR }], lock: { enabled: false } },
    companion: { x: 0.94, y: 0.5 },
  });
  await expect(page.locator('.companion-pet')).toBeVisible({ timeout: 15_000 });
  await openUsage(page);
  const result = await audit(page);
  const windowBox = result.windowBox!;
  expect(windowBox.width).toBeGreaterThan(300);

  await expect(page.locator('.dt-window')).toHaveAttribute('data-pet-safe-region', 'daily-status-float');
  await expect.poll(async () => (await reservedRegions(page)).some((region) =>
    Math.abs(region.left - windowBox.left) < 2 && Math.abs(region.top - windowBox.top) < 2), {
    timeout: 5000,
    message: 'the float content bounds join the canonical reserved regions',
  }).toBe(true);

  // The whole float content bounds, and every protected anchor inside it, stay clear.
  await expect.poll(async () => overlaps(page, '.companion-pet', windowBox), { timeout: 8000 }).toBe(0);
  const anchors = await page.evaluate(() => ['.usage-ring', '.usage-ctrl-chart-section', '.usage-ctrl-modules', '[data-testid="usage-ctrl-lock-settings"]']
    .map((selector) => {
      const rect = document.querySelector(selector)!.getBoundingClientRect();
      return { left: rect.left, top: rect.top, right: rect.right, bottom: rect.bottom };
    }));
  for (const anchor of anchors) expect(await overlaps(page, '.companion-pet', anchor)).toBe(0);

  // Closing releases the region.
  await shell(page).getByRole('button', { name: '關閉' }).click();
  await expect(shell(page)).toHaveCount(0);
  await expect.poll(async () => (await reservedRegions(page)).some((region) =>
    Math.abs(region.left - windowBox.left) < 2 && Math.abs(region.top - windowBox.top) < 2), { timeout: 5000 }).toBe(false);

  expectClean(errors.pageErrors, errors.consoleErrors);
  expect(await unhandled(page)).toEqual([]);
});

/* ── 8 + 9 + 10 + 11 + 12. Overflow matrix, both engines, zero errors ── */
for (const view of [
  { width: 1440, height: 900, tag: '1440' },
  { width: 430, height: 932, tag: '430' },
  { width: 390, height: 844, tag: '390' },
  { width: 360, height: 800, tag: '360' },
] as const) {
  for (const theme of ['light', 'dark'] as const) {
    test(`8. no horizontal overflow at ${view.tag} ${theme}`, async ({ page }, testInfo) => {
      const errors = await boot(page, {
        width: view.width,
        height: view.height,
        theme,
        usage: {
          records: [
            { dateKey: TODAY, moduleDurationsMs: { chat: 5 * HOUR, music: 108 * MINUTE, moonread: 26 * MINUTE }, totalDurationMs: 434 * MINUTE },
            { dateKey: dayKey(2), moduleDurationsMs: { home: 42 * MINUTE }, totalDurationMs: 42 * MINUTE },
          ],
          lock: { enabled: false },
        },
      });
      await openUsage(page);
      const result = await audit(page);

      expect(result.overflow.doc).toBeLessThanOrEqual(0);
      expect(result.overflow.body).toBeLessThanOrEqual(0);
      expect(result.overflow.chart).toBeLessThanOrEqual(0);
      // Seven equal slots, each with a real track.
      expect(result.slots).toHaveLength(7);
      expect(result.slots.every((slot) => slot.trackHeight >= 28 && slot.trackVisible)).toBe(true);
      expect(result.slots.map((slot) => slot.label)).toEqual([...expectedWeekdays]);
      // The CTA stays inside the shell bounds (no clipped action).
      const cta = await page.evaluate(() => {
        const rect = document.querySelector('[data-testid="usage-ctrl-lock-settings"]')!.getBoundingClientRect();
        return { right: rect.right, left: rect.left };
      });
      expect(cta.left).toBeGreaterThanOrEqual(0);
      expect(cta.right).toBeLessThanOrEqual(view.width);

      if (testInfo.project.name === 'chromium') {
        await writeFile(`${EVIDENCE}/metrics-${view.tag}-${theme}.json`, `${JSON.stringify(result, null, 2)}\n`);
        await page.screenshot({ path: `${EVIDENCE}/freeze-${view.tag}-${theme}.png` });
      }
      expectClean(errors.pageErrors, errors.consoleErrors);
      expect(await unhandled(page)).toEqual([]);
    });
  }
}
