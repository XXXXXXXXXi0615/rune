import { expect, test, type Page } from '@playwright/test';

async function seed(page: Page, kind: 'direct' | 'group' = 'direct') {
  await page.addInitScript(({ kind }) => {
    const now = Date.now();
    const messages = [
      { id: 'del-src', sender: 'me', type: 'text', content: '要刪除的測試訊息', time: new Date(now - 1000).toISOString(), status: 'sent', controlSource: 'user' },
      { id: 'del-reply', sender: 'assistant', type: 'text', content: '保留的回覆', time: new Date(now).toISOString(), status: 'sent', controlSource: 'ai', replyTo: { id: 'del-src', senderName: '我', textPreview: '要刪除的測試訊息' } },
    ];
    localStorage.setItem('lunartide_data', JSON.stringify({ state: {
      auth: { authEnabled: false, username: '', passwordHash: '', isUnlocked: false },
      theme: 'light', language: 'zh-TW', userName: '測試',
      profile: { displayName: '測試', status: '', bio: '', avatarInitial: '測', avatarColor: 'user' },
      partner: { name: '智能體' },
      conversations: [{ id: 'pres-chat', title: '呈現測試', kind, messages, createdAt: now, updatedAt: now, participants: kind === 'group' ? [{ id: 'self', name: '測試', controlMode: 'user', isSelf: true }] : [] }],
      activeConversationId: 'pres-chat', messages: [...messages], providers: [], aiRoles: {}, memoryEntries: [], todos: [], activityLogs: [], subscriptions: [], agentTools: [], aiPrompting: { worldBookEntries: [] },
    }, version: 2 }));
    sessionStorage.setItem('lunartide_auth_unlocked', 'true');
    sessionStorage.setItem('lunartide_session', 'true');
    localStorage.setItem('lunartide_update_seen_version_v1', '2026.06.15');
    window.addEventListener('unhandledrejection', (event) => console.error('unhandledrejection', event.reason));
  }, { kind });
  await page.goto('/chat/pres-chat');
  await page.waitForSelector('#pre-splash', { state: 'detached' });
  await expect(page.locator('#msg-del-src').getByText('要刪除的測試訊息')).toBeVisible();
}

function collectErrors(page: Page) {
  const errors: string[] = [];
  page.on('console', message => { if (message.type() === 'error') errors.push(`console:${message.text()}`); });
  page.on('pageerror', error => errors.push(`pageerror:${error.message}`));
  return errors;
}

async function openDeleteDialog(page: Page) {
  await page.locator('#msg-del-src').click({ button: 'right' });
  const menu = page.getByRole('menu', { name: '訊息操作' });
  await expect(menu).toBeVisible();
  await menu.getByRole('button', { name: '刪除訊息' }).click();
  const dialog = page.getByRole('dialog', { name: '刪除訊息' });
  await expect(dialog).toBeVisible();
  return dialog;
}

test('desktop: compact floating dialog, no bottom sheet handle, correct dimensions', async ({ page }) => {
  const errors = collectErrors(page);
  await page.setViewportSize({ width: 1440, height: 900 });
  await seed(page);

  const dialog = await openDeleteDialog(page);

  const handle = dialog.locator('.quick-sheet-handle');
  await expect(handle).toHaveCount(0);

  const box = await dialog.boundingBox();
  expect(box).not.toBeNull();
  expect(box!.width).toBeGreaterThanOrEqual(380);
  expect(box!.width).toBeLessThanOrEqual(460);
  expect(box!.height).toBeLessThanOrEqual(420);

  const bottom = box!.y + box!.height;
  expect(bottom).toBeLessThan(900 - 24);

  const top = box!.y;
  expect(top).toBeGreaterThan(24);

  const left = box!.x;
  expect(left).toBeGreaterThan(280);

  const borderRadius = await dialog.evaluate(el => {
    return parseFloat(getComputedStyle(el).borderRadius);
  });
  expect(borderRadius).toBeGreaterThanOrEqual(20);
  expect(borderRadius).toBeLessThanOrEqual(30);

  const transform = await dialog.evaluate(el => {
    const style = getComputedStyle(el);
    return style.transform;
  });
  const isIdentity = transform === 'none' || transform === 'matrix(1, 0, 0, 1, 0, 0)';
  expect(isIdentity).toBe(true);

  expect(errors).toEqual([]);
});

