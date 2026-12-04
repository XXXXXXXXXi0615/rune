import { expect, test, type Page } from '@playwright/test';
import {
  collectErrors,
  expectClean,
  prepareInteractiveApp,
} from './helpers/unlock';

const EVIDENCE = 'docs/reports/evidence/settings-chat-companion-cleanup';
const FAKE_OPENAI_KEY = 'sk-FAKE-cleanup-openai-0001';
const FAKE_GEMINI_KEY = 'AIzaFAKE-cleanup-gemini-0002';

function provider(id: string, type: 'openai' | 'gemini', name: string, model: string, apiKey: string, isDefault: boolean) {
  return {
    id, name, type,
    baseUrl: type === 'openai' ? 'https://api.openai.com/v1' : 'https://generativelanguage.googleapis.com/v1beta',
    apiKey, model, enabled: true, isDefault,
    streamingEnabled: true, thinkingUiEnabled: true,
    temperature: 0.7, maxTokens: 4096, contextMessageLimit: 20,
    modelsEndpoint: '', chatEndpoint: '', connectionStatus: 'untested',
    credentialId: `cred-${id}`, hasCredential: true,
    createdAt: 1, updatedAt: 1,
  };
}

async function seed(
  page: Page,
  overrides: { providers?: unknown[]; aiRoles?: Record<string, unknown> } = {},
) {
  // Model discovery is out of scope; fulfill it locally so a fake credential
  // never makes a real third-party request in the sandbox.
  await page.route(/https?:\/\/(api\.openai\.com|generativelanguage\.googleapis\.com)\//, (route) =>
    route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ data: [], models: [] }) }));
  await page.addInitScript(({ providers, aiRoles }) => {
    sessionStorage.setItem('lunartide_auth_unlocked', 'true');
    localStorage.setItem('lunartide_update_seen_version_v1', '2026.06.15');
    if (!localStorage.getItem('lunartide_data')) localStorage.setItem('lunartide_data', JSON.stringify({
      state: {
        auth: { authEnabled: false },
        profile: { displayName: 'Hibiki Cleanup', signature: 'user intact' },
        partner: { name: '智能體', displayName: 'Rune Cleanup', signature: 'rune intact', avatarInitial: '智' },
        conversations: [], activeConversationId: null, messages: [],
        providers: providers ?? [],
        aiRoles: aiRoles ?? {
          chat: { providerId: '', model: '', temperature: 0.7, maxTokens: 4096, contextWindow: 20, streaming: true, thinkingUi: false },
          vision: { providerId: '', model: '', temperature: 0.7, maxTokens: 4096, contextWindow: 20, streaming: true, thinkingUi: false },
          embedding: { providerId: '', model: '', temperature: 0.7, maxTokens: 4096, contextWindow: 20, streaming: true, thinkingUi: false },
          speech: { providerId: '', model: '', temperature: 0.7, maxTokens: 4096, contextWindow: 20, streaming: true, thinkingUi: false },
        },
        chatContacts: [], aiConfig: { enabled: false },
        aiPrompting: { worldBookEntries: [{ id: 'wb-1', name: '世界書仍在', content: 'keep' }] },
        memoryEntries: [], activityLogs: [], subscriptions: [], agentTools: [],
      },
      version: 1,
    }));
    if (!localStorage.getItem('lunartide-companion-pet-v1')) localStorage.setItem('lunartide-companion-pet-v1', JSON.stringify({
      state: { preferences: { enabled: false, pinned: true, scale: 1.1 } },
      version: 6,
    }));
  }, { providers: overrides.providers ?? [], aiRoles: overrides.aiRoles ?? null });
}

async function gotoReady(page: Page, route: string) {
  await page.goto(route, { waitUntil: 'domcontentloaded' });
  await prepareInteractiveApp(page);
}

function readState(page: Page) {
  return page.evaluate(() => JSON.parse(localStorage.getItem('lunartide_data') || '{}').state);
}

test('chat group exposes exactly AI connection and memory rows', async ({ page }) => {
  const errors = collectErrors(page);
  await page.setViewportSize({ width: 390, height: 844 });
  await seed(page);
  await gotoReady(page, '/settings/chat');

  const rows = page.locator('[data-settings-group="chat"] [data-settings-row]');
  await expect(rows).toHaveCount(2);
  await expect(rows.nth(0)).toHaveAttribute('data-settings-row', 'ai-connection');
  await expect(rows.nth(0)).toContainText('AI 連線與模型');
  await expect(rows.nth(0)).toContainText('連接 AI 閘道並選擇聊天模型');
  await expect(rows.nth(1)).toHaveAttribute('data-settings-row', 'memory-worldbook');
  await expect(rows.nth(1)).toContainText('記憶與世界書');
  await expect(page.locator('[data-settings-row="rune-profile"]')).toHaveCount(0);
  await expect(page.locator('[data-settings-row="companion"]')).toHaveCount(0);
  await expect(page.locator('[data-settings-row="providers"]')).toHaveCount(0);
  await expect(page.locator('[data-settings-row="models"]')).toHaveCount(0);
  await page.screenshot({ path: `${EVIDENCE}/after-390-chat-group.png`, fullPage: true });

  expectClean(errors.pageErrors, errors.consoleErrors);
});

