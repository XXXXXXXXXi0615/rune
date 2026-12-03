import { expect, test, type ConsoleMessage, type Page } from '@playwright/test';

/**
 * Character DM v2 — Chat → Private Message Hub runtime acceptance.
 *
 * Covers the production wiring only:
 *  - the hub always receives the *current speaking identity* from Chat,
 *  - switching identity re-filters the thread list (no cross-identity leaks),
 *  - a v1 payload migrates to v2 with a neutral `readAt: 0` baseline and keeps
 *    the untouched v1 payload under the rollback key,
 *  - two participants keep independent read cursors,
 *  - a participant's own messages never count toward their own unread,
 *  - read progress survives a reload,
 *  - a thread stays scoped to its parent group.
 *
 * Read state here is local-only. Nothing in this spec asserts, or may be
 * described as, a remote read receipt.
 */

type Kind = 'user' | 'ai';

const GROUP_ID = 'dm-group';
const SECOND_GROUP_ID = 'dm-group-2';
const SELF = 'self';
const M1 = 'm1';
const M2 = 'm2';
const M3 = 'm3';
const SELF_NAME = '測試';

const STORAGE_KEY = 'rune.characterDMs.v1';

const HUB = '[data-testid="character-dm-list"]';
const HUB_ROWS = '[data-testid="character-dm-conversations"] .cdm-thread-row';
const THREAD = '[data-testid="character-dm-thread"]';
const RAIL_DMS = '[data-testid="group-rail-dms"]';

function identity(id: string, kind: Kind, displayName: string) {
  const now = Date.now();
  return {
    id, kind, displayName,
    avatarVariants: [], defaultAvatarVariantId: '', bio: '', personaPrompt: '',
    mentionAliases: [id], allowManualSpeaking: true, archived: false, createdAt: now, updatedAt: now,
  };
}

function groupConversation() {
  const now = Date.now();
  const memberIds = [SELF, M1, M2, M3];
  return {
    id: GROUP_ID,
    kind: 'group',
    type: 'group',
    title: '潮汐議事廳',
    customTitle: '潮汐議事廳',
    messages: [
      { id: 'g-1', type: 'text', sender: 'me', senderParticipantId: SELF, senderSnapshot: { identityId: SELF, displayName: '我', fallbackSeed: SELF, kind: 'user' }, content: '群組第一則', time: new Date(now - 60000).toISOString(), status: 'read' },
      { id: 'g-2', type: 'text', sender: 'assistant', senderParticipantId: M1, senderSnapshot: { identityId: M1, displayName: '星河', fallbackSeed: M1, kind: 'ai' }, content: '群組第二則', time: new Date(now - 30000).toISOString(), status: 'read' },
    ],
    createdAt: now, updatedAt: now, lastMessageAt: now,
    participantIds: memberIds,
    participants: memberIds.map((memberId) => ({
      id: memberId, name: memberId, avatarInitial: 'M', avatarColor: memberId === SELF ? 'user' : 'char',
      controlMode: memberId === SELF ? 'user' : 'auto', isSelf: memberId === SELF,
    })),
    groupParticipants: memberIds.map((identityId, order) => ({
      identityId, order, joinedAt: now, role: identityId === SELF ? 'admin' : 'member', replyPolicy: 'mention',
    })),
    currentSpeakerParticipantId: SELF,
    manualSpeakerSwitchingEnabled: true,
    replyPolicy: 'mention',
    muted: false,
    savedToContacts: true,
  };
}

const LEGACY_THREAD_ID = `dm:${GROUP_ID}:${M1}::${SELF}`;

