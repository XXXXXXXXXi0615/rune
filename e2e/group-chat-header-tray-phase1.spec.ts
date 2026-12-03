import { expect, test, type ConsoleMessage, type Page } from '@playwright/test';

/**
 * Group Chat Header Drop-down — Phase 1.
 *
 * The group header quick-settings entry opens an anchored slide-down tray under
 * the header instead of a panel/drawer. Presentation/interaction shell only:
 * no schema, participants, sender identity, message runtime, AI runtime,
 * persistence, route or avatar-crop change.
 *
 * Acceptance A–I.
 */

type Kind = 'user' | 'ai';

const MEMBER_NAMES = ['星河', 'AHRI', 'Owl', '阿澈', 'Nova', '小滿', 'Kaede', '凛', 'Milo'];

function identity(id: string, kind: Kind, displayName: string) {
  const now = Date.now();
  return {
    id, kind, displayName,
    avatarVariants: [], defaultAvatarVariantId: '', bio: '', personaPrompt: '',
    mentionAliases: [id], allowManualSpeaking: true, archived: false, createdAt: now, updatedAt: now,
  };
}

const TRIGGER = '[data-testid="group-quick-settings-trigger"]';
const TRAY = '[data-testid="group-quick-tray"]';
const EDIT_CTA = '[data-testid="group-quick-settings-edit"]';
const FULL_SETTINGS = '.mc-group-drawer';

async function seed(page: Page, theme: 'light' | 'dark' = 'light', reducedMotion = false) {
  const now = Date.now();
  const memberIds = ['self', ...MEMBER_NAMES.map((_, index) => `m${index + 1}`)];
  const group = {
    id: 'tray-group',
    kind: 'group',
    type: 'group',
    title: '潮汐議事廳',
    customTitle: '潮汐議事廳',
    messages: [
      { id: 'tray-1', type: 'text', sender: 'me', senderParticipantId: 'self', senderSnapshot: { identityId: 'self', displayName: '我', fallbackSeed: 'self', kind: 'user' }, content: '第一則', time: new Date(now - 60000).toISOString(), status: 'read' },
      { id: 'tray-2', type: 'text', sender: 'assistant', senderParticipantId: 'm1', senderSnapshot: { identityId: 'm1', displayName: '星河', fallbackSeed: 'm1', kind: 'ai' }, content: '第二則', time: new Date(now - 30000).toISOString(), status: 'read' },
    ],
    createdAt: now, updatedAt: now, lastMessageAt: now,
    participantIds: memberIds,
    participants: memberIds.map((memberId) => ({ id: memberId, name: memberId, avatarInitial: 'M', avatarColor: 'char', controlMode: memberId === 'self' ? 'user' : 'auto', isSelf: memberId === 'self' })),
    groupParticipants: memberIds.map((identityId, order) => ({
      identityId, order, joinedAt: now, role: identityId === 'self' ? 'admin' : 'member', replyPolicy: 'mention',
    })),
    currentSpeakerParticipantId: 'self',
    replyPolicy: 'mention',
    muted: false,
    savedToContacts: true,
  };
  const direct = { id: 'tray-direct', kind: 'direct', type: 'direct', title: 'LUNARIS', messages: [], createdAt: now, updatedAt: now, participantIds: ['self', 'lunaris'] };

  await page.emulateMedia({ reducedMotion: reducedMotion ? 'reduce' : 'no-preference' });
  await page.addInitScript(({ theme: seededTheme, identities, conversations }) => {
    if (!localStorage.getItem('lunartide-identities')) localStorage.setItem('lunartide-identities', JSON.stringify({ state: { identities }, version: 0 }));
    if (!localStorage.getItem('lunartide_data')) localStorage.setItem('lunartide_data', JSON.stringify({ state: {
      theme: seededTheme,
      auth: { authEnabled: true, username: '測試', passwordHash: 'test', isUnlocked: false },
      profile: { displayName: '測試', avatarInitial: '測', avatarColor: 'user' },
      partner: { name: 'LUNARIS', avatarInitial: 'L', avatarColor: 'char' },
      conversations, activeConversationId: 'tray-group', messages: [], userName: '測試',
    }, version: 0 }));
    localStorage.setItem('lunartide_update_notes_v1', '[]');
    sessionStorage.setItem('lunartide_auth_unlocked', 'true');
  }, {
    theme,
    identities: [identity('self', 'user', '我'), identity('lunaris', 'ai', 'LUNARIS'), ...MEMBER_NAMES.map((name, index) => identity(`m${index + 1}`, 'ai' as const, name))],
    conversations: [direct, group],
  });
}

