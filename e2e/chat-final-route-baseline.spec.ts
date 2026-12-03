import { expect, type Page } from '@playwright/test';
import { test } from './helpers/headerClosure';
import { collectErrors, expectClean, prepareInteractiveApp, unlockWithDefaults } from './helpers/unlock';

async function seedBaseline(page: Page) {
  await unlockWithDefaults(page);
  await page.addInitScript(() => {
    const data = JSON.parse(localStorage.getItem('lunartide_data') || '{"state":{}}');
    const now = Date.now();
    const history = Array.from({ length: 72 }, (_, index) => ({
      id: `history-${index}`,
      type: 'text',
      sender: index % 2 ? 'assistant' : 'me',
      content: `基準訊息 ${index + 1}：${'潮汐文字'.repeat(8)}`,
      time: new Date(now - (72 - index) * 1000).toISOString(),
      status: 'read',
    }));
    data.state.profile = { displayName: 'Hibiki', avatarInitial: 'H', avatarColor: 'user' };
    data.state.partner = { name: 'Rune', displayName: 'Rune', avatarInitial: 'R', avatarColor: 'char' };
    data.state.conversations = [
      { id: 'baseline-direct', title: 'Rune', kind: 'direct', type: 'direct', participantIds: ['self', 'rune'], messages: history, createdAt: now, updatedAt: now },
      { id: 'baseline-group', title: '月潮小組', kind: 'group', type: 'group', participantIds: ['self', 'rune'], participants: [{ id: 'self', name: 'Hibiki', isSelf: true, controlMode: 'user' }, { id: 'rune', name: 'Rune', controlMode: 'auto' }], groupParticipants: [{ identityId: 'self', order: 0, joinedAt: now, role: 'admin', replyPolicy: 'smart' }, { identityId: 'rune', order: 1, joinedAt: now, role: 'member', replyPolicy: 'smart' }], currentSpeakerParticipantId: 'self', messages: history.slice(0, 4), createdAt: now, updatedAt: now },
    ];
    data.state.activeConversationId = 'baseline-direct';
    data.state.chatContacts = [];
    localStorage.setItem('lunartide_data', JSON.stringify(data));
    localStorage.setItem('lunartide-identities', JSON.stringify({ state: { identities: [
      { id: 'self', kind: 'user', displayName: 'Hibiki', avatarVariants: [], defaultAvatarVariantId: '', bio: '', personaPrompt: '', mentionAliases: ['self'], allowManualSpeaking: true, archived: false, createdAt: now, updatedAt: now },
      { id: 'rune', kind: 'ai', displayName: 'Rune', avatarVariants: [], defaultAvatarVariantId: '', bio: '', personaPrompt: '', mentionAliases: ['rune'], allowManualSpeaking: true, archived: false, createdAt: now, updatedAt: now },
    ] }, version: 0 }));
  });
}

test('route contract: /chat owns inbox and /chat/:conversationId owns workspace', async ({ page }) => {
  const errors = collectErrors(page);
  await seedBaseline(page);
  await page.goto('/chat');
  await prepareInteractiveApp(page);
  await expect(page.locator('.chat-inbox-view')).toBeVisible();
  await expect(page.locator('#chat-view')).toHaveCount(0);

  await page.goto('/chat/baseline-direct');
  await expect(page.locator('#chat-view')).toBeVisible();
  await expect(page.locator('.chat-inbox-view')).toHaveCount(0);
  expectClean(errors.pageErrors, errors.consoleErrors);
});

test('direct history keeps header and composer outside the message scroll owner', async ({ page }) => {
  const errors = collectErrors(page);
  await seedBaseline(page);
  await page.goto('/chat/baseline-direct');
  await prepareInteractiveApp(page);
  const list = page.locator('.message-list');
  const header = page.locator('.cw-pill-header');
  const composer = page.locator('.chat-composer-shell');
  await expect(list.locator('.message-bubble')).toHaveCount(72);
  const before = await header.boundingBox();
  await list.evaluate((element) => { element.scrollTop = 0; });
  const after = await header.boundingBox();
  expect(Math.abs((before?.y ?? 0) - (after?.y ?? 0))).toBeLessThanOrEqual(1);
  await expect(composer).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);
  expectClean(errors.pageErrors, errors.consoleErrors);
});

test('group route resolves canonical group header and speaker composer', async ({ page }) => {
  const errors = collectErrors(page);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await seedBaseline(page);
  await page.goto('/chat/baseline-group');
  await prepareInteractiveApp(page);
  await expect(page.locator('.cw-pill-header')).toContainText('月潮小組');
  await expect(page.locator('.cw-pill-header')).toContainText('2 位成員');
  await expect(page.locator('.current-speaker-trigger')).toBeVisible();
  await expect(page.getByRole('textbox', { name: '輸入訊息' })).toBeVisible();
  expectClean(errors.pageErrors, errors.consoleErrors);
});
