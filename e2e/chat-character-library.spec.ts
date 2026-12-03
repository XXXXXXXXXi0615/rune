import { expect, test, type Page } from '@playwright/test';

export async function seedCharacterChat(page: Page) {
  await page.addInitScript(() => { const now = Date.now(); const message = { id: 'm1', sender: 'me', time: new Date(now).toISOString(), status: 'read', type: 'text', content: '歷史訊息' }; localStorage.setItem('lunartide_data', JSON.stringify({ state: { auth: { authEnabled: false }, profile: { displayName: 'shuri', status: '', bio: '', avatarInitial: 'S', avatarColor: 'user' }, partner: { name: 'LUNARIS', avatarInitial: 'L' }, conversations: [{ id: 'legacy', title: 'LUNARIS', messages: [message], createdAt: now, updatedAt: now }], activeConversationId: 'legacy', providers: [], aiRoles: {}, chatContacts: [], aiConfig: { enabled: false }, memoryEntries: [], activityLogs: [], subscriptions: [], agentTools: [], aiPrompting: { worldBookEntries: [] } }, version: 0 })); localStorage.removeItem('lunartide-character-library-v1'); sessionStorage.setItem('lunartide_auth_unlocked', 'true'); sessionStorage.setItem('lunartide_session', 'true'); localStorage.setItem('lunartide_update_seen_version_v1', '2026.06.15'); });
}

async function openLibrary(page: Page) { await seedCharacterChat(page); await page.goto('/chat/legacy'); await page.getByRole('button', { name: /查看角色：LUNARIS/ }).click(); await expect(page.getByRole('dialog', { name: '角色 Quick Card' })).toBeVisible(); await page.getByRole('button', { name: '查看角色卡' }).click(); await expect(page.getByRole('dialog', { name: '角色庫' })).toBeVisible(); }

test('library creates a second character, filters metadata and starts a referenced direct chat', async ({ page }) => {
  const errors: string[] = []; page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); }); page.on('pageerror', (e) => errors.push(String(e)));
  await openLibrary(page);
  await expect(page.locator('.character-card', { hasText: 'LUNARIS' }).getByRole('button', { name: '刪除' })).toBeDisabled();
  await page.getByRole('button', { name: '新增角色' }).click();
  await page.getByLabel('名稱', { exact: true }).fill('MIRA'); await page.getByLabel('簡短身份').fill('共讀與創作夥伴'); await page.locator('.character-editor select').selectOption('creative'); await page.getByLabel('標籤（逗號分隔）').fill('共讀, 創作');
  await page.screenshot({ path: 'e2e/screenshots/chat-character-editor.png' });
  await page.getByRole('button', { name: '保存角色' }).click();
  await expect(page.locator('.character-card', { hasText: 'MIRA' })).toBeVisible();
  await page.getByLabel('資料夾篩選').selectOption('creative'); await page.getByLabel('標籤篩選').selectOption('共讀'); await expect(page.locator('.character-card')).toHaveCount(1);
  await page.screenshot({ path: 'e2e/screenshots/chat-character-library-desktop.png' });
  await page.locator('.character-card', { hasText: 'MIRA' }).getByRole('button', { name: '開始私聊' }).click();
  await expect(page.getByRole('button', { name: '查看角色：MIRA' })).toBeVisible();
  const state = await page.evaluate(() => JSON.parse(localStorage.getItem('lunartide_data') || '{}').state);
  expect(state.conversations.find((item: { id: string }) => item.id === state.activeConversationId).characterIds).toHaveLength(1);
  expect(errors).toEqual([]);
});

test('cancel keeps the persisted character unchanged and migration preserves counts', async ({ page }) => {
  await openLibrary(page); const before = await page.evaluate(() => { const state = JSON.parse(localStorage.getItem('lunartide_data') || '{}').state; return { conversations: state.conversations.length, messages: state.conversations.reduce((n: number, item: { messages: unknown[] }) => n + item.messages.length, 0) }; });
  await page.locator('.character-card', { hasText: 'LUNARIS' }).getByRole('button', { name: '編輯' }).click(); await page.getByLabel('名稱', { exact: true }).fill('不應保存'); page.once('dialog', (dialog) => dialog.accept()); await page.getByRole('button', { name: '取消編輯' }).click(); await expect(page.locator('.character-card', { hasText: 'LUNARIS' })).toBeVisible();
  const after = await page.evaluate(() => { const state = JSON.parse(localStorage.getItem('lunartide_data') || '{}').state; return { conversations: state.conversations.length, messages: state.conversations.reduce((n: number, item: { messages: unknown[] }) => n + item.messages.length, 0) }; }); expect(after).toEqual(before); expect(after).toEqual({ conversations: 1, messages: 1 });
});
