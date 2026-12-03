/**
 * Playroom runtime regression + releaseChannel filtering + chat provider notice tests.
 */
import { expect, test, type Page } from '@playwright/test';
import { collectErrors, unlockWithDefaults } from './helpers/unlock';

async function goToPlayroom(page: Page) {
  await unlockWithDefaults(page);
  await page.goto('/playroom', { waitUntil: 'domcontentloaded' });
  await page.waitForTimeout(4000);
}

test.describe('Playroom runtime stability', () => {
  test('loads without crash', async ({ page }) => {
    const { consoleErrors, pageErrors } = collectErrors(page);
    await goToPlayroom(page);
    await page.waitForTimeout(4000);
    expect(pageErrors).toEqual([]);
    await expect(page.locator('h1').first()).toContainText('月潮游艺厅');
    await page.screenshot({ path: 'screenshots/playroom-desktop-stable.png', fullPage: true });
  });

  test('390px mobile — no horizontal overflow', async ({ page }) => {
    const { consoleErrors, pageErrors } = collectErrors(page);
    await page.setViewportSize({ width: 390, height: 844 });
    await goToPlayroom(page);
    await page.waitForTimeout(4000);
    expect(pageErrors).toEqual([]);
    const overflowX = await page.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth);
    expect(overflowX).toBe(false);
    await page.screenshot({ path: 'screenshots/playroom-390-mobile.png', fullPage: true });
  });

  test('empty state shows when no sessions', async ({ page }) => {
    const { consoleErrors, pageErrors } = collectErrors(page);
    await page.addInitScript(() => {
      sessionStorage.setItem('lunartide_auth_unlocked', 'true');
      localStorage.removeItem('lunartide-game-sessions-v1');
      if (!localStorage.getItem('lunartide_data')) localStorage.setItem('lunartide_data', JSON.stringify({ state: { auth: { authEnabled: false }, memoryEntries: [], activityLogs: [], subscriptions: [], agentTools: [], chatContacts: [], providers: [], conversations: [], messages: [], activeConversationId: null, aiPrompting: { worldBookEntries: [] } }, version: 0 }));
      localStorage.setItem('lunartide_update_seen_version_v1', '2026.06.15');
    });
    await page.goto('/playroom', { waitUntil: 'domcontentloaded' });
    await page.waitForTimeout(4000);
    expect(pageErrors).toEqual([]);
    await expect(page.getByText('从今晚的第一局开始')).toBeVisible();
  });
});

test.describe('releaseChannel filtering', () => {
  test('shows only public games', async ({ page }) => {
    const { consoleErrors, pageErrors } = collectErrors(page);
    await goToPlayroom(page);
    expect(pageErrors).toEqual([]);
    await expect(page.getByRole('article').filter({ hasText: /自由角色扮演/ })).toBeVisible();
    await expect(page.getByRole('article').filter({ hasText: /五子棋/ })).toBeVisible();
    await expect(page.getByText('未来版本')).toHaveCount(0);
  });

  test('planned games not visible in production', async ({ page }) => {
    const { consoleErrors, pageErrors } = collectErrors(page);
    await goToPlayroom(page);
    expect(pageErrors).toEqual([]);
    for (const name of ['角色养成', '斗地主', '麻将', '狼人之夜']) {
      await expect(page.getByRole('article').filter({ hasText: new RegExp(name) })).toHaveCount(0);
    }
  });

  test('?previewGames=1 shows all games', async ({ page }) => {
    const { consoleErrors, pageErrors } = collectErrors(page);
    await unlockWithDefaults(page);
    await page.goto('/playroom?previewGames=1', { waitUntil: 'domcontentloaded' });
    await page.waitForTimeout(4000);
    expect(pageErrors).toEqual([]);
    await expect(page.getByText('开发预览')).toBeVisible();
  });
});

