import { expect, test, type Page } from '@playwright/test';
import { collectErrors } from './helpers/unlock';

async function unlock(page: Page) {
  // Phase1 requires return route for calendar-redirect test
  await page.addInitScript(() => {
    sessionStorage.setItem('lunartide_auth_unlocked', 'true');
    sessionStorage.setItem('lunartide_settings_return_route_v1', '/calendar');
    localStorage.setItem('lunartide_data', JSON.stringify({ state: { auth: { authEnabled: false }, memoryEntries: [], activityLogs: [], subscriptions: [], agentTools: [], chatContacts: [], providers: [], aiPrompting: { worldBookEntries: [] } }, version: 0 }));
    localStorage.setItem('lunartide_update_seen_version_v1', '2026.06.15');
  });
}

async function gotoReady(page: Page, path: string) {
  await page.goto(path);
  await expect(page.locator('#pre-splash')).toHaveCount(0, { timeout: 20000 });
  await page.waitForTimeout(400);
}

test('settings navigation — companion is generic while identity entries remain retired', async ({ page }) => {
  const { consoleErrors, pageErrors } = collectErrors(page);
  await unlock(page);
  await gotoReady(page, '/settings');
  await expect(page.getByRole('button', { name: '返回' })).toBeVisible();

  // The product-level entry is generic; the old CLAWD route remains compatible.
  await expect(page.getByRole('button', { name: /CLAWD/ })).toHaveCount(0);
  await expect(page.locator('[data-settings-entry="clawd"]')).toContainText('桌寵');
  await gotoReady(page, '/settings/clawd');
  await expect(page).toHaveURL(/\/settings\/companion$/);
  await expect(page.getByRole('slider', { name: '桌寵大小' })).toBeVisible();

  // Chat group no longer carries the agent settings row
  await gotoReady(page, '/settings');
  await page.locator('[data-settings-entry="chat"]').click();
  await expect(page.getByRole('button', { name: /LUNARIS/ })).toHaveCount(0);

  await gotoReady(page, '/settings');
  await expect(page.getByRole('button', { name: /^智能體/ })).toHaveCount(0);
  await expect(page.getByText('身份與頭像', { exact: true })).toHaveCount(0);
  await gotoReady(page, '/settings/agent');
  await expect(page).toHaveURL(/\/$/);
  await expect(page.locator('[data-testid="agent-quick-editor"]')).toHaveCount(0);

  expect(pageErrors).toEqual([]);
  expect(consoleErrors).toEqual([]);
});

test('390px settings controls stay visible without overflow', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await unlock(page);
  await gotoReady(page, '/');
  await expect(page.locator('[data-testid="home-presence-pill"]')).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
  await page.screenshot({ path: 'e2e/screenshots/settings-phase1-390.png', fullPage: true });
});
