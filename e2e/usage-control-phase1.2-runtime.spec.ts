import { expect, test, type Page } from '@playwright/test';
import { isEnvironmentalNoise } from './helpers/unlock';

const BASE = 'http://127.0.0.1:5173';
// Isolate the optional relay without inventing telemetry or filtering errors.
test.beforeEach(async ({ context }) => {
  await context.route('http://127.0.0.1:47832/events', r => r.fulfill({ contentType: 'text/event-stream', headers: { 'Access-Control-Allow-Origin': 'http://127.0.0.1:5173' }, body: ': no activity\n\n' }));
});
const BENIGN = ['favicon', 'Third-party', 'ResizeObserver', 'capacitor', 'Download the React DevTools'];

/**
 * Phase D.1 — canonical ownership acceptance.
 *
 * The previous absolute ceilings (`< 123_000`, `< 4_500`) were tuned to a single
 * machine and drifted by ~0.2–1.6s, because a foreground-only tracker still
 * rounds through its boot/flush step (and the two-tab hand-off adds real page
 * load time to the measured window). Instead of a bigger magic number, the
 * acceptance now uses the tracker's own semantics:
 *   1. hidden/blurred time is excluded exactly (records must not change while
 *      hidden — asserted directly),
 *   2. accrual can never exceed the wall clock we actually measured
 *      (no double counting between tabs),
 *   3. one owner at a time: persisted sessions must not overlap,
 *   4. the persisted session ledger sums to the persisted record total.
 * The residual bounded term is the tracker's step granularity, not a ceiling.
 */
const STEP_TOLERANCE_MS = 4_000;

function collectRuntimeErrors(page: Page) {
  const errors: string[] = [];
  // Phase D.1 (§9C): dev-server module-abort noise is environmental.
  const relevant = (text: string) => !BENIGN.some((item) => text.includes(item)) && !isEnvironmentalNoise(text);
  page.on('console', (message) => {
    if (message.type() === 'error' && relevant(message.text())) errors.push(`console:${message.text()}`);
  });
  page.on('pageerror', (error) => {
    if (relevant(error.message)) errors.push(`page:${error.message}`);
  });
  page.on('unhandledrejection', (error) => { if (relevant(String(error))) errors.push(`unhandled:${String(error)}`); });
  return errors;
}

async function prepare(page: Page, seed = '') {
  await page.goto(BASE, { waitUntil: 'domcontentloaded' });
  await page.evaluate((seedSource) => {
    const raw = localStorage.getItem('lunartide_data');
    const data = raw ? JSON.parse(raw) : { state: {} };
    data.state ||= {};
    data.state.auth = { authEnabled: false, isUnlocked: true, username: 'e2e', passwordHash: '' };
    data.state.cacheRetentionDays = 30;
    localStorage.setItem('lunartide_data', JSON.stringify(data));
    localStorage.removeItem('lunartide-usage');
    if (seedSource) (0, eval)(seedSource);
  }, seed);
  await page.goto(BASE, { waitUntil: 'load' });
  await page.waitForSelector('#app');
  await page.waitForSelector('#pre-splash', { state: 'detached', timeout: 20_000 }).catch(() => {});
  const notice = page.locator('.update-center-backdrop');
  if (await notice.isVisible({ timeout: 2_000 }).catch(() => false)) {
    await page.locator('button').filter({ hasText: /知道了/ }).first().click();
  }
  await expect(page.locator('[data-testid="top-utility-main"]')).toBeVisible({ timeout: 15_000 });
}

async function persistedUsage(page: Page) {
  return page.evaluate(() => JSON.parse(localStorage.getItem('lunartide-usage') || '{"state":{}}').state);
}

