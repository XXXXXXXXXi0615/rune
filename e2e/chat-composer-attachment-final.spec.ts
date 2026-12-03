import { expect, test, type Page } from '@playwright/test';
import path from 'node:path';
import { collectErrors, expectClean, prepareInteractiveApp, unlockWithDefaults } from './helpers/unlock';

const conversationId = 'attachment-final';
const viewports = [
  { width: 360, height: 800 },
  { width: 390, height: 844 },
  { width: 430, height: 932 },
  { width: 1440, height: 900 },
] as const;
const retiredLabels = ['加入內容', '選擇要帶入這次對話的內容', '收藏', '互動', '連結'];

async function seedChat(page: Page, theme: 'light' | 'dark' = 'light') {
  await unlockWithDefaults(page);
  await page.addInitScript(({ id, selectedTheme }) => {
    const data = JSON.parse(localStorage.getItem('lunartide_data') || '{"state":{}}');
    const now = Date.now();
    data.state.theme = selectedTheme;
    data.state.conversations = [{ id, title: 'Attachment final', kind: 'private', messages: [], participants: [], createdAt: now, updatedAt: now }];
    data.state.activeConversationId = id;
    data.state.chatContacts = [{ id, name: 'Rune', avatar: 'partner', status: 'online', lastMessage: '', unreadCount: 0, updatedAt: now, route: `/chat/${id}` }];
    localStorage.setItem('lunartide_data', JSON.stringify(data));
    localStorage.removeItem('lunartide-chat-call');
    (window as Window & { __attachmentUnhandled?: string[] }).__attachmentUnhandled = [];
    window.addEventListener('unhandledrejection', (event) => {
      (window as Window & { __attachmentUnhandled?: string[] }).__attachmentUnhandled?.push(String(event.reason));
    });
  }, { id: conversationId, selectedTheme: theme });
}

async function openChat(page: Page, theme: 'light' | 'dark' = 'light') {
  await seedChat(page, theme);
  await page.goto(`/chat/${conversationId}`);
  await prepareInteractiveApp(page);
  await expect(page.locator('.chat-composer-shell')).toBeVisible();
}

for (const viewport of viewports) {
  for (const theme of ['light', 'dark'] as const) {
    test(`${viewport.width}x${viewport.height} ${theme}: compact glass tray owns image, sticker, voice and call`, async ({ page }, testInfo) => {
      const errors = collectErrors(page);
      await page.setViewportSize(viewport);
      await openChat(page, theme);

      const trigger = page.getByTestId('composer-utility-trigger');
      await trigger.focus();
      await trigger.click();
      const tray = page.getByTestId('composer-utility-tray');
      await expect(tray).toBeVisible();
      await expect(tray.getByRole('menuitem')).toHaveText(['圖片', '貼圖', '語音', '通話']);
      for (const label of retiredLabels) await expect(tray.getByText(label, { exact: true })).toHaveCount(0);
      await expect.poll(async () => (await tray.boundingBox())?.x ?? -Infinity).toBeGreaterThanOrEqual(-1);

      const geometry = await tray.evaluate((element) => {
        const rect = element.getBoundingClientRect();
        const style = getComputedStyle(element);
        const controls = [...element.querySelectorAll<HTMLElement>('button:not([disabled])')].map((control) => {
          const box = control.getBoundingClientRect();
          return { width: box.width, height: box.height };
        });
        return {
          width: rect.width,
          height: rect.height,
          left: rect.left,
          right: rect.right,
          bottom: rect.bottom,
          backgroundColor: style.backgroundColor,
          backgroundImage: style.backgroundImage,
          backdropFilter: style.backdropFilter || style.webkitBackdropFilter,
          controls,
          horizontalOverflow: document.documentElement.scrollWidth > document.documentElement.clientWidth,
          overlayCount: document.querySelectorAll('[data-mobile-overlay-layer]').length,
        };
      });
      expect(geometry.width).toBeLessThanOrEqual(viewport.width - 20 + 1);
      expect(geometry.height).toBeLessThan(180);
      expect(geometry.left).toBeGreaterThanOrEqual(-1);
      expect(geometry.right).toBeLessThanOrEqual(viewport.width + 1);
      expect(geometry.bottom).toBeLessThanOrEqual(viewport.height + 1);
      expect(geometry.controls.every((control) => control.width >= 44 && control.height >= 44)).toBe(true);
      expect(geometry.backdropFilter).toContain('blur');
      expect(geometry.horizontalOverflow).toBe(false);
      expect(geometry.overlayCount).toBe(0);

      await page.waitForTimeout(300);
      await page.screenshot({ path: testInfo.outputPath(`attachment-${viewport.width}-${theme}.png`), fullPage: true });
      await page.keyboard.press('Escape');
      await expect(tray).toHaveCount(0);
      await expect(trigger).toBeFocused();
      expect(await page.evaluate(() => (window as Window & { __attachmentUnhandled?: string[] }).__attachmentUnhandled ?? [])).toEqual([]);
      expectClean(errors.pageErrors, errors.consoleErrors);
    });
  }
}

