import { expect, test, type ConsoleMessage, type Page } from '@playwright/test';

/**
 * Group Settings Compact Shell Closure.
 *
 * Same owner (`GroupProfileDrawer` / `.mc-group-drawer`), responsive presentation
 * only: compact right side sheet on desktop, bottom sheet on mobile. No new
 * owner / route / store / schema / modal / duplicated component, no group
 * runtime change.
 */

const MEMBER_NAMES = ['星河', 'AHRI', 'Owl', '阿澈', 'Nova', '小滿'];
const DRAWER = '.mc-group-drawer';
const BODY = '.mc-group-drawer-body';
const HEADER = '.mc-group-drawer-header';

async function seed(page: Page, theme: 'light' | 'dark') {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.addInitScript(({ seededTheme, names }) => {
    const now = Date.now();
    const make = (id: string, kind: string, displayName: string) => ({ id, kind, displayName, avatarVariants: [], defaultAvatarVariantId: '', bio: '', personaPrompt: '', mentionAliases: [id], allowManualSpeaking: true, archived: false, createdAt: now, updatedAt: now });
    const memberIds = ['self', ...names.map((_: string, index: number) => `m${index + 1}`)];
    if (!localStorage.getItem('lunartide-identities')) localStorage.setItem('lunartide-identities', JSON.stringify({ state: { identities: [make('self', 'user', '我'), make('lunaris', 'ai', 'LUNARIS'), ...names.map((name: string, index: number) => make(`m${index + 1}`, 'ai', name)), make('free1', 'ai', '備用角色 A'), make('free2', 'user', '備用角色 B')] }, version: 0 }));
    if (!localStorage.getItem('lunartide_data')) localStorage.setItem('lunartide_data', JSON.stringify({ state: {
      theme: seededTheme,
      auth: { authEnabled: false, username: '測試', passwordHash: '', isUnlocked: true },
      profile: { displayName: '測試', avatarInitial: '測', avatarColor: 'user' },
      partner: { name: 'LUNARIS', avatarInitial: 'L', avatarColor: 'char' },
      conversations: [{ id: 'shell-group', kind: 'group', type: 'group', title: '潮汐議事廳', customTitle: '潮汐議事廳', announcement: '', savedToContacts: true, messages: [
        { id: 'sg1', type: 'text', sender: 'me', senderParticipantId: 'self', senderSnapshot: { identityId: 'self', displayName: '我', fallbackSeed: 'x', kind: 'user' }, content: '群內訊息', time: new Date(now - 60000).toISOString(), status: 'read' },
      ], createdAt: now, updatedAt: now, participantIds: memberIds,
        participants: memberIds.map((id: string) => ({ id, name: id, isSelf: id === 'self' })),
        groupParticipants: memberIds.map((identityId: string, order: number) => ({ identityId, order, joinedAt: now, role: identityId === 'self' ? 'admin' : 'member', replyPolicy: 'mention' })),
        currentSpeakerParticipantId: 'self', replyPolicy: 'mention' }],
      activeConversationId: 'shell-group', messages: [], userName: '測試',
    }, version: 0 }));
    localStorage.setItem('lunartide_update_notes_v1', '[]');
    localStorage.setItem('lunartide_update_seen_version_v1', '2026.06.15');
    sessionStorage.setItem('lunartide_auth_unlocked', 'true');
  }, { seededTheme: theme, names: MEMBER_NAMES });
}

function monitor(page: Page) {
  const consoleErrors: string[] = [];
  const pageErrors: string[] = [];
  page.on('console', (message: ConsoleMessage) => { if (message.type() === 'error') consoleErrors.push(message.text()); });
  page.on('pageerror', (error) => pageErrors.push(String(error)));
  return { consoleErrors, pageErrors };
}