test('desktop: header has title and close button, no grab handle', async ({ page }) => {
  const errors = collectErrors(page);
  await page.setViewportSize({ width: 1440, height: 900 });
  await seed(page);

  const dialog = await openDeleteDialog(page);

  const title = dialog.locator('h2#message-delete-title');
  await expect(title).toHaveText('刪除訊息');

  const closeBtn = dialog.locator('.msg-delete-close');
  await expect(closeBtn).toBeVisible();
  await expect(closeBtn).toHaveAttribute('aria-label', '關閉');

  const desc = dialog.locator('.msg-delete-desc');
  await expect(desc).toHaveText('從哪裡移除這則訊息？');
  await expect(desc).toBeVisible();

  expect(errors).toEqual([]);
});

test('desktop: compact option rows with custom radio, correct height', async ({ page }) => {
  const errors = collectErrors(page);
  await page.setViewportSize({ width: 1440, height: 900 });
  await seed(page);

  const dialog = await openDeleteDialog(page);

  const options = dialog.locator('.msg-delete-option');
  await expect(options).toHaveCount(2);

  for (let i = 0; i < 2; i++) {
    const optBox = await options.nth(i).boundingBox();
    expect(optBox).not.toBeNull();
    expect(optBox!.height).toBeGreaterThanOrEqual(68);
    expect(optBox!.height).toBeLessThanOrEqual(90);
  }

  const radioVisuals = dialog.locator('.msg-delete-radio-visual');
  await expect(radioVisuals).toHaveCount(2);

  const submitBtn = dialog.getByRole('button', { name: '刪除', exact: true });
  await expect(submitBtn).toBeDisabled();

  await dialog.getByLabel('僅為我刪除').check();
  await expect(submitBtn).toBeEnabled();

  const checkedOption = dialog.locator('.msg-delete-option:has(input:checked)');
  await expect(checkedOption).toHaveCount(1);

  expect(errors).toEqual([]);
});

test('desktop: cancel closes dialog, message unaffected', async ({ page }) => {
  const errors = collectErrors(page);
  await page.setViewportSize({ width: 1440, height: 900 });
  await seed(page);

  const dialog = await openDeleteDialog(page);
  await dialog.getByLabel('僅為我刪除').check();

  await dialog.locator('.msg-delete-cancel').click();
  await expect(dialog).not.toBeVisible();

  await expect(page.locator('#msg-del-src')).toBeVisible();

  expect(errors).toEqual([]);
});

test('desktop: close button closes dialog', async ({ page }) => {
  const errors = collectErrors(page);
  await page.setViewportSize({ width: 1440, height: 900 });
  await seed(page);

  const dialog = await openDeleteDialog(page);
  await dialog.locator('.msg-delete-close').click();
  await expect(dialog).not.toBeVisible();

  await expect(page.locator('#msg-del-src')).toBeVisible();

  expect(errors).toEqual([]);
});

test('desktop: Escape closes dialog', async ({ page }) => {
  const errors = collectErrors(page);
  await page.setViewportSize({ width: 1440, height: 900 });
  await seed(page);

  await openDeleteDialog(page);
  await page.keyboard.press('Escape');

  const dialog = page.getByRole('dialog', { name: '刪除訊息' });
  await expect(dialog).not.toBeVisible();

  await expect(page.locator('#msg-del-src')).toBeVisible();

  expect(errors).toEqual([]);
});

test('desktop: backdrop click closes dialog', async ({ page }) => {
  const errors = collectErrors(page);
  await page.setViewportSize({ width: 1440, height: 900 });
  await seed(page);

  await openDeleteDialog(page);

  await page.locator('.msg-delete-overlay').click({ position: { x: 10, y: 10 } });

  const dialog = page.getByRole('dialog', { name: '刪除訊息' });
  await expect(dialog).not.toBeVisible();

  expect(errors).toEqual([]);
});

