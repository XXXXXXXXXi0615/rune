import { expect, test, type Page } from '@playwright/test';

const CONV_ID = 'cleanup-chat';

type SeedOptions = {
  theme?: string;
  providers?: unknown[];
  aiRoles?: Record<string, unknown>;
  seedMessage?: boolean;
};

function seedRig(page: Page, opts: SeedOptions = {}) {
  return page.addInitScript((cfg) => {
    if (sessionStorage.getItem('composer-cleanup-seeded')) return;
    sessionStorage.setItem('composer-cleanup-seeded', 'true');
    const now = Date.now();
    const message = cfg.seedMessage
      ? { id: 'seed-1', sender: 'me', type: 'text', content: '歷史訊息', time: new Date(now - 60000).toISOString(), status: 'read' }
      : undefined;
    localStorage.setItem('lunartide_data', JSON.stringify({ state: {
      auth: { authEnabled: false, username: '', passwordHash: '', isUnlocked: false },
      theme: cfg.theme ?? 'light', language: 'zh-TW', userName: '測試',
      profile: { displayName: 'shuri', status: '', bio: '', avatarInitial: 'S', avatarColor: 'user' },
      partner: { name: 'LUNARIS' },
      conversations: [{ id: 'cleanup-chat', title: 'shuri × LUNARIS', messages: message ? [message] : [], createdAt: now, updatedAt: now }],
      activeConversationId: 'cleanup-chat', messages: [], chatContacts: [], providers: cfg.providers ?? [], aiRoles: cfg.aiRoles ?? {}, mcpConnections: [],
      aiConfig: { enabled: false, mode: 'proxy', provider: 'openai', model: '', apiKey: '', baseUrl: '', proxyUrl: '', temperature: .7, maxTokens: 2048, topP: 1, reasoningEffort: 'medium', reasoningSummary: 'off', systemPrompt: '', memoryContextEnabled: false, devMockEnabled: false },
      memoryEntries: [], activityLogs: [], subscriptions: [], agentTools: [], aiPrompting: { worldBookEntries: [] },
      agentRuntimeLogs: [],
    }, version: 0 }));
    sessionStorage.setItem('lunartide_auth_unlocked', 'true');
    sessionStorage.setItem('lunartide_session', 'true');
    localStorage.setItem('lunartide_update_seen_version_v1', '2026.06.15');
  }, opts);
}

const CONNECTED = {
  providers: [{
    id: 'e2e-provider', name: 'E2E Local', type: 'custom', baseUrl: 'http://127.0.0.1:59999/v1', apiKey: 'test-only',
    model: 'e2e-model', enabled: true, isDefault: true, streamingEnabled: true, thinkingUiEnabled: true,
    temperature: 0.7, maxTokens: 512, contextMessageLimit: 8, modelsEndpoint: '', chatEndpoint: '',
    connectionStatus: 'connected', createdAt: Date.now(), updatedAt: Date.now(),
  }],
  aiRoles: { chat: { providerId: 'e2e-provider', model: 'e2e-model', temperature: 0.7, maxTokens: 512, contextWindow: 8, streaming: true, thinkingUi: true } },
};

async function waitAppBoot(page: Page) {
  await expect(page.locator('#pre-splash')).toHaveCount(0, { timeout: 15_000 });
}

function collectRuntimeErrors(
  page: Page,
  errors: string[],
  ignoreConsole = (text: string) => false,
  ignorePageError = (text: string) => false,
) {
  page.on('console', (m) => { if (m.type() === 'error' && !ignoreConsole(m.text())) errors.push(`console: ${m.text()}`); });
  page.on('pageerror', (e) => { if (!ignorePageError(String(e))) errors.push(`pageerror: ${String(e)}`); });
  page.on('unhandledrejection', (e) => errors.push(`unhandledrejection: ${String(e)}`));
}

async function scrollMessageList(page: Page) {
  await page.locator('.message-list').evaluate((el) => { el.scrollTop = el.scrollHeight; });
  await page.waitForTimeout(120);
}

