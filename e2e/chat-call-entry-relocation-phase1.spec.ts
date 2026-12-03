import { mkdir } from 'node:fs/promises';
import { expect, test, type Page } from '@playwright/test';
import { prepareInteractiveApp } from './helpers/unlock';

const EVIDENCE = 'docs/reports/evidence/chat-call-entry-relocation-phase1';

async function seed(page: Page, theme: 'light' | 'dark' = 'dark') {
  await page.addInitScript((selectedTheme) => {
    const now = Date.now();
    sessionStorage.setItem('lunartide_auth_unlocked', 'true');
    sessionStorage.setItem('lunartide_session', 'true');
    localStorage.setItem('lunartide_update_seen_version_v1', '2026.06.15');
    localStorage.removeItem('lunartide-chat-call');
    localStorage.setItem('lunartide_data', JSON.stringify({ state: {
      auth: { authEnabled: false, username: '', passwordHash: '', isUnlocked: false },
      theme: selectedTheme, language: 'zh-TW', userName: '測試',
      profile: { displayName: '測試', status: '', bio: '', avatarInitial: '測', avatarColor: 'user' },
      partner: { id: 'agent-default', name: 'agent', displayName: 'Rune', status: '' },
      conversations: [{ id: 'call-entry-chat', title: 'Rune', kind: 'direct', messages: [], createdAt: now, updatedAt: now, participants: [] }],
      activeConversationId: 'call-entry-chat', messages: [], chatContacts: [], providers: [], aiRoles: {},
      memoryEntries: [], todos: [], activityLogs: [], subscriptions: [], agentTools: [], aiPrompting: { worldBookEntries: [] },
      aiConfig: { enabled: false, mode: 'proxy', provider: 'openai', model: '', apiKey: '', baseUrl: '', proxyUrl: '', temperature: .7, maxTokens: 2048, topP: 1, reasoningEffort: 'medium', reasoningSummary: 'off', systemPrompt: '', memoryContextEnabled: false, devMockEnabled: false },
    }, version: 2 }));
  }, theme);
  await page.goto('/chat/call-entry-chat');
  await prepareInteractiveApp(page);
  await expect(page.locator('.chat-composer-shell')).toBeVisible();
}

function collectErrors(page: Page) {
  const consoleErrors: string[] = [];
  const pageErrors: string[] = [];
  page.on('console', message => { if (message.type() === 'error') consoleErrors.push(message.text()); });
  page.on('pageerror', error => pageErrors.push(String(error)));
  return { consoleErrors, pageErrors };
}

async function openCallPanel(page: Page) {
  await page.getByTestId('composer-utility-trigger').click();
  await page.getByTestId('composer-utility-tray').getByRole('menuitem', { name: '通話' }).click();
  const panel = page.getByTestId('call-mode-sheet');
  await expect(panel).toBeVisible();
  return panel;
}

test.beforeAll(async () => { await mkdir(EVIDENCE, { recursive: true }); });

