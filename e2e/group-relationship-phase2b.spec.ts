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
  // UpdateCenter mounts into a portal asynchronously after boot; wait for its backdrop
  // to appear, then dismiss it, and only proceed once the backdrop is gone.
  try {
    await expect(page.locator('.update-center-backdrop')).toHaveCount(1, { timeout: 5000 });
  } catch {
    return;
  }
  await page.locator('[aria-label="關閉更新公告"]').click();
  await expect(page.locator('.update-center-backdrop')).toHaveCount(0, { timeout: 5000 });
}

async function seed(page: Page) {
  const now = Date.now();
  await page.addInitScript(() => {
    const now = Date.now();
    const identities = [
      { id: 'self', kind: 'user', displayName: '我', avatarVariants: [], defaultAvatarVariantId: '', bio: '', personaPrompt: '', mentionAliases: [], allowManualSpeaking: true, archived: false, createdAt: 1, updatedAt: 1 },
      { id: 'rune', kind: 'ai', displayName: 'Rune', avatarVariants: [], defaultAvatarVariantId: '', bio: '', personaPrompt: '', mentionAliases: [], allowManualSpeaking: true, archived: false, createdAt: 1, updatedAt: 1 },
      { id: 'shuri', kind: 'ai', displayName: 'shuri', avatarVariants: [], defaultAvatarVariantId: '', bio: '', personaPrompt: '', mentionAliases: [], allowManualSpeaking: true, archived: false, createdAt: 1, updatedAt: 1 },
      { id: 'haru', kind: 'ai', displayName: 'Haru', avatarVariants: [], defaultAvatarVariantId: '', bio: '', personaPrompt: '', mentionAliases: [], allowManualSpeaking: true, archived: false, createdAt: 1, updatedAt: 1 },
    ];
    const conversations = [
      {
        id: 'group-rel', title: '關係測試群', kind: 'group', type: 'group',
        groupParticipants: [
          { identityId: 'self', role: 'admin', order: 0, joinedAt: 1, replyPolicy: 'smart' },
          { identityId: 'rune', role: 'member', order: 1, joinedAt: 1, replyPolicy: 'smart' },
          { identityId: 'shuri', role: 'member', order: 2, joinedAt: 1, replyPolicy: 'mention' },
          { identityId: 'haru', role: 'member', order: 3, joinedAt: 1, replyPolicy: 'mention' },
        ],
        participants: [], participantIds: ['self', 'rune', 'shuri', 'haru'],
        currentSpeakerParticipantId: 'self', currentPerspectiveParticipantId: 'self',
        messages: [
          { id: 'm1', sender: 'me', senderParticipantId: 'self', type: 'text', content: '大家好', time: new Date(now).toISOString(), status: 'sent' },
          { id: 'm2', sender: 'assistant', senderParticipantId: 'rune', type: 'text', content: '你好', time: new Date(now + 1000).toISOString(), status: 'sent', senderSnapshot: { identityId: 'rune', displayName: 'Rune' } },
        ],
        groupRelationships: [],
        createdAt: now, updatedAt: now,
      },
    ];
    if (!localStorage.getItem('lunartide_data')) {
      localStorage.setItem('lunartide_data', JSON.stringify({ state: { auth: { authEnabled: true, username: '測試', passwordHash: 'test', isUnlocked: false }, profile: { displayName: '測試', avatarInitial: '測', avatarColor: 'user' }, partner: { name: 'LUNARIS', avatarInitial: 'L', avatarColor: 'char' }, conversations, activeConversationId: 'group-rel', messages: [], userName: '測試' }, version: 0 }));
    }
    if (!localStorage.getItem('lunartide-identities')) {
      localStorage.setItem('lunartide-identities', JSON.stringify({ state: { identities }, version: 0 }));
    }
    localStorage.setItem('lunartide_update_notes_v1', '[]');
    sessionStorage.setItem('lunartide_auth_unlocked', 'true');
  });
}