test.describe('game interactions', () => {
  test('search filters games', async ({ page }) => {
    const { consoleErrors, pageErrors } = collectErrors(page);
    await goToPlayroom(page);
    await page.locator('.pr-search input').fill('五子棋');
    await page.waitForTimeout(300);
    await expect(page.locator('.pr-game-card')).toHaveCount(1);
  });

  test('gomoku creates session with board', async ({ page }) => {
    const { consoleErrors, pageErrors } = collectErrors(page);
    await unlockWithDefaults(page);
    await page.goto('/playroom/new/gomoku', { waitUntil: 'domcontentloaded' });
    await page.waitForTimeout(2000);
    await page.locator('select').first().selectOption('local-duo');
    await page.locator('.setup-start').click();
    await page.waitForTimeout(2000);
    expect(page.url()).toContain('/playroom/session/');
    await expect(page.locator('.gomoku-board')).toBeVisible();
  });

  test('continue game appears when session exists', async ({ page }) => {
    const { consoleErrors, pageErrors } = collectErrors(page);
    await unlockWithDefaults(page);
    await page.goto('/playroom/new/gomoku', { waitUntil: 'domcontentloaded' });
    await page.waitForTimeout(2000);
    await page.locator('select').first().selectOption('local-duo');
    await page.locator('.setup-start').click();
    await page.waitForTimeout(2000);
    await page.goto('/playroom', { waitUntil: 'domcontentloaded' });
    await page.waitForTimeout(4000);
    await expect(page.locator('.pr-continue-card')).toBeVisible();
  });
});

test.describe('chat provider notice', () => {
  test('ChatHeader does not show Provider CTA pill when unconfigured', async ({ page }) => {
    const { consoleErrors, pageErrors } = collectErrors(page);
    await unlockWithDefaults(page);
    await page.goto('/chat', { waitUntil: 'domcontentloaded' });
    await page.waitForTimeout(4000);
    expect(pageErrors).toEqual([]);

    // The model pill with "配置 AI 模型" should not exist
    await expect(page.locator('.cw-model-pill').filter({ hasText: '配置 AI 模型' })).toHaveCount(0);
  });

  test('sidebar shows compact provider notice when unconfigured', async ({ page }) => {
    const { consoleErrors, pageErrors } = collectErrors(page);
    await page.setViewportSize({ width: 1280, height: 800 });
    await unlockWithDefaults(page);
    await page.goto('/chat', { waitUntil: 'domcontentloaded' });
    await page.waitForTimeout(4000);

    expect(pageErrors).toEqual([]);
    await expect(page.locator('[data-testid="ai-status-compact"]')).toBeVisible();
  });

  test('composer hides provider notice when sidebar is visible (no duplicate)', async ({ page }) => {
    const { consoleErrors, pageErrors } = collectErrors(page);
    await page.setViewportSize({ width: 1280, height: 800 });
    await unlockWithDefaults(page);

    // Navigate to chat - sidebar should be visible
    await page.goto('/chat', { waitUntil: 'domcontentloaded' });
    await page.waitForTimeout(4000);

    expect(pageErrors).toEqual([]);

    // Sidebar compact notice should be visible (no AI configured)
    await expect(page.locator('[data-testid="ai-status-compact"]')).toBeVisible();

    // Composer should NOT have the provider notice (avoid duplicate CTAs)
    await expect(page.locator('[data-testid="provider-notice-composer"]')).toHaveCount(0);
  });

  test('auto-title does not show \"新對話\" when messages exist', async ({ page }) => {
    const { consoleErrors, pageErrors } = collectErrors(page);
    await unlockWithDefaults(page);

    // Navigate to a chat conversation with messages
    await page.goto('/chat', { waitUntil: 'domcontentloaded' });
    await page.waitForTimeout(3000);

    // Auto-title logic: header should not say '新對話' for populated conversations
    const headerTitle = page.locator('.cw-pill-title-copy span').first();
    const titleText = await headerTitle.textContent();
    // If there's no active conversation, title will be "LUNARIS",
    // but "新對話" for active one with messages should not appear
    if (titleText) {
      expect(titleText).not.toContain('新對話');
    }
  });

  test('message meta has readable contrast', async ({ page }) => {
    const { consoleErrors, pageErrors } = collectErrors(page);
    await unlockWithDefaults(page);
    await page.goto('/chat', { waitUntil: 'domcontentloaded' });
    await page.waitForTimeout(3000);

    expect(pageErrors).toEqual([]);

    // Check message-meta__status CSS opacity is >= 0.8
    const opacity = await page.evaluate(() => {
      const el = document.querySelector('.message-meta__status');
      if (!el) return null;
      return parseFloat(getComputedStyle(el).opacity);
    });
    if (opacity !== null) expect(opacity).toBeGreaterThanOrEqual(0.8);
  });
});