test('old provider and model routes redirect to the merged page', async ({ page }) => {
  const errors = collectErrors(page);
  await seed(page);
  for (const route of ['/settings/advanced/providers', '/settings/advanced/models']) {
    await gotoReady(page, route);
    await expect(page).toHaveURL(/\/settings\/chat\/ai-connection$/);
    await expect(page.getByTestId('settings-ai-connection')).toBeVisible();
  }
  expectClean(errors.pageErrors, errors.consoleErrors);
});

test('legacy providers stay as removable entries and keep their credential ids', async ({ page }) => {
  const errors = collectErrors(page);
  const logs: string[] = [];
  page.on('console', (message) => logs.push(message.text()));
  await page.setViewportSize({ width: 390, height: 844 });
  await seed(page, { providers: [
    provider('p-openai', 'openai', 'OpenAI Cleanup', 'gpt-4o-cleanup', FAKE_OPENAI_KEY, true),
    provider('p-gemini', 'gemini', 'Gemini Cleanup', 'gemini-pro-cleanup', FAKE_GEMINI_KEY, false),
  ] });
  await gotoReady(page, '/settings/chat/ai-connection');

  await expect(page.getByTestId('settings-ai-empty')).toBeVisible();
  await expect(page.getByTestId('settings-ai-status-headline')).toHaveText('尚未連線');
  await expect(page.getByTestId('settings-ai-status-detail')).toContainText('聊天模型：gpt-4o-cleanup（舊版連線）');
  await expect(page.getByRole('button', { name: '新增提供者' })).toHaveCount(0);
  await expect(page.getByRole('dialog')).toHaveCount(0);

  await page.getByTestId('settings-ai-legacy').locator('summary').click();
  await expect(page.getByTestId('settings-ai-legacy-row-p-openai')).toContainText('OpenAI Cleanup');
  await expect(page.getByTestId('settings-ai-legacy-row-p-gemini')).toContainText('Gemini Cleanup');

  // Canonical credential migration moves legacy plaintext keys out of the
  // provider record; the retained flags/ids prove no credential was dropped.
  const afterOpen = await readState(page);
  expect(afterOpen.providers.find((p: any) => p.id === 'p-openai')).toMatchObject({ hasCredential: true, credentialId: 'cred-p-openai' });
  expect(afterOpen.providers.find((p: any) => p.id === 'p-openai')?.apiKey).toBe('');

  await page.getByTestId('settings-ai-legacy-remove-p-gemini').click();
  await page.getByTestId('settings-ai-legacy-confirm-p-gemini').click();
  await expect.poll(async () => (await readState(page)).providers.map((p: any) => p.id)).toEqual(['p-openai']);

  await page.reload({ waitUntil: 'domcontentloaded' });
  await prepareInteractiveApp(page);
  await page.getByTestId('settings-ai-legacy').locator('summary').click();
  await expect(page.getByTestId('settings-ai-legacy-row-p-openai')).toBeVisible();
  await expect(page.getByTestId('settings-ai-legacy-row-p-gemini')).toHaveCount(0);

  const bodyText = await page.locator('body').innerText();
  expect(bodyText).not.toContain(FAKE_OPENAI_KEY);
  expect(bodyText).not.toContain(FAKE_GEMINI_KEY);
  expect(logs.join('\n')).not.toContain(FAKE_OPENAI_KEY);
  expect(logs.join('\n')).not.toContain(FAKE_GEMINI_KEY);
  expectClean(errors.pageErrors, errors.consoleErrors);
});

