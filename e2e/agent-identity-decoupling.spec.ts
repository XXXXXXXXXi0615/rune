import { expect, test, type Page } from '@playwright/test';
import { collectErrors } from './helpers/unlock';

/** Fresh, already-migrated state: generic agent identity. Seeds only when absent so reloads keep saved data. */
async function unlockMigrated(page: Page) {
  await page.addInitScript(() => {
    sessionStorage.setItem('lunartide_auth_unlocked', 'true');
    if (!localStorage.getItem('lunartide_data')) {
      localStorage.setItem('lunartide_data', JSON.stringify({
        state: {
          auth: { authEnabled: false },
          memoryEntries: [], activityLogs: [], subscriptions: [], agentTools: [],
          chatContacts: [], providers: [], conversations: [], messages: [],
          activeConversationId: null,
          aiPrompting: { worldBookEntries: [] },
          partner: {
            id: 'agent-default', name: 'agent', displayName: '智能體',
            status: '月潮連線中', bio: '', personalityNote: '',
            avatarInitial: '智', avatarColor: 'char',
          },
          profile: { displayName: 'shuri', status: '', bio: '', avatarInitial: 'S', avatarColor: 'user' },
        },
        version: 0,
      }));
    }
    localStorage.setItem('lunartide_update_seen_version_v1', '2026.06.15');
  });
}

async function gotoHome(page: Page) {
  await page.goto('/');
  await expect(page.locator('#pre-splash')).toHaveCount(0, { timeout: 15000 });
  await expect(page.locator('[data-testid="home-presence-pill"]')).toBeVisible();
}

