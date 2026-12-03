import { expect, test, type Page } from '@playwright/test';
import { prepareInteractiveApp } from './helpers/unlock';

async function openChat(page: Page, theme: 'light' | 'dark') {
  await page.addInitScript((selectedTheme) => {
    window.addEventListener('unhandledrejection', () => sessionStorage.setItem('character-ui-unhandled', String(Number(sessionStorage.getItem('character-ui-unhandled') || '0') + 1)));
    if (sessionStorage.getItem('character-ui-seeded')) return;
    const now = Date.now();
    sessionStorage.setItem('lunartide_auth_unlocked', 'true');
    sessionStorage.setItem('lunartide_session', 'true');
    localStorage.setItem('lunartide_update_seen_version_v1', '2026.06.15');
    localStorage.setItem('lunartide_data', JSON.stringify({ state: {
      auth: { authEnabled: false }, theme: selectedTheme,
      profile: { displayName: '測試', avatarInitial: '測', avatarColor: 'user' },
      partner: { id: 'agent-default', name: 'agent', displayName: 'Rune' },
      conversations: [{ id: 'character-ui', title: 'Rune', kind: 'direct', messages: [{ id: 'character-message', sender: 'me', type: 'text', content: '角色測試', time: new Date(now).toISOString(), status: 'sent', controlSource: 'user' }], createdAt: now, updatedAt: now, participants: [] }],
      activeConversationId: 'character-ui', providers: [], aiRoles: {}, chatContacts: [], aiConfig: { enabled: false }, memoryEntries: [], activityLogs: [], subscriptions: [], agentTools: [], aiPrompting: { worldBookEntries: [] },
    }, version: 2 }));
    localStorage.removeItem('lunartide-character-library-v1');
    sessionStorage.setItem('character-ui-seeded', '1');
  }, theme);
  await page.goto('/chat/character-ui');
  await prepareInteractiveApp(page);
  await expect(page.getByRole('button', { name: /查看角色/ })).toBeVisible();
}

async function assertInsideFrame(page: Page, selector: string) {
  const geometry = await page.evaluate((targetSelector) => {
    const frame = document.querySelector('.cw-main')!.getBoundingClientRect();
    const surface = document.querySelector(targetSelector)!.getBoundingClientRect();
    const layer = document.querySelector('.cw-character-detail-layer')?.getBoundingClientRect();
    return { left: surface.left - frame.left, right: frame.right - surface.right, top: surface.top - frame.top, bottom: frame.bottom - surface.bottom, overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth, width: surface.width, frame: { left: frame.left, right: frame.right }, owners: [...document.querySelectorAll('.cw-main')].map(node => ({ x: node.getBoundingClientRect().left, right: node.getBoundingClientRect().right, inChat: Boolean(node.closest('#chat-view')) })), layer: layer ? { left: layer.left, right: layer.right, cssLeft: getComputedStyle(document.querySelector('.cw-character-detail-layer')!).left } : null };
  }, selector);
  expect(geometry.left).toBeGreaterThanOrEqual(-1);
  expect(geometry.right, JSON.stringify(geometry)).toBeGreaterThanOrEqual(-1);
  expect(geometry.top).toBeGreaterThanOrEqual(-1);
  expect(geometry.bottom).toBeGreaterThanOrEqual(-1);
  expect(geometry.overflow).toBeLessThanOrEqual(0);
  return geometry;
}

for (const width of [360, 390, 430, 1024, 1440]) {
  for (const theme of ['light', 'dark'] as const) {
    test(`${width}px ${theme}: detail, library and studio fit the Chat frame`, async ({ page }) => {
      await page.setViewportSize({ width, height: width < 500 ? 844 : 900 });
      const errors: string[] = [];
      page.on('pageerror', error => errors.push(String(error)));
      page.on('console', message => { if (message.type() === 'error') errors.push(message.text()); });
      await openChat(page, theme);
      await page.getByRole('button', { name: /查看角色/ }).click();
      await expect(page.getByRole('dialog', { name: '角色 Quick Card' })).toBeVisible();
      const detail = await assertInsideFrame(page, '.cw-character-quick-card');
      if (await page.locator('.cw-character-detail-layer:not(.is-mobile)').count()) expect(detail.width).toBeLessThanOrEqual(380);
      await page.getByRole('button', { name: '查看角色卡' }).click();
      await expect(page.getByRole('dialog', { name: '角色庫' })).toBeVisible();
      const library = await assertInsideFrame(page, '.character-library');
      expect(library.width).toBeLessThanOrEqual(480);
      const actions = page.locator('.character-card-actions button');
      for (const button of await actions.all()) {
        const box = await button.boundingBox();
        expect(box?.height ?? 0).toBeGreaterThanOrEqual(44);
      }
      await page.getByRole('button', { name: '新增角色' }).click();
      await expect(page.getByRole('dialog', { name: '新增角色' })).toBeVisible();
      const studio = await assertInsideFrame(page, '.cs-shell');
      expect(studio.width).toBeLessThanOrEqual(480);
      expect(await page.locator('.cs-tab').count()).toBe(6);
      expect(await page.locator('.cs-body').evaluate(element => getComputedStyle(element).display)).toBe('block');
      expect(await page.evaluate(() => Number(sessionStorage.getItem('character-ui-unhandled') || '0'))).toBe(0);
      expect(errors).toEqual([]);
    });
  }
}

