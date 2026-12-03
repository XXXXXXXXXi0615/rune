import { mkdir } from 'node:fs/promises';
import { expect, test, type Page } from '@playwright/test';

const EVIDENCE = 'docs/reports/evidence/chat-header-identity-simplification-phase1';

const LAYOUT_MATRIX = [
  { width: 360, height: 800 },
  { width: 390, height: 844 },
  { width: 430, height: 932 },
  { width: 1440, height: 900 },
];

const LONG_COUNTERPART_NAME = '長夜潮汐觀測與月相陪伴智慧體・深潮記憶檔案館分館';

const CONNECTED = {
  providers: [{
    id: 'e2e-provider', name: 'E2E Local', type: 'custom', baseUrl: 'http://127.0.0.1:59999/v1', apiKey: 'test-only',
    model: 'e2e-model', enabled: true, isDefault: true, streamingEnabled: true, thinkingUiEnabled: true,
    temperature: 0.7, maxTokens: 512, contextMessageLimit: 8, modelsEndpoint: '', chatEndpoint: '',
    connectionStatus: 'connected', createdAt: 1, updatedAt: 1,
  }],
  aiRoles: { chat: { providerId: 'e2e-provider', model: 'e2e-model', temperature: 0.7, maxTokens: 512, contextWindow: 8, streaming: true, thinkingUi: true } },
};

const runtimeErrors = new WeakMap<Page, string[]>();
test.beforeEach(async ({ page }) => {
  const values: string[] = [];
  runtimeErrors.set(page, values);
  page.on('console', (message) => {
    if (message.type() !== 'error') return;
    if (/ERR_(FAILED|CONNECTION_CLOSED)/.test(message.text())) return;
    values.push(`console.error:${message.text()}`);
  });
  page.on('pageerror', error => values.push(`pageerror:${String(error)}`));
  await page.addInitScript(() => window.addEventListener('unhandledrejection', (event) => console.error('__UNHANDLED_REJECTION__', event.reason)));
});
test.afterEach(({ page }) => expect(runtimeErrors.get(page)).toEqual([]));

type SeedOptions = {
  theme?: 'light' | 'dark';
  providers?: unknown[];
  aiRoles?: Record<string, unknown>;
};

function seed(page: Page, opts: SeedOptions = {}) {
  return page.addInitScript((cfg) => {
    const now = Date.now();
    const longName = cfg.longName;
    const message = { id: 'm-1', sender: 'me', time: new Date(now - 1000).toISOString(), status: 'read', type: 'text', content: '潮聲還在嗎？' };
    const memberIds = ['self', 'lunaris', 'clawd', 'mira', 'nova', 'sol'];
    const conversations = [
      { id: 'short', title: 'LUNARIS', kind: 'direct', type: 'direct', participantIds: ['self', 'lunaris'], characterIds: ['builtin-lunaris'], messages: [message], createdAt: now, updatedAt: now },
      { id: 'long', title: longName, kind: 'direct', type: 'direct', participantIds: ['self', 'character-long'], characterIds: ['character-long'], messages: [message], createdAt: now, updatedAt: now },
      { id: 'group', title: '月潮夜航團', kind: 'group', type: 'group', participantIds: memberIds, participants: memberIds.map((id) => ({ id, name: id.toUpperCase(), isSelf: id === 'self', controlMode: id === 'self' ? 'user' : 'auto' })), groupParticipants: memberIds.map((identityId, order) => ({ identityId, order, joinedAt: now, role: identityId === 'self' ? 'admin' : 'member', replyPolicy: 'smart' })), messages: [], createdAt: now, updatedAt: now },
    ];
    const character = (id: string, name: string, subtitle: string) => ({
      id, name, subtitle, description: '', greeting: '', personality: '', speakingStyle: '', relationship: '', scenario: '',
      folderId: id === 'builtin-lunaris' ? 'core' : 'temporary', tags: [], capabilities: ['chat'], systemPrompt: '', isBuiltIn: id === 'builtin-lunaris', isFavorite: false, isArchived: false, createdAt: now, updatedAt: now,
    });
    localStorage.setItem('lunartide_data', JSON.stringify({ state: {
      auth: { authEnabled: false, username: '', passwordHash: '', isUnlocked: false },
      theme: cfg.theme, language: 'zh-TW', userName: 'shuri',
      profile: { displayName: 'shuri', status: '', bio: '月潮旅人', avatarInitial: 'S', avatarColor: 'user' },
      partner: { id: 'agent-default', name: 'agent', displayName: 'LUNARIS', status: '', bio: '你的潮汐伴侶', avatarInitial: 'L', avatarColor: 'char' },
      conversations, activeConversationId: 'short', messages: [], chatContacts: [], providers: cfg.providers ?? [], aiRoles: cfg.aiRoles ?? {}, mcpConnections: [],
      aiConfig: { enabled: false, mode: 'proxy', provider: 'openai', model: '', apiKey: '', baseUrl: '', proxyUrl: '', temperature: .7, maxTokens: 2048, topP: 1, reasoningEffort: 'medium', reasoningSummary: 'off', systemPrompt: '', memoryContextEnabled: false, devMockEnabled: false },
      memoryEntries: [], activityLogs: [], subscriptions: [], agentTools: [], aiPrompting: { worldBookEntries: [] },
      agentRuntimeLogs: [],
    }, version: 2 }));
    localStorage.setItem('lunartide-identities', JSON.stringify({ state: { identities: [
      { id: 'self', kind: 'user', displayName: 'shuri', avatarVariants: [], defaultAvatarVariantId: '', bio: '', personaPrompt: '', mentionAliases: ['self'], allowManualSpeaking: true, archived: false, createdAt: now, updatedAt: now },
      ...['lunaris', 'clawd', 'mira', 'nova', 'sol'].map((id) => ({ id, kind: 'ai', displayName: id === 'lunaris' ? 'LUNARIS' : id.toUpperCase(), avatarVariants: [], defaultAvatarVariantId: '', bio: '', personaPrompt: '', mentionAliases: [id], allowManualSpeaking: true, archived: false, createdAt: now, updatedAt: now })),
    ] }, version: 0 }));
    localStorage.setItem('lunartide-character-library-v1', JSON.stringify({ state: { characters: [
      character('builtin-lunaris', 'LUNARIS', '月潮共鳴伴侶'),
      character('character-long', longName, '長夜觀測者的延伸陪伴'),
    ], folders: [], userPersonas: [], userPersonaId: 'persona-default' }, version: 1 }));
    sessionStorage.setItem('lunartide_auth_unlocked', 'true');
    sessionStorage.setItem('lunartide_session', 'true');
    localStorage.setItem('lunartide_update_seen_version_v1', '2026.06.15');
  }, { longName: LONG_COUNTERPART_NAME, ...opts });
}