function monitor(page: Page) {
  const consoleErrors: string[] = [];
  const pageErrors: string[] = [];
  page.on('console', (message: ConsoleMessage) => { if (message.type() === 'error') consoleErrors.push(message.text()); });
  page.on('pageerror', (error) => pageErrors.push(String(error)));
  return { consoleErrors, pageErrors };
}

async function openGroup(page: Page) {
  await page.route('**://fonts.googleapis.com/**', (route) => route.fulfill({ status: 200, contentType: 'text/css', body: '' }));
  await page.route('**://fonts.gstatic.com/**', (route) => route.fulfill({ status: 200, contentType: 'font/woff2', body: '' }));
  await page.goto('/chat/tray-group');
  await expect(page.locator('#pre-splash')).toHaveCount(0, { timeout: 20_000 });
  const close = page.locator('[aria-label="關閉更新公告"]');
  if (await close.count()) await close.click();
  await expect(page.locator('.cw-pill-header')).toBeVisible();
}

async function openTray(page: Page) {
  await page.locator(TRIGGER).click();
  await expect(page.locator(TRAY)).toHaveClass(/is-open/);
  return page.locator(TRAY);
}

/** Waits for the slide-down transition to settle at the content height. */
async function settledTrayHeight(page: Page, tray: ReturnType<Page['locator']>) {
  await expect.poll(async () => (await tray.boundingBox())?.height ?? 0, { timeout: 5_000 }).toBeGreaterThan(120);
  // The transition has finished; wait two animation frames so evidence captures
  // never land on a partially painted frame.
  await expect(tray.locator('.cw-quick-tray-cta')).toBeVisible();
  await page.evaluate(() => new Promise<void>((resolve) => {
    requestAnimationFrame(() => requestAnimationFrame(() => resolve()));
  }));
  return (await tray.boundingBox())!.height;
}

