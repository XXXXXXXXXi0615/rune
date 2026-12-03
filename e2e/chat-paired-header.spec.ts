import { expect, test, type Page } from '@playwright/test';

const runtimeErrors = new WeakMap<Page, string[]>();
test.beforeEach(async ({ page }) => {
  const values: string[] = [];
  runtimeErrors.set(page, values);
  page.on('console', (message) => {
    if (message.type() !== 'error') return;
    // External-font route aborts surface as ERR_FAILED; environmental noise.
    if (/ERR_(FAILED|CONNECTION_CLOSED)/.test(message.text())) return;
    values.push(`console.error:${message.text()}`);
  });
  page.on('pageerror', error => values.push(`pageerror:${String(error)}`));
  await page.addInitScript(() => window.addEventListener('unhandledrejection', (event) => console.error('__UNHANDLED_REJECTION__', event.reason)));
});
test.afterEach(({ page }) => expect(runtimeErrors.get(page)).toEqual([]));

async function seed(page: Page) {
  await page.addInitScript(() => {
    const now = Date.now();
    const message = { id: 'm-1', sender: 'me', time: new Date(now - 1000).toISOString(), status: 'read', type: 'text', content: '潮聲還在嗎？' };
    const memberIds = ['self', 'lunaris', 'clawd', 'mira', 'nova', 'sol'];
    const conversations = [
      { id: 'history', title: 'LUNARIS', autoTitle: true, kind: 'direct', type: 'direct', participantIds: ['self', 'lunaris'], messages: [message], createdAt: now, updatedAt: now },
      { id: 'empty', title: 'LUNARIS', autoTitle: true, kind: 'direct', type: 'direct', participantIds: ['self', 'lunaris'], messages: [], createdAt: now, updatedAt: now },
      { id: 'custom', title: '舊標題', kind: 'direct', type: 'direct', participantIds: ['self', 'character-iris'], characterIds: ['character-iris'], messages: [], createdAt: now, updatedAt: now },
      { id: 'duplicate', title: 'Rune', kind: 'direct', type: 'direct', participantIds: ['self', 'character-rune'], characterIds: ['character-rune'], messages: [], createdAt: now, updatedAt: now },
      { id: 'legacy', title: 'Legacy', participantIds: ['self', 'lunaris'], messages: [], createdAt: now, updatedAt: now },
      { id: 'group', title: '月潮夜航團', kind: 'group', type: 'group', participantIds: memberIds, participants: memberIds.map((id) => ({ id, name: id.toUpperCase(), isSelf: id === 'self', controlMode: id === 'self' ? 'user' : 'auto' })), groupParticipants: memberIds.map((identityId, order) => ({ identityId, order, joinedAt: now, role: identityId === 'self' ? 'admin' : 'member', replyPolicy: 'smart' })), messages: [], createdAt: now, updatedAt: now },
    ];
    localStorage.setItem('lunartide_data', JSON.stringify({ state: {
      auth: { authEnabled: false }, theme: 'light', language: 'zh-TW', userName: 'shuri',
      profile: { displayName: 'shuri', status: '', bio: '月潮旅人', avatarInitial: 'S', avatarColor: 'user' },
      partner: { name: 'LUNARIS', status: '', bio: '你的潮汐伴侶', avatarInitial: 'L', avatarColor: 'char' },
      conversations, activeConversationId: 'history', messages: [], providers: [], aiRoles: {}, chatContacts: [],
      aiConfig: { enabled: false }, memoryEntries: [], activityLogs: [], subscriptions: [], agentTools: [], aiPrompting: { worldBookEntries: [] },
    }, version: 0 }));
    localStorage.setItem('lunartide-identities', JSON.stringify({ state: { identities: [
      { id: 'self', kind: 'user', displayName: 'shuri', avatarVariants: [], defaultAvatarVariantId: '', bio: '', personaPrompt: '', mentionAliases: ['self'], allowManualSpeaking: true, archived: false, createdAt: now, updatedAt: now },
      ...['lunaris', 'clawd', 'mira', 'nova', 'sol'].map((id) => ({ id, kind: 'ai', displayName: id === 'lunaris' ? 'LUNARIS' : id.toUpperCase(), avatarVariants: [], defaultAvatarVariantId: '', bio: '', personaPrompt: '', mentionAliases: [id], allowManualSpeaking: true, archived: false, createdAt: now, updatedAt: now })),
    ] }, version: 0 }));
    localStorage.setItem('lunartide-character-library-v1', JSON.stringify({ state: { characters: [
      { id: 'character-iris', name: 'IRIS', subtitle: '霧光觀測者', description: '', greeting: '', personality: '', speakingStyle: '', relationship: '', scenario: '', folderId: 'temporary', tags: [], capabilities: ['chat'], systemPrompt: '', isBuiltIn: false, isFavorite: false, isArchived: false, createdAt: now, updatedAt: now },
      { id: 'character-rune', name: 'shuri', subtitle: '', description: '', greeting: '', personality: '', speakingStyle: '', relationship: '', scenario: '', folderId: 'temporary', tags: [], capabilities: ['chat'], systemPrompt: '', isBuiltIn: false, isFavorite: false, isArchived: false, createdAt: now, updatedAt: now },
    ], folders: [], userPersonas: [], userPersonaId: 'persona-default' }, version: 1 }));
    sessionStorage.setItem('lunartide_auth_unlocked', 'true');
    sessionStorage.setItem('lunartide_session', 'true');
    localStorage.setItem('lunartide_update_seen_version_v1', '2026.06.15');
  });
}

