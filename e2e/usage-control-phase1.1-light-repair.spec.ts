import { test, expect, type Page } from '@playwright/test';
import { isEnvironmentalNoise } from './helpers/unlock';

const SHOTS = 'docs/screenshots/usage-control';

function collectErrors(page: Page) {
  const consoleErrors: string[] = [];
  const pageErrors: string[] = [];
  // Phase D.1 (§9C): dev-server module-abort noise is environmental.
  page.on('console', (message) => {
    if (message.type() === 'error' && !isEnvironmentalNoise(message.text())) consoleErrors.push(message.text());
  });
  page.on('pageerror', (error) => { if (!isEnvironmentalNoise(error.message)) pageErrors.push(error.message); });
  void page.addInitScript(() => window.addEventListener('unhandledrejection', (event) => {
    const target = window as typeof window & { __usageUnhandled?: string[] };
    (target.__usageUnhandled ??= []).push(String(event.reason));
  }));
  return { consoleErrors, pageErrors };
}

async function boot(page: Page, theme: 'light' | 'dark') {
  await page.goto('/');
  await page.evaluate(({ requestedTheme }) => {
    const raw = localStorage.getItem('lunartide_data');
    const data = raw ? JSON.parse(raw) : { state: {} };
    data.state ||= {};
    data.state.auth = { authEnabled: false, isUnlocked: true, username: 'usage-qa', passwordHash: '' };
    data.state.theme = requestedTheme;
    localStorage.setItem('lunartide_data', JSON.stringify(data));
    const now = new Date();
    const today = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
    localStorage.setItem('lunartide-usage', JSON.stringify({ state: {
      sessions: [],
      dailyRecords: [{ dateKey: today, moduleDurationsMs: { home: 21 * 60_000 }, totalDurationMs: 21 * 60_000 }],
      lockSettings: { enabled: false, dailyLimitMinutes: 120, allowTemporaryExtension: false },
      temporaryExtensionMinutes: 0,
      extensionExpiresAt: 0,
    }, version: 0 }));
  }, { requestedTheme: theme });
  await page.reload({ waitUntil: 'load' });
  await page.locator('#pre-splash').waitFor({ state: 'detached', timeout: 20_000 }).catch(() => {});
  const notice = page.locator('.update-center-backdrop');
  if (await notice.isVisible().catch(() => false)) await page.getByRole('button', { name: /知道了/ }).first().click();
  await expect(page.locator('html')).toHaveAttribute('data-theme', theme);
  await expect(page.getByTestId('usage-ctrl-orb')).toBeVisible();
}

async function openPanel(page: Page) {
  await page.getByTestId('usage-ctrl-orb').click();
  await expect(page.locator('.dt-window, .dt-sheet')).toBeVisible();
  // The consolidated float mounts each visited tab one frame after the shell paints
  // (canonical `visitedTabs` lazy mount), so await the usage content before auditing it.
  await expect(page.locator('.dt-window .usage-ctrl-btn, .dt-sheet .usage-ctrl-btn')).toBeVisible();
}

test('light and dark Usage Control remain readable and token-driven', async ({ page }) => {
  const errors = collectErrors(page);
  await page.setViewportSize({ width: 1440, height: 900 });

  await boot(page, 'light');
  await openPanel(page);
  const light = await page.locator('.dt-window, .dt-sheet').evaluate((element) => {
    const style = getComputedStyle(element);
    const button = getComputedStyle(element.querySelector('.usage-ctrl-btn')!);
    const mutedBar = getComputedStyle(element.querySelector('.usage-activity-heatmap [role="gridcell"][data-level="0"]')!);
    const activeBar = getComputedStyle(element.querySelector('.usage-activity-heatmap [role="gridcell"]:not([data-level="0"])')!);
    return {
      background: style.backgroundColor,
      color: style.color,
      backdrop: style.backdropFilter,
      buttonBackground: button.backgroundColor,
      buttonColor: button.color,
      mutedBar: mutedBar.backgroundColor,
      activeBar: activeBar.backgroundColor,
    };
  });
  expect(light.background).not.toBe('rgba(0, 0, 0, 0)');
  expect(light.color).not.toBe(light.background);
  expect(light.buttonBackground).not.toBe(light.background);
  expect(light.buttonColor).not.toBe(light.buttonBackground);
  expect(light.mutedBar).not.toBe(light.activeBar);
  expect(light.backdrop).toContain('blur');
  await page.screenshot({ path: `${SHOTS}/usage-control-light-desktop.png`, fullPage: true });

  await boot(page, 'dark');
  await openPanel(page);
  await expect(page.getByRole('dialog', { name: '今日狀態' })).toBeVisible();
  await expect(page.getByText('今日使用', { exact: true })).toBeVisible();
  await expect(page.getByText('最近 7 天', { exact: true })).toBeVisible();
  await page.screenshot({ path: `${SHOTS}/usage-control-dark-desktop.png`, fullPage: true });

  expect(errors.consoleErrors).toEqual([]);
  expect(errors.pageErrors).toEqual([]);
  const unhandled = await page.evaluate(() => (window as typeof window & { __usageUnhandled?: string[] }).__usageUnhandled ?? []);
  expect(unhandled.filter((reason) => !isEnvironmentalNoise(reason))).toEqual([]);
});