async function waitReady(page: Page) {
  await expect(page.locator('#pre-splash')).toHaveCount(0, { timeout: 15_000 });
  await expect(page.locator('html')).toHaveAttribute('data-shell-ready', 'true');
  await expect(page.locator('html')).toHaveAttribute('data-global-overlays-ready', 'true');
  await page.evaluate(() => document.fonts.ready);
}

async function open(page: Page, id: string, opts: SeedOptions = {}) {
  await page.route('**/*', (route) => {
    const url = route.request().url();
    if (url.includes('fonts.googleapis.com') || url.includes('fonts.gstatic.com')) return route.abort();
    return route.continue();
  });
  await seed(page, opts);
  await page.goto(`/chat/${id}`);
  await expect(page.locator('.cw-pill-header')).toBeVisible();
  await waitReady(page);
  await expect(page.locator('.cw-conversation-title-button')).toBeVisible();
}

async function headerTitleText(page: Page) {
  return page.locator('.cw-conversation-title-button').innerText();
}

async function headerGeometry(page: Page) {
  return page.evaluate(() => {
    const header = document.querySelector<HTMLElement>('.cw-pill-header')!;
    const title = document.querySelector<HTMLElement>('.cw-conversation-title-button')!;
    const titleStyle = getComputedStyle(title);
    const small = document.querySelector<HTMLElement>('.cw-pill-header .cw-pill-title-copy > small')!;
    const avatar = document.querySelector<HTMLElement>('.cw-conversation-avatar-button');
    const back = document.querySelector<HTMLElement>('.cw-pill-button--menu');
    const more = document.querySelector<HTMLElement>('[aria-label="更多對話操作"]')!;
    const headerBox = header.getBoundingClientRect();
    const titleBox = title.getBoundingClientRect();
    const avatarBox = avatar?.getBoundingClientRect() ?? null;
    const backBox = back?.getBoundingClientRect() ?? null;
    const moreBox = more.getBoundingClientRect();
    const hit = document.elementFromPoint(moreBox.left + moreBox.width / 2, moreBox.top + moreBox.height / 2);
    return {
      titleText: title.textContent || '',
      titleScrollWidth: title.scrollWidth,
      titleClientWidth: title.clientWidth,
      titleHeight: titleBox.height,
      titleWhiteSpace: titleStyle.whiteSpace,
      titleTextOverflow: titleStyle.textOverflow,
      titleOverflow: titleStyle.overflow,
      statusText: small.textContent || '',
      statusHeight: small.getBoundingClientRect().height,
      headerHeight: headerBox.height,
      avatarWidth: avatarBox?.width ?? 0,
      avatarHeight: avatarBox?.height ?? 0,
      backWidth: backBox?.width ?? 0,
      backHeight: backBox?.height ?? 0,
      moreRight: moreBox.right,
      moreReachable: hit === more || more.contains(hit),
      moreHitter: hit ? `${hit.tagName}.${(hit as HTMLElement).className || ''}` : 'none',
      innerWidth: window.innerWidth,
      overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
    };
  });
}

