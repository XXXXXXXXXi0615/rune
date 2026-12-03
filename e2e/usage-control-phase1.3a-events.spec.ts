import { expect, test, type Page } from '@playwright/test';
import { isEnvironmentalNoise } from './helpers/unlock';

const BASE = 'http://localhost:5173';
const BENIGN = ['favicon', 'Third-party', 'ResizeObserver', 'capacitor', 'Download the React DevTools'];

function collectErrors(page: Page) {
  const errors: string[] = [];
  // Phase D.1 (§9C): dev-server module-abort noise is environmental.
  const relevant = (text: string) => !BENIGN.some((item) => text.includes(item)) && !isEnvironmentalNoise(text);
  page.on('console', (message) => { if (message.type() === 'error' && relevant(message.text())) errors.push(`console:${message.text()}`); });
  page.on('pageerror', (error) => { if (relevant(error.message)) errors.push(`page:${error.message}`); });
  page.on('unhandledrejection', (error) => { if (relevant(String(error))) errors.push(`unhandled:${String(error)}`); });
  return errors;
}

async function seedLocked(page: Page, historyStartedAt?: number) {
  await page.goto(BASE, { waitUntil: 'domcontentloaded' });
  await page.evaluate((startedAt) => {
    const app = JSON.parse(localStorage.getItem('lunartide_data') || '{"state":{}}');
    app.state ||= {};
    app.state.auth = { authEnabled: false, isUnlocked: true, username: 'e2e', passwordHash: '' };
    app.state.cacheRetentionDays = 30;
    localStorage.setItem('lunartide_data', JSON.stringify(app));
    const date = new Date();
    const key = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
    localStorage.setItem('lunartide-usage', JSON.stringify({ version: 1, state: {
      sessions: [], dailyRecords: [{ dateKey: key, moduleDurationsMs: { home: 60_000 }, totalDurationMs: 60_000 }],
      lockSettings: { enabled: true, dailyLimitMinutes: 1, allowTemporaryExtension: true },
      temporaryExtensionMinutes: 0, extensionExpiresAt: 0, passwordBypassExpiresAt: 0,
      usageEvents: [], eventHistoryStartedAt: startedAt ?? Date.now(), lockEpisodeActive: false,
    }}));
  }, historyStartedAt);
  await page.goto(BASE, { waitUntil: 'load' });
  await page.waitForSelector('#app');
  await page.waitForSelector('#pre-splash', { state: 'detached', timeout: 20_000 }).catch(() => {});
  const notice = page.locator('.update-center-backdrop');
  if (await notice.isVisible({ timeout: 2_000 }).catch(() => false)) await page.getByRole('button', { name: /知道了/ }).first().click();
}

async function events(page: Page) {
  return page.evaluate(() => JSON.parse(localStorage.getItem('lunartide-usage') || '{"state":{}}').state.usageEvents || []);
}

test.describe('Usage Control Phase 1.3A canonical event history', () => {
  test('lock episode is deduplicated across rerender, reload and a new tab; expiry records the next episode', async ({ page, context }) => {
    const errors = collectErrors(page);
    await page.clock.install({ time: new Date(2026, 7, 13, 12) });
    await seedLocked(page, new Date(2026, 7, 13, 0).getTime());
    await expect(page.locator('[data-testid="usage-lock-gate"]')).toBeVisible();
    await expect.poll(async () => (await events(page)).filter((event: { type: string }) => event.type === 'lock_triggered').length).toBe(1);

    await page.evaluate(() => window.dispatchEvent(new Event('resize')));
    await page.waitForTimeout(50);
    expect((await events(page)).filter((event: { type: string }) => event.type === 'lock_triggered')).toHaveLength(1);

    await page.reload({ waitUntil: 'load' });
    await expect(page.locator('[data-testid="usage-lock-gate"]')).toBeVisible();
    await expect.poll(async () => (await events(page)).filter((event: { type: string }) => event.type === 'lock_triggered').length).toBe(1);

    const second = await context.newPage();
    const secondErrors = collectErrors(second);
    await second.goto(BASE, { waitUntil: 'load' });
    await expect(second.locator('[data-testid="usage-lock-gate"]')).toBeVisible();
    await expect.poll(async () => (await events(second)).filter((event: { type: string }) => event.type === 'lock_triggered').length).toBe(1);
    await second.close();

    await page.locator('[data-testid="usage-lock-extend"]').click();
    await expect(page.locator('[data-testid="usage-lock-gate"]')).not.toBeVisible();
    await expect.poll(async () => (await events(page)).filter((event: { type: string }) => event.type === 'extension_granted').length).toBe(1);
    await page.clock.fastForward(5 * 60_000);
    await page.clock.fastForward(5 * 60_000 + 1);
    await expect(page.locator('[data-testid="usage-lock-gate"]')).toBeVisible({ timeout: 10_000 });
    await expect.poll(async () => (await events(page)).filter((event: { type: string }) => event.type === 'lock_triggered').length).toBe(2);
    expect(errors).toEqual([]);
    expect(secondErrors).toEqual([]);
  });

  test('two-tab simultaneous grant appends exactly one canonical extension event', async ({ page, context }) => {
    const errors = collectErrors(page);
    await seedLocked(page);
    await expect(page.locator('[data-testid="usage-lock-gate"]')).toBeVisible();
    const second = await context.newPage();
    const secondErrors = collectErrors(second);
    await second.goto(BASE, { waitUntil: 'load' });
    await expect(second.locator('[data-testid="usage-lock-gate"]')).toBeVisible();
    const [firstResult, secondResult] = await Promise.all([page, second].map((target) => target.evaluate(async () => {
      const module = await import('/src/store/useUsageStore.ts');
      return module.useUsageStore.getState().grantTemporaryExtension();
    })));
    expect([firstResult.ok, secondResult.ok].sort()).toEqual([false, true]);
    await expect.poll(async () => (await events(page)).filter((event: { type: string }) => event.type === 'extension_granted').length).toBe(1);
    expect(errors).toEqual([]);
    expect(secondErrors).toEqual([]);
  });

  test('local midnight assigns each event to its actual local date', async ({ page }) => {
    const errors = collectErrors(page);
    await page.clock.install({ time: new Date(2026, 7, 13, 23, 59) });
    await seedLocked(page);
    await expect(page.locator('[data-testid="usage-lock-gate"]')).toBeVisible();
    await expect.poll(async () => (await events(page)).length).toBe(1);
    await page.clock.setFixedTime(new Date(2026, 7, 14, 0, 2));
    const result = await page.evaluate(async () => {
      const module = await import('/src/store/useUsageStore.ts');
      const store = module.useUsageStore;
      store.setState((state) => ({
        dailyRecords: [...state.dailyRecords, { dateKey: '2026-08-14', moduleDurationsMs: { home: 60_000 }, totalDurationMs: 60_000 }],
        lockEpisodeActive: false,
      }));
      return store.getState().grantTemporaryExtension();
    });
    expect(result.ok).toBe(true);
    const history = await events(page);
    expect(history.map((event: { type: string; dateKey: string }) => [event.type, event.dateKey])).toEqual([
      ['lock_triggered', '2026-08-13'],
      ['extension_granted', '2026-08-14'],
    ]);
    expect(errors).toEqual([]);
  });
});