/** Same participants, different group: DM content must never cross over. */
function secondGroupConversation() {
  const now = Date.now();
  const memberIds = [SELF, M1];
  return {
    id: SECOND_GROUP_ID,
    kind: 'group',
    type: 'group',
    title: '第二議事廳',
    customTitle: '第二議事廳',
    messages: [],
    createdAt: now, updatedAt: now, lastMessageAt: now,
    participantIds: memberIds,
    participants: memberIds.map((memberId) => ({
      id: memberId, name: memberId, avatarInitial: 'M', avatarColor: memberId === SELF ? 'user' : 'char',
      controlMode: memberId === SELF ? 'user' : 'auto', isSelf: memberId === SELF,
    })),
    groupParticipants: memberIds.map((identityId, order) => ({
      identityId, order, joinedAt: now, role: identityId === SELF ? 'admin' : 'member', replyPolicy: 'mention',
    })),
    currentSpeakerParticipantId: SELF,
    manualSpeakerSwitchingEnabled: true,
    replyPolicy: 'mention',
    muted: false,
    savedToContacts: true,
  };
}

function legacyV1Payload() {
  const now = Date.now();
  return JSON.stringify({
    version: 1,
    threads: [{
      id: LEGACY_THREAD_ID,
      parentGroupId: GROUP_ID,
      parentGroupTitle: '潮汐議事廳',
      participantIds: [M1, SELF],
      currentSpeakerId: SELF,
      messages: [
        { id: 'legacy-1', senderId: M1, content: '遷移前的舊訊息一', time: new Date(now - 7200000).toISOString() },
        { id: 'legacy-2', senderId: M1, content: '遷移前的舊訊息二', time: new Date(now - 3600000).toISOString() },
      ],
      createdAt: now - 7200000,
      updatedAt: now - 3600000,
    }],
  });
}

async function seed(page: Page, options: { legacy?: boolean } = {}) {
  await page.addInitScript(({ identities, conversations, legacyPayload, legacy, storageKey, backupKey }) => {
    // First document only: a reload must keep whatever the app itself wrote.
    const fresh = !localStorage.getItem('lunartide_data');
    if (!localStorage.getItem('lunartide-identities')) {
      localStorage.setItem('lunartide-identities', JSON.stringify({ state: { identities }, version: 0 }));
    }
    if (fresh) {
      localStorage.setItem('lunartide_data', JSON.stringify({
        state: {
          theme: 'light',
          auth: { authEnabled: false, onboardingComplete: true },
          profile: { displayName: '測試', avatarInitial: '測', avatarColor: 'user' },
          partner: { name: 'LUNARIS', avatarInitial: 'L', avatarColor: 'char' },
          conversations,
          activeConversationId: null,
          messages: [],
          userName: '測試',
        },
        version: 0,
      }));
      localStorage.removeItem(backupKey);
      if (legacy) localStorage.setItem(storageKey, legacyPayload);
      else localStorage.removeItem(storageKey);
    }
    localStorage.setItem('lunartide_update_notes_v1', '[]');
    sessionStorage.setItem('lunartide_auth_unlocked', 'true');
  }, {
    identities: [
      identity(SELF, 'user', '我'),
      identity(M1, 'ai', '星河'),
      identity(M2, 'ai', 'AHRI'),
      identity(M3, 'ai', 'Owl'),
    ],
    conversations: [groupConversation(), secondGroupConversation()],
    legacyPayload: legacyV1Payload(),
    legacy: options.legacy === true,
    storageKey: STORAGE_KEY,
    backupKey: 'rune.characterDMs.v1.backup',
  });
}

function monitor(page: Page) {
  const consoleErrors: string[] = [];
  const pageErrors: string[] = [];
  page.on('console', (message: ConsoleMessage) => { if (message.type() === 'error') consoleErrors.push(message.text()); });
  page.on('pageerror', (error) => pageErrors.push(String(error)));
  return { consoleErrors, pageErrors };
}