test('persistent model banner is structurally removed; header holds unconfigured status', async ({ page }) => {
  const errors: string[] = [];
  collectRuntimeErrors(page, errors);
  await seedRig(page, { seedMessage: true });
  await page.goto(`/chat/${CONV_ID}`);
  await waitAppBoot(page);
  await expect(page.locator('.chat-composer-shell')).toBeVisible();

  await scrollMessageList(page);

  await expect(page.getByTestId('provider-notice-composer')).toHaveCount(0);
  await expect(page.locator('.chat-composer-shell .chat-composer-notice')).toHaveCount(0);
  await expect(page.getByText('訊息可保存在本機', { exact: false })).toHaveCount(0);
  await expect(page.getByRole('button', { name: '前往設定', exact: true })).toHaveCount(0);

  await expect(page.locator('.cw-pill-header')).toContainText('尚未連結模型');
  const statusLink = page.getByTestId('header-model-status-link');
  await expect(statusLink).toBeVisible();

  const geometry = await page.evaluate(() => {
    const shell = document.querySelector('.chat-composer-shell')?.getBoundingClientRect();
    const main = document.querySelector('.chat-composer-main')?.getBoundingClientRect();
    const composer = document.querySelector('.chat-composer-shell .chat-composer.tg-composer')?.getBoundingClientRect();
    const utility = document.querySelector('.chat-composer-shell [data-testid="composer-utility-trigger"]')?.getBoundingClientRect();
    const capsule = document.querySelector('.chat-composer-shell .tg-input-capsule')?.getBoundingClientRect();
    const send = document.querySelector('.chat-composer-shell [data-testid="composer-send"]')?.getBoundingClientRect();
    const shellEl = document.querySelector('.chat-composer-shell');
    const app = document.querySelector('#app')?.getBoundingClientRect();
    const bubbles = Array.from(document.querySelectorAll('.message-bubble'));
    const last = bubbles[bubbles.length - 1]?.getBoundingClientRect();
    return {
      shellTop: shell?.top ?? 0, mainTop: main?.top ?? 0,
      shellBottom: shell?.bottom ?? 0, shellLeft: shell?.left ?? 0, shellRight: shell?.right ?? 0,
      composerHeight: composer?.height ?? 0,
      utilityCenter: utility ? (utility.top + utility.bottom) / 2 : 0,
      capsuleCenter: capsule ? (capsule.top + capsule.bottom) / 2 : 0,
      sendCenter: send ? (send.top + send.bottom) / 2 : 0,
      lastBubbleBottom: last ? last.bottom : 0,
      appBottom: app?.bottom ?? 0, appLeft: app?.left ?? 0, appRight: app?.right ?? 0,
      appNativeScroll: shellEl ? shellEl.scrollWidth <= shellEl.clientWidth : true,
      overflow: document.documentElement.scrollWidth > window.innerWidth,
    };
  });

  expect(Math.abs(geometry.shellTop - geometry.mainTop)).toBeLessThanOrEqual(1);
  expect(geometry.composerHeight).toBeGreaterThanOrEqual(44);
  expect(Math.abs(geometry.utilityCenter - geometry.capsuleCenter)).toBeLessThanOrEqual(14);
  expect(Math.abs(geometry.sendCenter - geometry.capsuleCenter)).toBeLessThanOrEqual(14);
  expect(geometry.lastBubbleBottom).toBeLessThanOrEqual(geometry.shellTop + 1);
  expect(geometry.shellBottom).toBeLessThanOrEqual(geometry.appBottom + 1);
  expect(geometry.shellLeft).toBeGreaterThanOrEqual(geometry.appLeft - 1);
  expect(geometry.shellRight).toBeLessThanOrEqual(geometry.appRight + 1);
  expect(geometry.overflow).toBe(false);

  expect(errors).toEqual([]);
});

test('local send stays available and persists through reload without a model', async ({ page }) => {
  const errors: string[] = [];
  collectRuntimeErrors(page, errors);
  await seedRig(page);
  await page.goto(`/chat/${CONV_ID}`);
  await waitAppBoot(page);
  await expect(page.locator('.chat-composer-shell')).toBeVisible();

  const input = page.getByRole('textbox', { name: '輸入訊息' });
  await expect(input).toBeEnabled();
  await input.fill('composer-cleanup-本機保存');
  await input.press('Enter');

  await expect(page.locator('.message-bubble', { hasText: 'composer-cleanup-本機保存' })).toBeVisible();
  await expect(page.getByText('訊息已保存；連接模型後可要求', { exact: false })).toBeVisible();
  await expect(page.locator('.message-row.assistant .message-bubble')).toHaveCount(0);
  expect(await page.evaluate(() => localStorage.getItem('lunartide_data')?.includes('composer-cleanup-本機保存'))).toBe(true);

  await page.reload();
  await expect(page.locator('.message-bubble', { hasText: 'composer-cleanup-本機保存' })).toBeVisible();
  expect(errors).toEqual([]);
});

test('clicking header model status routes to existing provider settings; back/forward/reload hold', async ({ page }) => {
  const errors: string[] = [];
  collectRuntimeErrors(page, errors);
  await seedRig(page);
  await page.goto(`/chat/${CONV_ID}`);
  await waitAppBoot(page);
  await expect(page.locator('.chat-composer-shell')).toBeVisible();

  await page.getByTestId('header-model-status-link').click();
  await expect(page).toHaveURL(/\/settings\/advanced\/providers/);
  await expect(page.getByText('尚未設定任何提供者')).toBeVisible();

  await page.goBack();
  await expect(page).toHaveURL(/\/chat\/cleanup-chat/);
  await expect(page.locator('.chat-composer-shell')).toBeVisible();

  await page.goForward();
  await expect(page).toHaveURL(/\/settings\/advanced\/providers/);

  await page.reload();
  await expect(page).toHaveURL(/\/settings\/advanced\/providers/);
  expect(errors).toEqual([]);
});