test('image and sticker flows still use canonical message actions', async ({ page, browserName }) => {
  const errors = collectErrors(page);
  await openChat(page);

  await page.getByTestId('composer-utility-trigger').click();
  await page.getByTestId('composer-utility-tray').getByRole('menuitem', { name: '圖片' }).click();
  let dialog = page.getByRole('dialog', { name: '附件' });
  await dialog.locator('input[type="file"]').setInputFiles(path.resolve('public/branding/lunartide-logo-mark-small.png'));
  await expect(dialog).toHaveCount(0);
  if (browserName === 'webkit') {
    // Playwright WebKit cannot structured-clone Blob values into IndexedDB.
    // The picker, validation and close path still run; persistence is covered in Chromium.
    await expect(page.getByText('圖片儲存失敗')).toBeVisible();
  } else {
    await expect.poll(() => page.evaluate((id) => {
      const state = JSON.parse(localStorage.getItem('lunartide_data') || '{"state":{}}').state;
      return state.conversations.find((conversation: { id: string }) => conversation.id === id)?.messages?.at(-1)?.type;
    }, conversationId)).toBe('image');
  }

  await page.getByTestId('composer-utility-trigger').click();
  await page.getByTestId('composer-utility-tray').getByRole('menuitem', { name: '貼圖' }).click();
  dialog = page.getByRole('dialog', { name: '附件' });
  const firstSticker = dialog.locator('.clawd-sticker-tile').first();
  await expect(firstSticker).toBeVisible({ timeout: 15_000 });
  await firstSticker.click();
  await expect(dialog).toHaveCount(0);
  await expect.poll(() => page.evaluate((id) => {
    const state = JSON.parse(localStorage.getItem('lunartide_data') || '{"state":{}}').state;
    return state.conversations.find((conversation: { id: string }) => conversation.id === id)?.messages?.at(-1)?.type;
  }, conversationId)).toBe('sticker');
  expectClean(errors.pageErrors, errors.consoleErrors);
});

test('pasted URL remains ordinary composer text with no dedicated preview', async ({ page }) => {
  const errors = collectErrors(page);
  await openChat(page);
  const url = 'https://example.com/rune';
  await page.getByRole('textbox', { name: '輸入訊息' }).fill(url);
  await expect(page.getByTestId('link-composer-preview')).toHaveCount(0);
  await page.getByTestId('composer-send').click();
  await expect.poll(() => page.evaluate(({ id, text }) => {
    const state = JSON.parse(localStorage.getItem('lunartide_data') || '{"state":{}}').state;
    const message = state.conversations.find((conversation: { id: string }) => conversation.id === id)?.messages?.at(-1);
    return { type: message?.type, content: message?.content, hasLinkPreview: Object.hasOwn(message || {}, 'linkPreview') };
  }, { id: conversationId, text: url })).toEqual({ type: 'text', content: url, hasLinkPreview: false });
  expectClean(errors.pageErrors, errors.consoleErrors);
});

test('call entry moves from header into the utility tray', async ({ page }) => {
  await openChat(page);
  await expect(page.locator('.cw-pill-header').getByRole('button', { name: '開始語音通話' })).toHaveCount(0);
  await page.getByTestId('composer-utility-trigger').click();
  await page.getByTestId('composer-utility-tray').getByRole('menuitem', { name: '通話' }).click();
  const menu = page.getByTestId('call-mode-sheet');
  await expect(menu.getByRole('menuitem', { name: /語音通話/ })).toBeVisible();
  await expect(menu.getByRole('menuitem', { name: /視訊通話/ })).toBeVisible();
});
