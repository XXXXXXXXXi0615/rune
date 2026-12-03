import { expect, test, type Page } from '@playwright/test';

async function seed(page: Page, kind: 'direct' | 'group' = 'direct') {
  await page.addInitScript(({ kind }) => {
    const now = Date.now();
    const messages = [
      { id: 'pop-src', sender: 'me', type: 'text', content: '動作選單測試訊息', time: new Date(now - 1000).toISOString(), status: 'sent', controlSource: 'user' },
      { id: 'pop-reply', sender: 'assistant', type: 'text', content: '伴隨的回覆', time: new Date(now).toISOString(), status: 'sent', controlSource: 'ai', replyTo: { id: 'pop-src', senderName: '我', textPreview: '動作選單測試訊息' } },
    ];
    localStorage.setItem('lunartide_data', JSON.stringify({ state: {
      auth: { authEnabled: false, username: '', passwordHash: '', isUnlocked: false },
      theme: 'light', language: 'zh-TW', userName: '測試',
      profile: { displayName: '測試', status: '', bio: '', avatarInitial: '測', avatarColor: 'user' },
      partner: { name: '智能體' },
      conversations: [{ id: 'pop-chat', title: '選單測試', kind, messages, createdAt: now, updatedAt: now, participants: kind === 'group' ? [{ id: 'self', name: '測試', controlMode: 'user', isSelf: true }] : [] }],
      activeConversationId: 'pop-chat', messages: [...messages], providers: [], aiRoles: {}, memoryEntries: [], todos: [], activityLogs: [], subscriptions: [], agentTools: [], aiPrompting: { worldBookEntries: [] },
    }, version: 2 }));
    sessionStorage.setItem('lunartide_auth_unlocked', 'true');
    sessionStorage.setItem('lunartide_session', 'true');
    localStorage.setItem('lunartide_update_seen_version_v1', '2026.06.15');
    window.addEventListener('unhandledrejection', (event) => console.error('unhandledrejection', event.reason));
  }, { kind });
  await page.goto('/chat/pop-chat');
  await page.waitForSelector('#pre-splash', { state: 'detached' });
  await expect(page.locator('#msg-pop-src').getByText('動作選單測試訊息')).toBeVisible();
}

async function seedLong(page: Page) {
  await page.addInitScript(() => {
    const now = Date.now();
    const filler: Array<Record<string, unknown>> = [];
    for (let i = 0; i < 40; i += 1) {
      filler.push({ id: `filler-${i}`, sender: i % 2 ? 'me' : 'assistant', type: 'text', content: `填充訊息 ${i} 條，用於把目標推到接近視窗底部。`, time: new Date(now - (40 - i) * 1000).toISOString(), status: 'sent', controlSource: i % 2 ? 'user' : 'ai' });
    }
    const messages = [
      ...filler,
      { id: 'pop-src', sender: 'me', type: 'text', content: '動作選單測試訊息', time: new Date(now - 1000).toISOString(), status: 'sent', controlSource: 'user' },
      { id: 'pop-reply', sender: 'assistant', type: 'text', content: '伴隨的回覆', time: new Date(now).toISOString(), status: 'sent', controlSource: 'ai', replyTo: { id: 'pop-src', senderName: '我', textPreview: '動作選單測試訊息' } },
    ];
    localStorage.setItem('lunartide_data', JSON.stringify({ state: {
      auth: { authEnabled: false, username: '', passwordHash: '', isUnlocked: false },
      theme: 'light', language: 'zh-TW', userName: '測試',
      profile: { displayName: '測試', status: '', bio: '', avatarInitial: '測', avatarColor: 'user' },
      partner: { name: '智能體' },
      conversations: [{ id: 'pop-chat', title: '選單測試', kind: 'direct', messages, createdAt: now, updatedAt: now, participants: [] }],
      activeConversationId: 'pop-chat', messages: [...messages], providers: [], aiRoles: {}, memoryEntries: [], todos: [], activityLogs: [], subscriptions: [], agentTools: [], aiPrompting: { worldBookEntries: [] },
    }, version: 2 }));
    sessionStorage.setItem('lunartide_auth_unlocked', 'true');
    sessionStorage.setItem('lunartide_session', 'true');
    localStorage.setItem('lunartide_update_seen_version_v1', '2026.06.15');
    window.addEventListener('unhandledrejection', (event) => console.error('unhandledrejection', event.reason));
  });
  await page.goto('/chat/pop-chat');
  await page.waitForSelector('#pre-splash', { state: 'detached' });
  await expect(page.locator('#msg-pop-src').getByText('動作選單測試訊息')).toBeVisible();
  await page.evaluate(() => {
    const list = document.querySelector('.message-list');
    if (list) list.scrollTop = list.scrollHeight;
  });
}