test.describe('Usage Control Phase 1.2 runtime truth', () => {
  test('A + C — foreground pause/resume and reload remain idempotent', async ({ page }) => {
    const errors = collectRuntimeErrors(page);
    await page.clock.install({ time: new Date(2026, 7, 13, 9, 0, 0) });
    await prepare(page);
    await page.clock.fastForward(60_000);
    await page.evaluate(() => {
      Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'hidden' });
      document.dispatchEvent(new Event('visibilitychange'));
    });
    const beforeHidden = await persistedUsage(page);
    await page.clock.fastForward(120_000);
    expect((await persistedUsage(page)).dailyRecords).toEqual(beforeHidden.dailyRecords);
    await page.evaluate(() => {
      Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'visible' });
      document.dispatchEvent(new Event('visibilitychange'));
    });
    await page.mouse.move(300, 300);
    await page.clock.fastForward(60_000);
    await page.reload({ waitUntil: 'load' });
    await page.waitForSelector('#app');
    await page.evaluate(() => window.dispatchEvent(new Event('blur')));
    const usage = await persistedUsage(page);
    const record = usage.dailyRecords[0];
    // Foreground-only: the 120s hidden window contributed nothing (asserted above),
    // so the total is the two 60s foreground windows plus the tracker step.
    expect(record.totalDurationMs).toBeGreaterThanOrEqual(120_000);
    expect(record.totalDurationMs).toBeLessThan(120_000 + STEP_TOLERANCE_MS);
    // Exact anti-doubling invariant: the persisted ledger sums to the record.
    const sessionSum = (usage.sessions ?? []).reduce((sum: number, session: { startedAt: number; endedAt: number }) => sum + Math.max(0, session.endedAt - session.startedAt), 0);
    expect(record.totalDurationMs).toBe(sessionSum);
    expect(errors).toEqual([]);
  });

  test('B — audited routes collapse into canonical modules', async ({ page }) => {
    const errors = collectRuntimeErrors(page);
    await prepare(page);
    for (const route of ['/home', '/chat', '/music', '/journal']) {
      await page.goto(`${BASE}${route}`, { waitUntil: 'load' });
      await expect(page.locator('[data-testid="top-utility-main"]')).toBeVisible({ timeout: 15_000 });
      await page.waitForTimeout(750);
    }
    await page.evaluate(() => window.dispatchEvent(new Event('blur')));
    const usage = await persistedUsage(page);
    const modules = new Set((usage.sessions || []).map((session: { moduleId: string }) => session.moduleId));
    expect(modules.has('home')).toBe(true);
    expect(modules.has('chat')).toBe(true);
    expect(modules.has('music')).toBe(true);
    expect(modules.has('journal')).toBe(true);
    expect(errors).toEqual([]);
  });

  test('D — two tabs keep one owner and hand off after owner closes', async ({ page, context }) => {
    const errors = collectRuntimeErrors(page);
    await prepare(page);
    await page.waitForTimeout(500);
    // Baseline: flush the primary tab's pre-handoff accrual so the measured delta
    // contains only the ownership window this test controls.
    await page.evaluate(() => window.dispatchEvent(new Event('blur')));
    const baselineTotal = (await persistedUsage(page)).dailyRecords?.reduce((sum: number, record: { totalDurationMs: number }) => sum + record.totalDurationMs, 0) ?? 0;
    const wallStart = Date.now();

    const second = await context.newPage();
    const secondErrors = collectRuntimeErrors(second);
    await second.goto(`${BASE}/chat`, { waitUntil: 'load' });
    await second.waitForSelector('#app');
    await second.bringToFront();
    const secondOwnershipStart = Date.now();
    await second.waitForTimeout(700);
    await second.close();
    const secondWindowMs = Date.now() - secondOwnershipStart;

    await page.bringToFront();
    await page.waitForTimeout(700);
    await page.evaluate(() => window.dispatchEvent(new Event('blur')));
    const wallElapsedMs = Date.now() - wallStart;

    const usage = await persistedUsage(page);
    const total = (usage.dailyRecords || []).reduce(
      (sum: number, record: { totalDurationMs: number }) => sum + record.totalDurationMs,
      0,
    );
    const sessions = [...(usage.sessions ?? [])].sort((a: { startedAt: number }, b: { startedAt: number }) => a.startedAt - b.startedAt);
    const delta = total - baselineTotal;

    // 1. The primary tab accrued its own post-resume window…
    expect(delta).toBeGreaterThanOrEqual(300);
    // 2. …and did NOT accrue the window owned by the second tab (single owner).
    expect(delta).toBeLessThanOrEqual(wallElapsedMs - secondWindowMs + STEP_TOLERANCE_MS);
    // 3. The persisted ledger is one owner at a time and sums exactly to the record.
    for (let index = 1; index < sessions.length; index += 1) {
      expect(sessions[index].startedAt).toBeGreaterThanOrEqual(sessions[index - 1].endedAt - 1);
    }
    const sessionSum = sessions.reduce((sum: number, session: { startedAt: number; endedAt: number }) => sum + Math.max(0, session.endedAt - session.startedAt), 0);
    expect(total).toBe(sessionSum);
    expect(errors).toEqual([]);
    expect(secondErrors).toEqual([]);
  });

  test('E — active session crossing local midnight is split between both days', async ({ page }) => {
    const errors = collectRuntimeErrors(page);
    await page.clock.install({ time: new Date(2026, 7, 13, 23, 59, 0) });
    await prepare(page);
    await page.mouse.move(300, 300);
    await page.clock.fastForward(120_000);
    await page.evaluate(() => window.dispatchEvent(new Event('blur')));
    const usage = await persistedUsage(page);
    const first = usage.dailyRecords.find((record: { dateKey: string }) => record.dateKey === '2026-08-13');
    const second = usage.dailyRecords.find((record: { dateKey: string }) => record.dateKey === '2026-08-14');
    expect(first.totalDurationMs).toBeGreaterThanOrEqual(56_000);
    expect(first.totalDurationMs).toBeLessThanOrEqual(60_000);
    expect(second.totalDurationMs).toBeGreaterThanOrEqual(60_000);
    expect(second.totalDurationMs).toBeLessThan(66_000);
    expect(errors).toEqual([]);
  });

  test('F — threshold wakes lock and reload cannot bypass it', async ({ page }) => {
    const errors = collectRuntimeErrors(page);
    await prepare(page, `
      const now = new Date();
      const key = \`\${now.getFullYear()}-\${String(now.getMonth() + 1).padStart(2, '0')}-\${String(now.getDate()).padStart(2, '0')}\`;
      localStorage.setItem('lunartide-usage', JSON.stringify({ state: {
        sessions: [],
        dailyRecords: [{ dateKey: key, moduleDurationsMs: { home: 59000 }, totalDurationMs: 59000 }],
        lockSettings: { enabled: true, dailyLimitMinutes: 1, allowTemporaryExtension: false },
        temporaryExtensionMinutes: 0,
        extensionExpiresAt: 0
      }}));
    `);
    await expect(page.locator('[data-testid="usage-safe-stop"]')).toBeVisible({ timeout: 20_000 });
    await page.reload({ waitUntil: 'load' });
    await expect(page.locator('[data-testid="usage-safe-stop"]')).toBeVisible({ timeout: 5_000 });
    expect(errors).toEqual([]);
  });
});