async function openDrawer(page: Page) {
  await page.route('**://fonts.googleapis.com/**', (r) => r.fulfill({ status: 200, contentType: 'text/css', body: '' }));
  await page.goto('/chat/shell-group');
  await expect(page.locator('#pre-splash')).toHaveCount(0, { timeout: 20_000 });
  const close = page.locator('[aria-label="關閉更新公告"]');
  if (await close.count()) await close.click();
  await page.locator('[data-testid="group-rail-profile"]').click();
  const drawer = page.locator(DRAWER);
  await expect(drawer).toBeVisible();
  await page.waitForTimeout(220);
  return drawer;
}

async function geometry(page: Page) {
  return page.evaluate(({ drawerSel, bodySel, headerSel }) => {
    const drawer = document.querySelector(drawerSel) as HTMLElement;
    const body = document.querySelector(bodySel) as HTMLElement;
    const header = document.querySelector(headerSel) as HTMLElement;
    const close = document.querySelector(`${headerSel} [aria-label="關閉"]`) as HTMLElement | null;
    const rect = drawer.getBoundingClientRect();
    const closeRect = close?.getBoundingClientRect();
    const style = getComputedStyle(drawer);
    const bodyStyle = getComputedStyle(body);
    // "No nested horizontal scroll": only real scroll containers count, plus any
    // visible-overflow element that is not a decorative clipped avatar.
    const overflowing = Array.from(document.querySelectorAll(`${drawerSel} *`))
      .filter((element) => {
        const node = element as HTMLElement;
        if (node.scrollWidth - node.clientWidth <= 1) return false;
        const style = getComputedStyle(node);
        if (/(auto|scroll)/.test(style.overflowX)) return true;
        return !/identity-avatar|capsule-avatar|group-avatar-collage|conversation-avatar/.test(String(node.className));
      })
      .map((element) => String((element as HTMLElement).className).slice(0, 40));
    return {
      drawer: { x: rect.x, y: rect.y, width: rect.width, height: rect.height, bottom: rect.bottom, right: rect.right },
      radius: style.borderRadius,
      background: style.backgroundColor,
      headerTop: header.getBoundingClientRect().top,
      drawerTop: rect.top,
      close: closeRect ? { y: closeRect.y, width: closeRect.width, height: closeRect.height, bottom: closeRect.bottom } : null,
      body: { scrollHeight: body.scrollHeight, clientHeight: body.clientHeight, scrollWidth: body.scrollWidth, clientWidth: body.clientWidth, overflowY: bodyStyle.overflowY },
      docOverflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
      overflowing,
      viewport: { width: window.visualViewport?.width ?? window.innerWidth, height: window.visualViewport?.height ?? window.innerHeight },
    };
  }, { drawerSel: DRAWER, bodySel: BODY, headerSel: HEADER });
}

