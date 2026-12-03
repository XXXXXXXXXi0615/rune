import { expect, test, type Locator, type Page } from '@playwright/test';

const GROUP_ID = 'alignment-read-group';
const DIRECT_ID = 'alignment-read-direct';

async function seed(page: Page, theme: 'light' | 'dark') {
  await page.addInitScript(({ groupId, seededTheme }) => {
    const now = Date.now();
    const makeIdentity = (id: string, kind: 'user' | 'ai', displayName: string) => ({
      id, kind, displayName, avatarVariants: [], defaultAvatarVariantId: '', bio: '', personaPrompt: '', mentionAliases: [id], allowManualSpeaking: true, archived: false, createdAt: now, updatedAt: now,
    });
    const messages = [
      { id: 'self-short', type: 'text', sender: 'me', senderParticipantId: 'self', senderSnapshot: { identityId: 'self', displayName: '我', fallbackSeed: 'self', kind: 'user' }, controlSource: 'user', content: '短訊息', time: new Date(now - 3_000).toISOString(), status: 'sent', deliveryStatus: 'sent' },
      { id: 'other-long', type: 'text', sender: 'assistant', senderParticipantId: 'lunaris', senderSnapshot: { identityId: 'lunaris', displayName: 'LUNARIS', fallbackSeed: 'lunaris', kind: 'ai' }, controlSource: 'user', content: '這是合成的多行測試訊息，用來確認頭像、名稱、氣泡與時間不會互相推擠。\n第二行仍需保持正確對齊。', time: new Date(now - 2_000).toISOString(), status: 'sent', deliveryStatus: 'sending' },
      { id: 'other-image', type: 'image', sender: 'assistant', senderParticipantId: 'lunaris', senderSnapshot: { identityId: 'lunaris', displayName: 'LUNARIS', fallbackSeed: 'lunaris', kind: 'ai' }, controlSource: 'ai', assetId: 'synthetic-missing-image', fileName: 'synthetic.png', time: new Date(now - 1_000).toISOString(), status: 'sent', deliveryStatus: 'sent' },
    ];
    localStorage.setItem('lunartide-identities', JSON.stringify({ state: { identities: [makeIdentity('self', 'user', '我'), makeIdentity('lunaris', 'ai', 'LUNARIS')] }, version: 0 }));
    localStorage.setItem('lunartide_data', JSON.stringify({ state: {
      theme: seededTheme,
      auth: { authEnabled: false, username: '測試', passwordHash: '', isUnlocked: true },
      profile: { displayName: '測試', avatarInitial: '測', avatarColor: 'user' },
      partner: { name: 'LUNARIS', avatarInitial: 'L', avatarColor: 'char' },
      conversations: [{
        id: groupId, kind: 'group', type: 'group', title: '對齊測試', customTitle: '對齊測試', savedToContacts: true,
        messages, unread: 2, createdAt: now, updatedAt: now, participantIds: ['self', 'lunaris'],
        participants: [{ id: 'self', name: '我', avatarInitial: '我', controlMode: 'user', isSelf: true }, { id: 'lunaris', name: 'LUNARIS', avatarInitial: 'L', controlMode: 'auto' }],
        groupParticipants: [{ identityId: 'self', order: 0, joinedAt: now, role: 'admin', replyPolicy: 'mention' }, { identityId: 'lunaris', order: 1, joinedAt: now, role: 'member', replyPolicy: 'mention' }],
        currentSpeakerParticipantId: 'self', replyPolicy: 'mention',
      }],
      activeConversationId: groupId, messages: [], userName: '測試',
    }, version: 0 }));
    localStorage.setItem('lunartide_update_seen_version_v1', '2026.06.15');
  }, { groupId: GROUP_ID, seededTheme: theme });
}

async function seedDirect(page: Page) {
  await page.addInitScript(({ conversationId }) => {
    const now = Date.now();
    localStorage.setItem('lunartide_data', JSON.stringify({ state: {
      theme: 'light', auth: { authEnabled: false, username: '測試', passwordHash: '', isUnlocked: true },
      profile: { displayName: '測試', avatarInitial: '測', avatarColor: 'user' },
      partner: { name: 'LUNARIS', avatarInitial: 'L', avatarColor: 'char' },
      conversations: [{ id: conversationId, kind: 'direct', type: 'direct', title: '單人對話測試', savedToContacts: true, unread: 1, createdAt: now, updatedAt: now, messages: [
        { id: 'direct-self', type: 'text', sender: 'me', content: '我的直接訊息', time: new Date(now - 2_000).toISOString(), status: 'sent', deliveryStatus: 'delivered' },
        { id: 'direct-other', type: 'text', sender: 'assistant', content: '對方的直接訊息', time: new Date(now - 1_000).toISOString(), status: 'sent', deliveryStatus: 'sent' },
      ] }],
      activeConversationId: conversationId, messages: [], userName: '測試',
    }, version: 0 }));
    localStorage.setItem('lunartide_update_seen_version_v1', '2026.06.15');
  }, { conversationId: DIRECT_ID });
}

