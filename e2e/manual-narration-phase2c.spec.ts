import { test, expect, type Page, type ConsoleMessage } from '@playwright/test';

function monitor(page: Page) {
  const consoleErrors: string[] = [];
  const pageErrors: string[] = [];
  page.on('console', (message: ConsoleMessage) => { if (message.type() === 'error') consoleErrors.push(message.text()); });
  page.on('pageerror', (error) => pageErrors.push(String(error)));
  return { consoleErrors, pageErrors };
}

async function dismissUpdateCenter(page: Page) {
  await expect(page.locator('#pre-splash')).toHaveCount(0, { timeout: 20_000 });
  const close = page.locator('[aria-label="關閉更新公告"]');
  if (await close.count()) await close.click();
}

async function seed(page: Page) {
  await page.addInitScript(() => {
    const now = Date.now();
    const identities = [
      { id: 'self', kind: 'user', displayName: '我', avatarVariants: [], defaultAvatarVariantId: '', bio: '', personaPrompt: '', mentionAliases: [], allowManualSpeaking: true, archived: false, createdAt: 1, updatedAt: 1 },
      { id: 'rune', kind: 'ai', displayName: 'Rune', avatarVariants: [], defaultAvatarVariantId: '', bio: '', personaPrompt: '', mentionAliases: [], allowManualSpeaking: true, archived: false, createdAt: 1, updatedAt: 1 },
    ];
    const conversations = [
      {
        id: 'group-narr', title: '敘事測試群', kind: 'group', type: 'group',
        groupParticipants: [
          { identityId: 'self', role: 'admin', order: 0, joinedAt: 1, replyPolicy: 'smart' },
          { identityId: 'rune', role: 'member', order: 1, joinedAt: 1, replyPolicy: 'mention' },
        ],
        participants: [], participantIds: ['self', 'rune'],
        currentSpeakerParticipantId: 'self', currentPerspectiveParticipantId: 'self',
        messages: [], createdAt: now, updatedAt: now,
      },
    ];
    if (!localStorage.getItem('lunartide_data')) {
      localStorage.setItem('lunartide_data', JSON.stringify({ state: { auth: { authEnabled: true, username: '測試', passwordHash: 'test', isUnlocked: false }, profile: { displayName: '測試', avatarInitial: '測', avatarColor: 'user' }, partner: { name: 'Rune', avatarInitial: 'R', avatarColor: 'char' }, conversations, activeConversationId: 'group-narr', messages: [], userName: '測試' }, version: 0 }));
    }
    if (!localStorage.getItem('lunartide-identities')) {
      localStorage.setItem('lunartide-identities', JSON.stringify({ state: { identities }, version: 0 }));
    }
    localStorage.setItem('lunartide_update_notes_v1', '[]');
    sessionStorage.setItem('lunartide_auth_unlocked', 'true');
  });
}

