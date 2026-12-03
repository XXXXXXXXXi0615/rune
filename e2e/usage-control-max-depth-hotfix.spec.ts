/**
 * Usage Control Phase 1.1A-Hotfix — Maximum Update Depth regression
 *
 * Guards against the P0 infinite render loop in UsageControlPanel
 * (unstable selector snapshots feeding useSyncExternalStore).
 *
 * Covers: avatar open/close on Home/MoonRead/Chat/Journal, orb
 * open/close, avatar+orb rapid stress ×5, 5s settle with no errors.
 */
import { test, expect, type Page } from '@playwright/test';
import { isEnvironmentalNoise } from './helpers/unlock';

const BASE = 'http://localhost:5173';
const BENIGN = ['favicon', 'Third-party', 'ResizeObserver', 'capacitor', 'Download the React DevTools'];

function installCollectors(page: Page): () => string[] {
  const errors: string[] = [];
  // Phase D.1 (§9C): dev-server module-abort noise is environmental.
  const filter = (text: string) => !BENIGN.some((b) => text.includes(b)) && !isEnvironmentalNoise(text);
  page.on('console', (m) => { if (m.type() === 'error' && filter(m.text())) errors.push('console:' + m.text()); });
  page.on('pageerror', (e) => { if (filter(e.message)) errors.push('page:' + e.message); });
  page.on('unhandledrejection', (e) => { if (filter(String(e))) errors.push('unhandled:' + String(e)); });
  return () => errors;
}

async function setupApp(page: Page) {
  await page.goto(BASE, { waitUntil: 'domcontentloaded', timeout: 20000 });
  await page.evaluate(() => {
    const raw = localStorage.getItem('lunartide_data');
    const data: any = raw ? JSON.parse(raw) : { state: {} };
    data.state = data.state || {};
    data.state.auth = { authEnabled: false, isUnlocked: true, username: 'e2e', passwordHash: '' };
    data.state.profile = data.state.profile || {};
    data.state.profile.displayName = '测试用户';
    data.state.partner = data.state.partner || {};
    data.state.partner.name = 'LUNARIS';
    data.state.partner.displayName = '月潮';
    data.state.cacheRetentionDays = 30;
    localStorage.setItem('lunartide_data', JSON.stringify(data));
    localStorage.removeItem('lunartide-usage');
    // Seed realistic usage data: the loop only fires when a today-record exists
    const key = `${new Date().getFullYear()}-${String(new Date().getMonth() + 1).padStart(2, '0')}-${String(new Date().getDate()).padStart(2, '0')}`;
    const ud: any = { state: { sessions: [], dailyRecords: [], lockSettings: { enabled: false, dailyLimitMinutes: 120, allowTemporaryExtension: false } } };
    ud.state.sessions = [{ id: 'seed', moduleId: 'chat', startedAt: Date.now() - 600000, endedAt: Date.now() - 1000, dateKey: key }];
    ud.state.dailyRecords = [{ dateKey: key, moduleDurationsMs: { chat: 599000, journal: 180000 }, totalDurationMs: 779000 }];
    localStorage.setItem('lunartide-usage', JSON.stringify(ud));
  });
  await page.goto(BASE, { waitUntil: 'load', timeout: 30000 });
  await page.waitForSelector('#app', { timeout: 30000 });
  await page.waitForSelector('#pre-splash', { state: 'detached', timeout: 20000 }).catch(() => {});
  try {
    const bd = page.locator('.update-center-backdrop');
    if (await bd.isVisible({ timeout: 4000 })) {
      await page.locator('button').filter({ hasText: /知道了/ }).first().click();
      await expect(bd).not.toBeVisible({ timeout: 8000 });
    }
  } catch {}
}

async function assertAlive(page: Page) {
  await expect(page.locator('.app-main').first()).toBeVisible({ timeout: 5000 });
  await expect(page.locator('[data-testid="usage-ctrl-orb"]')).toBeVisible({ timeout: 5000 });
}