async function openChat(page: Page, conversationId = GROUP_ID) {
  await page.route('**://fonts.googleapis.com/**', (route) => route.fulfill({ status: 200, contentType: 'text/css', body: '' }));
  await page.goto(`/chat/${conversationId}`);
  await expect(page.locator('#pre-splash')).toHaveCount(0, { timeout: 20_000 });
  await expect(page.locator('[id^="msg-"]').first()).toBeVisible({ timeout: 20_000 });
  await page.waitForTimeout(300);
}

test('direct chat keeps both sides aligned and clears local unread state', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await seedDirect(page);
  await openChat(page, DIRECT_ID);

  await expectAligned(page.locator('#msg-direct-self'), 'me');
  await expectAligned(page.locator('#msg-direct-other'), 'friend');
  await expect(page.locator('#msg-direct-self .message-meta__status')).toHaveText('已送出');
  await expect(page.locator('#msg-direct-other .message-meta__status')).toHaveCount(0);
  await expect.poll(() => page.evaluate((conversationId) => {
    const raw = localStorage.getItem('lunartide_data');
    const state = raw ? JSON.parse(raw).state : null;
    const conversation = state?.conversations?.find((item: { id: string }) => item.id === conversationId);
    return { unread: conversation?.unread, incomingStatus: conversation?.messages?.find((item: { id: string }) => item.id === 'direct-other')?.status };
  }, DIRECT_ID)).toEqual({ unread: 0, incomingStatus: 'read' });
});

async function expectAligned(row: Locator, side: 'me' | 'friend') {
  const geometry = await row.evaluate((element, alignment) => {
    const avatar = element.querySelector<HTMLElement>('.message-row-avatar');
    const bubble = element.querySelector<HTMLElement>('.message-bubble');
    const meta = element.querySelector<HTMLElement>('.message-meta');
    const sender = element.querySelector<HTMLElement>('.message-row-sender');
    if (!avatar || !bubble) throw new Error('message geometry is incomplete');
    const a = avatar.getBoundingClientRect();
    const b = bubble.getBoundingClientRect();
    const m = meta?.getBoundingClientRect();
    const s = sender?.getBoundingClientRect();
    return {
      bottomDelta: Math.abs(a.bottom - b.bottom),
      gap: alignment === 'me' ? a.left - b.right : b.left - a.right,
      metaBelowBubble: m ? m.top >= b.bottom : true,
      avatarClearOfMeta: m ? a.bottom <= m.top : true,
      senderAboveBubble: s ? s.bottom <= b.top + 1 : true,
    };
  }, side);
  expect(geometry.bottomDelta).toBeLessThanOrEqual(1);
  expect(geometry.gap).toBeGreaterThanOrEqual(7);
  expect(geometry.gap).toBeLessThanOrEqual(9);
  expect(geometry.metaBelowBubble).toBe(true);
  expect(geometry.avatarClearOfMeta).toBe(true);
  expect(geometry.senderAboveBubble).toBe(true);
}

for (const viewport of [{ width: 360, height: 800 }, { width: 390, height: 844 }, { width: 430, height: 932 }, { width: 1440, height: 900 }]) {
  test(`${viewport.width}px: avatar geometry and receipt semantics`, async ({ page }, testInfo) => {
    await page.setViewportSize(viewport);
    await seed(page, testInfo.project.name === 'webkit' ? 'light' : 'dark');
    await openChat(page);

    await expectAligned(page.locator('#msg-self-short'), 'me');
    await expectAligned(page.locator('#msg-other-long'), 'friend');
    await expect(page.locator('#msg-self-short .message-meta__status')).toHaveText('已送出');
    await expect(page.locator('#msg-other-long .message-meta__status')).toHaveCount(0);
    await expect(page.getByText('未讀', { exact: true })).toHaveCount(0);

    await expect.poll(() => page.evaluate((groupId) => {
      const raw = localStorage.getItem('lunartide_data');
      const state = raw ? JSON.parse(raw).state : null;
      const conversation = state?.conversations?.find((item: { id: string }) => item.id === groupId);
      return {
        unread: conversation?.unread,
        incomingStatuses: conversation?.messages?.filter((item: { sender: string }) => item.sender !== 'me').map((item: { status: string }) => item.status),
      };
    }, GROUP_ID)).toEqual({ unread: 0, incomingStatuses: ['read', 'read'] });

    await page.reload();
    await expect(page.locator('#pre-splash')).toHaveCount(0, { timeout: 20_000 });
    await expect(page.locator('#msg-self-short')).toBeVisible();
    await expect(page.getByText('未讀', { exact: true })).toHaveCount(0);

    if (viewport.width === 390) {
      await page.screenshot({ path: `docs/reports/evidence/chat-message-alignment-read-status/after-390-${testInfo.project.name}.png`, fullPage: true });
    }
  });
}
