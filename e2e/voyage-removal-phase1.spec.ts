import { expect, test } from '@playwright/test';
import { collectErrors, prepareInteractiveApp, unlockWithDefaults } from './helpers/unlock';

const CORE_ROUTES = [
  { path: '/', selector: '.home-view' },
  { path: '/calendar', selector: '[data-testid="calendar-notebook"]' },
  { path: '/health', selector: '[data-testid="calendar-notebook"]' },
  { path: '/period', selector: '.period-bento' },
  { path: '/quests', selector: '[data-testid="quest-page-root"]' },
  { path: '/chat', selector: '[data-testid="app-shell-ready"]' },
] as const;

test.describe('Voyage complete removal', () => {
  test('desktop and mobile navigation have no Voyage entry', async ({ page }) => {
    const { consoleErrors, pageErrors } = collectErrors(page);
    await unlockWithDefaults(page);

    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto('/');
    await expect(page.locator('.home-view')).toBeVisible({ timeout: 15_000 });
    await expect(page.getByText('月潮航程', { exact: true })).toHaveCount(0);
    await expect(page.locator('[href="/focus"]')).toHaveCount(0);

    await page.setViewportSize({ width: 390, height: 844 });
    await page.reload();
    await expect(page.locator('.mobile-tab-bar')).toBeVisible({ timeout: 15_000 });
    // Dock modules derive from the canonical registry — no Voyage entry anywhere
    await expect(page.locator('.mobile-tab-bar__items [data-tab-id="home"]')).toBeVisible();
    const dockLabels = await page.locator('.mobile-tab-bar__items button').allTextContents();
    expect(dockLabels.join(' ')).not.toContain('月潮航程');
    expect(dockLabels.join(' ')).not.toContain('航程');

    expect(pageErrors).toEqual([]);
    expect(consoleErrors).toEqual([]);
  });

  test('retired Voyage URLs follow compatibility redirects', async ({ page }) => {
    const { consoleErrors, pageErrors } = collectErrors(page);
    await unlockWithDefaults(page);
    for (const path of ['/focus', '/focus/traces', '/clawd']) {
      await page.goto(path);
      await expect(page).toHaveURL(/\/$/);
      await expect(page.locator('[data-testid="voyage-hub"]')).toHaveCount(0);
    }
    expect(pageErrors).toEqual([]);
    expect(consoleErrors).toEqual([]);
  });

  test('shared owners and TIDEBOUND remain operational', async ({ page }) => {
    const { consoleErrors, pageErrors } = collectErrors(page);
    await unlockWithDefaults(page);
    for (const route of CORE_ROUTES) {
      await page.goto(route.path);
      await expect(page.locator(route.selector).first()).toBeVisible({ timeout: 15_000 });
      await expect(page.locator('[data-testid="voyage-hub"]')).toHaveCount(0);
    }

    await page.goto('/quests');
    await prepareInteractiveApp(page);
    await page.evaluate(async () => {
      const island = await import('/src/store/useFocusIslandStore.ts');
      island.useFocusIslandStore.getState().showCompact();
    });
    await expect(page.getByTestId('tidebound-orb')).toHaveCount(0);
    await page.evaluate(() => window.dispatchEvent(new CustomEvent('tidebound:open-quick')));
    await expect(page.getByTestId('tidebound-quick-panel')).toBeVisible();

    expect(pageErrors).toEqual([]);
    expect(consoleErrors).toEqual([]);
  });
});
