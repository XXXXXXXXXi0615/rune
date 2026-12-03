import { expect, test, type Page } from '@playwright/test';

const CONVERSATION_ID = 'synthetic-call-visual-fix';

async function seedCallFixture(page: Page) {
  await page.addInitScript(({ conversationId }) => {
    const now = Date.now();
    localStorage.setItem('lunartide_data', JSON.stringify({
      state: {
        theme: 'dark',
        auth: { authEnabled: false, username: 'call-test', passwordHash: '', isUnlocked: true },
        profile: { displayName: '測試使用者', avatarInitial: '測', avatarColor: 'user' },
        partner: { name: 'rune', displayName: 'rune', avatarInitial: 'R', avatarColor: 'char' },
        conversations: [{
          id: conversationId,
          kind: 'direct',
          type: 'direct',
          title: '合成通話測試',
          savedToContacts: true,
          unread: 0,
          createdAt: now,
          updatedAt: now,
          messages: [],
        }],
        activeConversationId: conversationId,
        messages: [],
      },
      version: 0,
    }));
    localStorage.removeItem('lunartide-chat-call');
    localStorage.setItem('lunartide_update_seen_version_v1', '2026.06.15');
    sessionStorage.setItem('lunartide_auth_unlocked', 'true');
  }, { conversationId: CONVERSATION_ID });
}

async function openCall(page: Page, mode: 'voice' | 'video') {
  await page.goto(`/chat/${CONVERSATION_ID}`);
  await expect(page.locator('#pre-splash')).toHaveCount(0, { timeout: 20_000 });
  await page.waitForFunction(() => Boolean((window as Window & { __chatCallStore?: unknown }).__chatCallStore));
  await page.evaluate(({ conversationId, callMode }) => {
    const store = (window as Window & { __chatCallStore: { getState: () => any } }).__chatCallStore;
    store.getState().dismissCall();
    store.getState().initiateOutgoingCall({ conversationId, mode: callMode });
    store.getState().activateCall();
  }, { conversationId: CONVERSATION_ID, callMode: mode });
  await expect(page.locator('[data-testid="active-call-view"]')).toBeVisible();
}

for (const viewport of [{ width: 390, height: 844 }, { width: 1440, height: 900 }]) {
  test(`${viewport.width}px call stage removes duplicate avatars and floating panel stays in Rune frame`, async ({ page }, testInfo) => {
    await page.setViewportSize(viewport);
    await seedCallFixture(page);

    await openCall(page, 'voice');
    await expect(page.locator('[data-testid="call-participants"]')).toHaveCount(0);
    await expect(page.locator('[data-testid="call-avatar-lunaris"]')).toHaveCount(0);
    await expect(page.locator('[data-testid="call-avatar-user"]')).toHaveCount(0);
    await expect(page.locator('.cc-active-waveform')).toBeVisible();
    if (viewport.width === 1440 && testInfo.project.name === 'chromium') {
      await page.screenshot({ path: 'docs/reports/evidence/chat-call-visual-fix/voice-no-center-avatar.png', fullPage: true });
    }

    await openCall(page, 'video');
    await expect(page.locator('[data-testid="call-video-stage"]')).toBeVisible();
    await expect(page.locator('.cc-active-video-fallback-avatar')).toHaveCount(0);
    await expect(page.locator('.cc-active-video-fallback-name')).toHaveText('rune');
    await expect(page.getByRole('button', { name: '設定視訊畫面' })).toBeVisible();
    if (viewport.width === 1440 && testInfo.project.name === 'chromium') {
      await page.screenshot({ path: 'docs/reports/evidence/chat-call-visual-fix/video-no-center-avatar.png', fullPage: true });
    }

    await page.evaluate(() => {
      window.history.pushState({}, '', '/settings');
      window.dispatchEvent(new PopStateEvent('popstate'));
    });
    await expect(page).toHaveURL(/\/settings$/);
    const floating = page.locator('[data-testid="global-call-floating"]');
    await expect(floating).toBeVisible();
    await expect(floating.locator('.gcc-floating__media > .identity-avatar')).toHaveCount(0);

    const geometry = await page.evaluate(() => {
      const frame = document.getElementById('app')!.getBoundingClientRect();
      const panel = document.querySelector<HTMLElement>('[data-testid="global-call-floating"]')!.getBoundingClientRect();
      return {
        insideLeft: panel.left >= frame.left,
        insideRight: panel.right <= frame.right + 1,
        insideTop: panel.top >= frame.top,
        insideBottom: panel.bottom <= frame.bottom,
        width: panel.width,
        height: panel.height,
      };
    });
    expect(geometry).toMatchObject({ insideLeft: true, insideRight: true, insideTop: true, insideBottom: true });
    expect(geometry.width).toBeLessThanOrEqual(248);
    expect(geometry.height).toBeLessThanOrEqual(154);

    if (viewport.width === 1440) {
      await page.screenshot({
        path: `docs/reports/evidence/chat-call-visual-fix/after-${testInfo.project.name}.png`,
        fullPage: true,
      });
    }
  });
}
