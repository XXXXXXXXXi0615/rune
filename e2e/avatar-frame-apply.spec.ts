import { expect, test, type Page } from '@playwright/test';
import { prepareInteractiveApp } from './helpers/unlock';
import { mkdirSync } from 'node:fs';

const SHOTS = '/workspace/avatar-frame-apply/shots';
mkdirSync(SHOTS, { recursive: true });

async function seed(page: Page) {
  await page.addInitScript(() => {
    const now = Date.now();
    const make = (id: string, kind: string, displayName: string) => ({
      id, kind, displayName, avatarVariants: [], defaultAvatarVariantId: '', bio: '', personaPrompt: '',
      mentionAliases: [id], allowManualSpeaking: true, archived: false, createdAt: now, updatedAt: now,
    });
    sessionStorage.setItem('lunartide_auth_unlocked', 'true');
    sessionStorage.setItem('lunartide_session', 'true');
    localStorage.setItem('lunartide_update_seen_version_v1', '2026.06.15');
    localStorage.setItem('lunartide-identities', JSON.stringify({
      state: { identities: [make('self', 'user', '我'), make('lunaris', 'ai', 'LUNARIS')] },
      version: 0,
    }));
    localStorage.setItem('lunartide_data', JSON.stringify({
      state: {
        auth: { authEnabled: false },
        theme: 'dark',
        language: 'zh-TW',
        profile: { displayName: '套用測試', avatarInitial: '套', avatarColor: 'user' },
        partner: { name: 'LUNARIS', avatarInitial: 'L', avatarColor: 'char' },
        providers: [],
        conversations: [
          {
            id: 'frame-direct',
            kind: 'direct',
            type: 'direct',
            title: 'LUNARIS',
            messages: [
              { id: 'fd1', type: 'text', sender: 'me', senderParticipantId: 'self', senderSnapshot: { identityId: 'self', displayName: '套用測試', fallbackSeed: 'self', kind: 'user' }, content: '這是我的訊息', time: new Date(now - 60000).toISOString(), status: 'read' },
              { id: 'fd2', type: 'text', sender: 'assistant', senderParticipantId: 'lunaris', senderSnapshot: { identityId: 'lunaris', displayName: 'LUNARIS', fallbackSeed: 'lunaris', kind: 'ai' }, content: '這是角色的回覆', time: new Date(now - 30000).toISOString(), status: 'read' },
            ],
            createdAt: now,
            updatedAt: now,
            participantIds: ['self', 'lunaris'],
          },
          {
            id: 'frame-group',
            kind: 'group',
            type: 'group',
            title: '潮汐議事廳',
            customTitle: '潮汐議事廳',
            messages: [
              { id: 'fg1', type: 'text', sender: 'me', senderParticipantId: 'self', senderSnapshot: { identityId: 'self', displayName: '套用測試', fallbackSeed: 'self', kind: 'user' }, content: '群裡打招呼', time: new Date(now - 60000).toISOString(), status: 'read' },
              { id: 'fg2', type: 'text', sender: 'assistant', senderParticipantId: 'lunaris', senderSnapshot: { identityId: 'lunaris', displayName: 'LUNARIS', fallbackSeed: 'lunaris', kind: 'ai' }, content: '我在群裡', time: new Date(now - 30000).toISOString(), status: 'read' },
            ],
            createdAt: now,
            updatedAt: now,
            participantIds: ['self', 'lunaris'],
            participants: [
              { id: 'self', name: '套用測試', isSelf: true },
              { id: 'lunaris', name: 'LUNARIS', isSelf: false },
            ],
            groupParticipants: [
              { identityId: 'self', order: 0, joinedAt: now, role: 'admin', replyPolicy: 'mention' },
              { identityId: 'lunaris', order: 1, joinedAt: now, role: 'member', replyPolicy: 'mention' },
            ],
            currentSpeakerParticipantId: 'self',
            replyPolicy: 'mention',
          },
        ],
        activeConversationId: 'frame-direct',
        messages: [],
        memoryEntries: [],
        activityLogs: [],
        subscriptions: [],
        agentTools: [],
        userName: '套用測試',
      },
      version: 0,
    }));
  });
  await page.route('**://fonts.googleapis.com/**', route => route.fulfill({ status: 200, contentType: 'text/css', body: '' }));
  await page.route('**://fonts.gstatic.com/**', route => route.fulfill({ status: 200, contentType: 'font/woff2', body: '' }));
}

async function openStudio(page: Page) {
  await page.setViewportSize({ width: 390, height: 900 });
  await page.goto('/settings#stash-tools');
  await prepareInteractiveApp(page);
  const disclosure = page.getByRole('button', { name: '素材與工具', exact: true });
  if (await disclosure.getAttribute('aria-expanded') === 'false') await disclosure.click();
  await expect(disclosure).toHaveAttribute('aria-expanded', 'true');
  await page.getByRole('navigation', { name: '素材與工具' }).locator('[data-stash-tool="avatar-frame"]').click();
  const sheet = page.getByRole('dialog', { name: '頭像框工作台' });
  await expect(sheet).toBeVisible();
  return sheet;
}

test('套用內建頭像框到我和角色，並在聊天中顯示疊加框', async ({ page }) => {
  await seed(page);
  const sheet = await openStudio(page);
  const apply = sheet.locator('.avatar-frame-apply');
  await expect(sheet.getByRole('heading', { name: '套用', exact: true })).toBeVisible();
  await expect(apply.getByRole('button', { name: '套用' }).first()).toBeVisible();
  await apply.locator('[data-avatar-frame-apply="user"]').click();
  await expect(sheet.getByText('已套用到我。')).toBeVisible();
  await expect(apply.getByText(/已套用/)).toBeVisible();
  await apply.locator('#avatar-frame-section-apply').scrollIntoViewIfNeeded();
  await page.screenshot({ path: `${SHOTS}/studio-apply-ui-390.png`, fullPage: true });

  await page.keyboard.press('Escape');
  await page.goto('/chat/frame-direct');
  await prepareInteractiveApp(page);
  const userFrame = page.locator('.message-chunk.me [data-avatar-frame-subject="user"]');
  await expect(userFrame).toBeVisible();
  await expect(userFrame).toHaveAttribute('data-avatar-frame', 'builtin:lightning');
  await userFrame.scrollIntoViewIfNeeded();
  await page.screenshot({ path: `${SHOTS}/framed-user-chat-390.png`, fullPage: true });

  const sheet2 = await openStudio(page);
  await sheet2.locator('[data-avatar-frame-apply="builtin-lunaris"]').click();
  await expect(sheet2.getByText('已套用到LUNARIS。')).toBeVisible();

  await page.keyboard.press('Escape');
  await page.goto('/chat/frame-group');
  await prepareInteractiveApp(page);
  const characterFrame = page.locator('.message-chunk.friend [data-avatar-frame-subject="builtin-lunaris"]');
  await expect(characterFrame).toBeVisible();
  await expect(characterFrame).toHaveAttribute('data-avatar-frame', 'builtin:lightning');
  await characterFrame.scrollIntoViewIfNeeded();
  await page.screenshot({ path: `${SHOTS}/framed-character-group-390.png`, fullPage: true });

  const stored = await page.evaluate(() => JSON.parse(localStorage.getItem('rune.avatarFrameApply.v1') || 'null'));
  expect(stored?.version).toBe(1);
  expect(stored?.assignments?.user).toBe('builtin:lightning');
  expect(stored?.assignments?.characters?.['builtin-lunaris']).toBe('builtin:lightning');
  expect(stored?.frames['builtin:lightning']?.kind).toBe('builtin');
});
