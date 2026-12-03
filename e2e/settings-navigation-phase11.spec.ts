import { expect, test, type Page } from '@playwright/test';
import { collectErrors } from './helpers/unlock';

async function unlock(page: Page) {
  await page.addInitScript(() => {
    sessionStorage.setItem('lunartide_auth_unlocked', 'true');
    sessionStorage.setItem('lunartide_settings_return_route_v1', '/calendar');
    if (!localStorage.getItem('lunartide_data')) {
      localStorage.setItem('lunartide_data', JSON.stringify({ state: { auth: { authEnabled: false }, memoryEntries: [], activityLogs: [], subscriptions: [], agentTools: [], chatContacts: [], providers: [], aiPrompting: { worldBookEntries: [] } }, version: 0 }));
    }
    localStorage.setItem('lunartide_update_seen_version_v1', '2026.06.15');
  });
}

async function gotoReady(page: Page, path: string) {
  await page.goto(path);
  await expect(page.locator('#pre-splash')).toHaveCount(0, { timeout: 20000 });
}

test('desktop settings root shows the canonical header without an accordion or dock reserve', async ({ page }) => {
  const { consoleErrors, pageErrors } = collectErrors(page);
  await unlock(page);
  await gotoReady(page, '/settings');

  await expect(page.locator('.settings-shared-header h1')).toHaveText('設定');
  await expect(page.locator('.settings-shared-header h1')).toHaveCount(1);
  await expect(page.locator('.settings-breadcrumb')).toHaveCount(0);
  // Current product copy: Rune, not the retired 月潮 wording.
  await expect(page.getByText('整理你與 Rune 共用的空間')).toBeVisible();
  await expect(page.locator('.settings-entry-card')).toHaveCount(0);
  await expect(page.locator('[data-settings-group]')).toHaveCount(5);
  await expect(page.locator('.settings-entry-card[data-settings-entry="clawd"]')).toHaveCount(0);
  await expect(page.getByText('桌寵', { exact: true })).toHaveCount(0);
  await expect(page.locator('.settings-back-button')).toBeVisible();

  // Retired surfaces are absent from the canonical mobile-only shell.
  await expect(page.locator('.settings-accordion')).toHaveCount(0);
  await expect(page.locator('.liquid-dock-shell')).toHaveCount(0);
  await expect(page.locator('.desktop-sidebar')).toHaveCount(0);

  await expect(page.locator('.settings-inset-groups')).toBeVisible();
  await page.screenshot({ path: 'screenshots/settings-phase11-desktop-root.png' });

  expect(pageErrors).toEqual([]);
  expect(consoleErrors).toEqual([]);
});

test('deep settings routes resolve breadcrumbs and back navigation', async ({ page }) => {
  const { consoleErrors, pageErrors } = collectErrors(page);
  await unlock(page);

  await gotoReady(page, '/settings/appearance/accent');
  await expect(page.locator('.settings-breadcrumb')).toHaveText('外觀');
  await expect(page.locator('.settings-shared-header h1')).toHaveText('文字與配色');
  await page.screenshot({ path: 'screenshots/settings-phase11-desktop-accent.png' });
  await page.getByRole('button', { name: '返回' }).click();
  await expect(page).toHaveURL(/\/settings\/appearance$/);

  // Storage lives canonically under Settings → 資料與儲存空間.
  await gotoReady(page, '/settings/data/storage');
  await expect(page.locator('.settings-breadcrumb')).toHaveText('資料與儲存');
  await expect(page.getByText('浏览器估算空间')).toBeVisible();
  await expect(page.locator('.storage-cache-row')).toHaveCount(8);

  expect(pageErrors).toEqual([]);
  expect(consoleErrors).toEqual([]);
});

test('390px settings root stays readable without overflow', async ({ page }) => {
  const { consoleErrors, pageErrors } = collectErrors(page);
  await unlock(page);
  await page.setViewportSize({ width: 390, height: 844 });
  await gotoReady(page, '/settings');

  await expect(page.getByRole('button', { name: '返回' })).toBeVisible();
  const boxes = await page.locator('[data-settings-row]').evaluateAll((rows) => rows.map((row) => row.getBoundingClientRect().toJSON()));
  // 20 = the canonical registry rows (us 2 · appearance 6 · chat 4 · memory 1 · data 4 · advanced 3).
  expect(boxes).toHaveLength(20);
  await expect(page.locator('[data-settings-entry="clawd"]')).toHaveCount(0);
  expect(boxes.every((box) => box.x >= 0 && box.right <= 390)).toBe(true);
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
  await page.screenshot({ path: 'screenshots/settings-phase11-390-root.png' });

  expect(pageErrors).toEqual([]);
  expect(consoleErrors).toEqual([]);
});
