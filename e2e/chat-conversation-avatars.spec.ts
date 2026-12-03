import { expect, test, type ConsoleMessage, type Page } from '@playwright/test';
import { openGroupBuilder } from './helpers/chatNavigation';

const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=', 'base64');

function identity(id: string, kind: 'user' | 'ai', displayName: string, assetId?: string) {
  const now = Date.now();
  return {
    id, kind, displayName,
    avatarVariants: assetId ? [{ id: 'default', label: '預設', assetId, cropX: 50, cropY: 50, zoom: 1 }] : [],
    defaultAvatarVariantId: assetId ? 'default' : '', bio: '', personaPrompt: '', mentionAliases: [id],
    allowManualSpeaking: true, archived: false, createdAt: now, updatedAt: now,
  };
}

function group(id: string, title: string, memberIds: string[]) {
  const now = Date.now();
  return {
    id, kind: 'group', type: 'group', title, messages: [
      { id: `${id}-self`, type: 'text', sender: 'me', senderParticipantId: 'self', senderSnapshot: { identityId: 'self', displayName: '我', fallbackSeed: 'self', kind: 'user' }, content: '我的訊息', time: new Date(now - 1000).toISOString(), status: 'sent' },
      { id: `${id}-lunaris`, type: 'text', sender: 'assistant', senderParticipantId: 'lunaris', senderSnapshot: { identityId: 'lunaris', displayName: 'LUNARIS', fallbackSeed: 'lunaris', kind: 'ai' }, content: '@self 回覆你', time: new Date(now).toISOString(), status: 'read' },
    ], createdAt: now, updatedAt: now, lastMessageAt: now,
    participantIds: memberIds,
    participants: memberIds.map((memberId) => ({ id: memberId, name: memberId.toUpperCase(), controlMode: memberId === 'self' ? 'user' : 'auto', isSelf: memberId === 'self' })),
    groupParticipants: memberIds.map((identityId, order) => ({ identityId, order, joinedAt: now, role: identityId === 'self' ? 'admin' : 'member', replyPolicy: 'smart' })),
    currentSpeakerParticipantId: 'self', replyPolicy: 'mention', muted: false, savedToContacts: true,
  };
}

async function seed(page: Page) {
  const identities = [
    identity('self', 'user', '我'),
    identity('lunaris', 'ai', 'LUNARIS', 'avatar-lunaris'),
    identity('clawd', 'ai', 'CLAWD', 'avatar-clawd'),
    identity('mira', 'ai', 'MIRA', 'avatar-mira'),
    identity('nova', 'ai', 'NOVA', 'avatar-nova'),
  ];
  const direct = { id: 'direct', title: 'LUNARIS', type: 'direct', kind: 'direct', messages: [], createdAt: Date.now(), updatedAt: Date.now(), participantIds: ['self', 'lunaris'] };
  const legacy = { ...group('legacy-group', 'Legacy 群聊', ['self', 'lunaris']), groupParticipants: undefined, currentPerspectiveParticipantId: undefined };
  const conversations = [direct, group('group-2', '雙人群聊', ['self', 'lunaris']), group('group-3', '三人群聊', ['self', 'lunaris', 'clawd']), group('group-4', '四人群聊', ['self', 'lunaris', 'clawd', 'mira']), legacy];
  await page.addInitScript(({ identities: payload, conversationPayload, png }) => {
    const now = Date.now();
    if (!localStorage.getItem('lunartide-identities')) localStorage.setItem('lunartide-identities', JSON.stringify({ state: { identities: payload }, version: 0 }));
    if (!localStorage.getItem('lunartide_data')) localStorage.setItem('lunartide_data', JSON.stringify({ state: {
      auth: { authEnabled: true, username: '測試', passwordHash: 'test', isUnlocked: false },
      profile: { displayName: '測試', avatarInitial: '測', avatarColor: 'user' },
      partner: { name: 'LUNARIS', avatarInitial: 'L', avatarColor: 'char' },
      conversations: conversationPayload, activeConversationId: 'direct', messages: [], userName: '測試',
    }, version: 0 }));
    sessionStorage.setItem('lunartide_auth_unlocked', 'true');
    const request = indexedDB.open('lunartide-avatars', 1);
    request.onupgradeneeded = () => { if (!request.result.objectStoreNames.contains('blobs')) request.result.createObjectStore('blobs'); };
    request.onsuccess = () => {
      const bytes = Uint8Array.from(atob(png), (character) => character.charCodeAt(0));
      const transaction = request.result.transaction('blobs', 'readwrite');
      ['avatar-lunaris', 'avatar-clawd', 'avatar-mira', 'avatar-nova'].forEach((key) => transaction.objectStore('blobs').put(new Blob([bytes], { type: 'image/png' }), key));
    };
  }, { identities, conversationPayload: conversations, png: PNG.toString('base64') });
}

