import { expect, test, type Page } from '@playwright/test';

const PNG_RED = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAIAAAACCAYAAABytg0kAAAAFElEQVR42mP8z8Dwn4GBgYGJAQoAHgQCAf9Z5VQAAAAASUVORK5CYII=', 'base64');
const PNG_BLUE = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAIAAAACCAYAAABytg0kAAAAFElEQVR42mNkYPj/n4GBgYGJAQoAHgQCAWUTxJwAAAAASUVORK5CYII=', 'base64');

function collectErrors(page: Page) {
  const consoleErrors: string[] = []; const pageErrors: string[] = [];
  page.on('console', (message) => { if (message.type() === 'error') consoleErrors.push(message.text()); });
  page.on('pageerror', (error) => pageErrors.push(error.message));
  void page.addInitScript(() => window.addEventListener('unhandledrejection', (event) => {
    const runtime = window as typeof window & { __chatBgUnhandled?: string[] };
    (runtime.__chatBgUnhandled ??= []).push(String(event.reason));
  }));
  void page.addInitScript(() => {
    const original = URL.revokeObjectURL.bind(URL);
    const runtime = window as typeof window & { __revokedChatBgUrls?: string[] };
    URL.revokeObjectURL = (url) => { (runtime.__revokedChatBgUrls ??= []).push(url); original(url); };
  });
  return { consoleErrors, pageErrors };
}

async function seed(page: Page) {
  await page.addInitScript(() => {
    const now = Date.now();
    localStorage.setItem('lunartide_data', JSON.stringify({ state: {
      auth: { authEnabled: false }, theme: 'light', language: 'zh-TW', userName: '背景測試',
      profile: { displayName: '背景測試', avatarInitial: '背', avatarColor: 'user' }, partner: { name: 'LUNARIS' },
      conversations: [
        { id: 'bg-a', title: '背景 A', messages: [], createdAt: now, updatedAt: now },
        { id: 'bg-b', title: '背景 B', messages: [], createdAt: now, updatedAt: now },
      ], activeConversationId: 'bg-a', messages: [], chatContacts: [], providers: [], aiRoles: {}, mcpConnections: [], memoryEntries: [], activityLogs: [], subscriptions: [], agentTools: [], aiPrompting: { worldBookEntries: [] },
    }, version: 0 }));
    if (!sessionStorage.getItem('chat-background-seeded')) { localStorage.removeItem('lunartide_chat_bg_v2'); sessionStorage.setItem('chat-background-seeded', 'true'); }
    sessionStorage.setItem('lunartide_auth_unlocked', 'true'); sessionStorage.setItem('lunartide_session', 'true');
    localStorage.setItem('lunartide_update_seen_version_v1', '2026.06.15');
  });
}

async function openModal(page: Page) {
  await page.getByRole('button', { name: '更多對話操作' }).click();
  await page.getByRole('menuitem', { name: '聊天背景' }).click();
  await expect(page.getByRole('dialog', { name: '聊天背景' })).toBeVisible();
}

async function upload(page: Page, name: string, buffer: Buffer) {
  await page.locator('.cbg-modal input[type="file"]').setInputFiles({ name, mimeType: 'image/png', buffer });
  await expect(page.locator('.cbg-chat-preview')).toBeVisible();
}

async function expectClean(page: Page, errors: ReturnType<typeof collectErrors>) {
  expect(errors.consoleErrors).toEqual([]); expect(errors.pageErrors).toEqual([]);
  expect(await page.evaluate(() => (window as typeof window & { __chatBgUnhandled?: string[] }).__chatBgUnhandled ?? [])).toEqual([]);
}

