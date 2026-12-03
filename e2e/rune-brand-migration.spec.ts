import { expect, test } from '@playwright/test';

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    sessionStorage.setItem('lunartide_session', 'true');
    sessionStorage.setItem('lunartide_auth_unlocked', 'true');
    localStorage.setItem('lunartide_update_seen_version_v1', '2026.06.15');
    localStorage.setItem('lunartide_data', JSON.stringify({ state: { auth: { authEnabled: false, username: '', passwordHash: '', isUnlocked: false }, profile: { displayName: 'Rune QA', avatarInitial: 'R', avatarColor: 'user' }, memoryEntries: [], activityLogs: [], subscriptions: [], agentTools: [], chatContacts: [], providers: [], conversations: [], messages: [] }, version: 0 }));
  });
});

for (const theme of ['light', 'dark'] as const) {
  test(`Rune brand ${theme} desktop`, async ({ page }) => {
    const errors: string[] = [];
    page.on('console', (message) => { if (message.type() === 'error') errors.push(message.text()); });
    page.on('pageerror', (error) => errors.push(error.message));
    await page.addInitScript((value) => localStorage.setItem('theme', value), theme);
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto('/');
    await expect(page.locator('#pre-splash')).toHaveCount(0, { timeout: 15_000 });
    // Phase D.1: the top bar keeps Rune identity as an avatar anchor; the wide
    // wordmark capsule is retired here (the wordmark component itself is retained
    // for login/Settings branding).
    await expect(page.getByTestId('route-status-island')).toContainText('Rune');
    const mark = page.getByTestId('route-status-island').locator('.rune-brand-logo');
    await expect(mark).toBeVisible();
    await expect(page.locator('.system-top-bar .route-status-wordmark')).toHaveCount(0);
    const ink = await page.getByTestId('route-status-island').evaluate((element) => getComputedStyle(element).color);
    expect(ink).not.toBe('rgb(139, 100, 47)');
    await expect(page).toHaveTitle('Rune');
    await page.screenshot({ path: `e2e/screenshots/rune-brand-${theme}-desktop.png`, fullPage: true });
    expect(errors).toEqual([]);
  });
}

test('Rune brand mobile', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/');
  await expect(page.locator('#pre-splash')).toHaveCount(0, { timeout: 15_000 });
  await expect(page.getByTestId('route-status-island')).toContainText('Rune');
  await expect(page.getByTestId('route-status-island').locator('.rune-brand-logo')).toBeVisible();
  await expect(page.locator('.system-top-bar .route-status-wordmark')).toHaveCount(0);
  await page.screenshot({ path: 'e2e/screenshots/rune-brand-light-mobile.png', fullPage: true });
});