function monitor(page: Page) {
  const consoleErrors: string[] = [];
  const pageErrors: string[] = [];
  const rejected: string[] = [];
  page.on('console', (message: ConsoleMessage) => { if (message.type() === 'error') consoleErrors.push(message.text()); });
  page.on('pageerror', (error) => pageErrors.push(String(error)));
  page.on('requestfailed', (request) => rejected.push(`${request.method()} ${request.url()}`));
  return { consoleErrors, pageErrors, rejected };
}

async function dismissUpdateCenter(page: Page) {
  await expect(page.locator('#pre-splash')).toHaveCount(0, { timeout: 20_000 });
  const close = page.locator('[aria-label="關閉更新公告"]');
  if (await close.count()) await close.click();
}

test('conversation avatars use IndexedDB, collage and safe custom-avatar fallback', async ({ page, browserName }) => {
  const runtime = monitor(page);
  await seed(page);
  await page.goto('/chat/direct');
  await dismissUpdateCenter(page);
  await expect(page.locator('.chat-workspace')).toBeVisible();
  if (browserName === 'webkit') await expect(page.locator('.cw-pill-header .identity-avatar')).toBeVisible();
  else await expect(page.locator('.cw-pill-header .identity-avatar img')).toBeVisible();
  await page.screenshot({ path: 'e2e-screenshots/chat-avatar-direct-header.png' });

  await page.getByRole('button', { name: '返回聊天列表' }).click();
  const directCardAvatar = page.getByRole('button', { name: /^LUNARIS/ }).locator('.identity-avatar');
  await expect(browserName === 'webkit' ? directCardAvatar : directCardAvatar.locator('img')).toBeVisible();
  await page.screenshot({ path: 'e2e-screenshots/chat-avatar-direct-sidebar.png' });

  for (const [title, count] of [['雙人群聊', 2], ['三人群聊', 3], ['四人群聊', 4]] as const) {
    await page.locator('.conv-card', { hasText: title }).click();
    const headerMembers = page.getByRole('button', { name: '查看群聊成員' });
    await expect(headerMembers).toBeVisible();
    await expect(headerMembers.locator('.identity-avatar')).toHaveCount(count);
    await page.screenshot({ path: `e2e-screenshots/chat-avatar-group-${count}.png` });
    if (count < 4) await page.getByRole('button', { name: '返回聊天列表' }).click();
  }

  // Playwright WebKit cannot persist Blob values in IndexedDB; the canonical
  // identity/collage fallback is still verified above. Chromium owns Blob reload coverage.
  if (browserName === 'webkit') {
    expect(runtime.consoleErrors).toEqual([]);
    expect(runtime.pageErrors).toEqual([]);
    return;
  }

  await page.getByRole('button', { name: '更多對話操作' }).click();
  await page.getByRole('menuitem', { name: '群聊資料' }).click();
  await expect(page.locator('.mc-group-drawer')).toBeVisible();
  await page.locator('.mc-group-avatar-editor input[type="file"]').setInputFiles({ name: 'group.png', mimeType: 'image/png', buffer: PNG });
  await expect(page.locator('.mc-group-avatar-editor .conversation-avatar.is-group-custom img')).toBeVisible();
  expect(await page.evaluate(() => localStorage.getItem('lunartide_data') || '')).not.toContain('data:image/');
  await page.screenshot({ path: 'e2e-screenshots/chat-avatar-custom-group.png' });
  await page.reload();
  await dismissUpdateCenter(page);
  await expect(page.locator('.cw-pill-header .cw-group-avatar-stack .conversation-avatar.is-group-custom img')).toBeVisible();
  await page.getByRole('button', { name: '更多對話操作' }).click();
  await page.getByRole('menuitem', { name: '群聊資料' }).click();
  await page.locator('.mc-group-avatar-editor button', { hasText: '移除自訂圖片' }).click();
  await expect(page.locator('.mc-group-avatar-editor .group-avatar-collage.count-4')).toBeVisible();
  await page.screenshot({ path: 'e2e-screenshots/chat-avatar-group-restored.png' });

  await page.locator('.mc-group-drawer .mc-icon-button[aria-label="關閉"]').click();
  await page.locator('.current-speaker-trigger').click();
  await expect(page.locator('.mc-speaker-sheet .identity-avatar img').first()).toBeVisible();
  await page.screenshot({ path: 'e2e-screenshots/chat-avatar-speaker-sheet.png' });
  await page.locator('.mc-speaker-sheet .mc-icon-button[aria-label="關閉"]').click();
  await page.evaluate(() => document.documentElement.setAttribute('data-theme', 'dark'));
  await page.screenshot({ path: 'e2e-screenshots/chat-avatar-dark.png' });
  expect(runtime.consoleErrors).toEqual([]);
  expect(runtime.pageErrors).toEqual([]);
});