test('desktop: deletion runtime still works end-to-end', async ({ page }) => {
  const errors = collectErrors(page);
  await page.setViewportSize({ width: 1440, height: 900 });
  await seed(page);

  const dialog = await openDeleteDialog(page);
  await dialog.getByLabel('僅為我刪除').check();
  await dialog.getByRole('button', { name: '刪除', exact: true }).click();

  await expect(page.locator('#msg-del-src')).toHaveCount(0);
  await expect(page.getByText('原訊息已刪除')).toBeVisible();

  await page.reload();
  await expect(page.locator('#msg-del-src')).toHaveCount(0);

  expect(errors).toEqual([]);
});

test('desktop: action popover destructive label fully visible', async ({ page }) => {
  const errors = collectErrors(page);
  await page.setViewportSize({ width: 1440, height: 900 });
  await seed(page);

  await page.locator('#msg-del-src').click({ button: 'right' });
  const menu = page.getByRole('menu', { name: '訊息操作' });
  await expect(menu).toBeVisible();

  const deleteBtn = menu.getByRole('button', { name: '刪除訊息' });
  await expect(deleteBtn).toBeVisible();

  const btnText = await deleteBtn.locator('span').textContent();
  expect(btnText).toContain('刪除訊息');

  const textBox = await deleteBtn.locator('span').boundingBox();
  const btnBox = await deleteBtn.boundingBox();
  expect(textBox).not.toBeNull();
  expect(btnBox).not.toBeNull();
  expect(textBox!.width).toBeLessThanOrEqual(btnBox!.width + 2);

  const menuBox = await menu.boundingBox();
  expect(menuBox).not.toBeNull();
  expect(menuBox!.width).toBeLessThanOrEqual(310);

  expect(errors).toEqual([]);
});

test('mobile 390px: bottom sheet with grab handle semantics, full width', async ({ page }) => {
  const errors = collectErrors(page);
  await page.setViewportSize({ width: 390, height: 844 });
  await seed(page, 'group');

  await page.locator('#msg-del-src').dispatchEvent('contextmenu');
  const menu = page.getByRole('menu', { name: '訊息操作' });
  await expect(menu).toBeVisible();
  await menu.getByRole('button', { name: '刪除訊息' }).click();

  const dialog = page.getByRole('dialog', { name: '刪除訊息' });
  await expect(dialog).toBeVisible();

  const box = await dialog.boundingBox();
  expect(box).not.toBeNull();
  expect(box!.width).toBeGreaterThanOrEqual(380);

  const bottom = box!.y + box!.height;
  expect(Math.abs(bottom - 844)).toBeLessThanOrEqual(4);

  const maxHeight = await dialog.evaluate(el => {
    return parseFloat(getComputedStyle(el).maxHeight);
  });
  const viewportHeight = await page.evaluate(() => window.innerHeight);
  expect(maxHeight).toBeLessThanOrEqual(viewportHeight * 0.75);

  const allOption = dialog.getByLabel('為所有人刪除');
  await expect(allOption).toBeVisible();
  await allOption.check();
  await dialog.getByRole('button', { name: '刪除', exact: true }).click();

  await page.reload();
  await expect(page.locator('#msg-del-src')).toHaveCount(0);

  expect(errors).toEqual([]);
});

test('mobile 390px: no overflow, safe area respected', async ({ page }) => {
  const errors = collectErrors(page);
  await page.setViewportSize({ width: 390, height: 844 });
  await seed(page);

  await openDeleteDialog(page);

  const overflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth);
  expect(overflow).toBe(false);

  const dialog = page.getByRole('dialog', { name: '刪除訊息' });
  const box = await dialog.boundingBox();
  expect(box).not.toBeNull();
  expect(box!.x).toBeGreaterThanOrEqual(0);
  expect(box!.y).toBeGreaterThanOrEqual(0);

  expect(errors).toEqual([]);
});