for (const viewport of [360, 390, 430, 1440]) {
  for (const theme of ['light', 'dark'] as const) {
    test(`${viewport}px ${theme}: four-item tray stays compact and header has no permanent call`, async ({ page, browserName }) => {
      const errors = collectErrors(page);
      await page.setViewportSize({ width: viewport, height: viewport === 1440 ? 900 : 844 });
      await seed(page, theme);
      await page.waitForTimeout(800);
      const header = page.locator('.cw-pill-header');
      await expect(header.getByRole('button', { name: '返回聊天列表' })).toBeVisible();
      await expect(header.getByRole('button', { name: '更多對話操作' })).toBeVisible();
      await expect(header.getByRole('button', { name: '開始語音通話' })).toHaveCount(0);
      const composer = page.locator('.tg-composer');
      await expect.poll(() => composer.evaluate(element => element.clientHeight)).toBeLessThan(100);
      const before = await composer.evaluate(element => ({ width: element.clientWidth, height: element.clientHeight, offsetTop: (element as HTMLElement).offsetTop }));
      if (browserName === 'chromium' && viewport === 390 && theme === 'dark') await page.screenshot({ path: `${EVIDENCE}/A-mobile-closed-${browserName}.png`, fullPage: true });
      await page.getByTestId('composer-utility-trigger').click();
      const tray = page.getByTestId('composer-utility-tray');
      await expect(tray.getByRole('menuitem')).toHaveText(['圖片', '貼圖', '語音', '通話']);
      await expect.poll(() => tray.evaluate(element => {
        const rect = element.getBoundingClientRect();
        return rect.left >= 0 && rect.right <= innerWidth && rect.height < 180;
      })).toBe(true);
      const geometry = await tray.evaluate((element) => {
        const rect = element.getBoundingClientRect();
        const controls = [...element.querySelectorAll<HTMLElement>('button')].map(button => {
          const box = button.getBoundingClientRect();
          const hit = document.elementFromPoint(box.left + box.width / 2, box.top + box.height / 2);
          return { width: box.width, height: box.height, reachable: hit === button || button.contains(hit) };
        });
        return { left: rect.left, right: rect.right, height: rect.height, viewportWidth: innerWidth, controls, overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth };
      });
      const after = await composer.evaluate(element => ({ width: element.clientWidth, height: element.clientHeight, offsetTop: (element as HTMLElement).offsetTop }));
      expect(geometry.left).toBeGreaterThanOrEqual(0);
      expect(geometry.right).toBeLessThanOrEqual(geometry.viewportWidth);
      expect(geometry.height).toBeLessThan(180);
      expect(geometry.controls.every(control => control.width >= 44 && control.height >= 44 && control.reachable)).toBe(true);
      expect(geometry.overflow).toBeLessThanOrEqual(0);
      expect(after).toEqual(before);
      if (browserName === 'chromium' && viewport === 390 && theme === 'dark') await page.screenshot({ path: `${EVIDENCE}/B-mobile-four-item-tray-${browserName}.png`, fullPage: true });
      if (browserName === 'chromium' && viewport === 1440 && theme === 'light') {
        await page.screenshot({ path: `${EVIDENCE}/E-desktop-tray-${browserName}.png`, fullPage: true });
        await page.screenshot({ path: `${EVIDENCE}/H-header-without-call-${browserName}.png`, fullPage: true });
      }
      expect(errors.consoleErrors).toEqual([]);
      expect(errors.pageErrors).toEqual([]);
    });
  }
}

test('390px voice and call panels share dismissal and single-layer ownership', async ({ page, browserName }) => {
  const errors = collectErrors(page);
  await page.setViewportSize({ width: 390, height: 844 });
  await seed(page, 'dark');
  const trigger = page.getByTestId('composer-utility-trigger');
  await trigger.click();
  await page.getByTestId('composer-utility-tray').getByRole('menuitem', { name: '語音' }).click();
  await expect(page.getByTestId('voice-mode-sheet')).toBeVisible();
  await expect(page.getByTestId('call-mode-sheet')).toHaveCount(0);
  if (browserName === 'chromium') await page.screenshot({ path: `${EVIDENCE}/C-mobile-voice-panel-${browserName}.png`, fullPage: true });
  await page.keyboard.press('Escape');
  await expect(trigger).toBeFocused();

  const callPanel = await openCallPanel(page);
  await expect(callPanel.getByRole('menuitem', { name: /語音通話/ })).toContainText('開始即時語音通話');
  await expect(callPanel.getByRole('menuitem', { name: /視訊通話/ })).toContainText('開始即時視訊通話');
  await expect(page.getByTestId('voice-mode-sheet')).toHaveCount(0);
  await expect(page.getByTestId('composer-utility-tray')).toHaveCount(0);
  if (browserName === 'chromium') await page.screenshot({ path: `${EVIDENCE}/D-mobile-call-panel-${browserName}.png`, fullPage: true });
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
  await page.locator('[aria-label="Chat messages"]').click({ position: { x: 12, y: 12 } });
  await expect(callPanel).toHaveCount(0);
  expect(errors.consoleErrors).toEqual([]);
  expect(errors.pageErrors).toEqual([]);
});

for (const kind of ['voice', 'video'] as const) {
  test(`${kind} entry invokes the canonical live-call runtime`, async ({ page, browserName }) => {
    const errors = collectErrors(page);
    await page.setViewportSize({ width: 390, height: 844 });
    await seed(page, 'dark');
    const panel = await openCallPanel(page);
    await panel.getByRole('menuitem', { name: kind === 'voice' ? /語音通話/ : /視訊通話/ }).click();
    const active = page.getByTestId('active-call-view');
    await expect(active).toBeVisible();
    await expect.poll(() => page.evaluate(() => (window as Window & { __chatCallStore?: { getState: () => { session?: { mode?: string } } } }).__chatCallStore?.getState().session?.mode)).toBe(kind);
    if (browserName === 'chromium') await page.screenshot({ path: `${EVIDENCE}/${kind === 'voice' ? 'F-active-voice-call' : 'G-active-video-call'}-${browserName}.png`, fullPage: true });
    expect(errors.consoleErrors).toEqual([]);
    expect(errors.pageErrors).toEqual([]);
  });
}