test('gateway: test connection lists models, enables them as shared-credential records, key is memory-only', async ({ page }) => {
  const errors = collectErrors(page);
  const FIXTURE_GATEWAY_KEY = 'fixture-gateway-key-not-real';
  await page.setViewportSize({ width: 390, height: 844 });
  await seed(page);
  await page.route('https://gw.fixture.test/v1/models', (route) => {
    const auth = route.request().headers()['authorization'];
    return route.fulfill({
      status: auth === `Bearer ${FIXTURE_GATEWAY_KEY}` ? 200 : 401,
      contentType: 'application/json',
      headers: { 'access-control-allow-origin': '*' },
      body: JSON.stringify({ data: [{ id: 'gpt-4o' }, { id: 'deepseek-chat' }, { id: 'qwen-max' }] }),
    });
  });
  await gotoReady(page, '/settings/chat/ai-connection');

  await page.getByTestId('settings-ai-gateway-url').fill('gw.fixture.test');
  await page.getByTestId('settings-ai-gateway-key').fill('wrong-fixture-key');
  await page.getByTestId('settings-ai-test').click();
  await expect(page.getByTestId('settings-ai-test-error')).toContainText('金鑰無效');

  await page.getByTestId('settings-ai-gateway-key').fill(FIXTURE_GATEWAY_KEY);
  await page.getByTestId('settings-ai-test').click();
  await expect(page.getByTestId('settings-ai-status-headline')).toContainText('已連線 · 3 個模型');
  await page.getByTestId('settings-ai-model-search').fill('deepseek');
  await page.getByTestId('settings-ai-model-toggle-deepseek-chat').click();
  const state = await readState(page);
  expect(state.providers).toHaveLength(1);
  expect(state.providers[0]).toMatchObject({ id: 'gw:deepseek-chat', model: 'deepseek-chat', baseUrl: 'https://gw.fixture.test/v1', credentialId: 'gateway:default', apiKey: '', isDefault: true });
  expect(JSON.stringify(await page.evaluate(() => ({ ...localStorage })))).not.toContain(FIXTURE_GATEWAY_KEY);

  await page.reload({ waitUntil: 'domcontentloaded' });
  await prepareInteractiveApp(page);
  await expect(page.getByTestId('settings-ai-status-headline')).toHaveText('需要重新輸入金鑰');
  expect((await readState(page)).providers).toHaveLength(1);
  expectClean(errors.pageErrors, errors.consoleErrors.filter((entry) => !/401|Failed to load resource/.test(entry)));
});

test('retired deep links keep their canonical owners reachable', async ({ page }) => {
  const errors = collectErrors(page);
  await seed(page, { providers: [
    provider('p-openai', 'openai', 'OpenAI Cleanup', 'gpt-4o-cleanup', '', true),
  ] });
  await gotoReady(page, '/settings/us/rune');
  await expect(page.locator('[data-testid="profile-editor"][data-identity-target="rune"]')).toBeVisible();
  await expect(page.getByLabel('顯示名稱')).toHaveValue('Rune Cleanup');

  await gotoReady(page, '/settings/companion');
  await expect(page.getByRole('switch', { name: '顯示桌寵' })).toBeVisible();
  await expect(page.getByRole('slider', { name: '桌寵大小' })).toHaveValue('1.1');
  const petState = await page.evaluate(() => JSON.parse(localStorage.getItem('lunartide-companion-pet-v1') || '{}'));
  expect(petState.state?.preferences?.pinned).toBe(true);

  const after = await readState(page);
  expect(after.partner.displayName).toBe('Rune Cleanup');
  expect(after.aiPrompting.worldBookEntries[0].name).toBe('世界書仍在');
  expectClean(errors.pageErrors, errors.consoleErrors);
});

for (const width of [360, 390, 430, 1440]) {
  for (const theme of ['light', 'dark'] as const) {
    test(`AI connection stays inside ${width}px in ${theme}`, async ({ page }) => {
      const errors = collectErrors(page);
      await page.setViewportSize({ width, height: width < 1000 ? 844 : 900 });
      await seed(page, { providers: [
        provider('p-openai', 'openai', 'OpenAI Cleanup', 'gpt-4o-cleanup', '', true),
      ] });
      await gotoReady(page, '/settings/chat/ai-connection');
      await page.evaluate((next) => document.documentElement.setAttribute('data-theme', next), theme);

      expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
      // Buttons inside collapsed <details> have no box; only measure rendered ones.
      const buttons = (await page.locator('.settings-ai-connection button').evaluateAll((nodes) => nodes.map((node) => {
        const rect = node.getBoundingClientRect();
        return { width: rect.width, height: rect.height };
      }))).filter((box) => box.width > 0 && box.height > 0);
      expect(buttons.every((box) => box.width >= 44 && box.height >= 44)).toBe(true);
      if (width === 390 && theme === 'dark') {
        await page.screenshot({ path: `${EVIDENCE}/after-390-ai-connection-dark.png`, fullPage: true });
      }
      expectClean(errors.pageErrors, errors.consoleErrors);
    });
  }
}

test('reduced motion and reduced transparency keep the page usable', async ({ page, browserName }) => {
  const errors = collectErrors(page);
  await page.setViewportSize({ width: 390, height: 844 });
  await seed(page, { providers: [
    provider('p-openai', 'openai', 'OpenAI Cleanup', 'gpt-4o-cleanup', '', true),
  ] });
  await gotoReady(page, '/settings/chat/ai-connection');
  await page.emulateMedia({ reducedMotion: 'reduce' });
  if (browserName === 'chromium') {
    const client = await page.context().newCDPSession(page);
    await client.send('Emulation.setEmulatedMedia', {
      features: [{ name: 'prefers-reduced-transparency', value: 'reduce' }],
    });
    expect(await page.evaluate(() => matchMedia('(prefers-reduced-transparency: reduce)').matches)).toBe(true);
  }
  await expect(page.getByTestId('settings-ai-test')).toBeVisible();
  await expect(page.getByTestId('settings-ai-test')).toBeDisabled();
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
  expectClean(errors.pageErrors, errors.consoleErrors);
});