async function open(page: Page, id = 'history') {
  // Block external Google Fonts so dev HMR does not stall / skew layout in
  // network-restricted or font-latency environments.
  await page.route('**/*', (route) => {
    const url = route.request().url();
    if (url.includes('fonts.googleapis.com') || url.includes('fonts.gstatic.com')) return route.abort();
    return route.continue();
  });
  await seed(page);
  await page.goto(`/chat/${id}`);
  await expect(page.locator('.cw-pill-header')).toBeVisible();
  await page.locator('#pre-splash').waitFor({ state: 'detached' });
}

test('private header uses one conversation avatar, counterpart-only title and true local status', async ({ page }) => {
  await open(page);
  const header = page.locator('.cw-pill-header');
  const titleButton = header.locator('.cw-conversation-title-button');
  await expect(titleButton).toHaveText('LUNARIS');
  await expect(header).not.toContainText('shuri');
  await expect(header).not.toContainText('×');
  await expect(header).not.toContainText('新對話');
  await expect(header).toContainText('尚未連結模型');
  await expect(header.locator('.cw-conversation-avatar-button')).toBeVisible();
  await expect(header.locator('.cw-conversation-avatar-button')).toHaveCount(1);
  await expect(header.locator('.cw-paired-avatars, .cw-resonance')).toHaveCount(0);
  const before = await page.locator('.conv-card').count();
  await header.locator('.cw-conversation-avatar-button').click();
  await expect(page.getByRole('dialog', { name: '角色 Quick Card' })).toContainText('尚未連結模型');
  expect(await page.locator('.conv-card').count()).toBe(before);
  expect(page.url()).toContain('/chat/history');
  await page.screenshot({ path: 'e2e/screenshots/chat-paired-header-unconfigured.png' });
  await page.getByRole('button', { name: '關閉' }).click();
  await page.screenshot({ path: 'e2e/screenshots/chat-paired-header-desktop.png' });
  await page.getByTestId('composer-utility-trigger').click();
  await page.getByTestId('composer-utility-tray').getByRole('menuitem', { name: '通話' }).click();
  await page.getByTestId('call-mode-sheet').getByRole('menuitem', { name: /語音通話/ }).click();
  await expect(page.getByTestId('active-call-view')).toBeVisible();
  await page.getByTestId('call-ctrl-end').click();
});

test('custom, legacy, missing-avatar and duplicate-name direct chats keep the counterpart title', async ({ page }) => {
  await open(page, 'custom');
  const header = page.locator('.cw-pill-header');
  const titleButton = header.locator('.cw-conversation-title-button');
  await expect(titleButton).toHaveText('IRIS');
  await expect(header.locator('.identity-avatar-fallback')).toBeVisible();
  await page.goto('/chat/duplicate');
  await expect(titleButton).toHaveText('shuri');
  await page.goto('/chat/legacy');
  await expect(titleButton).toHaveText('LUNARIS');
  await expect(header).not.toContainText('×');
  await expect(header.locator('.cw-conversation-avatar-button')).toBeVisible();
});

