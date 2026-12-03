import { expect, test, type Page } from '@playwright/test';

async function prepare(page: Page) {
  await page.addInitScript(() => {
    sessionStorage.setItem('lunartide_auth_unlocked', 'true');
    sessionStorage.setItem('lunartide_session', 'true');
    const now = Date.now();
    localStorage.setItem('lunartide_data', JSON.stringify({ state: {
      auth: { authEnabled: false, username: '', passwordHash: '', isUnlocked: false },
      theme: 'light', language: 'zh-TW', userName: '測試',
      profile: { displayName: '測試', status: '', bio: '', avatarInitial: '測', avatarColor: 'user' },
      partner: { id: 'agent-default', name: 'agent', displayName: '智能體', status: '' },
      conversations: [{ id: 'voice-runtime', title: '智能體', messages: [], createdAt: now, updatedAt: now }],
      activeConversationId: 'voice-runtime', messages: [], chatContacts: [], memoryEntries: [], activityLogs: [], subscriptions: [], agentTools: [],
      providers: [{ id: 'e2e-provider', name: 'E2E Local', type: 'custom', baseUrl: 'http://127.0.0.1:9/v1', apiKey: 'test-only', model: 'e2e-model', enabled: true, isDefault: true, streamingEnabled: true, thinkingUiEnabled: true, temperature: 0.7, maxTokens: 512, contextMessageLimit: 8, modelsEndpoint: '', chatEndpoint: '', connectionStatus: 'connected', createdAt: now, updatedAt: now }],
      aiRoles: { chat: { providerId: 'e2e-provider', model: 'e2e-model', temperature: 0.7, maxTokens: 512, contextWindow: 8, streaming: true, thinkingUi: true } },
    }, version: 0 }));
    localStorage.setItem('lunartide_update_seen_version_v1', '2026.06.15');
  });
  await page.goto('/chat/voice-runtime');
  await expect(page.locator('[data-testid="app-boot-splash"]')).toHaveCount(0, { timeout: 15_000 });
  await expect(page.locator('.chat-composer')).toBeVisible();
  const start = page.getByRole('button', { name: '開始新對話' });
  if (await start.isVisible().catch(() => false)) {
    await start.focus();
    await start.press('Enter');
  }
  await expect(page.getByTestId('composer-utility-trigger')).toBeEnabled();
}

async function startRecording(page: Page) {
  await page.getByTestId('composer-utility-trigger').click();
  await page.getByTestId('composer-utility-tray').getByRole('menuitem', { name: '語音' }).click();
  await page.getByTestId('voice-mode-sheet').getByRole('menuitem', { name: /真實錄音/ }).click();
  await expect(page.locator('.chat-voice-recording')).toBeVisible();
  await expect(page.getByTestId('lunartide-thinking-orb').first()).toHaveAttribute('data-activity', 'listening');
}