test.describe('Group Chat Header Drop-down Phase 1', () => {
  test('A + C + D. the tray slides out under the header without navigating or reflowing the message list', async ({ page }) => {
    const runtime = monitor(page);
    await seed(page);
    await openGroup(page);

    const urlBefore = page.url();
    const before = await page.evaluate(() => {
      const list = document.querySelector('.message-list')!.getBoundingClientRect();
      const canvas = document.querySelector('.cw-message-canvas')!.getBoundingClientRect();
      const composer = document.querySelector('.chat-composer-shell')!.getBoundingClientRect();
      const firstChunk = document.querySelector('.message-chunk')!.getBoundingClientRect();
      return {
        list: { top: list.top, height: list.height },
        canvas: { top: canvas.top, height: canvas.height },
        composer: { top: composer.top, height: composer.height },
        firstChunk: { top: firstChunk.top, height: firstChunk.height },
        scrollHeight: document.documentElement.scrollHeight,
      };
    });

    await page.locator(TRIGGER).click();
    const tray = page.locator(TRAY);
    await expect(tray).toHaveClass(/is-open/);
    await expect(tray).toBeVisible();

    // A. anchored directly below the group header
    const geometry = await page.evaluate(() => {
      const header = document.querySelector('.cw-pill-header')!.getBoundingClientRect();
      const trayBox = document.querySelector('[data-testid="group-quick-tray"]')!.getBoundingClientRect();
      return {
        header: { top: header.top, bottom: header.bottom, left: header.left, right: header.right, width: header.width },
        tray: { top: trayBox.top, bottom: trayBox.bottom, left: trayBox.left, right: trayBox.right, width: trayBox.width, height: trayBox.height },
      };
    });
    expect(geometry.tray.top).toBeGreaterThanOrEqual(geometry.header.bottom);
    expect(geometry.tray.top - geometry.header.bottom).toBeLessThanOrEqual(16);
    expect(geometry.tray.left).toBeGreaterThanOrEqual(geometry.header.left - 1);
    expect(geometry.tray.right).toBeLessThanOrEqual(geometry.header.right + 1);
    expect(geometry.tray.height).toBeLessThanOrEqual(320);
    // Open animation contract: 180–240ms, capped by the content height.
    const animation = await tray.evaluate((element) => getComputedStyle(element).transitionDuration);
    expect(animation).toContain('0.22s');
    expect(await settledTrayHeight(page, tray)).toBeGreaterThan(120);

    // C. no navigation
    expect(page.url()).toBe(urlBefore);

    // D. message viewport did not reflow
    const after = await page.evaluate(() => {
      const list = document.querySelector('.message-list')!.getBoundingClientRect();
      const canvas = document.querySelector('.cw-message-canvas')!.getBoundingClientRect();
      const composer = document.querySelector('.chat-composer-shell')!.getBoundingClientRect();
      const firstChunk = document.querySelector('.message-chunk')!.getBoundingClientRect();
      return {
        list: { top: list.top, height: list.height },
        canvas: { top: canvas.top, height: canvas.height },
        composer: { top: composer.top, height: composer.height },
        firstChunk: { top: firstChunk.top, height: firstChunk.height },
        scrollHeight: document.documentElement.scrollHeight,
      };
    });
    expect(after).toEqual(before);

    await page.screenshot({ path: 'docs/reports/evidence/group-chat-header-tray-phase1/A-tray-open-1280.png' });
    expect(runtime.consoleErrors).toEqual([]);
    expect(runtime.pageErrors).toEqual([]);
  });

  test('B. clicking the same icon again collapses the tray', async ({ page }) => {
    const runtime = monitor(page);
    await seed(page);
    await openGroup(page);
    await openTray(page);
    await page.locator(TRIGGER).click();
    await expect(page.locator(TRAY)).not.toHaveClass(/is-open/);
    await expect(page.locator(TRAY)).toBeHidden();
    await expect(page.locator(TRIGGER)).toHaveAttribute('aria-expanded', 'false');
    expect(runtime.consoleErrors).toEqual([]);
    expect(runtime.pageErrors).toEqual([]);
  });

  test('content contract: member count / AI response mode / group status / 編輯群聊資料 CTA only', async ({ page }) => {
    const runtime = monitor(page);
    await seed(page);
    await openGroup(page);
    const tray = await openTray(page);

    const metrics = tray.locator('.cw-quick-tray-metric');
    await expect(metrics).toHaveCount(3);
    await expect(metrics.nth(0)).toContainText('成員');
    await expect(metrics.nth(0)).toContainText('10 位');
    await expect(metrics.nth(1)).toContainText('AI 回應方式');
    await expect(metrics.nth(1)).toContainText('僅在被提及時回應');
    await expect(metrics.nth(2)).toContainText('群聊狀態');
    await expect(tray.locator(EDIT_CTA)).toBeVisible();

    // The compact participant preview is optional but must stay a preview.
    await expect(tray.locator('.cw-quick-tray-rail > .identity-avatar')).toHaveCount(6);
    await expect(tray.locator('.cw-quick-tray-rail-more')).toHaveText('+4');

    // Phase 1 forbids the heavy editors inside the tray.
    for (const forbidden of ['.gc-avatar-crop-controls', '.gc-members-stats', 'textarea', 'input[type="range"]']) {
      await expect(tray.locator(forbidden)).toHaveCount(0);
    }
    await expect(tray).not.toContainText('群公告');
    await expect(tray).not.toContainText('角色關係');

    expect(runtime.consoleErrors).toEqual([]);
    expect(runtime.pageErrors).toEqual([]);
  });

  test('E + F. outside click and Escape dismiss the tray and Escape returns focus to the opener', async ({ page }) => {
    const runtime = monitor(page);
    await seed(page);
    await openGroup(page);

    await openTray(page);
    await page.mouse.click(20, 700);
    await expect(page.locator(TRAY)).not.toHaveClass(/is-open/);

    await openTray(page);
    await page.keyboard.press('Escape');
    await expect(page.locator(TRAY)).not.toHaveClass(/is-open/);
    await expect(page.locator(TRIGGER)).toBeFocused();

    expect(runtime.consoleErrors).toEqual([]);
    expect(runtime.pageErrors).toEqual([]);
  });

  test('G. 編輯群聊資料 closes the tray and opens the existing full Group Settings', async ({ page }) => {
    const runtime = monitor(page);
    await seed(page);
    await openGroup(page);
    const tray = await openTray(page);
    await tray.locator(EDIT_CTA).click();
    await expect(page.locator(TRAY)).not.toHaveClass(/is-open/);
    await expect(page.locator(FULL_SETTINGS)).toBeVisible();
    // The full settings surface still owns the editors.
    await expect(page.locator(FULL_SETTINGS).locator('.gc-members-stats')).toBeVisible();
    await page.screenshot({ path: 'docs/reports/evidence/group-chat-header-tray-phase1/G-full-settings.png' });
    expect(runtime.consoleErrors).toEqual([]);
    expect(runtime.pageErrors).toEqual([]);
  });

  test('only one header utility layer at a time', async ({ page }) => {
    const runtime = monitor(page);
    await seed(page);
    await openGroup(page);

    // Opening the tray closes the overflow menu.
    await page.getByRole('button', { name: '更多對話操作' }).click();
    await expect(page.locator('.cw-plus-menu')).toHaveCount(1);
    await page.locator(TRIGGER).click();
    await expect(page.locator('.cw-plus-menu')).toHaveCount(0);
    await expect(page.locator(TRAY)).toHaveClass(/is-open/);

    // Opening the overflow menu closes the tray.
    await page.getByRole('button', { name: '更多對話操作' }).click();
    await expect(page.locator('.cw-plus-menu')).toHaveCount(1);
    await expect(page.locator(TRAY)).not.toHaveClass(/is-open/);

    // Reachability of the full settings entry from the overflow menu is preserved.
    await page.getByRole('menuitem', { name: '群聊資料' }).click();
    await expect(page.locator(FULL_SETTINGS)).toBeVisible();
    await expect(page.locator(TRAY)).not.toHaveClass(/is-open/);

    expect(runtime.consoleErrors).toEqual([]);
    expect(runtime.pageErrors).toEqual([]);
  });

  test('H. prefers-reduced-motion removes the slide animation', async ({ page }) => {
    const runtime = monitor(page);
    await seed(page, 'light', true);
    await openGroup(page);
    const tray = page.locator(TRAY);

    const closed = await tray.evaluate((element) => {
      const style = getComputedStyle(element);
      return { transition: style.transitionDuration, transform: style.transform, visibility: style.visibility };
    });
    expect(closed.transition).toBe('0s');
    expect(closed.transform).toBe('none');
    expect(closed.visibility).toBe('hidden');

    await page.locator(TRIGGER).click();
    await expect(tray).toHaveClass(/is-open/);
    const open = await tray.evaluate((element) => {
      const style = getComputedStyle(element);
      return { transition: style.transitionDuration, transform: style.transform };
    });
    expect(open.transition).toBe('0s');
    expect(open.transform).toBe('none');
    await expect(tray).toBeVisible();

    expect(runtime.consoleErrors).toEqual([]);
    expect(runtime.pageErrors).toEqual([]);
  });

  test('I. 390 / 430 / 1440: no overflow, 44px opener, tray inside the viewport', async ({ page }) => {
    const runtime = monitor(page);
    await seed(page);
    for (const viewport of [
      { width: 390, height: 844 },
      { width: 430, height: 932 },
      { width: 1440, height: 900 },
    ]) {
      await page.setViewportSize(viewport);
      await openGroup(page);
      const trigger = page.locator(TRIGGER);
      const triggerBox = await trigger.boundingBox();
      expect(triggerBox!.width).toBeGreaterThanOrEqual(44);
      expect(triggerBox!.height).toBeGreaterThanOrEqual(44);

      const tray = await openTray(page);
      const box = (await tray.boundingBox())!;
      expect(box.x).toBeGreaterThanOrEqual(0);
      expect(box.x + box.width).toBeLessThanOrEqual(viewport.width + 1);
      expect(box.y).toBeGreaterThanOrEqual(0);
      expect(box.y + box.height).toBeLessThanOrEqual(viewport.height + 1);
      expect(box.height).toBeLessThanOrEqual(320);
      if (viewport.width >= 1024) expect(box.width).toBeLessThanOrEqual(420);

      const ctaBox = (await tray.locator(EDIT_CTA).boundingBox())!;
      expect(ctaBox.height).toBeGreaterThanOrEqual(44);

      expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);

      // The composer keeps its geometry with the tray open.
      const composer = page.locator('.chat-composer-shell');
      await expect(composer).toBeVisible();
      const composerBox = (await composer.boundingBox())!;
      expect(composerBox.y + composerBox.height).toBeLessThanOrEqual(viewport.height + 1);

      // Keyboard-equivalent short viewport: the tray stays reachable and closable.
      if (viewport.width === 390) {
        await page.setViewportSize({ width: 390, height: 500 });
        await page.waitForTimeout(150);
        await settledTrayHeight(page, tray);
        const shortBox = (await tray.boundingBox())!;
        expect(shortBox.y + shortBox.height).toBeLessThanOrEqual(501);
        await page.screenshot({ path: 'docs/reports/evidence/group-chat-header-tray-phase1/I-tray-390x500.png' });
        await page.keyboard.press('Escape');
        await expect(tray).not.toHaveClass(/is-open/);
        await page.setViewportSize(viewport);
        await openTray(page);
      }

      expect(await settledTrayHeight(page, tray)).toBeGreaterThan(120);
      await page.screenshot({ path: `docs/reports/evidence/group-chat-header-tray-phase1/I-tray-${viewport.width}.png` });
      await page.keyboard.press('Escape');
      await expect(tray).not.toHaveClass(/is-open/);
    }
    expect(runtime.consoleErrors).toEqual([]);
    expect(runtime.pageErrors).toEqual([]);
  });

  test('dark theme keeps the tray readable and contained', async ({ page }) => {
    const runtime = monitor(page);
    await seed(page, 'dark');
    await page.setViewportSize({ width: 390, height: 844 });
    await openGroup(page);
    const tray = await openTray(page);
    await settledTrayHeight(page, tray);
    const box = (await tray.boundingBox())!;
    expect(box.y + box.height).toBeLessThanOrEqual(845);
    await expect(tray.locator(EDIT_CTA)).toBeVisible();
    await page.screenshot({ path: 'docs/reports/evidence/group-chat-header-tray-phase1/dark-390.png' });
    expect(runtime.consoleErrors).toEqual([]);
    expect(runtime.pageErrors).toEqual([]);
  });

  test('no tray for direct conversations', async ({ page }) => {
    const runtime = monitor(page);
    await seed(page);
    await page.route('**://fonts.googleapis.com/**', (route) => route.fulfill({ status: 200, contentType: 'text/css', body: '' }));
    await page.goto('/chat/tray-direct');
    await expect(page.locator('#pre-splash')).toHaveCount(0, { timeout: 20_000 });
    await expect(page.locator(TRIGGER)).toHaveCount(0);
    await expect(page.locator(TRAY)).toHaveCount(0);
    expect(runtime.pageErrors).toEqual([]);
  });
});