function collectErrors(page: Page) {
  const errors: string[] = [];
  page.on('console', message => { if (message.type() === 'error') errors.push(`console:${message.text()}`); });
  page.on('pageerror', error => errors.push(`pageerror:${error.message}`));
  return errors;
}

async function openActionMenu(page: Page) {
  await page.locator('#msg-pop-src').click({ button: 'right' });
  const menu = page.getByRole('menu', { name: '訊息操作' });
  await expect(menu).toBeVisible();
  return menu;
}

test('desktop: compact horizontal action bar keeps destructive action in More', async ({ page }) => {
  const errors = collectErrors(page);
  await page.setViewportSize({ width: 1440, height: 900 });
  await seed(page);

  const menu = await openActionMenu(page);
  await expect(menu.getByRole('button', { name: '回覆' })).toBeVisible();
  await expect(menu.getByRole('button', { name: '複製' })).toBeVisible();
  await expect(menu.getByRole('button', { name: '釘選訊息' })).toBeVisible();
  await expect(menu.getByRole('button', { name: '加入待辦' })).toBeVisible();
  await expect(menu.getByRole('button', { name: '加入記憶庫' })).toBeVisible();
  await expect(menu.getByRole('button', { name: '刪除訊息' })).toHaveCount(0);

  const geometry = await menu.evaluate(element => {
    const buttons = Array.from(element.querySelectorAll<HTMLElement>(':scope > .msg-action-button'), el => el.getBoundingClientRect());
    return {
      width: Math.round(element.getBoundingClientRect().width),
      height: Math.round(element.getBoundingClientRect().height),
      topSpread: Math.max(...buttons.map(rect => rect.top)) - Math.min(...buttons.map(rect => rect.top)),
      targets: buttons.map(rect => ({ width: rect.width, height: rect.height })),
    };
  });

  expect(geometry.width).toBeGreaterThanOrEqual(340);
  expect(geometry.topSpread).toBeLessThanOrEqual(1);
  expect(geometry.targets.every(target => target.width >= 44 && target.height >= 44)).toBe(true);
  await menu.getByRole('button', { name: '更多訊息操作' }).click();
  await expect(page.getByRole('menu', { name: '更多訊息操作' }).getByRole('button', { name: '刪除訊息' })).toBeVisible();

  expect(errors).toEqual([]);
});

test('desktop: menu anchored near selected message bubble, viewport-clamped', async ({ page }) => {
  const errors = collectErrors(page);
  await page.setViewportSize({ width: 1440, height: 900 });
  await seed(page);

  const menu = await openActionMenu(page);

  const geometry = await menu.evaluate(element => {
    const bubble = document.querySelector('#msg-pop-src');
    if (!bubble) return null;
    const m = element.getBoundingClientRect();
    const b = bubble.getBoundingClientRect();
    const verticallyAdjacent = (m.top >= b.bottom - 1 && m.top - b.bottom <= 24) || (b.top - m.bottom <= 24 && b.top - m.bottom >= -1);
    const horizontallyOverlapping = !(m.right < b.left || m.left > b.right);
    return {
      verticalAdjacent: verticallyAdjacent,
      horizontalOverlap: horizontallyOverlapping,
      top: Math.round(m.top), bottom: Math.round(m.bottom),
      viewportH: window.innerHeight,
      left: Math.round(m.left), right: Math.round(m.right),
      viewportW: window.innerWidth,
    };
  });

  expect(geometry).not.toBeNull();
  expect(geometry!.verticalAdjacent).toBe(true);
  expect(geometry!.horizontalOverlap).toBe(true);
  expect(geometry!.top).toBeGreaterThanOrEqual(0);
  expect(geometry!.bottom).toBeLessThanOrEqual(geometry!.viewportH);
  expect(geometry!.left).toBeGreaterThanOrEqual(0);
  expect(geometry!.right).toBeLessThanOrEqual(geometry!.viewportW);

  expect(errors).toEqual([]);
});

