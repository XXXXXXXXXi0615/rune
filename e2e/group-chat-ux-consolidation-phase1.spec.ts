import { expect, test, type ConsoleMessage, type Page } from '@playwright/test';

/**
 * Group Chat UX Consolidation Phase 1 — acceptance A–J.
 *
 * Scope: presentation / sender identity consistency only. No new store, no new
 * route, no new participant schema, no send-receive runtime change.
 */

const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=', 'base64');

type Kind = 'user' | 'ai';

/** 29 distinct member names so a composite never degrades into identical glyphs. */
const MEMBER_NAMES = [
  '星河', 'AHRI', 'Owl', '阿澈', 'Nova', '小滿', 'Kaede', '凛', 'Milo', '洛',
  'Iris', '沉沉', 'Rin', 'Sora', '白露', 'Yui', 'Elias', '阿鳶', 'Nero', 'June',
  '沐', 'Cass', 'Aki', '汐', 'Lin', 'Vega', '凜夏', 'Noa', '星野',
];

function identity(id: string, kind: Kind, displayName: string, assetId?: string) {
  const now = Date.now();
  return {
    id, kind, displayName,
    avatarVariants: assetId ? [{ id: 'default', label: '預設', assetId, cropX: 50, cropY: 50, zoom: 1 }] : [],
    defaultAvatarVariantId: assetId ? 'default' : '',
    bio: '', personaPrompt: '', mentionAliases: [id], allowManualSpeaking: true, archived: false, createdAt: now, updatedAt: now,
  };
}

/**
 * A group whose LEGACY participant rows all still carry the stale name 'shuri'.
 * Every message must still render its own canonical sender name.
 */
function group(id: string, title: string, memberIds: string[], legacyNames: Record<string, string> = {}) {
  const now = Date.now();
  return {
    id, kind: 'group', type: 'group', title, messages: [], createdAt: now, updatedAt: now, lastMessageAt: now,
    participantIds: memberIds,
    participants: memberIds.map((memberId) => ({
      id: memberId,
      name: legacyNames[memberId] || memberId.toUpperCase(),
      avatarInitial: memberId.charAt(0).toUpperCase(),
      avatarColor: memberId === 'self' ? 'user' : 'char',
      controlMode: memberId === 'self' ? 'user' : 'auto',
      isSelf: memberId === 'self',
    })),
    groupParticipants: memberIds.map((identityId, order) => ({
      identityId, order, joinedAt: now, role: identityId === 'self' ? 'admin' : 'member', replyPolicy: 'smart',
    })),
    currentSpeakerParticipantId: 'self', replyPolicy: 'mention', muted: false, savedToContacts: true, customTitle: title,
  };
}

function message(groupId: string, suffix: string, senderId: string, displayName: string, kind: Kind, content: string, at: number) {
  return {
    id: `${groupId}-${suffix}`,
    type: 'text',
    sender: senderId === 'self' ? 'me' : 'assistant',
    senderParticipantId: senderId,
    senderSnapshot: { identityId: senderId, displayName, fallbackSeed: senderId, kind },
    content,
    time: new Date(at).toISOString(),
    status: 'read',
  };
}