test('conversation avatars stay compact at 390px', async ({ page }) => {
  const runtime = monitor(page);
  await page.setViewportSize({ width: 390, height: 844 });
  await seed(page);
  await page.goto('/chat/direct');
  await dismissUpdateCenter(page);
  await page.getByRole('button', { name: '返回聊天列表' }).click();
  await expect(page.locator('.chat-inbox-view')).toBeVisible();
  await expect(page.locator('.conv-card', { hasText: '四人群聊' }).locator('.group-avatar-collage.count-4')).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
  await page.screenshot({ path: 'e2e-screenshots/chat-avatar-390-sidebar.png' });
  expect(runtime.consoleErrors).toEqual([]);
  expect(runtime.pageErrors).toEqual([]);
});

test('group builder creates a two-member group with a scoped display name', async ({ page }) => {
  const runtime = monitor(page);
  await seed(page);
  await page.goto('/chat');
  await dismissUpdateCenter(page);
  await openGroupBuilder(page);
  await expect(page.locator('.gc-sheet')).toBeVisible();
  await page.locator('.gc-library-card', { hasText: 'LUNARIS' }).click();
  await page.locator('.gc-library-card', { hasText: 'MIRA' }).click();
  await expect(page.locator('.gc-builder-count')).toContainText('已選擇 2 位角色，加上你共 3 人');
  await page.getByRole('button', { name: '下一步' }).click();
  await page.getByPlaceholder('替這個群聊取個名字').fill('夜航群');
  await page.getByRole('button', { name: '下一步' }).click();
  const nameInput = page.locator('input[aria-label="群內顯示名稱"]').nth(1);
  await nameInput.fill('露娜');
  await page.getByLabel('建立群聊', { exact: true }).getByRole('button', { name: '建立群聊' }).click();
  await expect(page.locator('.conv-card', { hasText: '夜航群' })).toBeVisible();
  await expect(page.locator('.cw-pill-header')).toContainText('夜航群');
  await page.screenshot({ path: 'e2e-screenshots/group-builder-two-member.png' });
  const stored = await page.evaluate(() => localStorage.getItem('lunartide_data') || '');
  expect(stored).not.toContain('data:image/');
  expect(runtime.consoleErrors).toEqual([]);
  expect(runtime.pageErrors).toEqual([]);
});

test('group builder sheet stays contained at the mobile shell contract viewports', async ({ page }) => {
  const runtime = monitor(page);
  await seed(page);
  for (const viewport of [
    { width: 360, height: 800 },
    { width: 390, height: 844 },
    { width: 430, height: 932 },
    { width: 1440, height: 900 },
  ]) {
    await page.setViewportSize(viewport);
    await page.goto('/chat');
    await dismissUpdateCenter(page);
    await openGroupBuilder(page);
    const sheet = page.getByRole('dialog', { name: '建立群聊' });
    await expect(sheet).toBeVisible();
    const box = await sheet.boundingBox();
    expect(box).not.toBeNull();
    expect(box!.x).toBeGreaterThanOrEqual(0);
    expect(box!.x + box!.width).toBeLessThanOrEqual(viewport.width + 1);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
    await sheet.getByRole('button', { name: '關閉' }).click();
  }
  expect(runtime.consoleErrors).toEqual([]);
  expect(runtime.pageErrors).toEqual([]);
});