test('conversation upload renders in message canvas, survives reload and stays scoped', async ({ page }) => {
  const errors = collectErrors(page); await page.setViewportSize({ width: 1440, height: 900 }); await seed(page); await page.goto('/chat/bg-a');
  await expect(page.locator('.chat-composer-shell')).toBeVisible(); await openModal(page);
  const modal = page.getByRole('dialog', { name: '聊天背景' });
  const geometry = await modal.evaluate((element) => {
    const modalRect = element.getBoundingClientRect();
    const bodyRect = element.querySelector('.cbg-modal__body')!.getBoundingClientRect();
    const appRect = document.querySelector('#app')!.getBoundingClientRect();
    return { modalWidth: modalRect.width, appWidth: appRect.width, bodyWidth: bodyRect.width };
  });
  expect(Math.abs(geometry.modalWidth - geometry.appWidth)).toBeLessThanOrEqual(2);
  expect(geometry.bodyWidth).toBeLessThanOrEqual(640);
  await upload(page, 'alpha-red.png', PNG_RED); await page.screenshot({ path: 'e2e/screenshots/chat-background-desktop-modal.png', fullPage: true }); await page.getByRole('button', { name: '儲存背景' }).click(); await expect(page.locator('.cbg-modal__footer [role="status"]')).toHaveText('已儲存');
  const overrideAsset = await page.evaluate(() => JSON.parse(localStorage.getItem('lunartide_chat_bg_v2')!).state.settings.conversationOverrides['bg-a'].assetId as string);
  expect(overrideAsset).toBeTruthy(); await page.getByRole('button', { name: '關閉聊天背景' }).click();
  const layer = page.getByTestId('chat-background-layer'); await expect(layer).toHaveAttribute('data-asset-id', overrideAsset); await expect(layer.locator('img')).toBeVisible();
  expect(await layer.evaluate((element) => element.parentElement?.classList.contains('cw-message-canvas'))).toBe(true);
  expect(await layer.locator('img').evaluate((image) => getComputedStyle(image).filter)).not.toBe('none');
  expect(await page.locator('.message-list').evaluate((element) => getComputedStyle(element).filter)).toBe('none');
  await page.reload(); await expect(page.getByTestId('chat-background-layer')).toHaveAttribute('data-asset-id', overrideAsset);
  expect(await page.evaluate(async (id) => { const db = await new Promise<IDBDatabase>((resolve, reject) => { const request = indexedDB.open('lunartide-assets'); request.onsuccess = () => resolve(request.result); request.onerror = () => reject(request.error); }); return await new Promise<{ fileType: string; bytes: number }>((resolve, reject) => { const request = db.transaction('assets').objectStore('assets').get(id); request.onsuccess = () => resolve({ fileType: request.result.fileType, bytes: request.result.data.byteLength }); request.onerror = () => reject(request.error); }); }, overrideAsset)).toEqual({ fileType: 'image/png', bytes: PNG_RED.byteLength });
  await page.evaluate(() => { history.pushState({}, '', '/chat/bg-b'); dispatchEvent(new PopStateEvent('popstate')); }); await expect(page).toHaveURL(/\/chat\/bg-b$/); await expect(page.getByTestId('chat-background-layer')).toHaveCount(0); expect(await page.evaluate(() => (window as typeof window & { __revokedChatBgUrls?: string[] }).__revokedChatBgUrls?.length ?? 0)).toBeGreaterThan(0);
  await page.evaluate(() => { history.pushState({}, '', '/chat/bg-a'); dispatchEvent(new PopStateEvent('popstate')); }); await expect(page).toHaveURL(/\/chat\/bg-a$/); await expect(page.getByTestId('chat-background-layer')).toHaveAttribute('data-asset-id', overrideAsset);
  await expect(page.locator('#pre-splash')).toHaveCount(0); await page.screenshot({ path: 'e2e/screenshots/chat-background-desktop.png', fullPage: true });
  await expectClean(page, errors);
});

test('global and override priorities clear independently with fallback', async ({ page }) => {
  await seed(page); await page.goto('/chat/bg-a'); await expect(page.locator('.chat-composer-shell')).toBeVisible();
  await openModal(page); await upload(page, 'override.png', PNG_RED); await page.getByRole('button', { name: '儲存背景' }).click(); const overrideAsset = await page.evaluate(() => JSON.parse(localStorage.getItem('lunartide_chat_bg_v2')!).state.settings.conversationOverrides['bg-a'].assetId as string); await page.getByRole('button', { name: '關閉聊天背景' }).click();
  await page.goto('/chat/bg-b'); await openModal(page); await page.getByRole('button', { name: '所有聊天' }).click(); await upload(page, 'global.png', PNG_BLUE); await page.getByRole('button', { name: '儲存背景' }).click(); const globalAsset = await page.evaluate(() => JSON.parse(localStorage.getItem('lunartide_chat_bg_v2')!).state.settings.global.assetId as string); await page.getByRole('button', { name: '關閉聊天背景' }).click();
  await expect(page.getByTestId('chat-background-layer')).toHaveAttribute('data-asset-id', globalAsset);
  await page.goto('/chat/bg-a'); await expect(page.getByTestId('chat-background-layer')).toHaveAttribute('data-asset-id', overrideAsset);
  await openModal(page); await page.getByRole('button', { name: '清除背景' }).click(); await page.getByRole('button', { name: '關閉聊天背景' }).click(); await expect(page.getByTestId('chat-background-layer')).toHaveAttribute('data-asset-id', globalAsset);
  await page.goto('/chat/bg-b'); await openModal(page); await page.getByRole('button', { name: '所有聊天' }).click(); await page.getByRole('button', { name: '清除背景' }).click(); await page.getByRole('button', { name: '關閉聊天背景' }).click(); await expect(page.getByTestId('chat-background-layer')).toHaveCount(0);
});

test('modal has one scope control, warns on unsaved close and is overflow-safe at 390px', async ({ page }) => {
  const errors = collectErrors(page); await page.setViewportSize({ width: 390, height: 844 }); await seed(page); await page.goto('/chat/bg-a'); await expect(page.locator('.chat-composer-shell')).toBeVisible(); await openModal(page);
  await expect(page.getByRole('group', { name: '套用範圍' })).toBeVisible(); await expect(page.getByRole('button', { name: /套用到所有/ })).toHaveCount(0);
  await upload(page, 'mobile.png', PNG_RED); await page.getByLabel('內容遮罩').press('ArrowRight');
  page.once('dialog', async (dialog) => { expect(dialog.message()).toContain('尚未儲存'); await dialog.dismiss(); }); await page.getByRole('button', { name: '關閉聊天背景' }).click(); await expect(page.getByRole('dialog', { name: '聊天背景' })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
  const modalBox = await page.getByRole('dialog', { name: '聊天背景' }).boundingBox();
  expect(Math.abs(modalBox!.height - 844)).toBeLessThanOrEqual(1);
  await page.screenshot({ path: 'e2e/screenshots/chat-background-390.png', fullPage: true }); await expectClean(page, errors);
});
