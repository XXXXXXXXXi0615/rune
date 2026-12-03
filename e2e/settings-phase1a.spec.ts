import { expect, test, type Page } from '@playwright/test';
import { collectErrors, prepareInteractiveApp, unlockWithDefaults } from './helpers/unlock';

const viewports = [
  { width: 360, height: 800, name: '360x800' },
  { width: 390, height: 844, name: '390x844' },
  { width: 430, height: 932, name: '430x932' },
  { width: 1440, height: 900, name: '1440x900' },
] as const;

async function openSettings(page: Page) {
  await unlockWithDefaults(page);
  await page.goto('/settings');
  await prepareInteractiveApp(page);
  await expect(page.locator('[data-settings-group]')).toHaveCount(6);
}

test('grouped Settings IA keeps only active product sections', async ({ page }) => {
  const errors = collectErrors(page);
  await openSettings(page);

  await expect(page.locator('.settings-entry-card')).toHaveCount(0);
  await expect(page.locator('[data-settings-group="us"] [data-settings-row]')).toHaveCount(2);
  await expect(page.locator('[data-settings-group="appearance"] [data-settings-row]')).toHaveCount(5);
  await expect(page.locator('[data-settings-group="chat"] [data-settings-row]')).toHaveCount(4);
  await expect(page.locator('[data-settings-group="memory"] [data-settings-row]')).toHaveCount(1);
  await expect(page.locator('[data-settings-group="data"] [data-settings-row]')).toHaveCount(4);
  await expect(page.locator('[data-settings-group="advanced"] [data-settings-row]')).toHaveCount(3);
  await expect(page.getByText('應用管理', { exact: true })).toHaveCount(0);
  await expect(page.getByText('隱私', { exact: true })).toHaveCount(0);
  await expect(page.getByText('Developer Options', { exact: true })).toHaveCount(0);
  await expect(page.locator('[data-settings-row="agent-capabilities"]')).toContainText('Rune 可使用的功能');

  const rows = await page.locator('[data-settings-row]').evaluateAll((elements) => elements.map((element) => element.getAttribute('data-settings-row')));
  expect(new Set(rows).size).toBe(rows.length);
  expect(errors.consoleErrors).toEqual([]);
  expect(errors.pageErrors).toEqual([]);
});

test('real capabilities, canonical memory editor and About routes remain reachable', async ({ page }) => {
  const errors = collectErrors(page);
  await openSettings(page);
  const persistedBefore = await page.evaluate(() => localStorage.getItem('lunartide_data'));

  await page.locator('[data-settings-row="agent-capabilities"]').click();
  await expect(page).toHaveURL(/\/settings\/privacy\/agent-capabilities$/);
  await expect(page.locator('[data-testid="agent-calendar-permissions"]')).toBeVisible();

  await page.goto('/settings/lunaris/memory');
  await prepareInteractiveApp(page);
  await expect(page.locator('.mwp-overlay')).toBeVisible();
  await expect(page.locator('.mwp-tab')).toHaveCount(2);
  await page.locator('.mwp-back').click();
  await expect(page).toHaveURL(/\/settings$/);

  await page.goto('/settings/about');
  await prepareInteractiveApp(page);
  await expect(page.locator('.settings-shared-header h1')).toHaveText('關於 Rune');
  await expect(page.getByText('Rune v1.0')).toBeVisible();

  const persistedAfter = await page.evaluate(() => localStorage.getItem('lunartide_data'));
  expect(persistedAfter).toBe(persistedBefore);
  expect(errors.consoleErrors).toEqual([]);
  expect(errors.pageErrors).toEqual([]);
});

test('retired Settings deep links use one compatibility redirect', async ({ page }) => {
  await openSettings(page);
  await page.goto('/settings/companion');
  await prepareInteractiveApp(page);
  await expect(page).toHaveURL(/\/settings$/);
  await page.goto('/settings/modules');
  await prepareInteractiveApp(page);
  await expect(page).toHaveURL(/\/settings$/);
  await page.goto('/settings/advanced/dev');
  await prepareInteractiveApp(page);
  await expect(page).toHaveURL(/\/settings$/);
});

for (const viewport of viewports) {
  test(`${viewport.name} light and dark grouped geometry`, async ({ page }, testInfo) => {
    const errors = collectErrors(page);
    await page.setViewportSize(viewport);
    await openSettings(page);

    for (const theme of ['light', 'dark'] as const) {
      await page.evaluate((nextTheme) => {
        document.documentElement.dataset.theme = nextTheme;
      }, theme);
      const geometry = await page.locator('[data-settings-row]').evaluateAll((rows) => rows.map((row) => {
        const box = row.getBoundingClientRect();
        return { left: box.left, right: box.right, height: box.height };
      }));
      expect(geometry.every((box) => box.left >= 0 && box.right <= viewport.width && box.height >= 44)).toBe(true);
      expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);

      const dock = page.locator('.mobile-tab-bar');
      if (await dock.isVisible().catch(() => false)) {
        const lastGroup = page.locator('[data-settings-group]').last();
        await lastGroup.scrollIntoViewIfNeeded();
        const [groupBox, dockBox] = await Promise.all([lastGroup.boundingBox(), dock.boundingBox()]);
        expect(groupBox && dockBox && groupBox.y + groupBox.height <= dockBox.y).toBeTruthy();
      }
      await page.locator('.settings-grid-scroll').evaluate((element) => { element.scrollTop = 0; });
      await page.screenshot({ path: `e2e/screenshots/settings-phase1a-${testInfo.project.name}-${viewport.name}-${theme}.png`, fullPage: true });
    }
    expect(errors.consoleErrors).toEqual([]);
    expect(errors.pageErrors).toEqual([]);
  });
}