test.describe('Phase 2B — Group Relationship Layer', () => {
  test('A. open group settings → 角色關係 entry visible', async ({ page }) => {
    const runtime = monitor(page);
    await seed(page);
    await page.goto('/chat/group-rel');
    await dismissUpdateCenter(page);
    await page.getByRole('button', { name: '更多對話操作' }).click();
    await page.getByRole('menuitem', { name: '群聊資料' }).click();
    await expect(page.getByRole('button', { name: '管理角色關係' })).toBeVisible();
    await expect(page.getByRole('button', { name: '管理角色關係' })).toContainText('未設定');
    expect(runtime.consoleErrors).toEqual([]);
    expect(runtime.pageErrors).toEqual([]);
  });

  test('B. create Rune → shuri relationship', async ({ page }) => {
    const runtime = monitor(page);
    await seed(page);
    await page.goto('/chat/group-rel');
    await dismissUpdateCenter(page);
    await page.getByRole('button', { name: '更多對話操作' }).click();
    await page.getByRole('menuitem', { name: '群聊資料' }).click();
    await page.getByRole('button', { name: '管理角色關係' }).click();
    const sheet = page.getByRole('dialog', { name: '角色關係' });
    await expect(sheet).toBeVisible();
    await sheet.locator('select').first().selectOption('rune');
    await sheet.getByRole('button', { name: /shuri/ }).click();
    const editor = page.getByRole('dialog', { name: '編輯關係' });
    await expect(editor).toBeVisible();
    await expect(editor).toContainText('Rune → shuri');
    await editor.locator('select').selectOption('protective');
    await editor.getByPlaceholder('可選：補充說明').fill('會主動提醒');
    await editor.getByRole('button', { name: '儲存' }).click();
    await expect(sheet).toBeVisible();
    await expect(sheet.getByRole('button', { name: /shuri 保護/ })).toBeVisible();
    expect(runtime.consoleErrors).toEqual([]);
    expect(runtime.pageErrors).toEqual([]);
  });

  test('C. reload → relationship persists', async ({ page }) => {
    const runtime = monitor(page);
    await seed(page);
    await page.goto('/chat/group-rel');
    await dismissUpdateCenter(page);
    await page.getByRole('button', { name: '更多對話操作' }).click();
    await page.getByRole('menuitem', { name: '群聊資料' }).click();
    await page.getByRole('button', { name: '管理角色關係' }).click();
    const sheet = page.getByRole('dialog', { name: '角色關係' });
    await sheet.locator('select').first().selectOption('rune');
    await sheet.getByRole('button', { name: /shuri/ }).click();
    const editor = page.getByRole('dialog', { name: '編輯關係' });
    await editor.locator('select').selectOption('protective');
    await editor.getByRole('button', { name: '儲存' }).click();
    await sheet.getByRole('button', { name: '關閉' }).click();
    await page.locator('.mc-group-drawer').getByRole('button', { name: '關閉' }).click();
    await page.reload();
    await dismissUpdateCenter(page);
    await page.getByRole('button', { name: '更多對話操作' }).click();
    await page.getByRole('menuitem', { name: '群聊資料' }).click();
    await expect(page.getByRole('button', { name: '管理角色關係' })).toContainText('1 段關係');
    await page.getByRole('button', { name: '管理角色關係' }).click();
    const sheetAfter = page.getByRole('dialog', { name: '角色關係' });
    await sheetAfter.locator('select').first().selectOption('rune');
    await expect(sheetAfter.getByRole('button', { name: /shuri 保護/ })).toBeVisible();
    expect(runtime.consoleErrors).toEqual([]);
    expect(runtime.pageErrors).toEqual([]);
  });

  test('D. GroupMemberProfile shows relationship', async ({ page }) => {
    const runtime = monitor(page);
    await seed(page);
    await page.goto('/chat/group-rel');
    await dismissUpdateCenter(page);
    await page.getByRole('button', { name: '更多對話操作' }).click();
    await page.getByRole('menuitem', { name: '群聊資料' }).click();
    await page.getByRole('button', { name: '管理角色關係' }).click();
    const sheet = page.getByRole('dialog', { name: '角色關係' });
    await sheet.locator('select').first().selectOption('rune');
    await sheet.getByRole('button', { name: /shuri/ }).click();
    const editor = page.getByRole('dialog', { name: '編輯關係' });
    await editor.locator('select').selectOption('protective');
    await editor.getByRole('button', { name: '儲存' }).click();
    await sheet.getByRole('button', { name: '關閉' }).click();
    await page.getByRole('button', { name: '查看 Rune 的群成員資料' }).click();
    const profile = page.getByRole('dialog', { name: 'Rune' });
    await expect(profile).toBeVisible();
    await expect(profile).toContainText('保護');
    expect(runtime.consoleErrors).toEqual([]);
    expect(runtime.pageErrors).toEqual([]);
  });

  test('E. create shuri → Rune with different value → both render separately', async ({ page }) => {
    const runtime = monitor(page);
    await seed(page);
    await page.goto('/chat/group-rel');
    await dismissUpdateCenter(page);
    await page.getByRole('button', { name: '更多對話操作' }).click();
    await page.getByRole('menuitem', { name: '群聊資料' }).click();
    await page.getByRole('button', { name: '管理角色關係' }).click();
    const sheet = page.getByRole('dialog', { name: '角色關係' });
    await sheet.locator('select').first().selectOption('rune');
    await sheet.getByRole('button', { name: /shuri/ }).click();
    const editor1 = page.getByRole('dialog', { name: '編輯關係' });
    await editor1.locator('select').selectOption('protective');
    await editor1.getByRole('button', { name: '儲存' }).click();
    await sheet.locator('select').first().selectOption('shuri');
    await sheet.getByRole('button', { name: /Rune/ }).click();
    const editor2 = page.getByRole('dialog', { name: '編輯關係' });
    await expect(editor2).toContainText('shuri → Rune');
    await editor2.locator('select').selectOption('dependent');
    await editor2.getByRole('button', { name: '儲存' }).click();
    await sheet.locator('select').first().selectOption('rune');
    await expect(sheet.getByRole('button', { name: /shuri 保護/ })).toBeVisible();
    await sheet.locator('select').first().selectOption('shuri');
    await expect(sheet.getByRole('button', { name: /Rune 依賴/ })).toBeVisible();
    expect(runtime.consoleErrors).toEqual([]);
    expect(runtime.pageErrors).toEqual([]);
  });

  test('F. rename Rune → relationship remains', async ({ page }) => {
    const runtime = monitor(page);
    await seed(page);
    await page.goto('/chat/group-rel');
    await dismissUpdateCenter(page);
    await page.getByRole('button', { name: '更多對話操作' }).click();
    await page.getByRole('menuitem', { name: '群聊資料' }).click();
    await page.getByRole('button', { name: '管理角色關係' }).click();
    const sheet = page.getByRole('dialog', { name: '角色關係' });
    await sheet.locator('select').first().selectOption('rune');
    await sheet.getByRole('button', { name: /shuri/ }).click();
    const editor = page.getByRole('dialog', { name: '編輯關係' });
    await editor.locator('select').selectOption('protective');
    await editor.getByRole('button', { name: '儲存' }).click();
    await sheet.getByRole('button', { name: '關閉' }).click();
    await page.getByRole('button', { name: '查看 Rune 的群成員資料' }).click();
    const profile = page.locator('.gc-member-profile');
    await profile.locator('input').first().fill('露娜');
    await profile.locator('input').first().blur();
    await profile.getByRole('button', { name: '關閉' }).click();
    await page.getByRole('button', { name: '管理角色關係' }).click();
    const sheetAfter = page.getByRole('dialog', { name: '角色關係' });
    await sheetAfter.locator('select').first().selectOption('rune');
    await expect(sheetAfter.getByRole('button', { name: /shuri 保護/ })).toBeVisible();
    expect(runtime.consoleErrors).toEqual([]);
    expect(runtime.pageErrors).toEqual([]);
  });

  test('G. switch perspective → relationship unchanged', async ({ page }) => {
    const runtime = monitor(page);
    await seed(page);
    await page.goto('/chat/group-rel');
    await dismissUpdateCenter(page);
    await page.getByRole('button', { name: '更多對話操作' }).click();
    await page.getByRole('menuitem', { name: '群聊資料' }).click();
    await page.getByRole('button', { name: '管理角色關係' }).click();
    const sheet = page.getByRole('dialog', { name: '角色關係' });
    await sheet.locator('select').first().selectOption('rune');
    await sheet.getByRole('button', { name: /shuri/ }).click();
    const editor = page.getByRole('dialog', { name: '編輯關係' });
    await editor.locator('select').selectOption('protective');
    await editor.getByRole('button', { name: '儲存' }).click();
    await sheet.getByRole('button', { name: '關閉' }).click();
    await page.locator('.mc-group-drawer').getByRole('button', { name: '關閉' }).click();
    const relsBefore = await page.evaluate(() => JSON.parse(localStorage.getItem('lunartide_data') || '{}').state.conversations.find((c: { id: string }) => c.id === 'group-rel').groupRelationships);
    await page.getByRole('button', { name: '更多對話操作' }).click();
    await page.getByRole('menuitem', { name: '閱讀視角' }).click();
    const perspectiveSheet = page.getByRole('dialog', { name: '閱讀視角' });
    await perspectiveSheet.getByRole('button', { name: /Rune/ }).click();
    const relsAfter = await page.evaluate(() => JSON.parse(localStorage.getItem('lunartide_data') || '{}').state.conversations.find((c: { id: string }) => c.id === 'group-rel').groupRelationships);
    expect(relsAfter).toEqual(relsBefore);
    expect(runtime.consoleErrors).toEqual([]);
    expect(runtime.pageErrors).toEqual([]);
  });

  test('H. switch speaker → relationship unchanged', async ({ page }) => {
    const runtime = monitor(page);
    await seed(page);
    await page.goto('/chat/group-rel');
    await dismissUpdateCenter(page);
    await page.getByRole('button', { name: '更多對話操作' }).click();
    await page.getByRole('menuitem', { name: '群聊資料' }).click();
    await page.getByRole('button', { name: '管理角色關係' }).click();
    const sheet = page.getByRole('dialog', { name: '角色關係' });
    await sheet.locator('select').first().selectOption('rune');
    await sheet.getByRole('button', { name: /shuri/ }).click();
    const editor = page.getByRole('dialog', { name: '編輯關係' });
    await editor.locator('select').selectOption('protective');
    await editor.getByRole('button', { name: '儲存' }).click();
    await sheet.getByRole('button', { name: '關閉' }).click();
    await page.locator('.mc-group-drawer').getByRole('button', { name: '關閉' }).click();
    const relsBefore = await page.evaluate(() => JSON.parse(localStorage.getItem('lunartide_data') || '{}').state.conversations.find((c: { id: string }) => c.id === 'group-rel').groupRelationships);
    await page.locator('.current-speaker-trigger').click();
    const speakerSheet = page.getByRole('dialog', { name: '選擇發言身份' });
    await speakerSheet.getByRole('button', { name: /Rune/ }).click();
    const relsAfter = await page.evaluate(() => JSON.parse(localStorage.getItem('lunartide_data') || '{}').state.conversations.find((c: { id: string }) => c.id === 'group-rel').groupRelationships);
    expect(relsAfter).toEqual(relsBefore);
    expect(runtime.consoleErrors).toEqual([]);
    expect(runtime.pageErrors).toEqual([]);
  });

  test('I. remove participant → dangling relationship disappears', async ({ page }) => {
    const runtime = monitor(page);
    await seed(page);
    await page.goto('/chat/group-rel');
    await dismissUpdateCenter(page);
    await page.getByRole('button', { name: '更多對話操作' }).click();
    await page.getByRole('menuitem', { name: '群聊資料' }).click();
    await page.getByRole('button', { name: '管理角色關係' }).click();
    const sheet = page.getByRole('dialog', { name: '角色關係' });
    await sheet.locator('select').first().selectOption('rune');
    await sheet.getByRole('button', { name: /shuri/ }).click();
    const editor = page.getByRole('dialog', { name: '編輯關係' });
    await editor.locator('select').selectOption('protective');
    await editor.getByRole('button', { name: '儲存' }).click();
    await sheet.getByRole('button', { name: '關閉' }).click();
    await page.getByRole('button', { name: '查看 shuri 的群成員資料' }).click();
    const profile = page.locator('.gc-member-profile');
    await expect(profile).toBeVisible();
    const removeBtn = profile.getByRole('button', { name: '移除成員' });
    await removeBtn.scrollIntoViewIfNeeded();
    await removeBtn.click();
    await profile.getByRole('button', { name: '確認移除' }).click();
    const rels = await page.evaluate(() => JSON.parse(localStorage.getItem('lunartide_data') || '{}').state.conversations.find((c: { id: string }) => c.id === 'group-rel').groupRelationships);
    expect(rels).toEqual([]);
    expect(runtime.consoleErrors).toEqual([]);
    expect(runtime.pageErrors).toEqual([]);
  });

  test('J. send message after relationship change → normal sender snapshot', async ({ page }) => {
    const runtime = monitor(page);
    await seed(page);
    await page.goto('/chat/group-rel');
    await dismissUpdateCenter(page);
    await page.getByRole('button', { name: '更多對話操作' }).click();
    await page.getByRole('menuitem', { name: '群聊資料' }).click();
    await page.getByRole('button', { name: '管理角色關係' }).click();
    const sheet = page.getByRole('dialog', { name: '角色關係' });
    await sheet.locator('select').first().selectOption('rune');
    await sheet.getByRole('button', { name: /shuri/ }).click();
    const editor = page.getByRole('dialog', { name: '編輯關係' });
    await editor.locator('select').selectOption('protective');
    await editor.getByRole('button', { name: '儲存' }).click();
    await sheet.getByRole('button', { name: '關閉' }).click();
    await page.locator('.mc-group-drawer').getByRole('button', { name: '關閉' }).click();
    await page.getByRole('textbox', { name: '輸入訊息' }).fill('關係建立後的訊息');
    await page.getByRole('textbox', { name: '輸入訊息' }).press('Enter');
    await expect.poll(() => page.evaluate(() => {
      const conv = JSON.parse(localStorage.getItem('lunartide_data') || '{}').state.conversations.find((c: { id: string }) => c.id === 'group-rel');
      return conv.messages.at(-1)?.senderParticipantId;
    })).toBe('self');
    expect(runtime.consoleErrors).toEqual([]);
    expect(runtime.pageErrors).toEqual([]);
  });
});
