import { expect, test, type Page } from '@playwright/test';

const CONVERSATION_ID = 'post-reply-state';
const SECOND_CONVERSATION_ID = 'post-reply-other';
type RuntimeErrors = { consoleErrors: string[]; pageErrors: string[] };

function collectRuntimeErrors(page: Page): RuntimeErrors {
  const result: RuntimeErrors = { consoleErrors: [], pageErrors: [] };
  page.on('console', (message) => { if (message.type() === 'error') result.consoleErrors.push(message.text()); });
  page.on('pageerror', (error) => result.pageErrors.push(error.message));
  return result;
}

async function seed(page: Page, options: { continuous?: boolean; theme?: 'light' | 'dark'; reducedMotion?: boolean } = {}) {
  const continuous = options.continuous ?? false;
  if (options.reducedMotion) await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.addInitScript(({ conversationId, secondConversationId, continuousMessages, theme }) => {
    const now = Date.now();
    localStorage.setItem('lunartide_data', JSON.stringify({ state: {
      auth: { authEnabled: false }, theme, language: 'zh-TW', userName: '測試',
      profile: { displayName: '測試', avatarInitial: '測', avatarColor: 'user' },
      partner: { name: 'Rune', displayName: 'Rune', avatarInitial: 'R' },
      conversations: [
        { id: conversationId, title: 'Rune', kind: 'direct', messages: [], createdAt: now, updatedAt: now },
        { id: secondConversationId, title: '另一段對話', kind: 'direct', messages: [], createdAt: now, updatedAt: now },
      ], activeConversationId: conversationId,
      providers: [{ id: 'state-card-provider', name: 'State Card Fixture', type: 'custom', baseUrl: 'http://state-card.test/v1', apiKey: 'test-only', model: 'fixture', enabled: true, isDefault: true, streamingEnabled: true, thinkingUiEnabled: true, temperature: .7, maxTokens: 256, contextMessageLimit: 8, modelsEndpoint: '', chatEndpoint: '', connectionStatus: 'connected', createdAt: now, updatedAt: now }],
      aiRoles: { chat: { providerId: 'state-card-provider', model: 'fixture', temperature: .7, maxTokens: 256, contextWindow: 8, streaming: true, thinkingUi: true } },
      chatSettings: { continuousMessages, burstDelay: 50 }, messages: [], chatContacts: [], mcpConnections: [], memoryEntries: [], activityLogs: [], subscriptions: [], agentTools: [], aiPrompting: { worldBookEntries: [] },
      aiConfig: { enabled: true, memoryContextEnabled: false, systemPrompt: '' }, agentRuntimeLogs: [],
    }, version: 0 }));
    sessionStorage.setItem('lunartide_auth_unlocked', 'true'); sessionStorage.setItem('lunartide_session', 'true');
    localStorage.setItem('lunartide_update_seen_version_v1', '2026.06.15');
    window.addEventListener('unhandledrejection', (event) => console.error('unhandledrejection', event.reason));
  }, { conversationId: CONVERSATION_ID, secondConversationId: SECOND_CONVERSATION_ID, continuousMessages: continuous, theme: options.theme ?? 'light' });
  await page.route('http://state-card.test/**', async (route) => {
    const content = continuous ? '先把事情的所有權看清楚，再一步一步慢慢處理。\n\n這裡不需要多長一份重複而且難以維護的狀態。\n\n我會安靜陪你把最後這個小切片穩穩收好。' : '我看見了，先別急。';
    await route.fulfill({ status: 200, contentType: 'text/event-stream', body: `data: ${JSON.stringify({ choices: [{ delta: { content } }] })}\n\ndata: [DONE]\n\n` });
  });
  await page.goto(`/chat/${CONVERSATION_ID}`);
  await expect(page.locator('#pre-splash')).toHaveCount(0, { timeout: 20_000 });
}

async function sendAndWaitForCard(page: Page, text = '謝謝你幫我整理') {
  const input = page.getByRole('textbox', { name: '輸入訊息' });
  await input.fill(text); await input.press('Enter');
  await expect(page.getByTestId('rune-post-reply-state-card')).toHaveCount(0);
  await expect(page.getByTestId('rune-post-reply-state-card')).toBeVisible({ timeout: 15_000 });
}

function boxSnapshot(page: Page) {
  return page.evaluate(() => {
    const box = (selector: string) => { const rect = document.querySelector(selector)?.getBoundingClientRect(); return rect ? { x: Math.round(rect.x), width: Math.round(rect.width), height: Math.round(rect.height) } : null; };
    const list = document.querySelector('.message-list');
    return { header: box('.cw-pill-header'), composer: box('.chat-composer-shell'), scrollOwner: list ? getComputedStyle(list).overflowY : '' };
  });
}

