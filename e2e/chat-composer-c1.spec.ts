import { expect, test, type Page } from '@playwright/test';
import { prepareInteractiveApp } from './helpers/unlock';

const before = process.env.CHAT_C1_BEFORE === '1';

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

for (const width of [360, 390, 430, 1440]) {
  for (const theme of ['light', 'dark'] as const) {
    test(`${width} ${theme} compact composer`, async ({ page }, info) => {
      await page.setViewportSize({ width, height: width === 1440 ? 900 : 844 });
      const errors: string[] = [];
      page.on('pageerror', error => errors.push(error.message));
      await seed(page, theme);
      const tools = page.getByTestId('composer-utility-trigger');
      await page.screenshot({ path: info.outputPath('closed.png'), animations: 'disabled' });
      await tools.click();
      const tray = page.getByTestId('composer-utility-tray');
      await expect(tray.getByRole('menuitem')).toHaveText(['圖片', '貼圖', '語音', '通話']);
      await page.screenshot({ path: info.outputPath('tools.png'), animations: 'disabled' });
      if (before) return;

      const model = page.getByTestId('composer-model-trigger');
      await model.click();
      await expect(tray).toHaveCount(0);
      const panel = page.getByTestId('composer-model-panel');
      await expect(panel).toContainText('推理強度尚未接入');
      await expect(panel.getByRole('slider')).toHaveCount(0);
      await page.screenshot({ path: info.outputPath('model.png'), animations: 'disabled' });
      await page.keyboard.press('Escape');
      await expect(model).toBeFocused();
      await tools.click();
      await tray.getByRole('menuitem', { name: '通話' }).click();
      await expect(page.getByTestId('call-mode-sheet').getByRole('menuitem')).toHaveCount(2);
      await page.keyboard.press('Escape');
      await expect(tools).toBeFocused();
      await tools.click();
      await tray.getByRole('menuitem', { name: '語音' }).click();
      await expect(page.getByTestId('voice-mode-sheet').getByRole('menuitem')).toHaveCount(2);
      await page.locator('.cw-pill-header').click({ position: { x: 100, y: 8 } });
      await expect(page.getByTestId('voice-mode-sheet')).toHaveCount(0);
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
      expect(errors).toEqual([]);
    });
  }
}

test('short viewport, IME, and local send keep one composer', async ({ page }, info) => {
  test.skip(before, 'After-only assertions');
  await page.setViewportSize({ width: 390, height: 420 });
  await seed(page);
  const composer = page.locator('.chat-c1');
  const field = composer.getByRole('textbox');
  const model = composer.getByTestId('composer-model-trigger');
  const send = composer.getByTestId('composer-send');
  await expect(field).toHaveCount(1);
  await expect(send).toHaveCount(1);
  await field.fill('中文組字測試');
  await model.click();
  await expect(field).toBeFocused();
  const panel = composer.getByTestId('composer-model-panel');
  await expect(panel).toBeVisible();
  const [panelRect, fieldRect, sendRect] = await Promise.all([panel.boundingBox(), field.boundingBox(), send.boundingBox()]);
  expect(panelRect!.y).toBeGreaterThanOrEqual(0);
  expect(panelRect!.y + panelRect!.height).toBeLessThan(fieldRect!.y);
  expect(sendRect!.y + sendRect!.height).toBeLessThanOrEqual(420);
  await page.screenshot({ path: info.outputPath('keyboard-proxy.png'), animations: 'disabled' });
  await page.keyboard.press('Escape');
  await expect(model).toBeFocused();
  await field.focus();
  await field.dispatchEvent('compositionstart');
  await field.dispatchEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true, isComposing: true });
  await expect(field).toHaveValue('中文組字測試');
  await field.dispatchEvent('compositionend');
  await field.press('Shift+Enter');
  await expect(field).toHaveValue('中文組字測試\n');
  await field.press('Enter');
  await expect(field).toHaveValue('');
  await expect(page.getByText('中文組字測試', { exact: true })).toHaveCount(1);
  await field.press('Enter');
  await expect(page.getByText('中文組字測試', { exact: true })).toHaveCount(1);
});