async function dismissUpdateCenter(page: Page) {
  await expect(page.locator('#pre-splash')).toHaveCount(0, { timeout: 20000 });
  // UpdateCenter mounts into a portal asynchronously after boot: wait for it,
  // dismiss it, and only continue once the backdrop is really gone.
  try {
    await expect(page.locator('.update-center-backdrop')).toHaveCount(1, { timeout: 5000 });
  } catch {
    return;
  }
  await page.locator('[aria-label="關閉更新公告"]').click();
  await expect(page.locator('.update-center-backdrop')).toHaveCount(0, { timeout: 5000 });
}

async function bootGroup(page: Page) {
  await page.route('**://fonts.googleapis.com/**', (route) => route.fulfill({ status: 200, contentType: 'text/css', body: '' }));
  await page.route('**://fonts.gstatic.com/**', (route) => route.fulfill({ status: 200, contentType: 'font/woff2', body: '' }));
  await page.goto(`/chat/${GROUP_ID}`);
  await dismissUpdateCenter(page);
  await expect(page.locator('.cw-pill-header')).toBeVisible();
  await expect(page.locator('[data-testid="group-speaker-rail"]')).toBeVisible();
}

async function openHub(page: Page) {
  await page.locator(RAIL_DMS).click();
  const hub = page.locator(HUB);
  await expect(hub).toBeVisible();
  return hub;
}

async function closeHub(page: Page) {
  await page.locator(HUB).locator('button[aria-label="返回群聊"]').click();
  await expect(page.locator(HUB)).toHaveCount(0);
}

async function switchSpeaker(page: Page, identityId: string) {
  await page.locator(`[data-testid="group-rail-member-${identityId}"]`).click();
  await expect(page.locator(`[data-testid="group-rail-member-${identityId}"]`)).toHaveAttribute('aria-selected', 'true');
}

async function longPressMember(page: Page, identityId: string) {
  await page.locator(`[data-testid="group-rail-member-${identityId}"]`).click({ delay: 700 });
  await expect(page.locator(THREAD)).toBeVisible();
}

async function sendDm(page: Page, text: string) {
  await page.locator('[data-testid="character-dm-input"]').fill(text);
  await page.locator('[data-testid="character-dm-send"]').click();
  await expect(page.locator(`${THREAD} .cdm-bubble`).last()).toHaveText(text);
}

async function closeThread(page: Page) {
  await page.locator('[data-testid="character-dm-back"]').click();
  await expect(page.locator(THREAD)).toHaveCount(0);
}

async function backToHub(page: Page) {
  await page.locator('[data-testid="character-dm-back"]').click();
  await expect(page.locator(HUB)).toBeVisible();
}

/** Evidence is namespaced per engine so WebKit can never overwrite Chromium. */
async function shot(page: Page, name: string) {
  await page.screenshot({ path: `docs/reports/evidence/character-dm-v2/${test.info().project.name}/${name}.png` });
}

async function readState(page: Page) {  return page.evaluate((key) => {
    const raw = localStorage.getItem(key);
    return {
      raw,
      backup: localStorage.getItem('rune.characterDMs.v1.backup'),
      parsed: raw ? JSON.parse(raw) as { version?: number; threads?: Array<Record<string, unknown>> } : null,
    };
  }, STORAGE_KEY);
}

