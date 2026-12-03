import { expect, test, type Page } from '@playwright/test';

const LUNARIS_CHAR = {
  id: 'builtin-lunaris', name: 'LUNARIS', subtitle: '月潮共鳴伴侶', shortIdentity: '',
  description: '', greeting: '', personality: '', speakingStyle: '', relationship: '', scenario: '',
  folderId: 'core', tags: ['陪伴', '核心'], capabilities: ['chat', 'memory', 'creative'],
  systemPrompt: '', isBuiltIn: true, isFavorite: true, isArchived: false,
  createdAt: Date.now(), updatedAt: Date.now(),
  modelMode: 'custom', providerId: '', modelId: '',
};

async function seed(page: Page, opts: { conversations?: unknown; activeId?: string | null; characters?: unknown[] } = {}) {
  const conversations = opts.conversations ?? [];
  const activeConversationId = opts.activeId ?? null;
  const characters = opts.characters ?? [LUNARIS_CHAR];
  await page.addInitScript(({ conversations: convs, activeConversationId: acId, characters: chs }) => {
    sessionStorage.setItem('lunartide_auth_unlocked', 'true');
    sessionStorage.setItem('lunartide_session', 'true');
    localStorage.setItem('lunartide_data', JSON.stringify({
      state: {
        auth: { authEnabled: false, username: '', passwordHash: '', isUnlocked: false },
        theme: 'light', language: 'zh-TW', userName: '測試',
        profile: { displayName: '測試', status: '', bio: '', avatarInitial: '測', avatarColor: 'user' },
        partner: { id: 'agent-default', name: 'agent', displayName: '智能體', status: '' },
        conversations: convs, activeConversationId: acId,
        messages: [], chatContacts: [], providers: [], aiRoles: {}, mcpConnections: [], memoryEntries: [],
        activityLogs: [], subscriptions: [], agentTools: [],
        aiConfig: { enabled: true, mode: 'proxy', provider: 'openai', model: '', apiKey: '', baseUrl: '', proxyUrl: '', temperature: .7, maxTokens: 2048, topP: 1, reasoningEffort: 'medium', reasoningSummary: 'off', systemPrompt: '', memoryContextEnabled: false, devMockEnabled: true },
        aiConnection: { enabled: false, provider: 'openai', compatibilityMode: 'openai-compatible', baseUrl: '', apiKey: '', model: '', availableModels: [], status: 'not_configured', streamingEnabled: true, thinkingUiEnabled: false, temperature: .7, contextMessageLimit: 20 },
      }, version: 0,
    }));
    localStorage.setItem('lunartide_update_seen_version_v1', '2026.06.15');
    localStorage.setItem('lunartide-character-library-v1', JSON.stringify({ state: { characters: chs, folders: [], userPersonas: [], userPersonaId: 'persona-default' }, version: 1 }));
  }, { conversations, activeConversationId, characters });
}

function collect(page: Page) {
  const consoleErrors: string[] = [];
  const pageErrors: string[] = [];
  page.on('console', (m) => { if (m.type() === 'error') consoleErrors.push(m.text()); });
  page.on('pageerror', (e) => pageErrors.push(e.message));
  return { consoleErrors, pageErrors };
}

async function boot(page: Page, url = '/chat/stale-id') {
  await page.goto(url);
  await page.waitForSelector('#pre-splash', { state: 'detached', timeout: 15000 }).catch(() => {});
  await page.waitForTimeout(500);
}

function convCount(page: Page) {
  return page.evaluate(() => {
    const data = JSON.parse(localStorage.getItem('lunartide_data') || '{}');
    return (data?.state?.conversations || []).length;
  });
}

test('A. Pick existing partner -> conversation visible, onboarding gone', async ({ page }) => {
  const { consoleErrors, pageErrors } = collect(page);
  await seed(page, { conversations: [], activeId: null });
  await boot(page);
  await expect(page.locator('.cw-primary-action')).toBeVisible();
  await page.locator('.cw-primary-action').click();
  await expect(page.getByRole('dialog', { name: '選擇現有夥伴' })).toBeVisible();
  await page.locator('[data-partner-option]').first().click();
  await page.locator('.po-btn-primary').click();
  await expect(page.locator('[role="dialog"]')).toHaveCount(0);
  await expect(page.locator('.chat-composer-shell')).toBeVisible();
  await expect(page.locator('.cw-primary-action')).toHaveCount(0);
  await expect(page.locator('.cw-empty-state-title')).toHaveCount(0);
  expect(await convCount(page)).toBe(1);
  expect(consoleErrors).toEqual([]);
  expect(pageErrors).toEqual([]);
});