async function openActivityAppearance(page: Page) {
  await page.goto('/settings/chat/activity');
  await expect(page).toHaveURL(/\/settings\/appearance\/wallpaper#motion$/);
  return page.getByTestId('appearance-activity-settings');
}

test('observable voice activity owns one canvas and cleans up on route change', async ({ page }) => {
  const consoleErrors: string[] = [];
  const pageErrors: string[] = [];
  page.on('console', (message) => { if (message.type() === 'error') consoleErrors.push(message.text()); });
  page.on('pageerror', (error) => pageErrors.push(String(error)));
  await prepare(page);
  await startRecording(page);
  await expect(page.locator('canvas')).toHaveCount(1);
  await page.screenshot({ path: 'screenshots/thinking-orbs-desktop.png', fullPage: true });

  await openActivityAppearance(page);
  await expect(page.getByTestId('lunartide-thinking-orb')).toHaveCount(0);
  await expect(page.locator('canvas')).toHaveCount(0);
  expect(consoleErrors).toEqual([]);
  expect(pageErrors).toEqual([]);
});

test('Appearance controls retain animation, label and reduced-motion runtime effects', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.route('http://127.0.0.1:9/**', async (route) => {
    await new Promise<void>((resolve) => setTimeout(resolve, 5_000));
    await route.fulfill({ status: 200, contentType: 'text/event-stream', body: 'data: {"choices":[{"delta":{"content":"完成"}}]}\n\ndata: [DONE]\n\n' });
  });
  await prepare(page);

  const startRequest = async () => {
    await expect(page.locator('[data-testid="app-boot-splash"]')).toHaveCount(0, { timeout: 15_000 });
    const start = page.getByRole('button', { name: '開始新對話' });
    if (await start.isVisible().catch(() => false)) await start.press('Enter');
    await expect(page.getByTestId('composer-utility-trigger')).toBeEnabled();
    const textbox = page.getByRole('textbox', { name: '輸入訊息' });
    await textbox.fill('檢查活動顯示');
    await expect(textbox).toHaveValue('檢查活動顯示');
    const send = page.getByRole('button', { name: '發送' });
    await expect(send).toBeEnabled();
    await send.click();
    const activityRow = page.getByTestId('chat-agent-activity-row');
    await expect(activityRow).toBeVisible();
    return activityRow.getByTestId('lunartide-thinking-orb');
  };

  let settings = await openActivityAppearance(page);
  await expect(page.getByText('思考動畫', { exact: true })).toHaveCount(0);
  await settings.getByRole('combobox', { name: '減少動畫' }).selectOption('off');

  await page.goto('/chat/voice-runtime');
  await expect(page.locator('.chat-composer')).toBeVisible();
  let orb = await startRequest();
  await expect(orb).toHaveAttribute('data-paused', 'false');
  await expect(orb.locator('.lunartide-thinking-orb__label')).toBeVisible();

  settings = await openActivityAppearance(page);
  await settings.getByRole('switch', { name: 'AI 活動動畫' }).click();
  await settings.getByRole('switch', { name: '顯示狀態文字' }).click();
  await page.goto('/chat/voice-runtime');
  await expect(page.locator('.chat-composer')).toBeVisible();
  orb = await startRequest();
  await expect(orb).toHaveAttribute('data-paused', 'true');
  await expect(orb.locator('.lunartide-thinking-orb__label')).toHaveCount(0);

  settings = await openActivityAppearance(page);
  await settings.getByRole('switch', { name: 'AI 活動動畫' }).click();
  await settings.getByRole('combobox', { name: '減少動畫' }).selectOption('on');
  await page.goto('/chat/voice-runtime');
  await expect(page.locator('.chat-composer')).toBeVisible();
  orb = await startRequest();
  await expect(orb).toHaveAttribute('data-paused', 'true');
});

test('a real chat request owns one pre-response orb and clears it after streaming starts', async ({ page }) => {
  await page.route('http://127.0.0.1:9/**', async (route) => {
    await new Promise<void>((resolve) => setTimeout(resolve, 450));
    await route.fulfill({
      status: 200,
      contentType: 'text/event-stream',
      body: 'data: {"choices":[{"delta":{"content":"潮汐已回覆"}}]}\n\ndata: [DONE]\n\n',
    });
  });
  await prepare(page);
  await page.getByRole('textbox', { name: '輸入訊息' }).fill('測試活動狀態');
  await page.getByRole('button', { name: '發送' }).click();
  const activityRow = page.getByTestId('chat-agent-activity-row');
  await expect(activityRow).toBeVisible();
  await expect(activityRow.getByTestId('lunartide-thinking-orb')).toHaveCount(1);
  await expect(page.locator('canvas')).toHaveCount(1);
  await expect(page.locator('.message-bubble', { hasText: '潮汐已回覆' })).toBeVisible({ timeout: 10_000 });
  await expect(activityRow).toHaveCount(0);
});

test('390px and reduced motion keep the observable status static and contained', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.emulateMedia({ reducedMotion: 'reduce', colorScheme: 'dark' });
  await prepare(page);
  await startRecording(page);
  const orb = page.getByTestId('lunartide-thinking-orb');
  await expect(orb).toHaveAttribute('data-paused', 'true');
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
  await page.screenshot({ path: 'screenshots/thinking-orbs-390-dark-reduced.png', fullPage: true });
});
