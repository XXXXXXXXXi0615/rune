import { expect, test, type Page } from '@playwright/test';
import { isEnvironmentalNoise } from './helpers/unlock';

const BASE = 'http://127.0.0.1:5173';

// Optional telemetry is outside Usage acceptance; this exact endpoint emits no activity.
test.beforeEach(async ({ context }) => {
  await context.route('http://127.0.0.1:47832/events', r => r.fulfill({ contentType: 'text/event-stream', headers: { 'Access-Control-Allow-Origin': 'http://127.0.0.1:5173' }, body: ': no activity\n\n' }));
});
const BENIGN = ['favicon', 'Third-party', 'ResizeObserver', 'capacitor', 'Download the React DevTools'];

function collectErrors(page: Page) {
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

function lockSeed(allow: boolean, extra = '') {
  return `
    const now = new Date();
    const key = \`\${now.getFullYear()}-\${String(now.getMonth() + 1).padStart(2, '0')}-\${String(now.getDate()).padStart(2, '0')}\`;
    localStorage.setItem('lunartide-usage', JSON.stringify({ state: {
      sessions: [],
      dailyRecords: [{ dateKey: key, moduleDurationsMs: { home: 60000 }, totalDurationMs: 60000 }],
      lockSettings: { enabled: true, dailyLimitMinutes: 1, allowTemporaryExtension: ${allow} },
      temporaryExtensionMinutes: 0,
      extensionExpiresAt: 0,
      passwordBypassExpiresAt: 0,
      ${extra}
    }}));
  `;
}

async function boot(page: Page, seed: string) {
  await page.goto(BASE, { waitUntil: 'domcontentloaded' });
  await page.evaluate((source) => {
    const raw = localStorage.getItem('lunartide_data');
    const data = raw ? JSON.parse(raw) : { state: {} };
    data.state ||= {};
    data.state.auth = { authEnabled: false, isUnlocked: true, username: 'e2e', passwordHash: '' };
    data.state.cacheRetentionDays = 30;
    localStorage.setItem('lunartide_data', JSON.stringify(data));
    localStorage.removeItem('lunartide-usage');
    (0, eval)(source);
  }, seed);
  await page.goto(BASE, { waitUntil: 'load' });
  await page.waitForSelector('#app');
  await page.waitForSelector('#pre-splash', { state: 'detached', timeout: 20_000 }).catch(() => {});
  const notice = page.locator('.update-center-backdrop');
  if (await notice.isVisible({ timeout: 2_000 }).catch(() => false)) {
    await page.locator('button').filter({ hasText: /知道了/ }).first().click();
  }
}

async function usage(page: Page) {
  return page.evaluate(() => JSON.parse(localStorage.getItem('lunartide-usage') || '{"state":{}}').state);
}

async function canonical(page: Page) {
  await page.evaluate(async () => { (window as any).__usage = (await import((await (await fetch('/src/hooks/useUsageTracker.ts')).text()).match(/from "([^"]*\/src\/store\/useUsageStore\.ts[^"]*)"/)![1])).useUsageStore; });
  await expect.poll(() => page.evaluate(() => (window as any).__usage.getState().isTracking)).toBe(true);
}
test.describe('Usage legacy extension retirement and v2 compatibility', () => {
  test('legacy active ten-minute extension is archived without unlocking', async ({ page }) => {
    const errors = collectErrors(page); await boot(page, lockSeed(true, `temporaryExtensionMinutes: 10, extensionExpiresAt: Date.now() + 600000, extensionGrantedDateKey: key,`));
    await expect(page.getByTestId('usage-safe-stop')).toBeVisible(); await expect(page.getByTestId('usage-lock-extend')).toHaveCount(0);
    const s = await usage(page); expect(s.boundary.extension.source).toBe('legacy-retired'); expect(s.boundary.legacy.temporaryExtensionMinutes).toBe(10); expect(errors).toEqual([]);
  });
  test('reload preserves used-day denial and archived password never unlocks', async ({ page }) => {
    const errors = collectErrors(page); await boot(page, lockSeed(true, `passwordBypassExpiresAt: Date.now() + 600000,`));
    await canonical(page); await expect(page.getByTestId('usage-safe-stop')).toBeVisible();
    expect(await page.evaluate(() => (window as any).__usage.getState().beginEmergencyExtension('emergency'))).toBeNull();
    await page.reload(); await canonical(page); await expect(page.getByTestId('usage-safe-stop')).toBeVisible();
    await page.evaluate(() => (window as any).__usage.getState().grantPasswordBypass()); await expect(page.getByTestId('usage-safe-stop')).toBeVisible(); expect(errors).toEqual([]);
  });
  test('expired previous-day grant preserves date and does not consume today', async ({ page }) => {
    const errors = collectErrors(page); await page.clock.install({ time: new Date(2026, 7, 14, 12) });
    await boot(page, lockSeed(true, `extensionExpiresAt: Date.now() - 1, extensionGrantedDateKey: '2026-08-13',`)); await canonical(page);
    expect((await usage(page)).boundary.extension.dateKey).toBe('2026-08-13'); expect(await page.evaluate(() => (window as any).__usage.getState().beginEmergencyExtension('necessary-communication'))).toBeTruthy(); expect(errors).toEqual([]);
  });
  test('disabled extension denies reason request and direct legacy API', async ({ page }) => {
    const errors = collectErrors(page); await boot(page, lockSeed(false)); await canonical(page);
    expect(await page.evaluate(() => (window as any).__usage.getState().beginEmergencyExtension('emergency'))).toBeNull();
    expect(await page.evaluate(() => (window as any).__usage.getState().grantTemporaryExtension())).toEqual({ ok: false, reason: 'confirmation-required' }); expect(errors).toEqual([]);
  });
});