test('B. AI partner without provider is selectable -> conversation opens', async ({ page }) => {
  const { consoleErrors, pageErrors } = collect(page);
  await seed(page, { conversations: [], activeId: null });
  await boot(page);
  await page.locator('.cw-primary-action').click();
  const badge = await page.locator('[data-partner-option] .po-option-badge').first().textContent();
  expect(badge).toContain('尚未連接模型');
  await expect(page.locator('[data-partner-option]').first()).toBeEnabled();
  await page.locator('[data-partner-option]').first().click();
  await expect(page.locator('.po-btn-primary')).toBeEnabled();
  await page.locator('.po-btn-primary').click();
  await expect(page.locator('.chat-composer-shell')).toBeVisible();
  await expect(page.locator('.chat-empty-greeting-title')).toHaveText('今天想聊什麼？');
  expect(consoleErrors).toEqual([]);
  expect(pageErrors).toEqual([]);
});

test('C. No composer rendered when no conversation', async ({ page }) => {
  const { consoleErrors, pageErrors } = collect(page);
  await seed(page, { conversations: [], activeId: null });
  await boot(page);
  await expect(page.locator('.chat-composer-shell')).toHaveCount(0);
  await expect(page.locator('.tg-composer, textarea.tg-textarea')).toHaveCount(0);
  expect(consoleErrors).toEqual([]);
  expect(pageErrors).toEqual([]);
});

test('D. Created partner enters same conversation workspace', async ({ page }) => {
  const { consoleErrors, pageErrors } = collect(page);
  await seed(page, { conversations: [], activeId: null });
  await boot(page);
  await page.getByRole('button', { name: /建立新夥伴/ }).click();
  await expect(page.getByRole('dialog', { name: '建立新夥伴' })).toBeVisible();
  await page.getByLabel('顯示名稱').fill('月讀');
  await page.getByRole('button', { name: '建立並開始聊天' }).click();
  await expect(page.locator('[role="dialog"]')).toHaveCount(0);
  await expect(page.locator('.chat-composer-shell')).toBeVisible();
  await expect(page.locator('.cw-primary-action')).toHaveCount(0);
  expect(await convCount(page)).toBe(1);
  expect(consoleErrors).toEqual([]);
  expect(pageErrors).toEqual([]);
});

test('E. Same partner picked again reuses direct conversation', async ({ page }) => {
  const { consoleErrors, pageErrors } = collect(page);
  await seed(page, { conversations: [], activeId: null });
  await boot(page);
  await page.locator('.cw-primary-action').click();
  await page.locator('[data-partner-option]').first().click();
  await page.locator('.po-btn-primary').click();
  await expect(page.locator('.chat-composer-shell')).toBeVisible();
  expect(await convCount(page)).toBe(1);
  // reset active id (simulate leaving workspace), then pick again — should JOIN existing
  await page.evaluate(() => {
    const data = JSON.parse(localStorage.getItem('lunartide_data')!);
    data.state.activeConversationId = null;
    localStorage.setItem('lunartide_data', JSON.stringify(data));
  });
  await boot(page, '/chat/stale-id-2');
  await page.locator('.cw-primary-action').click();
  await page.locator('[data-partner-option]').first().click();
  await page.locator('.po-btn-primary').click();
  await expect(page.locator('.chat-composer-shell')).toBeVisible();
  expect(await convCount(page)).toBe(1);
  expect(consoleErrors).toEqual([]);
  expect(pageErrors).toEqual([]);
});

test('F. Escape returns focus to 選擇現有夥伴 CTA', async ({ page }) => {
  const { consoleErrors, pageErrors } = collect(page);
  await seed(page, { conversations: [], activeId: null });
  await boot(page);
  const cta = page.locator('.cw-primary-action');
  await cta.click();
  await expect(page.getByRole('dialog', { name: '選擇現有夥伴' })).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.locator('[role="dialog"]')).toHaveCount(0);
  await expect(cta).toBeFocused();
  expect(consoleErrors).toEqual([]);
  expect(pageErrors).toEqual([]);
});
