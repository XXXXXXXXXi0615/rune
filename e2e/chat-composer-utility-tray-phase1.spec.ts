import { expect, test, type Page } from '@playwright/test';
import { prepareInteractiveApp } from './helpers/unlock';

async function seedChat(page: Page, theme: 'light' | 'dark' = 'dark') {
  await page.addInitScript((selectedTheme) => {
    const now = Date.now();
    sessionStorage.setItem('lunartide_auth_unlocked', 'true');
    sessionStorage.setItem('lunartide_session', 'true');
    localStorage.setItem('lunartide_update_seen_version_v1', '2026.06.15');
    localStorage.setItem('lunartide_data', JSON.stringify({
      state: {
        auth: { authEnabled: false, username: '', passwordHash: '', isUnlocked: false },
        theme: selectedTheme,
        language: 'zh-TW',
        userName: '測試',
        profile: { displayName: '測試', status: '', bio: '', avatarInitial: '測', avatarColor: 'user' },
        partner: { id: 'agent-default', name: 'agent', displayName: '智能體', status: '' },
        conversations: [{ id: 'utility-chat', title: '智能體', messages: [], createdAt: now, updatedAt: now }],
        activeConversationId: 'utility-chat',
        messages: [], chatContacts: [], providers: [], aiRoles: {}, mcpConnections: [], memoryEntries: [],
        activityLogs: [], subscriptions: [], agentTools: [], stickerPacks: [],
        aiConfig: { enabled: false, mode: 'proxy', provider: 'openai', model: '', apiKey: '', baseUrl: '', proxyUrl: '', temperature: .7, maxTokens: 2048, topP: 1, reasoningEffort: 'medium', reasoningSummary: 'off', systemPrompt: '', memoryContextEnabled: false, devMockEnabled: false },
        aiConnection: { enabled: false, provider: 'openai', compatibilityMode: 'openai-compatible', baseUrl: '', apiKey: '', model: '', availableModels: [], status: 'not_configured', streamingEnabled: true, thinkingUiEnabled: false, temperature: .7, contextMessageLimit: 20, modelsEndpoint: '', chatEndpoint: '' },
      },
      version: 0,
    }));
  }, theme);
  await page.goto('/chat/utility-chat');
  await prepareInteractiveApp(page);
  await expect(page.locator('.chat-composer-shell')).toBeVisible();
}

function collectRuntimeErrors(page: Page) {
  const consoleErrors: string[] = [];
  const pageErrors: string[] = [];
  page.on('console', (message) => { if (message.type() === 'error') consoleErrors.push(message.text()); });
  page.on('pageerror', (error) => pageErrors.push(String(error)));
  return { consoleErrors, pageErrors };
}

test('utility tray keeps image, sticker and two-level voice navigation', async ({ page }) => {
  const errors = collectRuntimeErrors(page);
  await seedChat(page);

  await expect(page.locator('.tg-btn-plus')).toHaveCount(0);
  await expect(page.getByTestId('composer-microphone')).toHaveCount(0);
  const trigger = page.getByTestId('composer-utility-trigger');
  await trigger.click();
  const tray = page.getByTestId('composer-utility-tray');
  await expect(tray).toBeVisible();
  await expect(tray.getByRole('menuitem')).toHaveText(['圖片', '貼圖', '語音', '通話']);
  await tray.getByRole('menuitem', { name: '語音' }).click();
  await expect(tray).toHaveCount(0);

  const voicePanel = page.getByTestId('voice-mode-sheet');
  await expect(voicePanel).toBeVisible();
  await expect(voicePanel).toContainText('真實錄音');
  await expect(voicePanel).toContainText('用麥克風錄一段語音');
  await expect(voicePanel).toContainText('文字演繹');
  await expect(voicePanel).toContainText('寫一段文字，用聲音演出來');
  await page.keyboard.press('Escape');
  await expect(voicePanel).toHaveCount(0);
  await expect(trigger).toBeFocused();

  await trigger.click();
  await page.locator('[aria-label="Chat messages"]').click({ position: { x: 12, y: 12 } });
  await expect(tray).toHaveCount(0);
  expect(errors.consoleErrors).toEqual([]);
  expect(errors.pageErrors).toEqual([]);
});

test('image and sticker reuse the existing attachment flows', async ({ page }) => {
  const errors = collectRuntimeErrors(page);
  await seedChat(page, 'light');
  const trigger = page.getByTestId('composer-utility-trigger');

  await trigger.click();
  await page.getByTestId('composer-utility-tray').getByRole('menuitem', { name: '圖片' }).click();
  await expect(page.getByRole('dialog', { name: '附件' })).toBeVisible();
  await expect(page.getByRole('heading', { name: '圖片' })).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog', { name: '附件' })).toHaveCount(0);
  await expect(trigger).toBeFocused();

  await trigger.click();
  await page.getByTestId('composer-utility-tray').getByRole('menuitem', { name: '貼圖' }).click();
  await expect(page.getByRole('dialog', { name: '附件' })).toBeVisible();
  await expect(page.getByRole('heading', { name: '貼圖' })).toBeVisible();
  await expect(page.getByPlaceholder('搜尋貼圖')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog', { name: '附件' })).toHaveCount(0);
  expect(errors.consoleErrors).toEqual([]);
  expect(errors.pageErrors).toEqual([]);
});

test('text send remains intact and 390px utility layers do not move or overflow the composer', async ({ page, browserName }) => {
  const errors = collectRuntimeErrors(page);
  await page.setViewportSize({ width: 390, height: 844 });
  await seedChat(page);

  const composer = page.locator('.tg-composer');
  await page.getByRole('textbox', { name: '輸入訊息' }).fill('utility tray 文字送出');
  const send = page.getByTestId('composer-send');
  await expect(send).toBeEnabled();
  await send.click();
  await expect(page.locator('.message-bubble', { hasText: 'utility tray 文字送出' })).toBeVisible();
  await expect(page.locator('.toast.visible')).toHaveCount(0, { timeout: 8_000 });

  const before = await composer.boundingBox();
  await page.getByTestId('composer-utility-trigger').click();
  const tray = page.getByTestId('composer-utility-tray');
  await expect(tray).toBeVisible();
  const trayBox = await tray.boundingBox();
  const after = await composer.boundingBox();
  expect(before).not.toBeNull();
  expect(after).not.toBeNull();
  expect(after!.width).toBe(before!.width);
  expect(after!.height).toBe(before!.height);
  expect(Math.abs(after!.y - before!.y)).toBeLessThanOrEqual(2);
  expect(trayBox).not.toBeNull();
  expect(trayBox!.y + trayBox!.height).toBeLessThanOrEqual(after!.y + 1);
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
  await page.screenshot({ path: `test-results/chat-composer-utility-tray-phase1/390-utility-${browserName}.png`, fullPage: true });

  await tray.getByRole('menuitem', { name: '語音' }).click();
  await expect(page.getByTestId('voice-mode-sheet')).toBeVisible();
  await page.screenshot({ path: `test-results/chat-composer-utility-tray-phase1/390-voice-${browserName}.png`, fullPage: true });
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
  expect(errors.consoleErrors).toEqual([]);
  expect(errors.pageErrors).toEqual([]);
});
