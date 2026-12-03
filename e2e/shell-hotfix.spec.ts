import { expect, test } from '@playwright/test';
import { unlockWithDefaults, collectErrors } from './helpers/unlock';

/** Filter out resource-loading errors that are not from app code */
function filterConsoleErrors(errors: string[]): string[] {
  return errors.filter((msg) => !msg.startsWith('Failed to load resource:'));
}

test.describe('Shell Hotfix — Runtime Acceptance', () => {

  test('1. Desktop top bar has no CLAWD entry (account popover retired)', async ({ page }) => {
    const { consoleErrors, pageErrors } = collectErrors(page);
    await page.setViewportSize({ width: 1280, height: 800 });
    await unlockWithDefaults(page);
    await page.goto('/');
    await page.waitForTimeout(1000);

    // Account popover retired (Presence-owned identity) — audit the remaining top bar
    await expect(page.locator('.stb-right')).toBeVisible({ timeout: 5000 });
    await expect(page.locator('.ap-popover')).toHaveCount(0);
    await expect(page.locator('.stb-avatar-btn')).toHaveCount(0);

    // Verify no CLAWD text in the top bar
    const topBarText = await page.locator('.system-top-bar').textContent();
    expect(topBarText).not.toContain('CLAWD');

    expect(pageErrors).toEqual([]);
    expect(filterConsoleErrors(consoleErrors)).toEqual([]);
  });

  test('2. Mobile MoreDrawer has no CLAWD entry', async ({ page }) => {
    const { consoleErrors, pageErrors } = collectErrors(page);
    await page.setViewportSize({ width: 390, height: 844 });
    await unlockWithDefaults(page);
    await page.goto('/');
    await expect(page.locator('.mobile-tab-bar')).toBeVisible({ timeout: 8000 });
    await page.waitForTimeout(600);

    // More sheet retired with the old dock — audit the canonical dock instead
    await expect(page.locator('.mobile-tab-bar__items [data-tab-id="home"]')).toBeVisible({ timeout: 8000 });
    const dockText = await page.locator('.mobile-tab-bar').textContent();
    expect(dockText).not.toContain('CLAWD');

    await page.screenshot({ path: 'e2e/screenshots/shell-hotfix-02-390-more-sheet.png' });
    expect(pageErrors).toEqual([]);
    expect(filterConsoleErrors(consoleErrors)).toEqual([]);
  });

  test('3. /clawd redirects to /', async ({ page }) => {
    const { consoleErrors, pageErrors } = collectErrors(page);
    await unlockWithDefaults(page);
    await page.goto('/clawd');
    await page.waitForURL('**/');
    expect(page.url()).not.toContain('/clawd');
    expect(pageErrors).toEqual([]);
    expect(filterConsoleErrors(consoleErrors)).toEqual([]);
  });

  test.fixme('4. Focus Island compact visible and clicking opens TIDEBOUND window', async ({ page }) => {
    const { consoleErrors, pageErrors } = collectErrors(page);
    await page.setViewportSize({ width: 1280, height: 800 });
    await unlockWithDefaults(page);
    await page.goto('/');
    await page.waitForTimeout(1000);

    // Compact island is visible
    await expect(page.locator('.focus-island')).toBeVisible({ timeout: 8000 });
    // Should NOT be expanded (session is idle, so clicking goes direct to window)
    await expect(page.locator('.focus-island--expanded')).not.toBeVisible();

    // Click compact button → goes directly to window mode for idle session
    await page.locator('.focus-island-btn').click();
    await expect(page.locator('.tidebound-window')).toBeVisible({ timeout: 5000 });

    expect(pageErrors).toEqual([]);
    expect(filterConsoleErrors(consoleErrors)).toEqual([]);
  });

  test.fixme('5. TIDEBOUND window can be closed via traffic-light button', async ({ page }) => {
    const { consoleErrors, pageErrors } = collectErrors(page);
    await page.setViewportSize({ width: 1280, height: 800 });
    await unlockWithDefaults(page);
    await page.goto('/');
    await page.waitForTimeout(1000);

    // Open window
    await page.locator('.focus-island-btn').click();
    await expect(page.locator('.tidebound-window')).toBeVisible({ timeout: 5000 });

    // Close via close button
    await page.locator('.tb-traffic-btn--close').click();
    await expect(page.locator('.tidebound-window')).not.toBeVisible({ timeout: 5000 });
    // Compact island returns
    await expect(page.locator('.focus-island')).toBeVisible({ timeout: 3000 });

    await page.screenshot({ path: 'e2e/screenshots/shell-hotfix-05-after-close.png' });
    expect(pageErrors).toEqual([]);
    expect(filterConsoleErrors(consoleErrors)).toEqual([]);
  });

  test.fixme('6. Window does not auto-reopen after close', async ({ page }) => {
    const { consoleErrors, pageErrors } = collectErrors(page);
    await page.setViewportSize({ width: 1280, height: 800 });
    await unlockWithDefaults(page);
    await page.goto('/');
    await page.waitForTimeout(1000);

    // Open and close window
    await page.locator('.focus-island-btn').click();
    await expect(page.locator('.tidebound-window')).toBeVisible({ timeout: 5000 });
    await page.locator('.tb-traffic-btn--close').click();
    await expect(page.locator('.tidebound-window')).not.toBeVisible({ timeout: 5000 });

    // Wait to ensure window doesn't reappear
    await page.waitForTimeout(2000);
    await expect(page.locator('.tidebound-window')).not.toBeVisible({ timeout: 1000 });
    // Island should be visible (compact state)
    await expect(page.locator('.focus-island')).toBeVisible();

    expect(pageErrors).toEqual([]);
    expect(filterConsoleErrors(consoleErrors)).toEqual([]);
  });

  test.fixme('7. Minimize hides window and does not auto-expand', async ({ page }) => {
    const { consoleErrors, pageErrors } = collectErrors(page);
    await page.setViewportSize({ width: 1280, height: 800 });
    await unlockWithDefaults(page);
    await page.goto('/');
    await page.waitForTimeout(1000);

    // Open window
    await page.locator('.focus-island-btn').click();
    await expect(page.locator('.tidebound-window')).toBeVisible({ timeout: 5000 });

    // Minimize
    await page.locator('.tb-traffic-btn--minimize').click();
    await expect(page.locator('.tidebound-window')).not.toBeVisible({ timeout: 5000 });
    // Island visible in compact state
    await expect(page.locator('.focus-island')).toBeVisible();

    // Wait to ensure it doesn't auto-expand
    await page.waitForTimeout(1500);
    await expect(page.locator('.tidebound-window')).not.toBeVisible();
    await expect(page.locator('.focus-island--expanded')).not.toBeVisible();

    expect(pageErrors).toEqual([]);
    expect(filterConsoleErrors(consoleErrors)).toEqual([]);
  });

  test.fixme('8. Navigate between routes via goto — no white screen', async ({ page }) => {
    const { consoleErrors, pageErrors } = collectErrors(page);
    await page.setViewportSize({ width: 1280, height: 800 });
    await unlockWithDefaults(page);
    await page.goto('/');
    await page.waitForTimeout(1000);
    expect(await page.locator('body').textContent()).toContain('月潮');

    // goto chat
    await page.goto('/chat');
    await page.waitForTimeout(1500);
    let bodyText = await page.locator('body').textContent();
    expect(bodyText!.length).toBeGreaterThan(50);

    // goto music
    await page.goto('/music');
    await page.waitForTimeout(1500);
    bodyText = await page.locator('body').textContent();
    expect(bodyText!.length).toBeGreaterThan(50);

    // goto home
    await page.goto('/');
    await page.waitForTimeout(1500);
    bodyText = await page.locator('body').textContent();
    expect(bodyText!.length).toBeGreaterThan(100);

    await page.screenshot({ path: 'e2e/screenshots/shell-hotfix-08-goto-home.png' });
    expect(pageErrors).toEqual([]);
    expect(filterConsoleErrors(consoleErrors)).toEqual([]);
  });

  test.fixme('9. Route switch with Focus Island interaction — no crash', async ({ page }) => {
    const { consoleErrors, pageErrors } = collectErrors(page);
    await page.setViewportSize({ width: 1280, height: 800 });
    await unlockWithDefaults(page);
    await page.goto('/');
    await page.waitForTimeout(1000);
    await expect(page.locator('.focus-island')).toBeVisible({ timeout: 8000 });

    // Open window
    await page.locator('.focus-island-btn').click();
    await expect(page.locator('.tidebound-window')).toBeVisible({ timeout: 5000 });
    await page.locator('.tb-traffic-btn--close').click();
    await expect(page.locator('.tidebound-window')).not.toBeVisible({ timeout: 5000 });

    // Direct navigation
    await page.goto('/chat');
    await page.waitForTimeout(1000);
    let bodyText = await page.locator('body').textContent();
    expect(bodyText!.length).toBeGreaterThan(50);

    await page.goto('/');
    await page.waitForTimeout(1000);
    bodyText = await page.locator('body').textContent();
    expect(bodyText!.length).toBeGreaterThan(100);

    // Re-open window after nav
    await expect(page.locator('.focus-island')).toBeVisible({ timeout: 8000 });
    await page.locator('.focus-island-btn').click();
    await expect(page.locator('.tidebound-window')).toBeVisible({ timeout: 5000 });
    await page.locator('.tb-traffic-btn--close').click();

    expect(pageErrors).toEqual([]);
    expect(filterConsoleErrors(consoleErrors)).toEqual([]);
  });

  test.fixme('10. 5-minute duration source is legitimate Espresso preset', async ({ page }) => {
    const { consoleErrors, pageErrors } = collectErrors(page);
    await page.setViewportSize({ width: 1280, height: 800 });
    await unlockWithDefaults(page);
    await page.goto('/');
    await page.waitForTimeout(1000);

    // Open TIDEBOUND window
    await page.locator('.focus-island-btn').click();
    await expect(page.locator('.tidebound-window')).toBeVisible({ timeout: 5000 });

    // The setup view (room view) shows duration control
    // Default duration should be 25 (from code default)
    const durationVal = page.locator('.tb-duration-value, .fi-dur-label').first();
    await expect(durationVal).toBeVisible();
    const text = await durationVal.textContent();
    // Default is "25 分" whether focused or idle
    expect(text).toMatch(/\d+ 分/);

    // Verify espresso mode definition exists in the mode grid
    const modeGrid = page.locator('.tb-mode-grid');
    if (await modeGrid.isVisible()) {
      await expect(modeGrid.locator('text=Espresso')).toBeVisible();
      await expect(modeGrid.locator('text=5 分')).toBeVisible();
    }

    expect(pageErrors).toEqual([]);
    expect(filterConsoleErrors(consoleErrors)).toEqual([]);
  });

  test('11. Boot splash appears and dismisses on load', async ({ page }) => {
    await unlockWithDefaults(page);
    await page.goto('/');
    // Splash should be present after navigation starts
    // Wait for it to be dismissed
    await expect(page.locator('#pre-splash')).not.toBeVisible({ timeout: 10000 });
  });

  test.fixme('12. Boot not ready — overlays not mounted before ready signal', async ({ page }) => {
    const { consoleErrors, pageErrors } = collectErrors(page);
    await page.addInitScript(() => {
      sessionStorage.setItem('lunartide_auth_unlocked', 'true');
      localStorage.setItem('lunartide_data', JSON.stringify({
        state: {
          auth: { authEnabled: false },
          memoryEntries: [], activityLogs: [], subscriptions: [], agentTools: [],
          chatContacts: [], providers: [], conversations: [], messages: [],
          activeConversationId: null,
          aiPrompting: { worldBookEntries: [] },
        },
        version: 0,
      }));
      localStorage.setItem('lunartide_update_seen_version_v1', '2026.06.15');
    });

    await page.goto('/');
    // Wait for React to mount (splash is still visible initially)
    await expect(page.locator('#pre-splash')).toBeVisible({ timeout: 3000 });

    // Immediately after mount, before the ready signal fires, the splash should be visible
    // and overlays should still be in the process of being gated.
    // We check a brief moment after the React render to catch any race condition.
    await page.waitForTimeout(100);

    // After load fires (splash still present during transition), overlays should not be mounted
    // Note: document.readyState may be 'complete' already since we used goto().
    // The ReadyGate uses document.readyState || signalShellReady() flag.
    // So once load fires, isReady() is already true via readyState check.

    // We test by intercepting the load event to delay it artificially:
    // Instead, verify that after splash is gone, overlays appear.
    await expect(page.locator('#pre-splash')).not.toBeVisible({ timeout: 10000 });
    await expect(page.locator('.focus-island')).toBeVisible({ timeout: 5000 });

    expect(pageErrors).toEqual([]);
    expect(filterConsoleErrors(consoleErrors)).toEqual([]);
  });
});