test('Escape, dirty draft, focus return and canonical save/reopen', async ({ page }) => {
  await openChat(page, 'light');
  const trigger = page.getByRole('button', { name: /查看角色/ });
  await trigger.click();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog', { name: '角色 Quick Card' })).toHaveCount(0);
  await expect(trigger).toBeFocused();
  await trigger.click();
  await page.getByRole('button', { name: '查看角色卡' }).click();
  await page.getByRole('button', { name: '新增角色' }).click();
  await page.locator('#cs-name').fill('CH UI Tester');
  page.once('dialog', dialog => dialog.dismiss());
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog', { name: '新增角色' })).toBeVisible();
  await expect(page.locator('#cs-name')).toHaveValue('CH UI Tester');
  await page.getByRole('button', { name: '保存角色' }).click();
  await expect(page.getByRole('dialog', { name: '新增角色' })).toHaveCount(0);
  await expect(page.getByText('CH UI Tester').first()).toBeVisible();
  await page.reload();
  await prepareInteractiveApp(page);
  await page.getByRole('button', { name: /查看角色/ }).click();
  await page.getByRole('button', { name: '查看角色卡' }).click();
  await expect(page.getByText('CH UI Tester').first()).toBeVisible();
});

test('mobile Studio controls remain keyboard reachable with 44px targets', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await openChat(page, 'dark');
  await page.getByRole('button', { name: /查看角色/ }).click();
  await page.getByRole('button', { name: '查看角色卡' }).click();
  await page.getByRole('button', { name: '新增角色' }).click();
  const upload = page.getByRole('button', { name: '上傳角色頭像' });
  await upload.focus();
  await expect(upload).toBeFocused();
  for (const tab of await page.locator('.cs-tab').all()) {
    await tab.click();
    const violations = await page.locator('.cs-shell').evaluate((shell) => [...shell.querySelectorAll<HTMLElement>('button:not([disabled]), [role="button"], input:not([type="file"]):not([type="checkbox"]):not([type="radio"]), select, textarea')]
      .filter((element) => element.getClientRects().length > 0 && getComputedStyle(element).opacity !== '0')
      .map((element) => ({ label: element.getAttribute('aria-label') || element.textContent?.trim().slice(0, 30) || element.tagName, height: element.getBoundingClientRect().height }))
      .filter(({ height }) => height < 43.5));
    expect(violations).toEqual([]);
  }
  page.once('dialog', dialog => dialog.accept());
  await page.getByRole('button', { name: '取消' }).click();
  await expect(page.getByRole('dialog', { name: '角色庫' })).toBeVisible();
  await page.getByRole('button', { name: '關閉角色庫' }).click();
  await expect(page.getByRole('button', { name: /查看角色/ })).toBeFocused();
});

test('opening Character Detail leaves no message action toolbar behind it', async ({ page }) => {
  await openChat(page, 'light');
  await page.locator('#msg-character-message').click({ button: 'right' });
  await expect(page.getByRole('menu', { name: '訊息操作' })).toBeVisible();
  const trigger = page.getByRole('button', { name: /查看角色/ });
  const bounds = await trigger.boundingBox();
  await page.mouse.click(bounds!.x + bounds!.width / 2, bounds!.y + bounds!.height / 2);
  await expect(page.getByRole('menu', { name: '訊息操作' })).toHaveCount(0);
  await trigger.click();
  await expect(page.getByRole('dialog', { name: '角色 Quick Card' })).toBeVisible();
  await expect(page.getByRole('menu', { name: '訊息操作' })).toHaveCount(0);
});

test('compact Library keeps search, filters and existing card actions', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 800 });
  await openChat(page, 'light');
  await page.getByRole('button', { name: /查看角色/ }).click();
  await page.getByRole('button', { name: '查看角色卡' }).click();
  const library = page.getByRole('dialog', { name: '角色庫' });
  await expect(library.getByRole('combobox', { name: '資料夾篩選' })).toBeVisible();
  await expect(library.getByRole('combobox', { name: '標籤篩選' })).toBeVisible();
  await library.getByRole('textbox', { name: '搜尋角色' }).fill('不存在的角色');
  await expect(library.locator('.character-card')).toHaveCount(0);
  await library.getByRole('textbox', { name: '搜尋角色' }).fill('');
  const original = library.locator('.character-card').first();
  await expect(original).toBeVisible();
  const favoriteWasSet = await original.getByRole('button', { name: '取消收藏', exact: true }).count() > 0;
  await original.getByRole('button', { name: favoriteWasSet ? '取消收藏' : '收藏', exact: true }).click();
  await expect(original.getByRole('button', { name: favoriteWasSet ? '收藏' : '取消收藏', exact: true })).toBeVisible();
  await original.getByRole('button', { name: '複製' }).click();
  await expect(library.locator('.character-card')).toHaveCount(2);
  await expect(original.getByRole('button', { name: '刪除' })).toBeDisabled();
  await assertInsideFrame(page, '.character-library');
});

test('reduced motion keeps the three Character surfaces usable', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await openChat(page, 'light');
  await page.getByRole('button', { name: /查看角色/ }).click();
  await expect(page.getByRole('dialog', { name: '角色 Quick Card' })).toBeVisible();
  await page.getByRole('button', { name: '查看角色卡' }).click();
  await expect(page.getByRole('dialog', { name: '角色庫' })).toBeVisible();
  await page.getByRole('button', { name: '新增角色' }).click();
  await expect(page.getByRole('dialog', { name: '新增角色' })).toBeVisible();
  const transition = await page.locator('.cs-tab').first().evaluate((element) => getComputedStyle(element).transitionDuration);
  expect(transition).toBe('0s');
});