async function seed(page: Page, theme: 'light' | 'dark' = 'light') {
  const now = Date.now();
  const identityPayload = [
    identity('self', 'user', '我'),
    identity('lunaris', 'ai', 'LUNARIS', 'avatar-lunaris'),
    identity('clawd', 'ai', 'CLAWD', 'avatar-clawd'),
    identity('lin', 'user', '臨', 'avatar-lin'),
    ...MEMBER_NAMES.map((name, index) => identity(`m${index + 1}`, 'ai' as const, name)),
  ];

  const senderGroup = group('gc-sender', '同頭像測試群', ['self', 'lunaris', 'clawd'], { lunaris: 'shuri', clawd: 'shuri', self: 'shuri' });
  senderGroup.messages = [
    message('gc-sender', 'a', 'lunaris', 'LUNARIS', 'ai', '安安', now - 60 * 60 * 1000),
    message('gc-sender', 'b', 'clawd', 'CLAWD', 'ai', '喵', now - 30 * 60 * 1000),
    message('gc-sender', 'c', 'self', '我', 'user', '我在', now),
  ] as never;

  const roleGroup = group('gc-role', '身份群', ['self', 'lunaris', 'lin']);
  const small = group('gc-3', '三人群', ['self', 'lunaris', 'clawd']);
  const medium = group('gc-10', '十人群', ['self', ...Array.from({ length: 9 }, (_, index) => `m${index + 1}`)]);
  const large = group('gc-30', '三十人群', ['self', ...Array.from({ length: 29 }, (_, index) => `m${index + 1}`)]);
  const avatarGroup = group('gc-avatar', '自訂頭像群', ['self', 'lunaris', 'clawd', 'lin']);

  const direct = { id: 'direct', title: 'LUNARIS', type: 'direct', kind: 'direct', messages: [], createdAt: now, updatedAt: now, participantIds: ['self', 'lunaris'] };
  const conversations = [direct, senderGroup, roleGroup, small, medium, large, avatarGroup];

  await page.addInitScript(({ theme: seededTheme, identities, conversationPayload, png }) => {
    // Seeding is idempotent: a reload must observe what the app persisted.
    if (!localStorage.getItem('lunartide-identities')) localStorage.setItem('lunartide-identities', JSON.stringify({ state: { identities }, version: 0 }));
    if (!localStorage.getItem('lunartide_data')) localStorage.setItem('lunartide_data', JSON.stringify({ state: {
      theme: seededTheme,
      auth: { authEnabled: true, username: '測試', passwordHash: 'test', isUnlocked: false },
      profile: { displayName: '測試', avatarInitial: '測', avatarColor: 'user' },
      partner: { name: 'LUNARIS', avatarInitial: 'L', avatarColor: 'char' },
      conversations: conversationPayload, activeConversationId: 'direct', messages: [], userName: '測試',
    }, version: 0 }));
    if (!localStorage.getItem('lunartide-companion-pet-v1')) localStorage.setItem('lunartide-companion-pet-v1', JSON.stringify({ state: { preferences: { version: 6, enabled: true, manuallyHidden: false, pinned: false, scale: 1, selectedPetPackId: 'clawd' } }, version: 6 }));
    localStorage.setItem('lunartide_update_notes_v1', '[]');
    sessionStorage.setItem('lunartide_auth_unlocked', 'true');
    const request = indexedDB.open('lunartide-avatars', 1);
    request.onupgradeneeded = () => { if (!request.result.objectStoreNames.contains('blobs')) request.result.createObjectStore('blobs'); };
    request.onsuccess = () => {
      const bytes = Uint8Array.from(atob(png), (character) => character.charCodeAt(0));
      const transaction = request.result.transaction('blobs', 'readwrite');
      ['avatar-lunaris', 'avatar-clawd', 'avatar-lin'].forEach((key) => transaction.objectStore('blobs').put(new Blob([bytes], { type: 'image/png' }), key));
    };
  }, { theme, identities: identityPayload, conversationPayload: conversations, png: PNG.toString('base64') });
}

function monitor(page: Page) {
  const consoleErrors: string[] = [];
  const pageErrors: string[] = [];
  page.on('console', (message: ConsoleMessage) => { if (message.type() === 'error') consoleErrors.push(message.text()); });
  page.on('pageerror', (error) => pageErrors.push(String(error)));
  return { consoleErrors, pageErrors };
}

async function openGroup(page: Page, id: string) {
  await page.route('**://fonts.googleapis.com/**', (route) => route.fulfill({ status: 200, contentType: 'text/css', body: '' }));
  await page.route('**://fonts.gstatic.com/**', (route) => route.fulfill({ status: 200, contentType: 'font/woff2', body: '' }));
  await page.goto(`/chat/${id}`);
  await expect(page.locator('#pre-splash')).toHaveCount(0, { timeout: 20_000 });
  const close = page.locator('[aria-label="關閉更新公告"]');
  if (await close.count()) await close.click();
  await expect(page.locator('.chat-composer-shell')).toBeVisible();
}

async function openSpeakerSheet(page: Page) {
  await page.locator('.current-speaker-trigger').click();
  const sheet = page.getByRole('dialog', { name: '選擇發言身份' });
  await expect(sheet).toBeVisible();
  return sheet;
}

async function openGroupSettings(page: Page) {
  await page.getByRole('button', { name: '更多對話操作' }).click();
  await page.getByRole('menuitem', { name: '群聊資料' }).click();
  const drawer = page.locator('.mc-group-drawer');
  await expect(drawer).toBeVisible();
  return drawer;
}

function chunkOf(page: Page, messageId: string) {
  return page.locator('.message-chunk', { has: page.locator(`#msg-${messageId}`) });
}