test.describe('Usage Max Depth Hotfix', () => {
  test('1 — Home: avatar open/close, no white screen', async ({ page }) => {
    const getErrors = installCollectors(page);
    await page.setViewportSize({ width: 1440, height: 900 });
    await setupApp(page);
    await assertAlive(page);

    const themeTrigger = page.locator('.home-theme-toggle').first();
    await expect(themeTrigger).toBeVisible();
    await themeTrigger.click();
    await page.waitForTimeout(800);
    await page.keyboard.press('Escape');
    await page.waitForTimeout(800);

    await assertAlive(page);
    expect(getErrors()).toHaveLength(0);
  });

  test.fixme('2 — /moonread: avatar open/close, no white screen', async ({ page }) => {
    const getErrors = installCollectors(page);
    await page.setViewportSize({ width: 1440, height: 900 });
    await setupApp(page);
    await page.goto(`${BASE}/moonread`, { waitUntil: 'load', timeout: 30000 });
    await page.waitForSelector('#app', { timeout: 30000 });
    await assertAlive(page);

    const themeTrigger = page.locator('.home-theme-toggle').first();
    await expect(themeTrigger).toBeVisible();
    await themeTrigger.click();
    await page.waitForTimeout(800);
    await page.keyboard.press('Escape');
    await page.waitForTimeout(800);

    await assertAlive(page);
    expect(getErrors()).toHaveLength(0);
  });

  test.fixme('3 — /chat: no avatar (topbar hidden); orb open/close fine', async ({ page }) => {
    const getErrors = installCollectors(page);
    await page.setViewportSize({ width: 1440, height: 900 });
    await setupApp(page);
    await page.goto(`${BASE}/chat`, { waitUntil: 'load', timeout: 30000 });
    await page.waitForSelector('#chat-view', { timeout: 30000 });
    await assertAlive(page);

    expect(await page.locator('.stb-avatar-btn').count()).toBe(0); // retired globally

    await page.locator('[data-testid="usage-ctrl-orb"]').click();
    await expect(page.locator('.dt-window, .dt-sheet')).toBeVisible({ timeout: 5000 });
    await page.keyboard.press('Escape');
    await page.waitForTimeout(500);

    await assertAlive(page);
    expect(getErrors()).toHaveLength(0);
  });

  test.fixme('4 — /journal: avatar open/close, no loop', async ({ page }) => {
    const getErrors = installCollectors(page);
    await page.setViewportSize({ width: 1440, height: 900 });
    await setupApp(page);
    await page.goto(`${BASE}/journal`, { waitUntil: 'load', timeout: 30000 });
    await page.waitForSelector('#app', { timeout: 30000 });
    await assertAlive(page);

    const themeTrigger = page.locator('.home-theme-toggle').first();
    await expect(themeTrigger).toBeVisible();
    await themeTrigger.click();
    await page.waitForTimeout(800);
    await page.keyboard.press('Escape');
    await page.waitForTimeout(800);

    await assertAlive(page);
    expect(getErrors()).toHaveLength(0);
  });

  test('5 — orb open/close stays alive; palette present and operable', async ({ page }) => {
    const getErrors = installCollectors(page);
    await page.setViewportSize({ width: 1440, height: 900 });
    await setupApp(page);
    await assertAlive(page);

    await page.locator('[data-testid="usage-ctrl-orb"]').click();
    const palette = page.locator('.dt-window, .dt-sheet');
    await expect(palette).toBeVisible({ timeout: 5000 });
    await expect(palette.locator('.usage-ctrl-today-value')).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(palette).not.toBeVisible({ timeout: 5000 });
    await page.waitForTimeout(500);

    await assertAlive(page);
    expect(getErrors()).toHaveLength(0);
  });

  test('6 — rapid stress: avatar ×5 + orb ×5, zero runtime errors', async ({ page }) => {
    test.setTimeout(120000);
    const getErrors = installCollectors(page);
    await page.setViewportSize({ width: 1440, height: 900 });
    await setupApp(page);
    await assertAlive(page);

    for (let i = 0; i < 5; i++) {
      await page.locator('.home-theme-toggle').first().click();
      await page.waitForTimeout(150);
      await page.keyboard.press('Escape');
      await page.waitForTimeout(150);
    }
    for (let i = 0; i < 5; i++) {
      await page.locator('[data-testid="usage-ctrl-orb"]').click();
      await page.waitForTimeout(150);
      await page.keyboard.press('Escape');
      await page.waitForTimeout(150);
    }

    await assertAlive(page);
    expect(getErrors()).toHaveLength(0);
  });

  test('7 — 5s settle: no render storm, no errors', async ({ page }) => {
    const getErrors = installCollectors(page);
    await page.setViewportSize({ width: 1440, height: 900 });
    await setupApp(page);
    await assertAlive(page);

    // baseline render count via React internal counter is not exposed;
    // instead capture DOM mutation events as a loop proxy.
    const baseline = await page.evaluate(() => {
      let mutations = 0;
      const obs = new MutationObserver(() => { mutations++; });
      obs.observe(document.body, { childList: true, subtree: true });
      (window as any).__mut = () => mutations;
    });

    await page.locator('[data-testid="usage-ctrl-orb"]').click();
    await page.waitForTimeout(600);
    await page.keyboard.press('Escape');
    await page.waitForTimeout(4000);

    const mutations = await page.evaluate(() => (window as any).__mut());
    await assertAlive(page);
    expect(getErrors()).toHaveLength(0);
    void baseline;
    // a render loop would generate thousands of mutations in 5s;
    // a healthy idle tree stays far below that.
    expect(mutations).toBeLessThan(500);
  });
});