test('empty direct conversation keeps the canonical counterpart title', async ({ page }) => {
  await open(page, 'empty');
  const header = page.locator('.cw-pill-header');
  await expect(header.locator('.cw-conversation-title-button')).toHaveText('LUNARIS');
  await expect(header).not.toContainText('×');
  await expect(header).not.toContainText('新對話');
});

test('group header shows four avatars and overflow count without paired resonance', async ({ page }) => {
  await open(page, 'group');
  const header = page.locator('.cw-pill-header');
  await expect(header).toContainText('月潮夜航團');
  await expect(header).toContainText('6 位成員');
  await expect(header.locator('.cw-group-avatar-stack .identity-avatar')).toHaveCount(4);
  await expect(header.locator('.cw-group-avatar-more')).toHaveText('+2');
  await expect(header.locator('.cw-resonance')).toHaveCount(0);
  await page.screenshot({ path: 'e2e/screenshots/chat-paired-header-group.png' });
});

test('390px header stays contained and reduced motion disables resonance animation', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await open(page);
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(overflow).toBeLessThanOrEqual(0);
  await expect(page.locator('.cw-resonance')).toHaveCount(0);
  await expect(page.getByRole('button', { name: '更多對話操作' })).toBeVisible();
  const boxes = await page.locator('.cw-pill-header .cw-pill-button, .cw-pill-header .cw-conversation-avatar-button, .cw-pill-header .cw-group-avatar-stack').evaluateAll((buttons) => buttons.filter((button) => getComputedStyle(button).display !== 'none').map((button) => {
    const rect = button.getBoundingClientRect();
    return { width: rect.width, height: rect.height };
  }));
  expect(boxes.every((box) => box.width >= 43.5 && box.height >= 43.5), JSON.stringify(boxes)).toBe(true);
  await page.screenshot({ path: 'e2e/screenshots/chat-paired-header-390.png' });
});

test('profile header is overflow-safe and remains outside the message scroll owner across the viewport matrix', async ({ page, browserName }) => {
  await open(page);
  for (const viewport of [{ width: 360, height: 800 }, { width: 390, height: 844 }, { width: 430, height: 932 }, { width: 1440, height: 900 }]) {
    await page.setViewportSize(viewport);
    for (const theme of ['light', 'dark'] as const) {
      await page.locator('html').evaluate((element, nextTheme) => element.setAttribute('data-theme', nextTheme), theme);
      const geometry = await page.evaluate(() => {
        const header = document.querySelector<HTMLElement>('.cw-pill-header')!;
        const canvas = document.querySelector<HTMLElement>('.cw-message-canvas')!;
        const main = document.querySelector<HTMLElement>('.cw-main')!;
        const messageList = document.querySelector<HTMLElement>('.message-list')!;
        const headerBox = header.getBoundingClientRect();
        const canvasBox = canvas.getBoundingClientRect();
        return {
          overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
          headerHeight: headerBox.height,
          headerBottom: headerBox.bottom,
          canvasTop: canvasBox.top,
          messageListOverflowY: getComputedStyle(messageList).overflowY,
          headerParentIsMain: header.parentElement === main,
        };
      });
      expect(geometry.overflow).toBeLessThanOrEqual(0);
      expect(geometry.headerHeight).toBeGreaterThanOrEqual(64);
      expect(geometry.headerHeight).toBeLessThanOrEqual(76);
      expect(geometry.headerBottom).toBeLessThanOrEqual(geometry.canvasTop + 0.5);
      expect(['auto', 'scroll']).toContain(geometry.messageListOverflowY);
      expect(geometry.headerParentIsMain).toBe(true);
    }
  }
  await page.screenshot({ path: `e2e/screenshots/chat-profile-header-${browserName}-matrix-final.png` });
});

test('header never invents online, typing or companion language', async ({ page }) => {
  await open(page);
  const header = page.locator('.cw-pill-header');
  for (const banned of ['正在陪伴', '陪伴中', '正在輸入', '輸入中', '在線中']) {
    await expect(header).not.toContainText(banned);
  }
  await page.goto('/chat/group');
  await expect(page.locator('.cw-pill-header')).not.toContainText('正在陪伴');
});