test.beforeAll(async () => { await mkdir(EVIDENCE, { recursive: true }); });

test('A/F — short counterpart title is counterpart-only across the layout matrix', async ({ page, browserName }) => {
  await open(page, 'short');
  for (const viewport of LAYOUT_MATRIX) {
    await page.setViewportSize(viewport);
    for (const theme of ['light', 'dark'] as const) {
      await page.locator('html').evaluate((element, next) => element.setAttribute('data-theme', next), theme);
      const label = `${viewport.width}x${viewport.height} ${theme}`;
      const geometry = await headerGeometry(page);
      expect(geometry.titleText.trim(), label).toBe('LUNARIS');
      expect(geometry.titleText, label).not.toContain('shuri');
      expect(geometry.titleText, label).not.toContain('×');
      expect(geometry.overflow, label).toBeLessThanOrEqual(0);
      expect(geometry.moreRight, label).toBeLessThanOrEqual(geometry.innerWidth + 0.5);
      expect(geometry.moreReachable, `${label} hitter=${geometry.moreHitter}`).toBe(true);
      expect(geometry.backWidth, label).toBeGreaterThanOrEqual(43.5);
      expect(geometry.backHeight, label).toBeGreaterThanOrEqual(43.5);
      expect(geometry.avatarWidth, label).toBeGreaterThanOrEqual(43.5);
      expect(geometry.avatarHeight, label).toBeGreaterThanOrEqual(43.5);
      expect(geometry.statusHeight, label).toBeLessThanOrEqual(24);
      expect(geometry.headerHeight, label).toBeGreaterThanOrEqual(64);
      expect(geometry.headerHeight, label).toBeLessThanOrEqual(76);
      if (viewport.width === 390) {
        await page.screenshot({ path: `${EVIDENCE}/A-short-${theme}-${browserName}.png`, fullPage: true });
      }
      if (viewport.width === 1440) {
        await page.screenshot({ path: `${EVIDENCE}/F-desktop-${theme}-${browserName}.png`, fullPage: true });
      }
    }
  }
  await expect(page.locator('.cw-pill-header')).not.toContainText('×');
});

test('B — long counterpart name ellipsizes without compressing the avatar or reflowing the header', async ({ page, browserName }) => {
  await open(page, 'short');
  await page.setViewportSize({ width: 390, height: 844 });
  const shortGeo = await headerGeometry(page);

  await page.goto('/chat/long');
  await waitReady(page);
  await expect.poll(() => headerTitleText(page)).toBe(LONG_COUNTERPART_NAME);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.waitForTimeout(120);

  for (const viewport of [360, 390, 430]) {
    await page.setViewportSize({ width: viewport, height: viewport === 360 ? 800 : viewport === 390 ? 844 : 932 });
    await page.waitForTimeout(120);
    const geometry = await headerGeometry(page);
    const label = `long ${viewport}`;
    expect(geometry.titleText.trim(), label).toBe(LONG_COUNTERPART_NAME);
    expect(geometry.titleText, label).not.toContain('shuri');
    expect(geometry.titleText, label).not.toContain('×');
    expect(geometry.titleWhiteSpace, label).toBe('nowrap');
    expect(geometry.titleTextOverflow, label).toBe('ellipsis');
    expect(geometry.titleOverflow, label).toBe('hidden');
    expect(geometry.titleScrollWidth, label).toBeGreaterThan(geometry.titleClientWidth);
    expect(geometry.titleHeight, label).toBeLessThanOrEqual(20);
    expect(geometry.avatarWidth, label).toBeGreaterThanOrEqual(43.5);
    if (viewport === 390) {
      expect(Math.abs(geometry.avatarWidth - shortGeo.avatarWidth), label).toBeLessThanOrEqual(0.5);
      expect(Math.abs(geometry.avatarHeight - shortGeo.avatarHeight), label).toBeLessThanOrEqual(0.5);
      expect(Math.abs(geometry.headerHeight - shortGeo.headerHeight), label).toBeLessThanOrEqual(0.5);
    }
    expect(geometry.headerHeight, label).toBeGreaterThanOrEqual(64);
    expect(geometry.headerHeight, label).toBeLessThanOrEqual(76);
    expect(geometry.moreRight, label).toBeLessThanOrEqual(geometry.innerWidth + 0.5);
    expect(geometry.moreReachable, `${label} hitter=${geometry.moreHitter}`).toBe(true);
    expect(geometry.backWidth, label).toBeGreaterThanOrEqual(43.5);
    expect(geometry.statusHeight, label).toBeLessThanOrEqual(24);
    expect(geometry.overflow, label).toBeLessThanOrEqual(0);
  }
  for (const theme of ['light', 'dark'] as const) {
    await page.locator('html').evaluate((element, next) => element.setAttribute('data-theme', next), theme);
    await page.screenshot({ path: `${EVIDENCE}/B-long-${theme}-${browserName}.png`, fullPage: true });
  }
  await page.setViewportSize({ width: 360, height: 800 });
  await page.locator('html').evaluate((element, next) => element.setAttribute('data-theme', next), 'light');
  await page.screenshot({ path: `${EVIDENCE}/B-long-360-light-${browserName}.png`, fullPage: true });
});