test('perspective changes presentation without changing speaker or message snapshots', async ({ page }) => {
  const runtime = monitor(page);
  await seed(page);
  await page.goto('/chat/group-2');
  await dismissUpdateCenter(page);
  await expect(page.locator('#msg-group-2-self')).toHaveClass(/\bme\b/);
  await expect(page.locator('#msg-group-2-lunaris')).toHaveClass(/\bfriend\b/);
  await expect(page.locator('#msg-group-2-lunaris .message-perspective-mention')).toHaveText('提到了你');
  const speakerBefore = await page.locator('.current-speaker-trigger').getAttribute('aria-label');
  const messagesBefore = await page.evaluate(() => JSON.parse(localStorage.getItem('lunartide_data') || '{}').state.conversations.find((item: { id: string }) => item.id === 'group-2').messages);

  await page.getByRole('button', { name: '更多對話操作' }).click();
  await page.getByRole('menuitem', { name: '閱讀視角' }).click();
  const perspectiveSheet = page.getByRole('dialog', { name: '閱讀視角' });
  await perspectiveSheet.getByRole('button', { name: /LUNARIS/ }).click();
  await expect(page.locator('.cw-perspective-indicator')).toHaveText(/以 LUNARIS 視角/);
  await expect(page.locator('.current-speaker-trigger')).toHaveAttribute('aria-label', speakerBefore!);
  await expect(page.locator('#msg-group-2-self')).toHaveClass(/\bfriend\b/);
  await expect(page.locator('#msg-group-2-lunaris')).toHaveClass(/\bme\b/);
  await expect(page.locator('.message-perspective-mention')).toHaveCount(0);

  const messagesAfter = await page.evaluate(() => JSON.parse(localStorage.getItem('lunartide_data') || '{}').state.conversations.find((item: { id: string }) => item.id === 'group-2').messages);
  expect(messagesAfter).toEqual(messagesBefore);
  await page.getByRole('textbox', { name: '輸入訊息' }).fill('仍由原 speaker 發送');
  await page.getByRole('textbox', { name: '輸入訊息' }).press('Enter');
  await expect.poll(() => page.evaluate(() => {
    const conversation = JSON.parse(localStorage.getItem('lunartide_data') || '{}').state.conversations.find((item: { id: string }) => item.id === 'group-2');
    return conversation.messages.at(-1)?.senderParticipantId;
  })).toBe('self');
  await page.reload();
  await dismissUpdateCenter(page);
  await expect(page.locator('.cw-perspective-indicator')).toHaveText(/以 LUNARIS 視角/);
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem('lunartide_data') || '{}').state.conversations.find((item: { id: string }) => item.id === 'group-2').messages.find((item: { id: string }) => item.id === 'group-2-lunaris').senderSnapshot.displayName)).toBe('LUNARIS');

  await page.getByRole('button', { name: '更多對話操作' }).click();
  await page.getByRole('menuitem', { name: '群聊資料' }).click();
  await page.getByRole('button', { name: '查看 LUNARIS 的群成員資料' }).click();
  await page.getByRole('button', { name: '移除成員' }).click();
  await page.getByRole('button', { name: '確認移除' }).click();
  await expect(page.locator('.cw-perspective-indicator')).toHaveCount(0);
  await expect(page.locator('#msg-group-2-self')).toHaveClass(/\bme\b/);

  await page.goto('/chat/legacy-group');
  await dismissUpdateCenter(page);
  await page.getByRole('button', { name: '更多對話操作' }).click();
  await page.getByRole('menuitem', { name: '閱讀視角' }).click();
  await expect(page.getByRole('dialog', { name: '閱讀視角' }).locator('.mc-perspective-list button')).toHaveCount(2);
  expect(runtime.consoleErrors).toEqual([]);
  expect(runtime.pageErrors).toEqual([]);
});

test('perspective sheet stays contained and both identity selectors stay operable at the contract viewports', async ({ page }) => {
  const runtime = monitor(page);
  await seed(page);
  for (const viewport of [
    { width: 360, height: 800 },
    { width: 390, height: 844 },
    { width: 430, height: 932 },
    { width: 1440, height: 900 },
  ]) {
    await page.setViewportSize(viewport);
    await page.goto('/chat/group-2');
    await dismissUpdateCenter(page);
    await page.getByRole('button', { name: '更多對話操作' }).click();
    await page.getByRole('menuitem', { name: '閱讀視角' }).click();
    const sheet = page.getByRole('dialog', { name: '閱讀視角' });
    await expect(sheet).toBeVisible();
    const box = await sheet.boundingBox();
    expect(box).not.toBeNull();
    expect(box!.x).toBeGreaterThanOrEqual(0);
    expect(box!.x + box!.width).toBeLessThanOrEqual(viewport.width + 1);
    const option = sheet.locator('.mc-perspective-list button', { hasText: 'LUNARIS' });
    const optionBox = await option.boundingBox();
    const closeBox = await sheet.getByRole('button', { name: '關閉' }).boundingBox();
    expect(optionBox!.width).toBeGreaterThanOrEqual(44);
    expect(optionBox!.height).toBeGreaterThanOrEqual(44);
    expect(closeBox!.width).toBeGreaterThanOrEqual(44);
    expect(closeBox!.height).toBeGreaterThanOrEqual(44);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
    await option.click();
    await expect(sheet).toHaveCount(0);
    await expect(page.locator('.cw-perspective-indicator')).toHaveText(/以 LUNARIS 視角/);
    await expect(page.locator('.cw-pill-header')).toContainText('雙人群聊');
    await page.locator('.current-speaker-trigger').click();
    const speakerSheet = page.getByRole('dialog', { name: '選擇發言身份' });
    await expect(speakerSheet).toBeVisible();
    await speakerSheet.getByRole('button', { name: '關閉' }).click();
  }
  expect(runtime.consoleErrors).toEqual([]);
  expect(runtime.pageErrors).toEqual([]);
});