test.describe('Group Settings Compact Shell Closure', () => {
  test('desktop: compact right side sheet, never full height', async ({ page }) => {
    const runtime = monitor(page);
    await seed(page, 'light');
    await page.setViewportSize({ width: 1440, height: 900 });
    const drawer = await openDrawer(page);
    const g = await geometry(page);

    expect(g.drawer.width).toBeLessThanOrEqual(420);
    expect(g.drawer.width).toBeGreaterThanOrEqual(360);
    expect(g.drawer.height).toBeLessThanOrEqual(g.viewport.height - 24 + 1);
    expect(g.viewport.width - g.drawer.right).toBeCloseTo(12, 0);
    expect(g.drawer.y).toBeGreaterThanOrEqual(11);
    expect(g.drawer.bottom).toBeLessThanOrEqual(g.viewport.height - 11);
    expect(g.radius).not.toBe('0px');
    expect(Math.abs(g.headerTop - g.drawerTop)).toBeLessThanOrEqual(1);
    expect(g.close).toBeTruthy();
    expect(g.close!.width).toBeGreaterThanOrEqual(44);
    expect(g.close!.height).toBeGreaterThanOrEqual(44);
    expect(g.close!.bottom).toBeLessThanOrEqual(g.viewport.height + 1);
    expect(g.body.overflowY).toBe('auto');
    expect(g.body.scrollHeight).toBeLessThanOrEqual(g.body.clientHeight + 1);
    expect(g.body.scrollWidth).toBeLessThanOrEqual(g.body.clientWidth + 1);
    expect(g.overflowing).toEqual([]);
    expect(g.docOverflow).toBeLessThanOrEqual(0);

    await drawer.getByRole('button', { name: /成員與關係/ }).click();
    const membersGeometry = await geometry(page);
    expect(membersGeometry.body.overflowY).toBe('auto');
    expect(membersGeometry.body.scrollWidth).toBeLessThanOrEqual(membersGeometry.body.clientWidth + 1);
    await expect(drawer.locator('.gc-member-row')).toHaveCount(7);

    await page.screenshot({ path: 'docs/reports/evidence/group-settings-compact-shell/desktop-1440-light.png' });
    expect(runtime.consoleErrors.filter((item) => !item.includes('favicon'))).toEqual([]);
    expect(runtime.pageErrors).toEqual([]);
  });

  test('mobile 390 / 430: bottom sheet on the same owner, no horizontal overflow', async ({ page }) => {
    const runtime = monitor(page);
    await seed(page, 'light');
    for (const viewport of [{ width: 390, height: 844 }, { width: 430, height: 932 }]) {
      await page.setViewportSize(viewport);
      await openDrawer(page);
      const g = await geometry(page);

      expect(g.drawer.width).toBeCloseTo(viewport.width - 16, 0);
      expect(g.drawer.height).toBeLessThanOrEqual(viewport.height * 0.78 + 1);
      expect(g.drawer.bottom).toBeLessThanOrEqual(viewport.height + 1);
      expect(g.drawer.y).toBeGreaterThan(viewport.height * 0.1);
      expect(g.docOverflow).toBeLessThanOrEqual(0);
      expect(g.body.scrollWidth).toBeLessThanOrEqual(g.body.clientWidth + 1);
      expect(g.overflowing).toEqual([]);
      expect(g.close!.y + g.close!.height).toBeLessThanOrEqual(viewport.height + 1);
      expect(g.body.scrollHeight).toBeLessThanOrEqual(g.body.clientHeight + 1);

      await page.screenshot({ path: `docs/reports/evidence/group-settings-compact-shell/mobile-${viewport.width}-light.png` });
      await page.keyboard.press('Escape');
      await expect(page.locator(DRAWER)).toHaveCount(0);
    }
    expect(runtime.consoleErrors.filter((item) => !item.includes('favicon'))).toEqual([]);
    expect(runtime.pageErrors).toEqual([]);
  });

  test('content, status contract and density are preserved (single-line metrics)', async ({ page }) => {
    const runtime = monitor(page);
    await seed(page, 'light');
    await page.setViewportSize({ width: 390, height: 844 });
    const drawer = await openDrawer(page);

    // The default surface is a compact summary; each owner remains reachable in
    // one secondary view instead of one oversized, always-expanded form.
    await expect(drawer.locator('.mc-group-overview-identity')).toContainText('潮汐議事廳');
    await expect(drawer.locator('.mc-group-overview-identity')).toContainText('7 位成員');
    await expect(drawer.locator('.mc-field')).toHaveCount(0);

    await drawer.getByRole('button', { name: /名稱與外觀/ }).click();
    await expect(drawer.locator('.mc-group-hero-name')).toHaveText('潮汐議事廳');
    await expect(drawer.locator('.mc-group-avatar-change')).toContainText('更換圖片');
    for (const label of ['群聊名稱', '群公告', '群聊狀態']) {
      await expect(drawer.getByText(label, { exact: true }).first()).toBeVisible();
    }
    await drawer.getByRole('button', { name: '返回群聊資料總覽' }).click();
    await drawer.getByRole('button', { name: /成員與關係/ }).click();
    for (const label of ['角色關係', '成員']) await expect(drawer.getByText(label, { exact: true }).first()).toBeVisible();
    await expect(drawer.locator('.gc-member-row')).toHaveCount(7);
    await expect(drawer.locator('.gc-library-card, .gc-field-label', { hasText: '可加入的角色' })).toHaveCount(1);

    // Converged metrics line.
    const stats = drawer.locator('.gc-members-stats');
    await expect(stats).toContainText('成員');
    await expect(stats).toContainText('7 位');
    await expect(stats).toContainText('可加入');
    await expect(stats).toContainText('5 位');
    await expect(stats).toContainText('上限');
    await expect(stats).toContainText('12 位');
    expect(await stats.textContent()).not.toContain('/');

    // Frozen canonical status selector only.
    await drawer.getByRole('button', { name: '返回群聊資料總覽' }).click();
    await drawer.getByRole('button', { name: /名稱與外觀/ }).click();
    await expect(drawer.locator('.gc-field', { hasText: '群聊狀態' }).locator('select')).toHaveCount(1);

    // Crop stays in the secondary editor, never in the main sheet.
    await expect(drawer.locator('.gc-avatar-crop-controls')).toHaveCount(0);
    await expect(drawer.locator('.gc-avatar-crop-panel')).toHaveCount(0);

    expect(runtime.consoleErrors.filter((item) => !item.includes('favicon'))).toEqual([]);
    expect(runtime.pageErrors).toEqual([]);
  });

  test('keyboard-equivalent short viewport stays reachable and closable', async ({ page }) => {
    const runtime = monitor(page);
    await seed(page, 'light');
    await page.setViewportSize({ width: 390, height: 500 });
    await openDrawer(page);
    const g = await geometry(page);
    expect(g.drawer.bottom).toBeLessThanOrEqual(501);
    expect(g.drawer.y).toBeGreaterThanOrEqual(0);
    expect(g.close!.bottom).toBeLessThanOrEqual(501);
    await page.keyboard.press('Escape');
    await expect(page.locator(DRAWER)).toHaveCount(0);
    expect(runtime.pageErrors).toEqual([]);
  });

  test('light/dark surface stays readable and never an opaque block', async ({ page }) => {
    const runtime = monitor(page);
    for (const theme of ['light', 'dark'] as const) {
      await seed(page, theme);
      await page.setViewportSize({ width: 430, height: 932 });
      await openDrawer(page);
      const measured = await page.evaluate(({ drawerSel, headerSel }) => {
        const drawer = document.querySelector(drawerSel) as HTMLElement;
        const header = document.querySelector(headerSel) as HTMLElement;
        const heading = header.querySelector('h2') as HTMLElement;
        const style = getComputedStyle(drawer);
        const background = style.backgroundColor.match(/rgba?\(([^)]+)\)/);
        const modern = style.backgroundColor.match(/color\(srgb\s+([^)]+)\)/);
        const alpha = modern
          ? Number(modern[1].split(/[\s/]+/).filter(Boolean)[3] ?? 1)
          : background ? Number(background[1].split(/[,\s/]+/).filter(Boolean)[3] ?? 1) : 0;
        return { alpha, color: getComputedStyle(heading).color, backdrop: style.backdropFilter, backgroundImage: style.backgroundImage };
      }, { drawerSel: DRAWER, headerSel: HEADER });
      // Glass, not opaque: some translucency must remain.
      expect(measured.alpha).toBeGreaterThan(0.3);
      expect(measured.alpha).toBeLessThanOrEqual(1);
      expect(measured.color).toMatch(/rgb/);
      await page.screenshot({ path: `docs/reports/evidence/group-settings-compact-shell/mobile-430-${theme}.png` });
      await page.keyboard.press('Escape');
    }
    expect(runtime.consoleErrors.filter((item) => !item.includes('favicon'))).toEqual([]);
    expect(runtime.pageErrors).toEqual([]);
  });

  test('form persistence is unchanged', async ({ page }) => {
    const runtime = monitor(page);
    await seed(page, 'light');
    await page.setViewportSize({ width: 390, height: 844 });
    const drawer = await openDrawer(page);
    await drawer.getByRole('button', { name: /名稱與外觀/ }).click();

    const nameInput = drawer.locator('.mc-field', { hasText: '群聊名稱' }).locator('input');
    await nameInput.fill('新的群聊名稱');
    await nameInput.blur();
    const announcement = drawer.locator('.mc-field', { hasText: '群公告' }).locator('textarea');
    await announcement.fill('這是一段公告');
    await announcement.blur();

    await expect.poll(() => page.evaluate(() => {
      const conversation = JSON.parse(localStorage.getItem('lunartide_data') || '{}').state.conversations.find((item: { id: string }) => item.id === 'shell-group');
      return `${conversation.customTitle}|${conversation.announcement}`;
    })).toBe('新的群聊名稱|這是一段公告');

    await page.reload();
    await expect(page.locator('#pre-splash')).toHaveCount(0, { timeout: 20_000 });
    if (await page.locator('[aria-label="關閉更新公告"]').count()) await page.locator('[aria-label="關閉更新公告"]').click();
    await page.locator('[data-testid="group-rail-profile"]').click();
    const reopened = page.locator(DRAWER);
    await reopened.getByRole('button', { name: /名稱與外觀/ }).click();
    await expect(reopened.locator('.mc-field', { hasText: '群聊名稱' }).locator('input')).toHaveValue('新的群聊名稱');
    await expect(reopened.locator('.mc-field', { hasText: '群公告' }).locator('textarea')).toHaveValue('這是一段公告');

    expect(runtime.consoleErrors.filter((item) => !item.includes('favicon'))).toEqual([]);
    expect(runtime.pageErrors).toEqual([]);
  });

  test('crop editor stays a secondary surface (Chromium blob coverage)', async ({ page, browserName }) => {
    const runtime = monitor(page);
    test.skip(browserName === 'webkit', 'Playwright WebKit cannot persist Blobs in IndexedDB (project convention)');
    await seed(page, 'light');
    await page.setViewportSize({ width: 390, height: 844 });
    const drawer = await openDrawer(page);
    await drawer.getByRole('button', { name: /名稱與外觀/ }).click();

    await drawer.locator('.mc-group-avatar-editor input[type="file"]').setInputFiles({ name: 'g.png', mimeType: 'image/png', buffer: Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=', 'base64') });
    await expect(drawer.locator('.mc-group-avatar-editor .conversation-avatar.is-group-custom img')).toBeVisible();
    // Crop controls never live in the main sheet body.
    await expect(drawer.locator(`${BODY} > .gc-avatar-crop-controls`)).toHaveCount(0);
    await expect(drawer.locator(`${BODY} > .gc-avatar-crop-panel`)).toHaveCount(0);
    await drawer.getByRole('button', { name: '調整裁切' }).click();
    await expect(drawer.locator('.gc-avatar-crop-panel')).toBeVisible();
    await expect(drawer.locator('.gc-avatar-crop-controls input[type="range"]')).toHaveCount(3);
    await page.screenshot({ path: 'docs/reports/evidence/group-settings-compact-shell/crop-secondary-390.png' });
    await drawer.getByRole('button', { name: '取消' }).click();
    await expect(drawer.locator('.gc-avatar-crop-panel')).toHaveCount(0);
    expect(runtime.consoleErrors.filter((item) => !item.includes('favicon'))).toEqual([]);
    expect(runtime.pageErrors).toEqual([]);
  });

  test('dark desktop parity', async ({ page }) => {
    const runtime = monitor(page);
    await seed(page, 'dark');
    await page.setViewportSize({ width: 1440, height: 900 });
    await openDrawer(page);
    const g = await geometry(page);
    expect(g.drawer.width).toBeLessThanOrEqual(420);
    expect(g.drawer.height).toBeLessThanOrEqual(g.viewport.height - 23);
    expect(g.overflowing).toEqual([]);
    await page.screenshot({ path: 'docs/reports/evidence/group-settings-compact-shell/desktop-1440-dark.png' });
    expect(runtime.consoleErrors.filter((item) => !item.includes('favicon'))).toEqual([]);
    expect(runtime.pageErrors).toEqual([]);
  });
});