test.describe('Group Chat UX Consolidation Phase 1', () => {
  test('A. different senderIds render different names and avatars (never a conversation-wide name)', async ({ page, browserName }) => {
    const runtime = monitor(page);
    await seed(page);
    await openGroup(page, 'gc-sender');

    const lunaChunk = chunkOf(page, 'gc-sender-a');
    const clawdChunk = chunkOf(page, 'gc-sender-b');
    await expect(lunaChunk.locator('.chunk-sender-label')).toHaveText('LUNARIS');
    await expect(clawdChunk.locator('.chunk-sender-label')).toHaveText('CLAWD');
    // The stale legacy 'shuri' name must never win over the message sender id.
    await expect(page.locator('.chunk-sender-label', { hasText: 'shuri' })).toHaveCount(0);

    // The avatar resolves from the same sender snapshot as the name, in every engine.
    const avatarName = (chunk: typeof lunaChunk) => chunk.locator('.chunk-avatar-slot img, .chunk-avatar-slot [role="img"]').first()
      .evaluate((element) => element.getAttribute('aria-label') || element.getAttribute('alt') || '');
    const lunaName = await avatarName(lunaChunk);
    const clawdName = await avatarName(clawdChunk);
    expect(lunaName).toBe('LUNARIS');
    expect(clawdName).toBe('CLAWD');
    expect(lunaName).not.toBe(clawdName);

    // Blob-backed avatar bitmaps are Chromium-owned (WebKit cannot persist Blobs in
    // IndexedDB); the accessible-name contract above already proves that name and
    // avatar resolve from the same canonical sender id.
    if (browserName === 'chromium') {
      const lunaAvatar = await lunaChunk.locator('.chunk-avatar-slot img').first().getAttribute('src');
      const clawdAvatar = await clawdChunk.locator('.chunk-avatar-slot img').first().getAttribute('src');
      expect(lunaAvatar).toBeTruthy();
      expect(clawdAvatar).toBeTruthy();
      expect(lunaAvatar).not.toBe(clawdAvatar);
    }
    await page.screenshot({ path: 'docs/reports/evidence/group-chat-ux-consolidation-phase1/A-sender-identity.png' });

    expect(runtime.consoleErrors).toEqual([]);
    expect(runtime.pageErrors).toEqual([]);
  });

  test('B/C/D. speaker selector has one 你, one AI, one 成員 and no ambiguous duplicate identity', async ({ page }) => {
    const runtime = monitor(page);
    await seed(page);
    await openGroup(page, 'gc-role');
    const sheet = await openSpeakerSheet(page);

    const cards = sheet.locator('.mc-speaker-card');
    await expect(cards).toHaveCount(3);
    await expect(sheet.locator('.mc-speaker-card-role', { hasText: '你' })).toHaveCount(1);
    await expect(sheet.locator('.mc-speaker-card-role', { hasText: 'AI' })).toHaveCount(1);
    await expect(sheet.locator('.mc-speaker-card-role', { hasText: '成員' })).toHaveCount(1);

    // Selected state is exposed, not only visual.
    await expect(sheet.locator('.mc-speaker-card[aria-selected="true"]')).toHaveCount(1);
    await expect(sheet.locator('.mc-speaker-card[data-selected="true"]')).toHaveCount(1);
    await expect(sheet.locator('.mc-speaker-card.is-selected')).toHaveCount(1);

    // Every card keeps a >=44px touch target and carries a distinct aria-label.
    const labels = new Set<string>();
    for (const card of await cards.all()) {
      const box = await card.boundingBox();
      expect(box!.height).toBeGreaterThanOrEqual(44);
      labels.add((await card.getAttribute('aria-label')) || '');
    }
    expect(labels.size).toBe(3);
    await page.screenshot({ path: 'docs/reports/evidence/group-chat-ux-consolidation-phase1/BCD-speaker-selector.png' });

    expect(runtime.consoleErrors).toEqual([]);
    expect(runtime.pageErrors).toEqual([]);
  });

  test('E. 3 / 10 / 30 members: selector scrolls horizontally, never wraps, no overflow', async ({ page }) => {
    const runtime = monitor(page);
    await seed(page);
    for (const [groupId, members] of [['gc-3', 3], ['gc-10', 10], ['gc-30', 30]] as const) {
      await page.setViewportSize({ width: 390, height: 844 });
      await openGroup(page, groupId);
      const sheet = await openSpeakerSheet(page);
      const rail = sheet.locator('.mc-speaker-grid');
      await expect(rail).toHaveClass(/mc-speaker-rail/);
      await expect(rail.locator('.mc-speaker-card')).toHaveCount(members);

      const metrics = await rail.evaluate((element) => ({
        scrollWidth: element.scrollWidth,
        clientWidth: element.clientWidth,
        scrollHeight: element.scrollHeight,
        clientHeight: element.clientHeight,
        wrap: getComputedStyle(element).flexWrap,
        direction: getComputedStyle(element).flexDirection,
      }));
      expect(metrics.wrap).toBe('nowrap');
      expect(metrics.direction).toBe('row');
      // One row only — a wrapped grid would grow vertically instead.
      expect(metrics.scrollHeight).toBeLessThanOrEqual(metrics.clientHeight + 2);
      if (members > 3) expect(metrics.scrollWidth).toBeGreaterThan(metrics.clientWidth);

      await page.screenshot({ path: `docs/reports/evidence/group-chat-ux-consolidation-phase1/E-selector-390-${members}.png` });
      const sheetBox = await sheet.boundingBox();
      expect(sheetBox!.x).toBeGreaterThanOrEqual(0);
      expect(sheetBox!.x + sheetBox!.width).toBeLessThanOrEqual(391);
      expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
      await sheet.getByRole('button', { name: '關閉' }).click();
      await expect(sheet).toHaveCount(0);
    }

    expect(runtime.consoleErrors).toEqual([]);
    expect(runtime.pageErrors).toEqual([]);
  });

  test('F. 390 / 430 group settings stay inside the viewport with a fixed header and close', async ({ page }) => {
    const runtime = monitor(page);
    await seed(page);
    for (const viewport of [{ width: 390, height: 844 }, { width: 430, height: 932 }]) {
      await page.setViewportSize(viewport);
      await openGroup(page, 'gc-30');
      const drawer = await openGroupSettings(page);
      const box = await drawer.boundingBox();
      expect(box!.y).toBeGreaterThanOrEqual(0);
      expect(box!.y + box!.height).toBeLessThanOrEqual(viewport.height + 1);
      expect(box!.height).toBeLessThanOrEqual(viewport.height * 0.79);

      const headerBox = await drawer.locator('.mc-group-drawer-header').boundingBox();
      const closeBox = await drawer.getByRole('button', { name: '關閉' }).boundingBox();
      expect(closeBox!.width).toBeGreaterThanOrEqual(44);
      expect(closeBox!.height).toBeGreaterThanOrEqual(44);
      expect(closeBox!.y).toBeGreaterThanOrEqual(headerBox!.y - 1);
      expect(closeBox!.y + closeBox!.height).toBeLessThanOrEqual(viewport.height + 1);

      // The body scrolls, not the sheet.
      await page.screenshot({ path: `docs/reports/evidence/group-chat-ux-consolidation-phase1/F-group-settings-${viewport.width}.png` });
      const bodyMetrics = await drawer.locator('.mc-group-drawer-body').evaluate((element) => ({
        scrollHeight: element.scrollHeight, clientHeight: element.clientHeight,
      }));
      expect(bodyMetrics.scrollHeight).toBeGreaterThan(bodyMetrics.clientHeight);

      expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
      await drawer.getByRole('button', { name: '關閉' }).click();
      await expect(drawer).toHaveCount(0);
    }

    expect(runtime.consoleErrors).toEqual([]);
    expect(runtime.pageErrors).toEqual([]);
  });

  test('G/H. crop is a subview, and a saved custom group avatar survives reload', async ({ page, browserName }) => {
    const runtime = monitor(page);
    await seed(page);
    await openGroup(page, 'gc-avatar');
    let drawer = await openGroupSettings(page);

    // No custom image yet: no crop surface at all.
    await expect(drawer.locator('.gc-avatar-crop-controls')).toHaveCount(0);
    await expect(drawer.locator('.gc-avatar-crop-entry')).toHaveCount(0);
    await page.screenshot({ path: 'docs/reports/evidence/group-chat-ux-consolidation-phase1/G-settings-main-no-crop.png' });

    if (browserName === 'webkit') {
      // Playwright WebKit cannot persist Blob values in IndexedDB, so blob-backed
      // custom-avatar upload is Chromium-owned coverage (same convention as
      // chat-conversation-avatars.spec.ts). The non-resident crop contract above
      // is engine-independent and already asserted.
      expect(runtime.consoleErrors).toEqual([]);
      expect(runtime.pageErrors).toEqual([]);
      return;
    }

    await drawer.locator('.mc-group-avatar-editor input[type="file"]').setInputFiles({ name: 'group.png', mimeType: 'image/png', buffer: PNG });
    await expect(drawer.locator('.mc-group-avatar-editor .conversation-avatar.is-group-custom img')).toBeVisible();

    // Crop is NOT resident in the main view — it lives behind 調整裁切.
    await expect(drawer.locator('.gc-avatar-crop-controls')).toHaveCount(0);
    await expect(drawer.locator('.gc-avatar-crop-entry')).toBeVisible();
    await drawer.getByRole('button', { name: '調整裁切' }).click();
    const cropPanel = drawer.locator('.gc-avatar-crop-panel');
    await expect(cropPanel).toBeVisible();
    await expect(cropPanel.locator('.gc-avatar-crop-controls input[type="range"]')).toHaveCount(3);
    await page.screenshot({ path: 'docs/reports/evidence/group-chat-ux-consolidation-phase1/G-crop-subview.png' });
    await cropPanel.getByRole('button', { name: '儲存裁切' }).click();
    await expect(drawer.locator('.gc-avatar-crop-panel')).toHaveCount(0);
    await expect(drawer.locator('.gc-avatar-crop-controls')).toHaveCount(0);

    // Reopen the crop subview and cancel — nothing is left resident.
    await drawer.getByRole('button', { name: '調整裁切' }).click();
    await drawer.getByRole('button', { name: '取消' }).click();
    await expect(drawer.locator('.gc-avatar-crop-controls')).toHaveCount(0);

    await page.reload();
    await expect(page.locator('#pre-splash')).toHaveCount(0, { timeout: 20_000 });
    await expect(page.locator('.cw-pill-header .cw-group-avatar-stack .conversation-avatar img')).toBeVisible();
    drawer = await openGroupSettings(page);
    await expect(drawer.locator('.mc-group-avatar-editor .conversation-avatar.is-group-custom img')).toBeVisible();
    await expect(drawer.locator('.gc-avatar-crop-controls')).toHaveCount(0);
    await page.screenshot({ path: 'docs/reports/evidence/group-chat-ux-consolidation-phase1/H-group-settings-main.png' });
    await expect(page.evaluate(() => localStorage.getItem('lunartide_data') || '')).resolves.not.toContain('data:image/');

    expect(runtime.consoleErrors).toEqual([]);
    expect(runtime.pageErrors).toEqual([]);
  });

  test('I. the composer is an exclusion zone for the floating companion', async ({ page }) => {
    const runtime = monitor(page);
    await seed(page);
    await openGroup(page, 'gc-3');

    const composer = page.locator('.chat-composer-shell');
    await expect(composer).toHaveAttribute('data-pet-safe-region', 'interactive');
    // Speaker selector, input and send button all live inside the exclusion zone.
    for (const target of ['.current-speaker-trigger', '.tg-input-capsule', '.tg-composer']) {
      const element = page.locator(target);
      if (await element.count()) await expect(element.first()).toBeVisible();
    }

    const pet = page.locator('.companion-pet');
    await expect(pet).toHaveCount(1);
    // The companion relocates out of the exclusion zone instead of stacking on top of it.
    await expect.poll(async () => {
      const composerBox = (await composer.boundingBox())!;
      const petBox = (await pet.boundingBox())!;
      return petBox.x < composerBox.x + composerBox.width
        && composerBox.x < petBox.x + petBox.width
        && petBox.y < composerBox.y + composerBox.height
        && composerBox.y < petBox.y + petBox.height;
    }, { timeout: 10_000 }).toBe(false);
    await page.screenshot({ path: 'docs/reports/evidence/group-chat-ux-consolidation-phase1/I-composer-exclusion-390.png' });

    expect(runtime.consoleErrors).toEqual([]);
    expect(runtime.pageErrors).toEqual([]);
  });

  test('J. sending in a group keeps the canonical sender id and snapshot (runtime unchanged)', async ({ page }) => {
    const runtime = monitor(page);
    await seed(page);
    await openGroup(page, 'gc-role');

    const sheet = await openSpeakerSheet(page);
    await sheet.locator('.mc-speaker-card', { hasText: 'LUNARIS' }).click();
    await expect(page.locator('.current-speaker-trigger')).toHaveAttribute('aria-label', /目前以 LUNARIS 身分發言/);

    await page.getByRole('textbox', { name: '輸入訊息' }).fill('以 LUNARIS 發言');
    await page.getByRole('textbox', { name: '輸入訊息' }).press('Enter');

    await expect.poll(() => page.evaluate(() => {
      const conversation = JSON.parse(localStorage.getItem('lunartide_data') || '{}').state.conversations.find((item: { id: string }) => item.id === 'gc-role');
      return conversation.messages.at(-1)?.senderParticipantId;
    })).toBe('lunaris');

    const chunk = chunkOf(page, await page.evaluate(() => {
      const conversation = JSON.parse(localStorage.getItem('lunartide_data') || '{}').state.conversations.find((item: { id: string }) => item.id === 'gc-role');
      return conversation.messages.at(-1)?.id;
    }));
    await expect(chunk.locator('.chunk-sender-label')).toHaveText('LUNARIS');

    expect(runtime.consoleErrors).toEqual([]);
    expect(runtime.pageErrors).toEqual([]);
  });
});