test('desktop Time Lock is a dialog, persists, traps focus, and returns focus', async ({ page }) => {
  const errors = collectErrors(page);
  await page.setViewportSize({ width: 1440, height: 900 });
  await boot(page, 'light');
  await openPanel(page);
  const trigger = page.getByTestId('usage-ctrl-lock-settings');
  await trigger.click();
  const dialog = page.getByRole('dialog', { name: '時間鎖設定' });
  await expect(dialog).toBeVisible();
  const rect = await dialog.boundingBox();
  expect(rect).not.toBeNull();
  expect(rect!.width).toBeGreaterThanOrEqual(380);
  expect(rect!.width).toBeLessThanOrEqual(440);
  expect(rect!.y).toBeGreaterThan(40);
  expect(rect!.y + rect!.height).toBeLessThan(860);
  expect(await page.locator('.usage-lock-settings-sheet').evaluate((element) => getComputedStyle(element).overflowY)).toBe('hidden');
  expect(await page.locator('.uls-body').evaluate((element) => getComputedStyle(element).overflowY)).toBe('auto');

  await expect(page.getByText('目前關閉', { exact: true })).toBeVisible();
  await page.getByTestId('lock-toggle').click();
  await expect(page.getByText('每日使用時長', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: '1 小時', exact: true }).click();
  await page.screenshot({ path: `${SHOTS}/time-lock-dialog-light-desktop.png`, fullPage: true });
  await page.getByTestId('lock-settings-done').click();
  await expect(dialog).toHaveCount(0);
  await expect(trigger).toBeFocused();

  await page.reload({ waitUntil: 'load' });
  await page.locator('#pre-splash').waitFor({ state: 'detached', timeout: 20_000 }).catch(() => {});
  const persisted = await page.evaluate(() => JSON.parse(localStorage.getItem('lunartide-usage') || '{}').state?.lockSettings);
  expect(persisted).toEqual({ enabled: true, dailyLimitMinutes: 60, allowTemporaryExtension: false });

  await boot(page, 'dark');
  await openPanel(page);
  await page.getByTestId('usage-ctrl-lock-settings').click();
  await page.screenshot({ path: `${SHOTS}/time-lock-dialog-dark-desktop.png`, fullPage: true });
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog', { name: '時間鎖設定' })).toHaveCount(0);
  await expect(page.getByTestId('usage-ctrl-lock-settings')).toBeFocused();
  await expect(page.getByRole('dialog', { name: '今日狀態' })).toBeVisible();
  expect(errors.consoleErrors).toEqual([]);
  expect(errors.pageErrors).toEqual([]);
  const unhandled = await page.evaluate(() => (window as typeof window & { __usageUnhandled?: string[] }).__usageUnhandled ?? []);
  expect(unhandled.filter((reason) => !isEnvironmentalNoise(reason))).toEqual([]);
});

for (const viewport of [
  { width: 1024, height: 768, mobile: false },
  { width: 768, height: 1024, mobile: false },
  { width: 390, height: 844, mobile: true },
]) {
  test(`${viewport.width}x${viewport.height} uses the correct Time Lock presentation`, async ({ page }) => {
    await page.setViewportSize(viewport);
    await boot(page, 'light');
    await openPanel(page);
    await page.getByTestId('usage-ctrl-lock-settings').click();
    const dialog = page.locator('.usage-lock-settings-sheet');
    await page.waitForTimeout(300);
    const box = await dialog.evaluate((element) => {
      const rect = element.getBoundingClientRect();
      return { x: rect.x, y: rect.y, width: rect.width, height: rect.height };
    });
    expect(box).not.toBeNull();
    expect(box!.x).toBeGreaterThanOrEqual(0);
    expect(box!.x + box!.width).toBeLessThanOrEqual(viewport.width);
    expect(box!.y + box!.height).toBeLessThanOrEqual(viewport.height + 1);
    if (viewport.mobile) {
      expect(Math.abs(box!.y + box!.height - viewport.height)).toBeLessThanOrEqual(1);
      await page.screenshot({ path: `${SHOTS}/time-lock-mobile-390.png`, fullPage: true });
    } else {
      expect(box!.y + box!.height).toBeLessThan(viewport.height - 20);
    }
    const overflow = await page.evaluate(() => ({ width: document.documentElement.scrollWidth, viewport: window.innerWidth }));
    expect(overflow.width).toBeLessThanOrEqual(overflow.viewport + 1);
  });
}