test.describe('Character DM v2 runtime', () => {
  test('A. v1 payload migrates to v2 on first write and keeps the untouched v1 payload as rollback data', async ({ page }) => {
    const runtime = monitor(page);
    await seed(page, { legacy: true });
    await bootGroup(page);

    const hub = await openHub(page);
    await expect(hub.locator('[data-testid="character-dm-viewer"]')).toContainText(`以 ${SELF_NAME} 查看`);
    await expect(hub.locator(HUB_ROWS)).toHaveCount(1);
    await expect(hub.locator(HUB_ROWS).first()).toContainText('星河');
    // Migration baseline: legacy history is not fabricated into unread.
    await expect(hub.locator('.cdm-unread')).toHaveCount(0);

    // Reading the hub must not rewrite storage.
    const beforeOpen = await readState(page);
    expect(beforeOpen.parsed?.version).toBe(1);
    expect(beforeOpen.backup).toBeNull();
    expect(beforeOpen.raw).not.toBeNull();

    await hub.locator(HUB_ROWS).first().click();
    const thread = page.locator(THREAD);
    await expect(thread).toBeVisible();
    await expect(thread.locator('.cdm-bubble')).toHaveCount(2);
    await expect(thread.locator('.cdm-bubble').first()).toHaveText('遷移前的舊訊息一');

    // The thread is a full-screen surface: a translucent fill would let the
    // whole group chat ghost through it.
    const layerAlpha = await page.evaluate(() => {
      const el = document.querySelector('.cdm-thread-layer');
      if (!el) return 0;
      const raw = getComputedStyle(el).backgroundColor;
      const match = raw.match(/rgba?\(([^)]+)\)/);
      if (!match) return raw.includes('transparent') ? 0 : 1;
      const parts = match[1].split(/[,\s/]+/).filter(Boolean);
      return parts.length >= 4 ? Number(parts[3]) : 1;
    });
    expect(layerAlpha).toBe(1);

    // Opening the thread is the first real write: v2 + byte-identical rollback copy.
    await expect.poll(async () => (await readState(page)).parsed?.version).toBe(2);
    const afterOpen = await readState(page);
    expect(afterOpen.backup).toBe(beforeOpen.raw);
    const migrated = afterOpen.parsed!.threads![0] as {
      messages: Array<{ id: string }>;
      readCursors: Record<string, { lastReadMessageId: string | null; readAt: number }>;
    };
    expect(migrated.messages.map((message) => message.id)).toEqual(['legacy-1', 'legacy-2']);
    expect(migrated.readCursors[SELF].lastReadMessageId).toBe('legacy-2');
    expect(migrated.readCursors[SELF].readAt).toBeGreaterThan(0);
    expect(migrated.readCursors[M1].readAt).toBe(0);

    await shot(page, 'A-migrated-thread');
    expect(runtime.pageErrors).toEqual([]);
  });

  test('B. the hub follows the current speaking identity and never leaks another identity thread', async ({ page }) => {
    const runtime = monitor(page);
    await seed(page);
    await bootGroup(page);

    // As 我: long-press 星河, write one message that only this identity owns.
    await longPressMember(page, M1);
    await sendDm(page, '只寫給星河的訊息');
    await closeThread(page);
    const selfHub = await openHub(page);
    await expect(selfHub.locator(HUB_ROWS)).toHaveCount(1);
    await expect(selfHub.locator(HUB_ROWS).first()).toContainText('星河');
    await shot(page, 'B1-hub-as-self');
    await closeHub(page);

    // As AHRI: a different counterpart, a different thread.
    await switchSpeaker(page, M2);
    await longPressMember(page, M3);
    await sendDm(page, 'AHRI 寫給 Owl 的訊息');
    await closeThread(page);
    const ahriHub = await openHub(page);
    await expect(ahriHub.locator('[data-testid="character-dm-viewer"]')).toContainText('以 AHRI 查看');
    await expect(ahriHub.locator(HUB_ROWS)).toHaveCount(1);
    await expect(ahriHub.locator(HUB_ROWS).first()).toContainText('Owl');
    await expect(ahriHub.locator(HUB_ROWS).first()).not.toContainText('星河');
    await shot(page, 'B2-hub-as-ahri');
    await closeHub(page);

    // Both threads exist; only the viewer-scoped one is listed.
    const state = await readState(page);
    expect(state.parsed?.version).toBe(2);
    expect(state.parsed?.threads).toHaveLength(2);

    // Back to 我: only the 星河 thread, and 我 own message is not unread for 我.
    await switchSpeaker(page, SELF);
    const backHub = await openHub(page);
    await expect(backHub.locator(HUB_ROWS)).toHaveCount(1);
    await expect(backHub.locator(HUB_ROWS).first()).toContainText('星河');
    await expect(backHub.locator('.cdm-unread')).toHaveCount(0);
    await shot(page, 'B3-hub-back-to-self');

    // A second group sees none of the first group's threads, even though the
    // stored state still holds both.
    await page.goto(`/chat/${SECOND_GROUP_ID}`);
    await dismissUpdateCenter(page);
    await expect(page.locator('[data-testid="group-speaker-rail"]')).toBeVisible();
    const otherGroupHub = await openHub(page);
    await expect(otherGroupHub.locator(HUB_ROWS)).toHaveCount(0);
    await expect(otherGroupHub.locator('[data-testid="character-dm-viewer"]')).toContainText(`以 ${SELF_NAME} 查看`);
    const scoped = await readState(page);
    expect(scoped.parsed?.threads).toHaveLength(2);
    await shot(page, 'B4-hub-other-group-empty');

    expect(runtime.pageErrors).toEqual([]);
  });

  test('C. read cursor is per participant, survives reload, and clears only the recipient unread', async ({ page }) => {
    const runtime = monitor(page);
    await seed(page);
    await bootGroup(page);

    // AHRI writes to Owl; Owl has never opened it.
    await switchSpeaker(page, M2);
    await longPressMember(page, M3);
    await sendDm(page, '給 Owl 的第一則');
    await sendDm(page, '給 Owl 的第二則');
    await closeThread(page);

    // The writer's own cursor is already at its own last message (it read the
    // thread while writing). Owl must never move it.
    const beforeOwlRead = await readState(page);
    const ahriCursorBefore = (beforeOwlRead.parsed!.threads![0] as {
      readCursors: Record<string, { lastReadMessageId: string | null; readAt: number }>;
    }).readCursors[M2];
    expect(ahriCursorBefore.readAt).toBeGreaterThan(0);

    await switchSpeaker(page, M3);
    const owlHub = await openHub(page);
    await expect(owlHub.locator('.cdm-unread')).toHaveCount(1);
    await expect(owlHub.locator('.cdm-unread')).toHaveText('2');
    await shot(page, 'C1-owl-unread-two');

    // Opening the thread records the real read time for Owl only.
    await owlHub.locator(HUB_ROWS).first().click();
    await expect(page.locator(THREAD)).toBeVisible();
    await backToHub(page);
    await expect(page.locator('.cdm-unread')).toHaveCount(0);
    const afterRead = await readState(page);
    const thread = afterRead.parsed!.threads![0] as {
      readCursors: Record<string, { lastReadMessageId: string | null; readAt: number }>;
    };
    expect(thread.readCursors[M3].readAt).toBeGreaterThan(0);
    expect(thread.readCursors[M3].lastReadMessageId).not.toBeNull();
    // AHRI read as the writer; Owl reading must leave that cursor byte-identical.
    expect(thread.readCursors[M2]).toEqual(ahriCursorBefore);
    await shot(page, 'C2-owl-unread-cleared');

    // Persisted across a full reload: same identity, same empty unread.
    await page.reload();
    await dismissUpdateCenter(page);
    await expect(page.locator('.cw-pill-header')).toBeVisible();
    const reloadedHub = await openHub(page);
    await expect(reloadedHub.locator('[data-testid="character-dm-viewer"]')).toContainText('以 Owl 查看');
    await expect(reloadedHub.locator(HUB_ROWS)).toHaveCount(1);
    await expect(reloadedHub.locator('.cdm-unread')).toHaveCount(0);
    await shot(page, 'C3-after-reload');

    const persisted = await readState(page);
    const persistedThread = persisted.parsed!.threads![0] as {
      readCursors: Record<string, { readAt: number }>;
    };
    expect(persistedThread.readCursors[M3].readAt).toBeGreaterThan(0);

    expect(runtime.pageErrors).toEqual([]);
  });
});