test('connected model fixture: no offline reminder, reply pipeline still engages', async ({ page }) => {
  const errors: string[] = [];
  // The fixture provider is intentionally unreachable: the browser logs
  // resource failures / fetch errors for the expected connection failure,
  // which are not application errors.
  collectRuntimeErrors(
    page,
    errors,
    (text) => text.includes('Failed to load resource') || text.includes('Could not connect to the server'),
    (text) => text.includes('Fetch API cannot load') || text.includes('Could not connect to the server'),
  );
  await seedRig(page, { ...CONNECTED });
  await page.goto(`/chat/${CONV_ID}`);
  await waitAppBoot(page);
  await expect(page.locator('.chat-composer-shell')).toBeVisible();

  await expect(page.getByTestId('header-model-status-link')).toHaveCount(0);
  // Current header contract: secondary status is grounded in the real provider
  // state — no retired "正在陪伴你" companion copy and no offline reminder.
  const headerStatus = page.locator('.cw-pill-header .cw-pill-title-copy > small');
  await expect(headerStatus).not.toContainText('正在陪伴你');
  await expect(headerStatus).not.toContainText('尚未連結模型');
  await expect(page.getByTestId('provider-notice-composer')).toHaveCount(0);

  const input = page.getByRole('textbox', { name: '輸入訊息' });
  await input.fill('pipeline-check');
  await input.press('Enter');
  await expect(page.locator('.message-bubble', { hasText: 'pipeline-check' })).toBeVisible();

  await expect.poll(() => page.evaluate(() => {
    const raw = localStorage.getItem('lunartide_data');
    if (!raw) return 'no-store';
    const logs = (JSON.parse(raw)?.state?.agentRuntimeLogs || []) as Array<{ status?: string }>;
    const latest = logs[logs.length - 1]?.status || '';
    return logs.length ? `${latest}` : 'no-log';
  }), { timeout: 8000 }).toBe('failed');

  expect(await page.getByText('訊息已保存；連接模型後可要求', { exact: false }).count()).toBe(0);
  expect(errors).toEqual([]);
});

const VIEWPORTS = [
  { width: 360, height: 800 },
  { width: 390, height: 844 },
  { width: 430, height: 932 },
  { width: 1440, height: 900 },
];

for (const vp of VIEWPORTS) {
  for (const theme of ['light', 'dark'] as const) {
    test(`viewport ${vp.width}x${vp.height} ${theme}: removed banner, canonical header status, clean composer geometry`, async ({ page }) => {
      const errors: string[] = [];
      collectRuntimeErrors(page, errors);
      await seedRig(page, { theme, seedMessage: true });
      await page.setViewportSize(vp);
      await page.goto(`/chat/${CONV_ID}`);
      await waitAppBoot(page);
      await expect(page.locator('.chat-composer-shell')).toBeVisible();
      await scrollMessageList(page);

      await expect(page.getByTestId('provider-notice-composer')).toHaveCount(0);
      await expect(page.locator('.chat-composer-shell .chat-composer-notice')).toHaveCount(0);

      const state = await page.evaluate(() => {
        const shell = document.querySelector('.chat-composer-shell')?.getBoundingClientRect();
        const main = document.querySelector('.chat-composer-main')?.getBoundingClientRect();
        const composer = document.querySelector('.chat-composer-shell .chat-composer.tg-composer')?.getBoundingClientRect();
        const header = document.querySelector('.cw-pill-header')?.getBoundingClientRect();
        const app = document.querySelector('#app')?.getBoundingClientRect();
        const bubbles = Array.from(document.querySelectorAll('.message-bubble'));
        const last = bubbles[bubbles.length - 1]?.getBoundingClientRect();
        return {
          shellTop: shell?.top ?? 0, mainTop: main?.top ?? 0,
          composerHeight: composer?.height ?? 0,
          headerBottom: header?.bottom ?? 0,
          lastBubbleBottom: last ? last.bottom : 0,
          appBottom: app?.bottom ?? 0, appLeft: app?.left ?? 0, appRight: app?.right ?? 0,
          docOverflow: document.documentElement.scrollWidth > window.innerWidth,
          appOverflow: app ? document.querySelector('#app')!.scrollWidth > document.querySelector('#app')!.clientWidth : false,
        };
      });

      expect(Math.abs(state.shellTop - state.mainTop)).toBeLessThanOrEqual(1);
      expect(state.composerHeight).toBeGreaterThanOrEqual(44);
      expect(state.shellTop).toBeGreaterThan(state.headerBottom);
      expect(state.lastBubbleBottom).toBeLessThanOrEqual(state.shellTop + 1);
      expect(state.shellTop + state.composerHeight).toBeLessThanOrEqual(state.appBottom + 1);
      expect(state.docOverflow).toBe(false);
      expect(state.appOverflow).toBe(false);

      await expect(page.getByTestId('header-model-status-link')).toBeVisible();
      expect(errors).toEqual([]);
    });
  }
}