for (const kind of ['voice', 'video'] as const) {
  test(`${kind} call reaches the existing call runtime`, async ({ page }) => {
    test.skip(before, 'After-only assertions');
    await page.setViewportSize({ width: 390, height: 844 });
    await seed(page);
    await page.getByTestId('composer-utility-trigger').click();
    await page.getByRole('menuitem', { name: '通話', exact: true }).click();
    await page.getByTestId('call-mode-sheet').getByRole('menuitem', {
      name: kind === 'voice' ? /語音通話/ : /視訊通話/,
    }).click();
    await expect(page.getByTestId('active-call-view')).toBeVisible();
    await expect.poll(() => page.evaluate(() =>
      (window as Window & { __chatCallStore?: { getState: () => { session?: { mode?: string } } } })
        .__chatCallStore?.getState().session?.mode,
    )).toBe(kind);
    await page.getByRole('button', { name: '結束通話' }).click();
    await expect(page.getByTestId('active-call-view')).toHaveCount(0);
  });
}

test('visual viewport reduction keeps focused input and send above the keyboard', async ({ page }, info) => {
  test.skip(before, 'After-only assertions');
  await page.setViewportSize({ width: 390, height: 844 });
  await seed(page, 'light');
  const field = page.locator('.chat-c1').getByRole('textbox');
  await field.fill('鍵盤位置測試');
  await page.evaluate(() => {
    const viewport = window.visualViewport!;
    Object.defineProperty(viewport, 'height', { configurable: true, value: 480 });
    viewport.dispatchEvent(new Event('resize'));
  });
  await page.getByTestId('composer-model-trigger').click();
  await expect(field).toBeFocused();
  const send = page.getByTestId('composer-send');
  await expect.poll(async () => {
    const rect = (await send.boundingBox())!;
    return rect.y + rect.height;
  }).toBeLessThanOrEqual(480);
  const panel = page.getByTestId('composer-model-panel');
  expect((await panel.boundingBox())!.y).toBeGreaterThanOrEqual(0);
  await page.screenshot({ path: info.outputPath('visual-viewport-proxy.png'), animations: 'disabled' });
  await page.evaluate(() => {
    const viewport = window.visualViewport!;
    Reflect.deleteProperty(viewport, 'height');
    viewport.dispatchEvent(new Event('resize'));
  });
  await expect.poll(async () => (await send.boundingBox())!.y).toBeGreaterThan(480);
});

test('recorder opens through the tool picker and preserves the draft on cancellation', async ({ page, browserName }) => {
  test.skip(before || browserName === 'webkit', 'Chromium synthetic audio input');
  await page.addInitScript(() => {
    Object.defineProperty(navigator.mediaDevices, 'getUserMedia', {
      value: async () => {
        const context = new AudioContext();
        const oscillator = context.createOscillator();
        const output = context.createMediaStreamDestination();
        oscillator.connect(output);
        oscillator.start();
        void context.resume();
        const track = output.stream.getAudioTracks()[0];
        const stop = track.stop.bind(track);
        track.stop = () => {
          stop();
          void context.close();
        };
        return output.stream;
      },
    });
  });
  await seed(page);
  const field = page.locator('.chat-c1').getByRole('textbox');
  await field.fill('錄音前的草稿');
  const startRecording = async () => {
    await page.getByTestId('composer-utility-trigger').click();
    await page.getByRole('menuitem', { name: '語音', exact: true }).click();
    await page.getByRole('menuitem', { name: /真實錄音/ }).click();
    await expect(page.locator('.chat-voice-recording')).toHaveAttribute('data-recording-state', 'locked');
  };
  await startRecording();
  await page.locator('.chat-voice-recording').getByRole('button', { name: '取消' }).click();
  await expect(field).toHaveValue('錄音前的草稿');
  await startRecording();
  await expect.poll(async () => (await page.locator('.chat-voice-recording__time').textContent())).not.toBe('0:00');
  await page.locator('.chat-voice-recording').getByRole('button', { name: '發送' }).click();
  await expect.poll(() => page.evaluate(() => {
    const saved = JSON.parse(localStorage.getItem('lunartide_data') || '{}');
    return saved.state?.conversations?.find((item: { id: string }) => item.id === 'call-entry-chat')?.messages?.at(-1)?.type;
  })).toBe('voice');
  await expect(field).toHaveValue('錄音前的草稿');
});