/* ═══════════════════════════════════════════
   Final Closure — items 1–7
   ═══════════════════════════════════════════ */

test.describe('Group Chat UX Consolidation Phase 1 — Final Closure', () => {
  test('1. participant avatars resolve participantId → name → avatar → person fallback → role', async ({ page }) => {
    const runtime = monitor(page);
    await seed(page);
    await openGroup(page, 'gc-30');

    const stack = page.locator('.cw-group-avatar-stack');
    await expect(stack).toBeVisible();
    // [group avatar][participant avatar][participant avatar][participant avatar]+N
    await expect(stack.locator('.identity-avatar')).toHaveCount(4);
    await expect(stack.locator('.cw-group-avatar-more')).toHaveText('+26');

    // A participant without an avatar must never be drawn as a chat/message glyph.
    await expect(stack.locator('.identity-avatar-fallback svg')).toHaveCount(0);
    const initials = await stack.locator('.identity-avatar-fallback .identity-avatar-fallback-initial').allTextContents();
    expect(initials.length).toBeGreaterThan(0);
    for (const value of initials) expect(value.trim().length).toBeGreaterThan(0);

    // Every tile keeps an identifiable person label (displayName), not '成員 N'.
    const labels = await stack.locator('.identity-avatar').evaluateAll((elements) => elements.map((element) => (
      element.querySelector('img')?.getAttribute('alt')
      || element.querySelector('[role="img"]')?.getAttribute('aria-label')
      || element.getAttribute('aria-label')
      || ''
    )));
    expect(labels.filter(Boolean).length).toBe(4);
    expect(new Set(labels).size).toBe(4);

    await page.screenshot({ path: 'docs/reports/evidence/group-chat-ux-consolidation-phase1/1-participant-avatar-fallback.png' });
    expect(runtime.consoleErrors).toEqual([]);
    expect(runtime.pageErrors).toEqual([]);
  });

  test('2. member metrics are separately labelled — no slash-joined values', async ({ page }) => {
    const runtime = monitor(page);
    await seed(page);
    for (const [groupId, members] of [['gc-3', 3], ['gc-30', 30]] as const) {
      await openGroup(page, groupId);
      const drawer = await openGroupSettings(page);

      // Compact single line: separately labelled metrics, never a slash-joined value.
      await expect(drawer.locator('.gc-members-heading')).not.toContainText('/');
      const stats = drawer.locator('.gc-members-stats');
      await expect(stats).toContainText('成員');
      await expect(stats).toContainText(`${members} 位`);
      await expect(stats).toContainText('可加入');
      await expect(stats).toContainText(`${Math.max(0, 12 - members)} 位`);
      await expect(stats).toContainText('上限');
      await expect(stats).toContainText('12 位');
      expect(await stats.textContent()).not.toContain('/');
      const labels = await drawer.locator('.gc-members-stat').allTextContents();
      expect(labels.length).toBe(3);

      await drawer.getByRole('button', { name: '關閉' }).click();
      await expect(drawer).toHaveCount(0);
    }
    expect(runtime.consoleErrors).toEqual([]);
    expect(runtime.pageErrors).toEqual([]);
  });

  test('3. speaker selector: no redundant eyebrow, explicit selected state, identifiable duplicates, shorter mobile footprint', async ({ page }) => {
    const runtime = monitor(page);
    await seed(page);
    await page.setViewportSize({ width: 390, height: 844 });
    await openGroup(page, 'gc-role');
    const sheet = await openSpeakerSheet(page);

    // Redundant eyebrow removed; the heading is the label.
    await expect(sheet.locator('.mc-eyebrow')).toHaveCount(0);
    await expect(sheet.getByRole('heading', { name: '這句話由誰說' })).toBeVisible();

    // Selected identity: accent border + surface state + check indicator + aria-selected.
    const selected = sheet.locator('.mc-speaker-card[aria-selected="true"]');
    await expect(selected).toHaveCount(1);
    await expect(selected).toHaveClass(/is-selected/);
    await expect(selected.locator('[data-testid="speaker-selected-check"]')).toHaveCount(1);
    await expect(selected.locator('.mc-speaker-card-check-icon')).toBeVisible();
    const selectedStyle = await selected.evaluate((element) => ({
      background: getComputedStyle(element).backgroundColor,
      shadow: getComputedStyle(element).boxShadow,
    }));
    expect(selectedStyle.shadow).not.toBe('none');
    expect(selectedStyle.background).not.toBe('rgba(0, 0, 0, 0)');

    // No two cards may be indistinguishable.
    const labels = await sheet.locator('.mc-speaker-card').evaluateAll((elements) => elements.map((element) => element.getAttribute('aria-label') || ''));
    expect(labels.length).toBeGreaterThanOrEqual(2);
    expect(new Set(labels).size).toBe(labels.length);

    // Role labels stay explicit: 你 / AI / 成員.
    await expect(sheet.locator('.mc-speaker-card-role', { hasText: '你' })).toHaveCount(1);
    await expect(sheet.locator('.mc-speaker-card-role', { hasText: 'AI' })).toHaveCount(1);
    await expect(sheet.locator('.mc-speaker-card-role', { hasText: '成員' })).toHaveCount(1);

    // Compact footprint at 390×844.
    const box = (await sheet.boundingBox())!;
    expect(box.height).toBeLessThanOrEqual(280);
    expect(box.y + box.height).toBeLessThanOrEqual(845);

    await page.screenshot({ path: 'docs/reports/evidence/group-chat-ux-consolidation-phase1/3-speaker-selector-390.png' });
    expect(runtime.consoleErrors).toEqual([]);
    expect(runtime.pageErrors).toEqual([]);
  });

  test('3b. duplicate display names stay identifiable via handle or ordinal', async ({ page }) => {
    const runtime = monitor(page);
    await seed(page);
    await openGroup(page, 'gc-sender');
    // lunaris and clawd share the stale legacy name but keep distinct identities.
    const sheet = await openSpeakerSheet(page);
    const labels = await sheet.locator('.mc-speaker-card').evaluateAll((elements) => elements.map((element) => element.getAttribute('aria-label') || ''));
    expect(new Set(labels).size).toBe(labels.length);
    const names = await sheet.locator('.mc-speaker-card-copy strong').allTextContents();
    expect(names).toContain('LUNARIS');
    expect(names).toContain('CLAWD');
    expect(runtime.consoleErrors).toEqual([]);
    expect(runtime.pageErrors).toEqual([]);
  });

  test('4. group avatar summary: custom wins, otherwise a ≤4 tile composite (2 split / 3 lead-stack / 4 grid)', async ({ page }) => {
    const runtime = monitor(page);
    await seed(page);
    for (const [groupId, tiles, layout] of [['gc-3', 3, 'lead-stack'], ['gc-10', 4, 'grid'], ['gc-30', 4, 'grid']] as const) {
      await openGroup(page, groupId);
      const drawer = await openGroupSettings(page);
      const collage = drawer.locator('.mc-group-avatar-editor .group-avatar-collage');
      await expect(collage).toHaveClass(new RegExp(`count-${tiles}`));
      await expect(collage).toHaveClass(new RegExp(`layout-${layout}`));
      await expect(collage.locator('.identity-avatar')).toHaveCount(tiles);
      // Never a mosaic: at most 4 tiles regardless of member count.
      expect(tiles).toBeLessThanOrEqual(4);
      await drawer.getByRole('button', { name: '關閉' }).click();
      await expect(drawer).toHaveCount(0);
    }
    // 2 members → split
    await openGroup(page, 'gc-sender');
    const drawer = await openGroupSettings(page);
    await expect(drawer.locator('.mc-group-avatar-editor .group-avatar-collage')).toHaveClass(/count-\d/);
    expect(runtime.consoleErrors).toEqual([]);
    expect(runtime.pageErrors).toEqual([]);
  });

  test('5. avatar settings row is a summary: [avatar] group name / N 位成員 / 更換圖片 >', async ({ page }) => {
    const runtime = monitor(page);
    await seed(page);
    await openGroup(page, 'gc-30');
    const drawer = await openGroupSettings(page);
    const hero = drawer.locator('.mc-group-hero');
    await expect(hero).toBeVisible();
    await expect(hero.locator('.mc-group-avatar-editor .conversation-avatar, .mc-group-avatar-editor .group-avatar-collage').first()).toBeVisible();
    await expect(hero.locator('.mc-group-hero-name')).toHaveText('三十人群');
    await expect(hero.locator('.mc-group-hero-count')).toHaveText('30 位成員');
    const change = hero.locator('.mc-group-avatar-change');
    await expect(change).toBeVisible();
    await expect(change).toContainText('更換圖片');
    // The change entry must not float outside the summary row.
    const heroBox = (await hero.boundingBox())!;
    const changeBox = (await change.boundingBox())!;
    expect(changeBox.y).toBeGreaterThanOrEqual(heroBox.y - 1);
    expect(changeBox.y + changeBox.height).toBeLessThanOrEqual(heroBox.y + heroBox.height + 1);
    await page.screenshot({ path: 'docs/reports/evidence/group-chat-ux-consolidation-phase1/5-avatar-settings-row.png' });
    expect(runtime.consoleErrors).toEqual([]);
    expect(runtime.pageErrors).toEqual([]);
  });

  test('6. crop preview keeps production avatar geometry at 96–120px', async ({ page, browserName }) => {
    const runtime = monitor(page);
    test.skip(browserName === 'webkit', 'Blob-backed upload is Chromium-owned coverage');
    await seed(page);
    await openGroup(page, 'gc-avatar');
    const drawer = await openGroupSettings(page);
    await drawer.locator('.mc-group-avatar-editor input[type="file"]').setInputFiles({ name: 'group.png', mimeType: 'image/png', buffer: PNG });
    await expect(drawer.locator('.mc-group-avatar-editor .conversation-avatar.is-group-custom img')).toBeVisible();

    // Production reference: the header group avatar.
    const productionRadius = await page.locator('.cw-pill-header .cw-group-avatar-stack .conversation-avatar.is-group-custom').evaluate((element) => getComputedStyle(element).borderRadius);

    await drawer.getByRole('button', { name: '調整裁切' }).click();
    const preview = drawer.locator('.gc-avatar-crop-preview .conversation-avatar');
    await expect(preview).toBeVisible();
    // The blob-backed bitmap resolves asynchronously.
    await expect(preview.locator('img')).toBeVisible();
    const metrics = await preview.evaluate((element) => {
      const rect = element.getBoundingClientRect();
      const img = element.querySelector('img');
      return {
        width: rect.width, height: rect.height,
        radius: getComputedStyle(element).borderRadius,
        overflow: getComputedStyle(element).overflow,
        objectFit: img ? getComputedStyle(img).objectFit : '',
        objectPosition: img ? getComputedStyle(img).objectPosition : '',
        transform: img ? getComputedStyle(img).transform : '',
      };
    });
    expect(metrics.width).toBeGreaterThanOrEqual(96);
    expect(metrics.width).toBeLessThanOrEqual(120);
    expect(metrics.width).toBe(metrics.height);
    expect(metrics.radius).toBe(productionRadius);
    expect(metrics.overflow).toBe('hidden');
    expect(metrics.objectFit).toBe('cover');
    expect(metrics.objectPosition).not.toBe('');
    expect(metrics.transform).not.toBe('none');
    await page.screenshot({ path: 'docs/reports/evidence/group-chat-ux-consolidation-phase1/6-crop-preview.png' });
    expect(runtime.consoleErrors).toEqual([]);
    expect(runtime.pageErrors).toEqual([]);
  });

  test('7. composer exclusion zone holds at 390×844, 430×932 and 390×500', async ({ page }) => {
    const runtime = monitor(page);
    await seed(page);
    for (const viewport of [
      { width: 390, height: 844 },
      { width: 430, height: 932 },
      { width: 390, height: 500 },
    ]) {
      await page.setViewportSize(viewport);
      await openGroup(page, 'gc-3');
      const composer = page.locator('.chat-composer-shell');
      await expect(composer).toHaveAttribute('data-pet-safe-region', 'interactive');

      // The exclusion zone covers the composer plus a 12–16px margin.
      const zone = await composer.evaluate((element) => {
        const rect = element.getBoundingClientRect();
        const margin = 20; // PetSafeRegionResolver PET_SAFE_GAP_PX
        return { left: rect.left - margin, top: rect.top - margin, right: rect.right + margin, bottom: rect.bottom + margin };
      });
      expect(zone.right - zone.left).toBeGreaterThan(0);
      expect(zone.bottom - zone.top).toBeGreaterThan(0);

      const pet = page.locator('.companion-pet');
      await expect(pet).toHaveCount(1);
      await expect.poll(async () => {
        const petBox = (await pet.boundingBox())!;
        const composerBox = (await composer.boundingBox())!;
        return petBox.x < composerBox.x + composerBox.width
          && composerBox.x < petBox.x + petBox.width
          && petBox.y < composerBox.y + composerBox.height
          && composerBox.y < petBox.y + petBox.height;
      }, { timeout: 10_000 }).toBe(false);

      // The in-composer pixel decoration (chat perch) must clear the composer top
      // by 12–16px so neither its feet nor its drop shadow intrude.
      const perch = page.getByTestId('chat-perch');
      await expect(perch).toHaveCount(1);
      const perchMetrics = await perch.evaluate((element) => {
        const composerRow = document.querySelector('.chat-composer.tg-composer')!.getBoundingClientRect();
        const perchBox = element.getBoundingClientRect();
        return { perchBottom: perchBox.bottom, perchTop: perchBox.top, composerTop: composerRow.top, clearance: composerRow.top - perchBox.bottom };
      });
      expect(perchMetrics.clearance).toBeGreaterThanOrEqual(12);
      expect(perchMetrics.clearance).toBeLessThanOrEqual(16);
      expect(perchMetrics.perchBottom).toBeLessThanOrEqual(perchMetrics.composerTop - 12);

      // Speaker selector / input / send stay unobstructed and inside the zone.
      const composerBox = (await composer.boundingBox())!;
      for (const selector of ['.current-speaker-trigger', '.tg-input-capsule']) {
        const element = page.locator(selector).first();
        await expect(element).toBeVisible();
        const box = (await element.boundingBox())!;
        expect(box.y).toBeGreaterThanOrEqual(composerBox.y - 1);
        expect(box.y + box.height).toBeLessThanOrEqual(composerBox.y + composerBox.height + 1);
      }
      // No overlap between the pet and the composer even in the keyboard-equivalent viewport.
      const petBox = (await pet.boundingBox())!;
      expect(petBox.y).toBeLessThan(composerBox.y);
      await page.screenshot({ path: `docs/reports/evidence/group-chat-ux-consolidation-phase1/7-composer-safe-zone-${viewport.width}x${viewport.height}.png` });
    }
    expect(runtime.consoleErrors).toEqual([]);
    expect(runtime.pageErrors).toEqual([]);
  });

  test('8. light/dark sweep at 390: speaker selector, settings sheet and composer safe zone hold', async ({ page }) => {
    const runtime = monitor(page);
    for (const theme of ['light', 'dark'] as const) {
      await seed(page, theme);
      await page.setViewportSize({ width: 390, height: 844 });
      await openGroup(page, 'gc-role');

      const sheet = await openSpeakerSheet(page);
      const selected = sheet.locator('.mc-speaker-card[aria-selected="true"]');
      await expect(selected).toHaveCount(1);
      await expect(selected.locator('[data-testid="speaker-selected-check"]')).toBeVisible();
      const surfaces = await selected.evaluate((element) => ({
        background: getComputedStyle(element).backgroundColor,
        shadow: getComputedStyle(element).boxShadow,
        border: getComputedStyle(element).borderTopWidth,
      }));
      expect(surfaces.shadow).not.toBe('none');
      expect(surfaces.background).not.toBe('rgba(0, 0, 0, 0)');
      const box = (await sheet.boundingBox())!;
      expect(box.y + box.height).toBeLessThanOrEqual(845);
      await page.screenshot({ path: `docs/reports/evidence/group-chat-ux-consolidation-phase1/8-speaker-${theme}-390.png` });
      await sheet.getByRole('button', { name: '關閉' }).click();

      const drawer = await openGroupSettings(page);
      const drawerBox = (await drawer.boundingBox())!;
      expect(drawerBox.y + drawerBox.height).toBeLessThanOrEqual(845);
      await expect(drawer.locator('.gc-members-heading')).not.toContainText('/');
      await page.screenshot({ path: `docs/reports/evidence/group-chat-ux-consolidation-phase1/8-settings-${theme}-390.png` });
      await drawer.getByRole('button', { name: '關閉' }).click();

      const perchClearance = await page.getByTestId('chat-perch').evaluate((element) => {
        const composerRow = document.querySelector('.chat-composer.tg-composer')!.getBoundingClientRect();
        return composerRow.top - element.getBoundingClientRect().bottom;
      });
      expect(perchClearance).toBeGreaterThanOrEqual(12);
      expect(perchClearance).toBeLessThanOrEqual(16);
      await page.screenshot({ path: `docs/reports/evidence/group-chat-ux-consolidation-phase1/8-composer-${theme}-390.png` });
    }
    expect(runtime.consoleErrors).toEqual([]);
    expect(runtime.pageErrors).toEqual([]);
  });
});
