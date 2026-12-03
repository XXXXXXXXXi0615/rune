import { expect, test, type Page } from '@playwright/test';

async function seed(page: Page, kind: 'direct' | 'group' = 'direct') {
  await page.addInitScript(({ kind }) => {
    const now = Date.now();
    const messages = [
      { id: 'source', sender: 'me', type: 'text', content: '要被刪除的正文', time: new Date(now - 1000).toISOString(), status: 'sent', controlSource: 'user' },
      { id: 'reply', sender: 'assistant', type: 'text', content: '保留的回覆', time: new Date(now).toISOString(), status: 'sent', controlSource: 'ai', replyTo: { id: 'source', senderName: '我', textPreview: '要被刪除的正文' } },
    ];
    localStorage.setItem('lunartide_data', JSON.stringify({ state: {
      auth: { authEnabled: false, username: '', passwordHash: '', isUnlocked: false },
      theme: 'light', language: 'zh-TW', userName: '測試',
      profile: { displayName: '測試', status: '', bio: '', avatarInitial: '測', avatarColor: 'user' },
      partner: { name: '智能體' },
      conversations: [{ id: 'cleanup-chat', title: '清理測試', kind, messages, createdAt: now, updatedAt: now, participants: kind === 'group' ? [{ id: 'self', name: '測試', controlMode: 'user', isSelf: true }] : [] }],
      activeConversationId: 'cleanup-chat', messages: [...messages], providers: [], aiRoles: {}, memoryEntries: [], todos: [], activityLogs: [], subscriptions: [], agentTools: [], aiPrompting: { worldBookEntries: [] },
    }, version: 2 }));
    sessionStorage.setItem('lunartide_auth_unlocked', 'true');
    sessionStorage.setItem('lunartide_session', 'true');
    localStorage.setItem('lunartide_update_seen_version_v1', '2026.06.15');
    window.addEventListener('unhandledrejection', (event) => console.error('unhandledrejection', event.reason));
  }, { kind });
  await page.goto('/chat/cleanup-chat');
  await page.waitForSelector('#pre-splash', { state: 'detached' });
  await expect(page.locator('#msg-source').getByText('要被刪除的正文')).toBeVisible();
}

function collectErrors(page: Page) {
  const errors: string[] = [];
  page.on('console', message => { if (message.type() === 'error') errors.push(`console:${message.text()}`); });
  page.on('pageerror', error => errors.push(`pageerror:${error.message}`));
  return errors;
}

test('desktop compact menu removes legacy actions and self deletion survives reload', async ({ page }) => {
  const errors = collectErrors(page);
  await seed(page);
  await page.locator('#msg-source').click({ button: 'right' });
  const menu = page.getByRole('menu', { name: '訊息操作' });
  await expect(menu).toBeVisible();
  await expect(menu).not.toContainText(/表情|撤回|封存/);
  await menu.getByRole('button', { name: '刪除訊息' }).click();
  const dialog = page.getByRole('dialog', { name: '刪除訊息' });
  await expect(dialog.getByRole('button', { name: '刪除', exact: true })).toBeDisabled();
  await dialog.getByLabel('僅為我刪除').check();
  await dialog.getByRole('button', { name: '刪除', exact: true }).click();
  await expect(page.locator('#msg-source')).toHaveCount(0);
  await expect(page.getByText('原訊息已刪除')).toBeVisible();
  await page.reload();
  await expect(page.locator('#msg-source')).toHaveCount(0);
  expect(errors).toEqual([]);
});

test('390px uses a bottom sheet and group copy says all people', async ({ page }) => {
  const errors = collectErrors(page);
  await page.setViewportSize({ width: 390, height: 844 });
  await seed(page, 'group');
  await page.locator('#msg-source').dispatchEvent('contextmenu');
  const menu = page.getByRole('menu', { name: '訊息操作' });
  await expect(menu).toBeVisible();
  const geometry = await menu.evaluate(element => ({ bottom: Math.round(element.getBoundingClientRect().bottom), viewport: innerHeight, overflow: document.documentElement.scrollWidth > innerWidth }));
  expect(Math.abs(geometry.bottom - geometry.viewport)).toBeLessThanOrEqual(4);
  expect(geometry.overflow).toBe(false);
  await menu.getByRole('button', { name: '刪除訊息' }).click();
  const dialog = page.getByRole('dialog', { name: '刪除訊息' });
  await expect(dialog.getByLabel('為所有人刪除')).toBeVisible();
  await dialog.getByLabel('為所有人刪除').check();
  await dialog.getByRole('button', { name: '刪除', exact: true }).click();
  await page.reload();
  await expect(page.locator('#msg-source')).toHaveCount(0);
  expect(errors).toEqual([]);
});
