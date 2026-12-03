import { expect, test, type ConsoleMessage, type Page } from '@playwright/test';

const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=', 'base64');

function identity(id: string, kind: 'user' | 'ai', displayName: string) {
  const now = Date.now();
  return { id, kind, displayName, avatarVariants: [], defaultAvatarVariantId: '', bio: '', personaPrompt: '', mentionAliases: [id], allowManualSpeaking: true, archived: false, createdAt: now, updatedAt: now };
}

function conversation(id: string, title: string) {
  const now = Date.now();
  return { id, kind: 'direct', type: 'direct', title, messages: [], createdAt: now, updatedAt: now, participantIds: ['self', 'lunaris'] };
}

async function seed(page: Page) {
  const now = Date.now();
  const identities = [identity('self', 'user', '我'), identity('lunaris', 'ai', 'LUNARIS'), identity('clawd', 'ai', 'CLAWD')];
  const group = {
    id: 'legacy-solo', kind: 'group', type: 'group', title: '一个人的潮汐', customTitle: '一个人的潮汐', messages: [], createdAt: now, updatedAt: now,
    participantIds: ['self'], participants: [{ id: 'self', name: '我', controlMode: 'user', isSelf: true }],
    currentSpeakerParticipantId: 'self', replyPolicy: 'mention', muted: false, savedToContacts: true,
  };
  const conversations = [group, conversation('direct-1', '对话一'), conversation('direct-2', '对话二'), conversation('direct-3', '对话三'), conversation('direct-4', '对话四')];
  await page.addInitScript(({ identities: identityPayload, conversations: conversationPayload }) => {
    if (!localStorage.getItem('lunartide-identities')) localStorage.setItem('lunartide-identities', JSON.stringify({ state: { identities: identityPayload }, version: 0 }));
    if (!localStorage.getItem('lunartide_data')) localStorage.setItem('lunartide_data', JSON.stringify({ state: {
      auth: { authEnabled: true, username: '测试', passwordHash: 'test', isUnlocked: false },
      profile: { displayName: '测试', avatarInitial: '测', avatarColor: 'user' }, partner: { name: 'LUNARIS', avatarInitial: 'L', avatarColor: 'char' },
      conversations: conversationPayload, activeConversationId: 'legacy-solo', messages: [], userName: '测试',
    }, version: 0 }));
    sessionStorage.setItem('lunartide_auth_unlocked', 'true');
  }, { identities, conversations });
}

function monitor(page: Page) {
  const consoleErrors: string[] = [];
  const pageErrors: string[] = [];
  const unhandled: string[] = [];
  page.on('console', (message: ConsoleMessage) => { if (message.type() === 'error') consoleErrors.push(message.text()); });
  page.on('pageerror', (error) => pageErrors.push(String(error)));
  page.on('console', (message) => { if (message.text().includes('unhandledrejection')) unhandled.push(message.text()); });
  return { consoleErrors, pageErrors, unhandled };
}

async function dismissUpdateCenter(page: Page) {
  const close = page.locator('[aria-label="关闭更新公告"], [aria-label="關閉更新公告"]');
  if (await close.count()) await close.first().click();
}