test('desktop: menu flips above bubble when space below is insufficient', async ({ page }) => {
  const errors = collectErrors(page);
  await page.setViewportSize({ width: 1440, height: 900 });
  await seedLong(page);

  const menu = await openActionMenu(page);
  const geometry = await menu.evaluate(element => {
    const bubble = document.querySelector('#msg-pop-src');
    if (!bubble) return null;
    const m = element.getBoundingClientRect();
    const b = bubble.getBoundingClientRect();
    return { menuBottom: Math.round(m.bottom), bubbleBottom: Math.round(b.bottom), bubbleTop: Math.round(b.top), menuBelow: m.top >= b.bottom - 1 };
  });
  expect(geometry).not.toBeNull();
  expect(geometry!.menuBelow).toBe(false);
  expect(geometry!.menuBottom).toBeLessThanOrEqual(geometry!.bubbleTop + 2);

  expect(errors).toEqual([]);
});

test('desktop: More delete opens deletion dialog (runtime intact)', async ({ page }) => {
  const errors = collectErrors(page);
  await page.setViewportSize({ width: 1440, height: 900 });
  await seed(page);

  const menu = await openActionMenu(page);
  await menu.getByRole('button', { name: '更多訊息操作' }).click();
  await page.getByRole('menu', { name: '更多訊息操作' }).getByRole('button', { name: '刪除訊息' }).click();

  const dialog = page.getByRole('dialog', { name: '刪除訊息' });
  await expect(dialog).toBeVisible();
  await dialog.getByLabel('僅為我刪除').check();
  await dialog.getByRole('button', { name: '刪除', exact: true }).click();
  await expect(page.locator('#msg-pop-src')).toHaveCount(0);

  expect(errors).toEqual([]);
});

test('desktop: keyboard nav ArrowRight/ArrowLeft, Escape closes, focus returns', async ({ page }) => {
  const errors = collectErrors(page);
  await page.setViewportSize({ width: 1440, height: 900 });
  await seed(page);

  await openActionMenu(page);

  const menu = page.getByRole('menu', { name: '訊息操作' });

  await expect(menu.getByRole('button', { name: '回覆' })).toBeFocused();
  await page.keyboard.press('ArrowRight');
  await expect(menu.getByRole('button', { name: '複製' })).toBeFocused();
  await page.keyboard.press('ArrowLeft');
  await expect(menu.getByRole('button', { name: '回覆' })).toBeFocused();

  await page.keyboard.press('Escape');
  await expect(menu).not.toBeVisible();
  await expect(page.locator('#msg-pop-src')).toBeFocused();

  expect(errors).toEqual([]);
});

test('desktop: Enter activates focused menu item', async ({ page }) => {
  const errors = collectErrors(page);
  await page.setViewportSize({ width: 1440, height: 900 });
  await seed(page);

  await openActionMenu(page);
  const menu = page.getByRole('menu', { name: '訊息操作' });

  await expect(menu.getByRole('button', { name: '回覆' })).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(menu).not.toBeVisible();

  await expect(page.locator('.reply-bar')).toBeVisible();

  expect(errors).toEqual([]);
});

test('mobile 390px: compact action bar stays in viewport and moves memory into More', async ({ page }) => {
  const errors = collectErrors(page);
  await page.setViewportSize({ width: 390, height: 844 });
  await seed(page);

  await page.locator('#msg-pop-src').dispatchEvent('contextmenu');
  const menu = page.getByRole('menu', { name: '訊息操作' });
  await expect(menu).toBeVisible();

  const geometry = await menu.evaluate(element => ({
    bottom: Math.round(element.getBoundingClientRect().bottom),
    viewport: window.innerHeight,
    width: Math.round(element.getBoundingClientRect().width),
    overflow: document.documentElement.scrollWidth > window.innerWidth,
  }));

  expect(geometry.bottom).toBeLessThan(geometry.viewport);
  expect(geometry.width).toBeGreaterThanOrEqual(350);
  expect(geometry.overflow).toBe(false);

  await expect(menu.locator(':scope > .msg-action-button:visible')).toHaveCount(5);
  await menu.getByRole('button', { name: '更多訊息操作' }).click();
  const more = page.getByRole('menu', { name: '更多訊息操作' });
  await expect(more.getByRole('button', { name: '加入記憶庫' })).toBeVisible();
  await more.getByRole('button', { name: '刪除訊息' }).click();
  const dialog = page.getByRole('dialog', { name: '刪除訊息' });
  await expect(dialog).toBeVisible();

  expect(errors).toEqual([]);
});