test.describe('Agent Identity Decoupling Phase 1', () => {
  test('A. Home presence mark renders canonical agent avatar, non-interactive', async ({ page }) => {
    const { consoleErrors, pageErrors } = collectErrors(page);
    await unlockMigrated(page);
    await gotoHome(page);

    // Duo Presence exposes the agent identity as a pure presence mark — no editor surface.
    // Phase 2B: the agent mark is the canonical presence agent avatar (`char-avatar`),
    // owned by HomePresencePill; layout visibility is owned by the v7 Home layout.
    const pill = page.locator('[data-testid="home-presence-pill"]');
    await expect(pill).toBeVisible();
    await expect(page.locator('[data-testid="char-avatar"]')).toBeVisible();
    await expect(page.locator('[data-testid="char-avatar"] .capsule-avatar')).toHaveAttribute('aria-label', '當前智能體：智能體');
    await expect(page.locator('[data-testid="agent-quick-editor"]')).toHaveCount(0);

    // Clicking the mark must not open any editor or navigate anywhere.
    await page.screenshot({ path: 'test-results/agent-presence-home-before.png', fullPage: true });
    await pill.click();
    await page.waitForTimeout(400);
    await expect(page.locator('[data-testid="agent-quick-editor"]')).toHaveCount(0);
    await expect(page).toHaveURL(/\/$/);
    expect(consoleErrors.length).toBe(0);
    expect(pageErrors.length).toBe(0);
  });

  test('B. clicking the user avatar does NOT open the Agent Quick Editor', async ({ page }) => {
    await unlockMigrated(page);
    await gotoHome(page);

    const userAvatar = page.locator('[data-testid="user-avatar"]');
    await expect(userAvatar).toBeVisible();
    await userAvatar.click({ position: { x: 10, y: 10 } });
    await page.waitForTimeout(400);
    await expect(page.locator('[data-testid="agent-quick-editor"]')).toHaveCount(0);
  });

  test('C. presence tooltip resolves the agent name from canonical identity, not hardcode', async ({ page }) => {
    await unlockMigrated(page);
    await gotoHome(page);
    await expect(page.locator('[data-testid="home-presence-pill"]')).toHaveAttribute('title', '智能體 × shuri');
  });

  test('D. user display name resolves from canonical fallback when profile is unnamed', async ({ page }) => {
    await page.addInitScript(() => {
      sessionStorage.setItem('lunartide_auth_unlocked', 'true');
      if (!localStorage.getItem('lunartide_data')) {
        localStorage.setItem('lunartide_data', JSON.stringify({
          state: {
            auth: { authEnabled: false },
            partner: {
              id: 'agent-default', name: 'agent', displayName: '智能體',
              avatarInitial: '智', avatarColor: 'char',
            },
            userName: '香澄',
            profile: { displayName: '', avatarInitial: '香', avatarColor: 'user' },
          },
          version: 0,
        }));
      }
      localStorage.setItem('lunartide_update_seen_version_v1', '2026.06.15');
    });
    await gotoHome(page);
    await expect(page.locator('[data-testid="home-presence-pill"]')).toHaveAttribute('title', '智能體 × 香澄');
  });

  test('E. untouched legacy LUNARIS default migrates to a generic Agent identity', async ({ page }) => {
    await page.addInitScript(() => {
      sessionStorage.setItem('lunartide_auth_unlocked', 'true');
      if (!localStorage.getItem('lunartide_data')) {
        localStorage.setItem('lunartide_data', JSON.stringify({
          state: {
            auth: { authEnabled: false },
            partner: {
              name: 'LUNARIS', displayName: 'LUNARIS', status: '月潮連線中',
              bio: '藍白漸變貓，負責陪伴、吐槽與整理記憶。', personalityNote: '',
              avatarInitial: 'L', avatarColor: 'char',
            },
            profile: { displayName: 'shuri', avatarInitial: 'S', avatarColor: 'user' },
          },
          version: 0,
        }));
      }
      localStorage.setItem('lunartide_update_seen_version_v1', '2026.06.15');
    });
    await gotoHome(page);

    // No product-hardcoded LUNARIS remains on Home
    await expect(page.getByText('LUNARIS', { exact: true })).toHaveCount(0);
    await expect(page.locator('[data-testid="home-presence-pill"]')).toHaveAttribute('title', '智能體 × shuri');

    const partner = await page.evaluate(() => {
      const raw = localStorage.getItem('lunartide_data');
      return JSON.parse(raw || '{}').state.partner;
    });
    expect(partner.id).toBe('agent-default');
    expect(partner.name).toBe('agent');
    expect(partner.displayName).toBe('智能體');

    // Reload-safe: second load keeps the migrated identity
    await page.reload();
    await gotoHome(page);
    const partnerAfterReload = await page.evaluate(() => {
      const raw = localStorage.getItem('lunartide_data');
      return JSON.parse(raw || '{}').state.partner;
    });
    expect(partnerAfterReload.displayName).toBe('智能體');
  });

  test('F. user-named LUNARIS survives migration untouched', async ({ page }) => {
    await page.addInitScript(() => {
      sessionStorage.setItem('lunartide_auth_unlocked', 'true');
      if (!localStorage.getItem('lunartide_data')) {
        localStorage.setItem('lunartide_data', JSON.stringify({
          state: {
            auth: { authEnabled: false },
            partner: {
              name: 'LUNARIS', displayName: 'LUNARIS', status: '月潮連線中',
              bio: '', personalityNote: '使用者自己的設定：傲嬌但可靠',
              avatarInitial: 'L', avatarColor: 'char',
            },
            profile: { displayName: 'shuri', avatarInitial: 'S', avatarColor: 'user' },
          },
          version: 0,
        }));
      }
      localStorage.setItem('lunartide_update_seen_version_v1', '2026.06.15');
    });
    await gotoHome(page);

    // Custom identity preserved — this is user data, not product hardcode
    await expect(page.locator('[data-testid="home-presence-pill"]')).toHaveAttribute('title', 'LUNARIS × shuri');

    const partner = await page.evaluate(() => {
      const raw = localStorage.getItem('lunartide_data');
      return JSON.parse(raw || '{}').state.partner;
    });
    expect(partner.displayName).toBe('LUNARIS');
    expect(partner.personalityNote).toBe('使用者自己的設定：傲嬌但可靠');
    expect(partner.id).toBe('agent-default');
  });

  test('G. retired identity route redirects Home without opening the editor', async ({ page }) => {
    await unlockMigrated(page);
    await page.goto('/settings/lunaris');
    await page.waitForURL(/\/$/);
    await expect(page.locator('[data-testid="home-presence-pill"]')).toBeVisible();
    await expect(page.locator('[data-testid="agent-quick-editor"]')).toHaveCount(0);
  });

  test('H. product surfaces carry no hardcoded LUNARIS copy', async ({ page }) => {
    await unlockMigrated(page);
    await page.goto('/');
    await expect(page.locator('#pre-splash')).toHaveCount(0, { timeout: 15000 });
    await expect(page.getByText('LUNARIS', { exact: true })).toHaveCount(0);

    await page.goto('/settings');
    await expect(page.getByText('LUNARIS', { exact: true })).toHaveCount(0);
    await page.goto('/settings/agent');
    await page.waitForURL(/\/$/);
    await expect(page.getByText('LUNARIS', { exact: true })).toHaveCount(0);

    await page.goto('/chat');
    await expect(page.getByText('LUNARIS', { exact: true })).toHaveCount(0);
  });
});