test('conversation More menu exposes canonical actions and stays inside the shell', async ({ page }) => {
  await open(page);
  const header = page.locator('.cw-pill-header');
  // Exactly one conversation title seam — no duplicate title state.
  await expect(header.locator('.cw-conversation-title-button')).toHaveCount(1);
  // Header controls are a reserved pet region so Companion can never swallow a tap.
  await expect(header.locator('.cw-pill-actions')).toHaveAttribute('data-pet-safe-region', 'interactive');
  await expect(header.locator('.cw-pill-title')).toHaveAttribute('data-pet-safe-region', 'interactive');
  await page.getByRole('button', { name: '更多對話操作' }).click();
  const menu = page.getByRole('menu', { name: '對話操作' });
  await expect(menu).toBeVisible();
  for (const label of ['聊天背景', 'Chat Theme Studio', '封存對話', '匯出對話', '清除訊息']) {
    await expect(menu.getByRole('menuitem', { name: label })).toBeVisible();
  }
  // Direct chat must not surface group-only operations.
  await expect(menu.getByRole('menuitem', { name: '群聊資料' })).toHaveCount(0);
  await expect(menu.getByRole('menuitem', { name: '閱讀視角' })).toHaveCount(0);
  const inside = await menu.evaluate((element) => {
    const shell = document.querySelector('#app')!.getBoundingClientRect();
    const rect = element.getBoundingClientRect();
    return rect.left >= shell.left - 1 && rect.right <= shell.right + 1 && rect.top >= shell.top - 1 && rect.bottom <= shell.bottom + 1;
  });
  expect(inside).toBe(true);
  await page.keyboard.press('Escape');
  await expect(menu).toHaveCount(0);
  expect(page.url()).toContain('/chat/history');
});

test('composer stays below the canonical scroll owner with stable geometry', async ({ page }) => {
  await open(page);
  for (const viewport of [{ width: 360, height: 800 }, { width: 390, height: 844 }, { width: 430, height: 932 }, { width: 1440, height: 900 }]) {
    await page.setViewportSize(viewport);
    const geometry = await page.evaluate(() => {
      const canvas = document.querySelector<HTMLElement>('.cw-message-canvas')!;
      const composer = document.querySelector<HTMLElement>('.chat-composer-shell')!;
      const header = document.querySelector<HTMLElement>('.cw-pill-header')!;
      const messageList = document.querySelector<HTMLElement>('.message-list')!;
      const headerBox = header.getBoundingClientRect();
      const canvasBox = canvas.getBoundingClientRect();
      const composerBox = composer.getBoundingClientRect();
      return {
        headerHeight: headerBox.height,
        headerBottom: headerBox.bottom,
        canvasTop: canvasBox.top,
        composerHeight: composerBox.height,
        composerTop: composerBox.top,
        composerBottom: composerBox.bottom,
        innerHeight: window.innerHeight,
        composerInsideCanvas: canvas.contains(composer),
        headerInsideCanvas: canvas.contains(header),
        scrollOwnerOverflowY: getComputedStyle(messageList).overflowY,
        overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
      };
    });
    const label = JSON.stringify(viewport);
    expect(geometry.composerInsideCanvas, label).toBe(false);
    expect(geometry.headerInsideCanvas, label).toBe(false);
    expect(['auto', 'scroll'], label).toContain(geometry.scrollOwnerOverflowY);
    expect(geometry.headerHeight, label).toBeGreaterThanOrEqual(64);
    expect(geometry.headerHeight, label).toBeLessThanOrEqual(76);
    expect(geometry.canvasTop, label).toBeGreaterThanOrEqual(geometry.headerBottom - 0.5);
    expect(geometry.composerHeight, label).toBeGreaterThanOrEqual(44);
    expect(geometry.composerHeight, label).toBeLessThanOrEqual(170);
    expect(geometry.composerTop, label).toBeGreaterThanOrEqual(geometry.headerBottom);
    expect(geometry.composerBottom, label).toBeLessThanOrEqual(geometry.innerHeight + 1);
    expect(geometry.overflow, label).toBeLessThanOrEqual(0);
  }
});