test('C — unconfigured model status keeps the canonical secondary line', async ({ page, browserName }) => {
  await open(page, 'short');
  await page.setViewportSize({ width: 390, height: 844 });
  const header = page.locator('.cw-pill-header');
  await expect(header.getByTestId('header-model-status-link')).toHaveText('尚未連結模型');
  const geometry = await headerGeometry(page);
  expect(geometry.titleText.trim()).toBe('LUNARIS');
  expect(geometry.statusHeight).toBeLessThanOrEqual(24);
  expect(geometry.headerHeight).toBeGreaterThanOrEqual(64);
  expect(geometry.headerHeight).toBeLessThanOrEqual(76);
  for (const theme of ['light', 'dark'] as const) {
    await page.locator('html').evaluate((element, next) => element.setAttribute('data-theme', next), theme);
    await page.screenshot({ path: `${EVIDENCE}/C-unconfigured-${theme}-${browserName}.png`, fullPage: true });
  }
});

test('D — configured model status shows the provider label without the unconfigured link', async ({ page, browserName }) => {
  await open(page, 'short', CONNECTED);
  await page.setViewportSize({ width: 390, height: 844 });
  const header = page.locator('.cw-pill-header');
  await expect(header.getByTestId('header-model-status-link')).toHaveCount(0);
  const geometry = await headerGeometry(page);
  expect(geometry.statusText).toContain('E2E Local');
  expect(geometry.titleText.trim()).toBe('LUNARIS');
  expect(geometry.titleText).not.toContain('×');
  expect(geometry.statusHeight).toBeLessThanOrEqual(24);
  expect(geometry.headerHeight).toBeGreaterThanOrEqual(64);
  expect(geometry.headerHeight).toBeLessThanOrEqual(76);
  for (const theme of ['light', 'dark'] as const) {
    await page.locator('html').evaluate((element, next) => element.setAttribute('data-theme', next), theme);
    await page.screenshot({ path: `${EVIDENCE}/D-configured-${theme}-${browserName}.png`, fullPage: true });
  }
});

test('E — group conversation keeps the existing group title owner', async ({ page, browserName }) => {
  await open(page, 'group');
  await page.setViewportSize({ width: 390, height: 844 });
  const header = page.locator('.cw-pill-header');
  await expect(header.locator('.cw-conversation-title-button')).toHaveText('月潮夜航團');
  await expect(header).toContainText('6 位成員');
  await expect(header.locator('.cw-group-avatar-stack .identity-avatar')).toHaveCount(4);
  await expect(header.locator('.cw-group-avatar-more')).toHaveText('+2');
  await expect(header).not.toContainText('×');
  await expect(header).not.toContainText('shuri');
  const geometry = await headerGeometry(page);
  expect(geometry.overflow).toBeLessThanOrEqual(0);
  expect(geometry.moreReachable, `hitter=${geometry.moreHitter}`).toBe(true);
  for (const theme of ['light', 'dark'] as const) {
    await page.locator('html').evaluate((element, next) => element.setAttribute('data-theme', next), theme);
    await page.screenshot({ path: `${EVIDENCE}/E-group-${theme}-${browserName}.png`, fullPage: true });
  }
});

test('direct header title contains zero occurrences of the local user identity', async ({ page }) => {
  await open(page, 'short');
  for (const id of ['short', 'long']) {
    await page.goto(`/chat/${id}`);
    await waitReady(page);
    await expect(page.locator('.cw-conversation-title-button')).toBeVisible();
    const scan = await page.evaluate(() => {
      const title = document.querySelector<HTMLElement>('.cw-conversation-title-button')!;
      const header = document.querySelector<HTMLElement>('.cw-pill-header')!;
      const titleText = title.textContent || '';
      return {
        titleText,
        titleSelfCount: titleText.split('shuri').length - 1,
        titlePairCount: titleText.split('×').length - 1,
        headerPairCount: (header.textContent || '').split('×').length - 1,
      };
    });
    expect(scan.titleSelfCount, id).toBe(0);
    expect(scan.titlePairCount, id).toBe(0);
    expect(scan.headerPairCount, id).toBe(0);
  }
});
