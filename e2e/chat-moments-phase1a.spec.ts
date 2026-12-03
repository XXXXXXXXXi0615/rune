import { expect, test, type Page } from '@playwright/test';

type RuntimeErrors = {
  consoleErrors: string[];
  pageErrors: string[];
};

function trackRuntimeErrors(page: Page): RuntimeErrors {
  const errors: RuntimeErrors = { consoleErrors: [], pageErrors: [] };
  page.on('console', (message) => {
    if (message.type() === 'error') errors.consoleErrors.push(message.text());
  });
  page.on('pageerror', (error) => errors.pageErrors.push(error.message));
  return errors;
}

async function seedChat(page: Page, theme: 'light' | 'dark' = 'light') {
  await page.addInitScript(({ selectedTheme }) => {
    const now = Date.now();
    localStorage.setItem('lunartide_data', JSON.stringify({
      state: {
        auth: { authEnabled: false, username: '', passwordHash: '', isUnlocked: false },
        theme: selectedTheme,
        language: 'zh-TW',
        userName: '測試使用者',
        profile: { displayName: '測試使用者', status: '', bio: '', avatarInitial: '測', avatarColor: 'user' },
        partner: { id: 'agent-default', name: 'agent', displayName: '智能體', status: '', avatarInitial: '智', avatarColor: 'char' },
        conversations: [{ id: 'phase1a-chat', title: '路由驗證', kind: 'private', messages: [], createdAt: now, updatedAt: now }],
        activeConversationId: 'phase1a-chat',
        messages: [], chatContacts: [], providers: [], aiRoles: {}, mcpConnections: [],
        memoryEntries: [], activityLogs: [], subscriptions: [], agentTools: [],
        aiPrompting: { worldBookEntries: [] },
      },
      version: 0,
    }));
    sessionStorage.setItem('lunartide_auth_unlocked', 'true');
    sessionStorage.setItem('lunartide_session', 'true');
    localStorage.setItem('lunartide_update_seen_version_v1', '2026.06.15');
  }, { selectedTheme: theme });
}

async function gotoReady(page: Page, path: string, theme: 'light' | 'dark' = 'light') {
  await seedChat(page, theme);
  await page.goto(path);
  await expect(page.locator('#pre-splash')).toHaveCount(0, { timeout: 15_000 });
  const updateCenter = page.locator('.update-center-backdrop');
  if (await updateCenter.isVisible().catch(() => false)) {
    await page.getByRole('button', { name: '關閉更新公告' }).click();
  }
  await expect(page.getByTestId('app-shell-ready')).toBeVisible();
}

function expectClean(errors: RuntimeErrors) {
  expect(errors.consoleErrors).toEqual([]);
  expect(errors.pageErrors).toEqual([]);
}

test('route precedence and browser history keep Moments outside conversation ownership', async ({ page }) => {
  const errors = trackRuntimeErrors(page);
  await gotoReady(page, '/chat');

  await expect(page.locator('[data-chat-landing-section="messages"]')).toBeVisible();
  await expect(page.getByRole('link', { name: '訊息' })).toHaveAttribute('aria-current', 'page');
  await expect(page.getByRole('button', { name: '新建私聊' })).toBeVisible();
  await expect(page.locator('.chat-inbox-view').getByRole('button', { name: '建立群聊' })).toHaveCount(0);
  await expect(page.getByPlaceholder('搜尋聊天')).toBeVisible();
  await expect(page.getByText('路由驗證', { exact: true })).toBeVisible();

  await page.getByRole('link', { name: '朋友圈' }).click();
  await expect(page).toHaveURL(/\/chat\/moments$/);
  await expect(page.locator('[data-chat-landing-section="moments"]')).toBeVisible();
  await expect(page.locator('#chat-view')).toHaveCount(0);
  await expect(page.locator('[data-tab-id="chat"]')).toHaveAttribute('aria-current', 'page');

  await page.goBack();
  await expect(page.locator('[data-chat-landing-section="messages"]')).toBeVisible();
  await page.goForward();
  await expect(page.locator('[data-chat-landing-section="moments"]')).toBeVisible();

  await page.goto('/chat/moments/test-post');
  await expect(page.getByTestId('moment-detail-not-found')).toHaveAttribute('data-moment-post-id', 'test-post');
  await expect(page.locator('#chat-view')).toHaveCount(0);
  await expect(page.locator('[data-tab-id="chat"]')).toHaveAttribute('aria-current', 'page');
  await expect(page.locator('.mobile-tab-bar')).toBeVisible();

  await page.goto('/chat/phase1a-chat');
  await expect(page.locator('#chat-view')).toBeVisible();
  await expect(page.locator('.app--chat-detail')).toBeVisible();
  await expect(page.locator('.mobile-tab-bar')).toHaveCount(0);
  expectClean(errors);
});

const viewportMatrix = [
  { name: '360x800', width: 360, height: 800 },
  { name: '390x844', width: 390, height: 844 },
  { name: '430x932', width: 430, height: 932 },
  { name: '1440x900', width: 1440, height: 900 },
] as const;

for (const viewport of viewportMatrix) {
  for (const theme of ['light', 'dark'] as const) {
    test(`${viewport.name} ${theme}: Dock, sole scroll owner and geometry stay valid`, async ({ page }) => {
      const errors = trackRuntimeErrors(page);
      await page.setViewportSize({ width: viewport.width, height: viewport.height });
      await gotoReady(page, '/chat/moments', theme);

      await expect(page.locator('[data-chat-landing-section="moments"]')).toBeVisible();
      await expect(page.getByRole('link', { name: '朋友圈' })).toHaveAttribute('aria-current', 'page');
      await expect(page.locator('[data-tab-id="chat"]')).toHaveAttribute('aria-current', 'page');
      await expect(page.locator('.mobile-tab-bar')).toBeVisible();

      const geometry = await page.evaluate(() => {
        const app = document.querySelector<HTMLElement>('#app')!;
        const main = document.querySelector<HTMLElement>('.app-main')!;
        const descendants = [...document.querySelectorAll<HTMLElement>('.chat-landing-page, .moments-feed, .moments-empty-state')];
        return {
          viewportWidth: document.documentElement.clientWidth,
          documentScrollWidth: document.documentElement.scrollWidth,
          appWidth: app.getBoundingClientRect().width,
          appLeft: app.getBoundingClientRect().left,
          mainOverflowY: getComputedStyle(main).overflowY,
          nestedVerticalScrollers: descendants.filter((node) => ['auto', 'scroll'].includes(getComputedStyle(node).overflowY)).map((node) => node.className),
        };
      });

      expect(geometry.documentScrollWidth).toBeLessThanOrEqual(geometry.viewportWidth);
      expect(geometry.mainOverflowY).toBe('auto');
      expect(geometry.nestedVerticalScrollers).toEqual([]);
      if (viewport.width === 1440) {
        expect(geometry.appWidth).toBe(430);
        expect(Math.abs(geometry.appLeft - 505)).toBeLessThanOrEqual(1);
      }

      await page.locator('.app-main').evaluate((main) => { main.scrollTop = main.scrollHeight; });
      const cta = await page.getByRole('button', { name: '發一條動態' }).boundingBox();
      const dock = await page.locator('.mobile-tab-bar').boundingBox();
      expect(cta).not.toBeNull();
      expect(dock).not.toBeNull();
      expect(cta!.y + cta!.height).toBeLessThanOrEqual(dock!.y);
      expectClean(errors);
    });
  }
}