test.describe('Phase 2C-A — Manual Narration Foundation', () => {
  test('narration button sends narrator message with distinct visual treatment', async ({ page }) => {
    const runtime = monitor(page);
    await seed(page);
    await page.goto('/chat/group-narr');
    await dismissUpdateCenter(page);
    await expect(page.locator('.cw-pill-header')).toContainText('敘事測試群', { timeout: 10000 });

    // Type text — narration button only appears when canSend (text not empty)
    await page.locator('textarea.tg-textarea').fill('夜幕降臨，群星閃爍。');
    const narrateBtn = page.getByTestId('composer-narrate');
    await expect(narrateBtn).toBeVisible();
    await expect(narrateBtn).toHaveAttribute('aria-label', '旁白');
    await narrateBtn.click();

    // Narrator message rendered with distinct styling
    const narratorChunk = page.locator('.message-chunk.narrator');
    await expect(narratorChunk).toBeVisible();
    await expect(narratorChunk.locator('.chunk-narrator-label')).toHaveText('旁白');
    await expect(narratorChunk.locator('.message-narrator-text')).toHaveText('夜幕降臨，群星閃爍。');

    // No bubble background — narrator messages use .message-row.narrator, not .message-bubble
    await expect(narratorChunk.locator('.message-bubble')).toHaveCount(0);

    // Narrator chunk is center-aligned
    await expect(narratorChunk).toHaveCSS('align-items', 'center');

    // Message persisted with correct senderParticipantId
    const stored = await page.evaluate(() => {
      const convs = JSON.parse(localStorage.getItem('lunartide_data') || '{}').state.conversations;
      const conv = convs.find((c: { id: string }) => c.id === 'group-narr');
      return conv?.messages?.[0];
    });
    expect(stored.senderParticipantId).toBe('narrator');
    expect(stored.controlSource).toBe('system');
    expect(stored.content).toBe('夜幕降臨，群星閃爍。');

    expect(runtime.consoleErrors).toEqual([]);
    expect(runtime.pageErrors).toEqual([]);
  });

  test('narrator is NOT in speaker selector or perspective selector', async ({ page }) => {
    const runtime = monitor(page);
    await seed(page);
    await page.goto('/chat/group-narr');
    await dismissUpdateCenter(page);

    // Open speaker selector
    await page.locator('.current-speaker-trigger').click();
    const speakerSheet = page.getByRole('dialog', { name: '選擇發言身份' });
    await expect(speakerSheet).toBeVisible();
    await expect(speakerSheet.locator('.mc-speaker-card', { hasText: '旁白' })).toHaveCount(0);
    await speakerSheet.getByRole('button', { name: '關閉' }).click();

    // Open perspective selector
    await page.getByRole('button', { name: '更多對話操作' }).click();
    await page.getByRole('menuitem', { name: '閱讀視角' }).click();
    const perspectiveSheet = page.getByRole('dialog', { name: '閱讀視角' });
    await expect(perspectiveSheet).toBeVisible();
    await expect(perspectiveSheet.locator('.mc-perspective-list button', { hasText: '旁白' })).toHaveCount(0);
    await perspectiveSheet.getByRole('button', { name: '關閉' }).click();

    expect(runtime.consoleErrors).toEqual([]);
    expect(runtime.pageErrors).toEqual([]);
  });

  test('narrator message does not trigger AI responder', async ({ page }) => {
    const runtime = monitor(page);
    await seed(page);
    await page.goto('/chat/group-narr');
    await dismissUpdateCenter(page);

    // Send narrator message
    await page.locator('textarea.tg-textarea').fill('場景描述文字。');
    await page.getByTestId('composer-narrate').click();

    // Wait briefly for any AI response
    await page.waitForTimeout(1500);

    // Only the narrator message should exist — no AI response
    const messages = await page.evaluate(() => {
      const convs = JSON.parse(localStorage.getItem('lunartide_data') || '{}').state.conversations;
      return convs.find((c: { id: string }) => c.id === 'group-narr')?.messages || [];
    });
    expect(messages).toHaveLength(1);
    expect(messages[0].senderParticipantId).toBe('narrator');

    expect(runtime.consoleErrors).toEqual([]);
    expect(runtime.pageErrors).toEqual([]);
  });

  test('narration button only appears in group chats', async ({ page }) => {
    const runtime = monitor(page);
    await page.addInitScript(() => {
      const now = Date.now();
      const identities = [
        { id: 'self', kind: 'user', displayName: '我', avatarVariants: [], defaultAvatarVariantId: '', bio: '', personaPrompt: '', mentionAliases: [], allowManualSpeaking: true, archived: false, createdAt: 1, updatedAt: 1 },
        { id: 'rune', kind: 'ai', displayName: 'Rune', avatarVariants: [], defaultAvatarVariantId: '', bio: '', personaPrompt: '', mentionAliases: [], allowManualSpeaking: true, archived: false, createdAt: 1, updatedAt: 1 },
      ];
      const conversations = [
        { id: 'direct', title: 'Rune', kind: 'direct', type: 'direct', participantIds: ['self', 'rune'], messages: [], createdAt: now, updatedAt: now },
      ];
      if (!localStorage.getItem('lunartide_data')) {
        localStorage.setItem('lunartide_data', JSON.stringify({ state: { auth: { authEnabled: true, username: '測試', passwordHash: 'test', isUnlocked: false }, profile: { displayName: '測試', avatarInitial: '測', avatarColor: 'user' }, partner: { name: 'Rune', avatarInitial: 'R', avatarColor: 'char' }, conversations, activeConversationId: 'direct', messages: [], userName: '測試' }, version: 0 }));
      }
      if (!localStorage.getItem('lunartide-identities')) {
        localStorage.setItem('lunartide-identities', JSON.stringify({ state: { identities }, version: 0 }));
      }
      localStorage.setItem('lunartide_update_notes_v1', '[]');
      sessionStorage.setItem('lunartide_auth_unlocked', 'true');
    });
    await page.goto('/chat/direct');
    await dismissUpdateCenter(page);
    // Type text to trigger canSend
    await page.locator('textarea.tg-textarea').fill('test');
    await expect(page.getByTestId('composer-narrate')).toHaveCount(0);
    expect(runtime.consoleErrors).toEqual([]);
    expect(runtime.pageErrors).toEqual([]);
  });

  test('viewport sweep: narrator message contained, no overflow', async ({ page }) => {
    const runtime = monitor(page);
    await seed(page);
    for (const vp of [
      { width: 360, height: 800 },
      { width: 390, height: 844 },
      { width: 430, height: 932 },
      { width: 1440, height: 900 },
    ]) {
      await page.setViewportSize(vp);
      await page.goto('/chat/group-narr');
      await dismissUpdateCenter(page);
      await expect(page.locator('.cw-pill-header')).toContainText('敘事測試群', { timeout: 10000 });
      await page.locator('textarea.tg-textarea').fill('這是一段旁白文字，用於測試視口行為。');
      await expect(page.getByTestId('composer-narrate')).toBeVisible();
      await page.getByTestId('composer-narrate').click();
      await expect(page.locator('.message-chunk.narrator')).toBeVisible();
      expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
    }
    expect(runtime.consoleErrors).toEqual([]);
    expect(runtime.pageErrors).toEqual([]);
  });
});