test('creates a role from a legacy one-member group and restores it after refresh', async ({ page }) => {
  const runtime = monitor(page);
  await seed(page);
  await page.goto('/chat/legacy-solo');
  await dismissUpdateCenter(page);
  await page.locator('.cw-pill-actions button[aria-label="更多"]').click();
  const drawer = page.locator('.mc-group-drawer');
  await expect(drawer).toBeVisible();
  await expect(drawer).toContainText('目前只有你在這個群聊裡');
  await expect(drawer).toContainText('加入至少一位角色後，才會開始群聊互動。');
  await page.screenshot({ path: 'e2e-screenshots/chat-identity-solo-guide.png' });

  await drawer.getByRole('button', { name: '建立角色', exact: true }).first().click();
  const editor = page.locator('.gc-identity-editor');
  await expect(editor).toBeVisible();
  await editor.locator('input[type="file"]').setInputFiles({ name: 'role.png', mimeType: 'image/png', buffer: PNG });
  await editor.getByLabel('顯示名稱').fill('潮汐新星');
  await editor.getByLabel('AI 角色').check();
  await editor.getByRole('button', { name: /AI 進階設定/ }).click();
  await editor.getByLabel('Persona prompt').fill('温和而清楚');
  await editor.getByLabel('语气').fill('简洁');
  await page.screenshot({ path: 'e2e-screenshots/chat-identity-editor-advanced.png' });
  await editor.getByRole('button', { name: '建立並加入群聊' }).click();

  await expect(editor).toBeHidden();
  // Phase 1 closure item 2: member count and capacity are separate labelled rows.
  await expect(drawer.locator('.gc-members-stat').nth(0)).toContainText('2 位');
  await expect(drawer.locator('.gc-member-row', { hasText: '潮汐新星' })).toBeVisible();
  const persistedAfterJoin = await page.evaluate(() => localStorage.getItem('lunartide_data') || '');
  expect(persistedAfterJoin).toContain('潮汐新星');
  await page.screenshot({ path: 'e2e-screenshots/chat-identity-member-added.png' });
  expect(await page.evaluate(() => localStorage.getItem('lunartide-identities') || '')).not.toContain('data:image/');
  expect(await page.evaluate(() => localStorage.getItem('lunartide_data') || '')).not.toContain('data:image/');

  await drawer.locator('.mc-icon-button[aria-label="关闭"], .mc-icon-button[aria-label="關閉"]').click();
  await expect(page.locator('.cw-pill-header .group-avatar-collage.count-2')).toBeVisible();
  await page.reload();
  await dismissUpdateCenter(page);
  await expect(page.locator('.cw-pill-header .group-avatar-collage.count-2')).toBeVisible();
  await page.locator('.current-speaker-trigger').click();
  await expect(page.locator('.mc-speaker-sheet')).toContainText('潮汐新星');
  expect(runtime.consoleErrors.filter((item) => !item.includes('favicon'))).toEqual([]);
  expect(runtime.pageErrors).toEqual([]);
  expect(runtime.unhandled).toEqual([]);
});

test('batch toolbar uses two rows and clears selection state', async ({ page }) => {
  const runtime = monitor(page);
  await seed(page);
  await page.goto('/chat/legacy-solo');
  await dismissUpdateCenter(page);
  await page.getByRole('button', { name: '管理對話' }).click();
  const cards = page.locator('.conv-card');
  for (let index = 0; index < 4; index += 1) await cards.nth(index).click();
  const toolbar = page.locator('.conv-selection-bar');
  await expect(toolbar.locator('.conv-selection-row')).toHaveCount(2);
  await expect(toolbar).toContainText('已選 4 個');
  await expect(toolbar.getByRole('button', { name: '刪除 4 個' })).toBeEnabled();
  await expect(page.locator('.cw-sidebar-bottom')).toHaveCount(0);
  await page.screenshot({ path: 'e2e-screenshots/chat-identity-batch-toolbar.png' });
  await toolbar.getByRole('button', { name: '取消' }).click();
  await expect(page.locator('.conv-card.selected')).toHaveCount(0);
  await expect(page.locator('.cw-sidebar-bottom')).toBeVisible();
  expect(runtime.consoleErrors).toEqual([]);
  expect(runtime.pageErrors).toEqual([]);
});

test('mobile role editor and batch toolbar do not overflow', async ({ page }) => {
  const runtime = monitor(page);
  await page.setViewportSize({ width: 390, height: 844 });
  await seed(page);
  await page.goto('/chat/legacy-solo');
  await dismissUpdateCenter(page);
  await page.locator('.cw-pill-header .cw-pill-button').first().click();
  await page.locator('.conv-card', { hasText: '一个人的潮汐' }).click();
  await page.locator('.cw-pill-actions button[aria-label="更多"]').click();
  await page.locator('.gc-one-member-guide').getByRole('button', { name: '建立角色' }).click();
  await expect(page.locator('.gc-identity-editor')).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
  await page.screenshot({ path: 'e2e-screenshots/chat-identity-editor-390.png' });
  await page.locator('.gc-identity-editor .mc-icon-button').click();
  await page.locator('.mc-group-drawer .mc-icon-button').click();
  await page.locator('.cw-pill-header .cw-pill-button').first().click();
  await page.getByRole('button', { name: '管理對話' }).click();
  await expect(page.locator('.conv-selection-row')).toHaveCount(2);
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
  await page.screenshot({ path: 'e2e-screenshots/chat-identity-batch-390.png' });
  expect(runtime.consoleErrors).toEqual([]);
  expect(runtime.pageErrors).toEqual([]);
});
