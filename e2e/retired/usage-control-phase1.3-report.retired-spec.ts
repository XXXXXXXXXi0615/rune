import { expect, test, type Page } from '@playwright/test';

const BASE = 'http://localhost:5173';
const SHOTS = 'docs/screenshots/usage-control';
const BENIGN = ['favicon', 'Third-party', 'ResizeObserver', 'capacitor', 'Download the React DevTools'];

function errorsFor(page: Page) {
  const errors: string[] = [];
  const relevant = (text: string) => !BENIGN.some((item) => text.includes(item));
  page.on('console', (message) => { if (message.type() === 'error' && relevant(message.text())) errors.push(`console:${message.text()}`); });
  page.on('pageerror', (error) => { if (relevant(error.message)) errors.push(`page:${error.message}`); });
  page.on('unhandledrejection', (error) => errors.push(`unhandled:${String(error)}`));
  return errors;
}

async function boot(page: Page, fixture: 'truth' | 'empty' | 'partial') {
  await page.goto(BASE, { waitUntil: 'domcontentloaded' });
  await page.evaluate((kind) => {
    const app = JSON.parse(localStorage.getItem('lunartide_data') || '{"state":{}}');
    app.state ||= {};
    app.state.auth = { authEnabled: false, isUnlocked: true, username: 'e2e', passwordHash: '' };
    app.state.cacheRetentionDays = 30;
    localStorage.setItem('lunartide_data', JSON.stringify(app));
    const key = (offset: number) => {
      const date = new Date(); date.setHours(12, 0, 0, 0); date.setDate(date.getDate() + offset);
      return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
    };
    let dailyRecords: unknown[] = [];
    if (kind === 'truth') dailyRecords = [
      { dateKey: key(-1), moduleDurationsMs: { home: 1_800_000, chat: 1_200_000 }, totalDurationMs: 3_000_000 },
      { dateKey: key(0), moduleDurationsMs: { chat: 2_400_000, music: 600_000 }, totalDurationMs: 3_000_000 },
      ...Array.from({ length: 23 }, (_, index) => ({ dateKey: key(-29 + index), moduleDurationsMs: { journal: 60_000 }, totalDurationMs: 60_000 })),
    ];
    if (kind === 'partial') dailyRecords = [{ dateKey: key(0), moduleDurationsMs: {}, totalDurationMs: 600_000 }];
    const eventAt = (offset: number, hour: number) => { const date = new Date(); date.setHours(hour, 0, 0, 0); date.setDate(date.getDate() + offset); return date.getTime(); };
    const usageEvents = kind === 'truth' ? [
      { id: 'lock-1', type: 'lock_triggered', occurredAt: eventAt(-1, 9), dateKey: key(-1) },
      { id: 'extension-1', type: 'extension_granted', occurredAt: eventAt(-1, 10), dateKey: key(-1), extensionMinutes: 10 },
      { id: 'lock-2', type: 'lock_triggered', occurredAt: eventAt(-1, 11), dateKey: key(-1) },
      { id: 'lock-3', type: 'lock_triggered', occurredAt: eventAt(0, 9), dateKey: key(0) },
    ] : [];
    const historyStart = kind === 'truth' ? eventAt(-30, 0) : kind === 'empty' ? eventAt(0, 0) : Date.now();
    localStorage.setItem('lunartide-usage', JSON.stringify({ version: 1, state: {
      sessions: [], dailyRecords,
      lockSettings: { enabled: true, dailyLimitMinutes: 120, allowTemporaryExtension: true },
      temporaryExtensionMinutes: 10, extensionExpiresAt: 0, extensionGrantedDateKey: kind === 'truth' ? key(0) : undefined,
      passwordBypassExpiresAt: 0,
      usageEvents, eventHistoryStartedAt: historyStart, lockEpisodeActive: false,
    }}));
  }, fixture);
  await page.goto(BASE, { waitUntil: 'load' });
  await page.waitForSelector('#app');
  await page.waitForSelector('#pre-splash', { state: 'detached', timeout: 20_000 }).catch(() => {});
  const notice = page.locator('.update-center-backdrop');
  if (await notice.isVisible({ timeout: 2_000 }).catch(() => false)) await page.locator('button').filter({ hasText: /知道了/ }).first().click();
  await page.locator('[data-testid="usage-ctrl-orb"]').click();
  await page.locator('[data-testid="usage-ctrl-dashboard"]').click();
  await expect(page.locator('[data-testid="usage-report-dialog"]')).toBeVisible();
  await page.evaluate(async () => {
    const persisted = JSON.parse(localStorage.getItem('lunartide-usage') || '{"state":{}}').state;
    const module = await import('/src/store/useUsageStore.ts');
    module.useUsageStore.setState({
      currentSession: null,
      isTracking: false,
      sessions: persisted.sessions || [],
      dailyRecords: persisted.dailyRecords || [],
      lockSettings: persisted.lockSettings,
      temporaryExtensionMinutes: persisted.temporaryExtensionMinutes || 0,
      extensionExpiresAt: persisted.extensionExpiresAt || 0,
      extensionGrantedDateKey: persisted.extensionGrantedDateKey,
      passwordBypassExpiresAt: persisted.passwordBypassExpiresAt || 0,
    });
  });
}