const VIEWPORTS = [{ width: 360, height: 800 }, { width: 390, height: 844 }, { width: 430, height: 932 }, { width: 1440, height: 900 }];
for (const viewport of VIEWPORTS) for (const theme of ['light', 'dark'] as const) {
  test(`${viewport.width}px ${theme}: single reply geometry, owners, zero schema writes and clean runtime`, async ({ page }) => {
    const errors = collectRuntimeErrors(page); await page.setViewportSize(viewport); await seed(page, { theme });
    const beforeUi = await boxSnapshot(page);
    const before = await page.evaluate(() => JSON.parse(localStorage.getItem('lunartide_data') || '{}').state.conversations.find((item: { id: string }) => item.id === 'post-reply-state'));
    await sendAndWaitForCard(page);
    const card = page.getByTestId('rune-post-reply-state-card');
    await expect(card).toContainText('Rune · 心情不錯'); await expect(card).not.toContainText(/affection|annoyance|energy|focus|%/i);
    expect(await card.evaluate((element) => element.previousElementSibling?.classList.contains('message-row'))).toBe(true);
    const afterUi = await boxSnapshot(page);
    expect(afterUi.header).toEqual(beforeUi.header); expect(afterUi.composer).toEqual(beforeUi.composer); expect(afterUi.scrollOwner).toBe('auto');
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBe(0);
    const after = await page.evaluate(() => JSON.parse(localStorage.getItem('lunartide_data') || '{}').state.conversations.find((item: { id: string }) => item.id === 'post-reply-state'));
    expect(after.messages.length).toBe(before.messages.length + 2); expect(Object.keys(after.messages.at(-1))).not.toContain('mood'); expect(Object.keys(after)).not.toContain('postReplySnapshot');
    expect(errors).toEqual({ consoleErrors: [], pageErrors: [] });
  });
}

test('manual collapse and reload clear with zero dismissal writes', async ({ page }) => {
  const errors = collectRuntimeErrors(page); await seed(page); await sendAndWaitForCard(page);
  const stored = await page.evaluate(() => localStorage.getItem('lunartide_data'));
  await page.getByTestId('rune-post-reply-state-card').click(); await expect(page.getByTestId('rune-post-reply-state-card')).toHaveCount(0);
  expect(await page.evaluate(() => localStorage.getItem('lunartide_data'))).toBe(stored);
  await page.reload(); await expect(page.getByTestId('rune-post-reply-state-card')).toHaveCount(0);
  expect(errors).toEqual({ consoleErrors: [], pageErrors: [] });
});

test('timeout fades then removes card without persistence writes', async ({ page }) => {
  await seed(page); await sendAndWaitForCard(page); const stored = await page.evaluate(() => localStorage.getItem('lunartide_data'));
  await page.waitForTimeout(5_000); await expect(page.getByTestId('rune-post-reply-state-card')).toBeVisible();
  await expect(page.getByTestId('rune-post-reply-state-card')).toHaveCount(0, { timeout: 2_000 });
  expect(await page.evaluate(() => localStorage.getItem('lunartide_data'))).toBe(stored);
});

test('new reply replaces the card while throttle retains current canonical presentation', async ({ page }) => {
  await seed(page); await sendAndWaitForCard(page, '謝謝你第一次幫忙');
  const firstId = await page.getByTestId('rune-post-reply-state-card').getAttribute('data-message-id'); const firstText = await page.getByTestId('rune-post-reply-state-card').textContent();
  const input = page.getByRole('textbox', { name: '輸入訊息' }); await input.fill('謝謝你第二次幫忙'); await input.press('Enter');
  const replacement = page.getByTestId('rune-post-reply-state-card'); await expect(replacement).toHaveCount(1);
  await expect.poll(() => replacement.getAttribute('data-message-id'), { timeout: 15_000 }).not.toBe(firstId);
  expect(await replacement.textContent()).toBe(firstText);
});

test('conversation switch clears the transient card without conversation writes', async ({ page }) => {
  await seed(page); await sendAndWaitForCard(page); await page.goto(`/chat/${SECOND_CONVERSATION_ID}`);
  await expect(page.getByTestId('rune-post-reply-state-card')).toHaveCount(0);
  const state = await page.evaluate(() => JSON.parse(localStorage.getItem('lunartide_data') || '{}').state);
  expect(state.conversations.find((item: { id: string }) => item.id === 'post-reply-state').postReplySnapshot).toBeUndefined();
  expect(state.conversations.find((item: { id: string }) => item.id === 'post-reply-other').messages).toEqual([]);
});

test('reduced motion uses opacity-only card entrance', async ({ page }) => {
  await seed(page, { reducedMotion: true }); await sendAndWaitForCard(page);
  const motion = await page.getByTestId('rune-post-reply-state-card').evaluate((element) => { const style = getComputedStyle(element); return { animationName: style.animationName, transform: style.transform }; });
  expect(motion.animationName).toBe('rune-post-reply-fade'); expect(motion.transform).toBe('none');
});

test('segmented reply has no card while queue is active and attaches one after the final segment', async ({ page }) => {
  const errors = collectRuntimeErrors(page); await seed(page, { continuous: true });
  const input = page.getByRole('textbox', { name: '輸入訊息' }); await input.fill('謝謝你，請分段回覆'); await input.press('Enter');
  await expect(page.locator('.typing-bubble')).toBeVisible({ timeout: 10_000 }); await expect(page.getByTestId('rune-post-reply-state-card')).toHaveCount(0);
  await expect(page.locator('.message-with-post-reply-state .message-row.friend .message-bubble')).toHaveCount(3, { timeout: 15_000 });
  const card = page.getByTestId('rune-post-reply-state-card'); await expect(card).toBeVisible();
  expect(await card.evaluate((element) => element.previousElementSibling?.textContent)).toContain('我會安靜陪你把最後這個小切片穩穩收好。');
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBe(0); expect(errors).toEqual({ consoleErrors: [], pageErrors: [] });
});