test.describe('Usage Control Phase 1.3 private report', () => {
  test('desktop numerical truth, ranges, keyboard, Escape and focus return', async ({ page }, testInfo) => {
    const errors = errorsFor(page);
    await page.setViewportSize({ width: 1440, height: 900 });
    await boot(page, 'truth');
    const trigger = page.locator('[data-testid="usage-ctrl-dashboard"]');
    await page.locator('[data-report-range="7days"]').click();
    await expect(page.locator('[data-testid="usage-report-total"]')).toHaveText('1 小時 40 分');
    const modules = page.locator('.usage-report-module');
    await expect(modules.nth(0)).toHaveAttribute('data-module-id', 'chat');
    await expect(modules.nth(0)).toContainText('1 小時');
    await expect(modules.nth(1)).toHaveAttribute('data-module-id', 'home');
    await expect(modules.nth(1)).toContainText('30 分鐘');
    await expect(modules.nth(2)).toHaveAttribute('data-module-id', 'music');
    await expect(modules.nth(2)).toContainText('10 分鐘');
    await expect(page.locator('[data-testid="usage-report-lock-summary"]')).toContainText('觸發3 次');
    await expect(page.locator('[data-testid="usage-report-lock-summary"]')).toContainText('臨時延長1 次');
    if (testInfo.project.name === 'chromium') {
      await page.screenshot({ path: `${SHOTS}/usage-report-7day-desktop.png` });
    }
    await page.locator('[data-report-range="7days"]').press('ArrowRight');
    await expect(page.locator('[data-report-range="30days"]')).toHaveAttribute('aria-selected', 'true');
    await expect(page.locator('.usage-ctrl-palette')).toHaveAttribute('aria-hidden', 'true');
    await page.keyboard.press('Escape');
    await expect(page.locator('[data-testid="usage-report-dialog"]')).toHaveCount(0);
    await expect(trigger).toBeFocused();
    expect(errors).toEqual([]);
  });

  test('light and dark desktop evidence', async ({ page }, testInfo) => {
    const errors = errorsFor(page);
    await page.setViewportSize({ width: 1440, height: 900 });
    await boot(page, 'truth');
    await page.evaluate(() => document.documentElement.setAttribute('data-theme', 'light'));
    const lightSurface = await page.locator('[data-testid="usage-report-dialog"]').evaluate((element) => getComputedStyle(element).backgroundColor);
    if (testInfo.project.name === 'chromium') await page.screenshot({ path: `${SHOTS}/usage-report-light-desktop.png` });
    await page.evaluate(() => document.documentElement.setAttribute('data-theme', 'dark'));
    await expect(page.locator('[data-testid="usage-report-dialog"]')).toBeVisible();
    const darkSurface = await page.locator('[data-testid="usage-report-dialog"]').evaluate((element) => getComputedStyle(element).backgroundColor);
    expect(darkSurface).not.toBe(lightSurface);
    if (testInfo.project.name === 'chromium') await page.screenshot({ path: `${SHOTS}/usage-report-dark-desktop.png` });
    expect(errors).toEqual([]);
  });

  test('mobile report scrolls without horizontal overflow', async ({ page }, testInfo) => {
    const errors = errorsFor(page);
    await page.setViewportSize({ width: 390, height: 844 });
    await boot(page, 'truth');
    await page.locator('[data-report-range="30days"]').click();
    const geometry = await page.locator('[data-testid="usage-report-dialog"]').evaluate((element) => ({
      scrollHeight: element.scrollHeight, clientHeight: element.clientHeight, scrollWidth: element.scrollWidth, clientWidth: element.clientWidth,
    }));
    expect(geometry.scrollHeight).toBeGreaterThanOrEqual(geometry.clientHeight);
    expect(geometry.scrollWidth).toBeLessThanOrEqual(geometry.clientWidth);
    await page.locator('[data-testid="usage-report-dialog"]').evaluate((element) => element.scrollTo(0, element.scrollHeight));
    await expect(page.locator('#usage-report-lock-title')).toBeVisible();
    if (testInfo.project.name === 'chromium') await page.screenshot({ path: `${SHOTS}/usage-report-mobile-390.png` });
    expect(errors).toEqual([]);
  });

  test('empty data never invents a trend or module value', async ({ page }, testInfo) => {
    const errors = errorsFor(page);
    await boot(page, 'empty');
    await expect(page.locator('[data-testid="usage-report-total"]')).toHaveText('0 分鐘');
    await expect(page.locator('.usage-report-module')).toHaveCount(0);
    await expect(page.locator('[data-testid="usage-report-lock-summary"]')).toContainText('觸發0 次');
    await expect(page.locator('[data-testid="usage-report-lock-summary"]')).toContainText('臨時延長0 次');
    await page.locator('[data-report-range="7days"]').click();
    await expect(page.getByText('這段時間還沒有使用記錄')).toHaveCount(2);
    await expect(page.locator('[data-testid="usage-report-lock-summary"]')).toContainText('已記錄觸發0 次');
    await expect(page.locator('[data-testid="usage-report-lock-summary"]')).toContainText('已記錄延長0 次');
    if (testInfo.project.name === 'chromium') await page.screenshot({ path: `${SHOTS}/usage-report-empty.png` });
    expect(errors).toEqual([]);
  });

  test('partial legacy data reports incompleteness instead of fabricating modules', async ({ page }) => {
    const errors = errorsFor(page);
    await boot(page, 'partial');
    await expect(page.locator('[data-testid="usage-report-total"]')).toHaveText('10 分鐘');
    await expect(page.locator('.usage-report-module')).toHaveCount(0);
    await expect(page.getByText('部分舊記錄沒有模組明細；排行僅顯示可確認的資料。')).toBeVisible();
    await expect(page.locator('[data-testid="usage-report-lock-summary"]')).toContainText('已記錄觸發0 次');
    await expect(page.getByText(/時間鎖歷史自.*開始記錄/)).toBeVisible();
    expect(errors).toEqual([]);
  });
});
