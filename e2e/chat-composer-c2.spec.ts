import { expect, test, type Page } from '@playwright/test';
import { writeFile } from 'node:fs/promises';
import type { useAppStore } from '../src/store/useAppStore';
import { prepareInteractiveApp } from './helpers/unlock';

const endpoint = 'https://api.openai.com/v1/chat/completions';
const conversationId = 'c2-synthetic-chat';
const fixtureKey = 'c2-intercepted-credential';
const labels = ['圖片', '貼圖', '語音', '通話'];
type Body = {
  model: string;
  reasoning_effort?: string;
  max_tokens?: number;
  max_completion_tokens?: number;
  temperature?: number;
  top_p?: number;
  stream: boolean;
  tools?: unknown[];
  messages: { role: string; content: unknown }[];
};

async function seed(page: Page, theme: 'light' | 'dark', configured = true) {
  await page.addInitScript(({ theme, configured, conversationId, fixtureKey }) => {
    if (localStorage.getItem('lunartide_data')) return;
    const now = Date.now();
    sessionStorage.setItem('lunartide_auth_unlocked', 'true');
    sessionStorage.setItem('lunartide_session', 'true');
    localStorage.setItem('lunartide_update_seen_version_v1', '2026.06.15');
    localStorage.setItem('lunartide_data', JSON.stringify({
      version: 0,
      state: {
        auth: { authEnabled: false, username: '', passwordHash: '', isUnlocked: false },
        theme, language: 'zh-TW', userName: '測試',
        profile: { displayName: '測試', avatarInitial: '測' },
        partner: { id: 'agent-default', name: 'agent', displayName: 'Rune' },
        conversations: [{ id: conversationId, title: 'Rune', kind: 'direct', messages: [], createdAt: now, updatedAt: now, participants: [] }],
        activeConversationId: conversationId, messages: [], chatContacts: [],
        providers: configured ? [{
          id: 'c2-provider', name: 'C2 OpenAI Fixture', type: 'openai', baseUrl: 'https://api.openai.com/v1',
          apiKey: fixtureKey, model: 'gpt-5.6-luna', enabled: true, isDefault: true,
          streamingEnabled: true, temperature: 0.7, maxTokens: 2048, contextMessageLimit: 8,
          modelsEndpoint: '', chatEndpoint: '', connectionStatus: 'connected', createdAt: now, updatedAt: now,
        }] : [],
        aiRoles: {}, mcpConnections: [], agentTools: [], memoryEntries: [],
        chatSettings: { continuousMessages: false },
      },
    }));
  }, { theme, configured, conversationId, fixtureKey });
  await page.goto('/chat/' + conversationId);
  await prepareInteractiveApp(page);
  await expect(page.getByTestId('composer-model-trigger')).toBeVisible();
}

async function captureRequests(page: Page, withToolRound = false) {
  const bodies: Body[] = [];
  await page.route(endpoint, async route => {
    const headers = {
      'access-control-allow-origin': '*',
      'access-control-allow-headers': 'authorization, content-type',
      'access-control-allow-methods': 'POST, OPTIONS',
    };
    if (route.request().method() === 'OPTIONS') {
      await route.fulfill({ status: 204, headers });
      return;
    }
    const body = route.request().postDataJSON() as Body;
    bodies.push(body);
    const delta = withToolRound && bodies.length === 1
      ? { tool_calls: [{ index: 0, id: 'c2-read-only-tool', type: 'function', function: { name: 'calendar', arguments: '{"action":"see"}' } }] }
      : { content: '合成回覆 ' + bodies.length };
    await route.fulfill({
      status: 200, headers, contentType: 'text/event-stream',
      body: 'data: ' + JSON.stringify({ choices: [{ delta }] }) + '\n\ndata: [DONE]\n\n',
    });
  });
  return bodies;
}

const slider = (page: Page) => page.getByRole('slider', { name: '推理強度' });
const modelButton = (page: Page) => page.getByTestId('composer-model-trigger');
const tool = (page: Page, name: string) => page.getByRole('group', { name: '聊天工具' }).getByRole('button', { name, exact: true });

async function send(page: Page, text: string) {
  const field = page.getByRole('textbox', { name: '輸入訊息' });
  await field.fill(text);
  await field.press('Enter');
  await expect(field).toHaveValue('');
}

for (const width of [360, 390, 430, 1440]) {
  for (const theme of ['light', 'dark'] as const) {
    test(width + ' ' + theme + ' inline tools and discrete slider', async ({ page }, info) => {
      await page.setViewportSize({ width, height: width === 1440 ? 900 : 844 });
      await seed(page, theme);
      const composer = page.locator('.chat-c1');
      const group = composer.getByRole('group', { name: '聊天工具' });
      for (const label of labels) {
        const button = tool(page, label);
        await expect(button).toBeVisible();
        await expect(button).toHaveText('');
        const rect = (await button.boundingBox())!;
        expect(rect.width).toBeGreaterThanOrEqual(44);
        expect(rect.height).toBeGreaterThanOrEqual(44);
      }
      const row = (await group.boundingBox())!;
      const shell = (await page.locator('#app').boundingBox())!;
      const send = (await composer.getByTestId('composer-send').boundingBox())!;
      expect(row.x).toBeGreaterThanOrEqual(shell.x);
      expect(send.x + send.width).toBeLessThanOrEqual(shell.x + shell.width + 1);
      if (width === 1440) expect(shell.width).toBeLessThanOrEqual(430);
      await modelButton(page).click();
      await expect(slider(page)).toHaveAttribute('aria-valuetext', '中度');
      await slider(page).press('Home');
      await expect(slider(page)).toHaveAttribute('aria-valuetext', '輕度');
      await slider(page).press('ArrowRight');
      await expect(slider(page)).toHaveAttribute('aria-valuetext', '中度');
      await slider(page).press('End');
      await expect(slider(page)).toHaveAttribute('aria-valuetext', '深度');
      await page.screenshot({ path: info.outputPath('slider.png'), animations: 'disabled' });
      await tool(page, '語音').click();
      await expect(slider(page)).toHaveCount(0);
      await expect(page.getByTestId('voice-mode-sheet')).toBeVisible();
      await page.keyboard.press('Escape');
      await expect(tool(page, '語音')).toBeFocused();
      await tool(page, '通話').click();
      await expect(page.getByTestId('call-mode-sheet').getByRole('menuitem')).toHaveCount(2);
      await page.keyboard.press('Escape');
      await expect(tool(page, '通話')).toBeFocused();
    });
  }
}

test('request follows slider, tool continuation and unsupported model switch', async ({ page }, info) => {
  const bodies = await captureRequests(page, true);
  await seed(page, 'dark');
  await modelButton(page).click();
  await slider(page).press('Home');
  await page.keyboard.press('Escape');
  await send(page, '第一個合成請求');
  await expect.poll(() => bodies.length).toBe(2);
  await expect(page.getByText('合成回覆 2', { exact: true })).toBeVisible();
  for (const body of bodies) {
    expect(body).toMatchObject({ model: 'gpt-5.6-luna', reasoning_effort: 'low', max_completion_tokens: 2048, stream: true });
    expect(body.temperature).toBeUndefined();
    expect(body.top_p).toBeUndefined();
    expect(body.max_tokens).toBeUndefined();
    expect(body.tools?.length).toBeGreaterThan(0);
    expect(body.messages.some(message => message.role === 'developer')).toBe(true);
    expect(body.messages.some(message => message.role === 'system')).toBe(false);
  }
  expect(bodies[1].messages.some(message => message.role === 'tool')).toBe(true);
  await modelButton(page).click();
  await slider(page).press('End');
  await page.keyboard.press('Escape');
  await send(page, '第二個合成請求');
  await expect(page.getByText('合成回覆 3', { exact: true })).toBeVisible();
  expect(bodies[2].reasoning_effort).toBe('high');
  await modelButton(page).click();
  await slider(page).press('ArrowLeft');
  await page.keyboard.press('Escape');
  await send(page, '中度合成請求');
  await expect(page.getByText('合成回覆 4', { exact: true })).toBeVisible();
  expect(bodies[3].reasoning_effort).toBe('medium');
  await page.evaluate(() => {
    const store = (window as unknown as { __store: typeof useAppStore }).__store;
    store.setState(state => ({ providers: state.providers.map(provider => ({ ...provider, model: 'gpt-4o-mini' })) }));
  });
  await modelButton(page).click();
  await expect(page.getByTestId('composer-model-panel')).toContainText('不支援');
  await expect(slider(page)).toHaveCount(0);
  await page.keyboard.press('Escape');
  await send(page, '切換模型合成請求');
  await expect(page.getByText('合成回覆 5', { exact: true })).toBeVisible();
  expect(bodies[4].model).toBe('gpt-4o-mini');
  expect(bodies[4]).not.toHaveProperty('reasoning_effort');
  await writeFile(info.outputPath('request-summary.json'), JSON.stringify(bodies.map(body => ({
    endpoint, model: body.model, reasoning_effort: body.reasoning_effort ?? null,
    max_completion_tokens: body.max_completion_tokens ?? null,
    stream: body.stream, hasTools: Boolean(body.tools?.length),
    isToolContinuation: body.messages.some(message => message.role === 'tool'),
  })), null, 2));
});

test('offline composer retains IME and direct attachment entry', async ({ page }) => {
  await seed(page, 'light', false);
  await modelButton(page).click();
  await expect(page.getByTestId('composer-model-panel')).toContainText('尚未完成 Provider');
  await expect(slider(page)).toHaveCount(0);
  await tool(page, '圖片').click();
  const attachment = page.getByRole('dialog', { name: '附件' });
  await expect(attachment.locator('input[type=file]')).toBeAttached();
  await page.keyboard.press('Escape');
  await expect(attachment).toHaveCount(0);
  await expect(tool(page, '圖片')).toBeFocused();
  await tool(page, '貼圖').click();
  await expect(attachment.locator('.clawd-sticker-tile').first()).toBeVisible();
  await attachment.locator('.clawd-sticker-tile').first().click();
  const field = page.getByRole('textbox', { name: '輸入訊息' });
  await field.fill('中文合成');
  await field.dispatchEvent('compositionstart');
  await field.dispatchEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true, isComposing: true });
  await expect(field).toHaveValue('中文合成');
  await field.dispatchEvent('compositionend');
  await field.press('Shift+Enter');
  await expect(field).toHaveValue('中文合成\n');
  await field.press('Enter');
  await expect(field).toHaveValue('');
  await expect(page.getByText('中文合成', { exact: true })).toHaveCount(1);
});

test('drawer and composer share selection, with room in a short viewport', async ({ page }, info) => {
  await page.setViewportSize({ width: 390, height: 420 });
  await seed(page, 'light');
  await modelButton(page).click();
  await slider(page).press('Home');
  await page.getByRole('button', { name: '會話引擎設定' }).click();
  const drawer = page.getByRole('dialog', { name: '會話引擎設定' });
  await drawer.getByRole('tab', { name: '生成' }).click();
  const group = drawer.getByRole('group', { name: '推理強度' });
  await expect(group.getByRole('button', { name: '輕度' })).toHaveAttribute('aria-pressed', 'true');
  await group.getByRole('button', { name: '深度' }).click();
  await drawer.getByRole('button', { name: '關閉', exact: true }).click();
  await modelButton(page).click();
  await expect(slider(page)).toHaveAttribute('aria-valuetext', '深度');
  const box = (await page.getByTestId('composer-model-panel').boundingBox())!;
  const send = (await page.getByTestId('composer-send').boundingBox())!;
  expect(box.y).toBeGreaterThanOrEqual(0);
  expect(box.y + box.height).toBeLessThan(send.y);
  expect(send.y + send.height).toBeLessThanOrEqual(420);
  await page.screenshot({ path: info.outputPath('short-window.png'), animations: 'disabled' });
});

test.describe('touch controls', () => {
  test.use({ hasTouch: true, viewport: { width: 360, height: 844 } });
  test('tap an endpoint changes the announced effort', async ({ page }) => {
    await seed(page, 'dark');
    await modelButton(page).tap();
    await expect(slider(page)).toBeVisible();
    const rect = (await slider(page).boundingBox())!;
    await slider(page).tap({ position: { x: rect.width - 5, y: rect.height / 2 } });
    await expect(slider(page)).toHaveAttribute('aria-valuetext', '深度');
  });
});

test('image routing does not send stored chat effort to the Vision model', async ({ page, browserName }, info) => {
  test.skip(browserName === 'webkit', 'Existing Playwright WebKit Blob persistence limitation');
  const bodies = await captureRequests(page);
  await seed(page, 'dark');
  await modelButton(page).click();
  await slider(page).press('End');
  await page.keyboard.press('Escape');
  await page.evaluate(() => {
    const store = (window as unknown as { __store: typeof useAppStore }).__store;
    store.setState(state => ({
      aiRoles: { ...state.aiRoles, vision: { ...state.aiRoles.chat, providerId: 'c2-provider', model: 'gpt-4o-mini' } },
    }));
  });
  await tool(page, '圖片').click();
  await page.getByRole('dialog', { name: '附件' }).locator('input[type=file]').setInputFiles({
    name: 'fixture.png', mimeType: 'image/png',
    buffer: Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+a/9sAAAAASUVORK5CYII=', 'base64'),
  });
  await expect.poll(() => bodies.length).toBeGreaterThan(0);
  expect(bodies[0].model).toBe('gpt-4o-mini');
  expect(bodies[0]).not.toHaveProperty('reasoning_effort');
  expect(bodies[0].messages.some(message => Array.isArray(message.content)
    && message.content.some(part => part.type === 'image_url'))).toBe(true);
  await expect(page.getByText('合成回覆 1', { exact: true })).toBeVisible();
  await writeFile(info.outputPath('vision-summary.json'), JSON.stringify({
    endpoint, model: bodies[0].model, hasReasoningEffort: Object.hasOwn(bodies[0], 'reasoning_effort'), hasImage: true,
  }, null, 2));
});

test('recorder opens through the tool picker and preserves the draft on cancellation', async ({ page, browserName }) => {
  test.skip(browserName === 'webkit', 'Chromium synthetic audio input');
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
  await seed(page, 'dark', false);
  const field = page.locator('.chat-c1').getByRole('textbox');
  await field.fill('錄音前的草稿');
  const startRecording = async () => {
    await tool(page, '語音').click();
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
    return saved.state?.conversations?.find((item: { id: string }) => item.id === 'c2-synthetic-chat')?.messages?.at(-1)?.type;
  })).toBe('voice');
  await expect(field).toHaveValue('錄音前的草稿');
});

for (const kind of ['語音通話', '視訊通話']) {
  test(kind + ' direct icon opens the original call and can hang up', async ({ page }) => {
    await seed(page, 'dark', false);
    await tool(page, '通話').click();
    await page.getByRole('menuitem', { name: new RegExp(kind) }).click();
    await expect(page.getByTestId('active-call-view')).toBeVisible();
    await page.getByRole('button', { name: '結束通話' }).click();
    await expect(page.getByTestId('active-call-view')).toHaveCount(0);
  });
}

test('fresh conversation can open every engine tab without writing runtime defaults', async ({ page }, info) => {
  const pageErrors: string[] = [];
  page.on('pageerror', error => pageErrors.push(error.message));
  await page.setViewportSize({ width: 390, height: 844 });
  await seed(page, 'light', false);
  await modelButton(page).click();
  await page.getByRole('button', { name: '會話引擎設定' }).click();
  const drawer = page.getByRole('dialog', { name: '會話引擎設定' });
  try {
    await expect(drawer).toBeVisible({ timeout: 5000 });
  } finally {
    await page.screenshot({ path: info.outputPath('fresh-engine.png'), animations: 'disabled' });
  }
  await expect(drawer.getByRole('button', { name: '關閉', exact: true })).toBeFocused();
  for (const tab of ['生成', '上下文與記憶', '診斷', '模型']) {
    const target = drawer.getByRole('tab', { name: tab, exact: true });
    await target.click();
    await expect(target).toHaveAttribute('aria-selected', 'true');
  }
  await page.keyboard.press('Escape');
  await expect(drawer).toHaveCount(0);
  await expect(modelButton(page)).toBeFocused();
  expect(await page.evaluate(id => {
    const data = JSON.parse(localStorage.getItem('lunartide-chat-runtime') ?? 'null');
    return data?.state?.states?.[id] ?? null;
  }, conversationId)).toBeNull();
  expect(pageErrors).toEqual([]);
  await modelButton(page).click();
  await page.getByRole('button', { name: '會話引擎設定' }).click();
  await drawer.getByRole('button', { name: '設定 Provider' }).click();
  await expect(page).toHaveURL(/\/settings\/advanced\/providers$/);
});

test('composer opens the existing model picker and the saved model is used for the next request', async ({ page }, info) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const bodies = await captureRequests(page);
  await page.route('https://api.openai.com/v1/models', route => route.fulfill({
    headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': 'authorization, content-type' },
    json: { data: [{ id: 'gpt-5.6-luna' }, { id: 'gpt-4.1' }] },
  }));
  await seed(page, 'dark');
  const field = page.getByRole('textbox', { name: '輸入訊息' });
  await field.fill('尚未送出的草稿');
  await modelButton(page).click();
  const choose = page.getByRole('button', { name: '選擇模型', exact: true });
  page.once('dialog', async dialog => {
    expect(dialog.message()).toContain('未送出的草稿');
    await dialog.dismiss();
  });
  await choose.click();
  await expect(field).toHaveValue('尚未送出的草稿');
  await expect(choose).toBeVisible();
  await page.keyboard.press('Escape');
  await field.clear();
  await modelButton(page).click();
  await choose.click();
  await expect(page).toHaveURL(/\/settings\/advanced\/models$/);
  const model = page.getByRole('combobox', { name: 'Model', exact: true });
  await expect(model).toHaveValue('gpt-5.6-luna');
  await page.screenshot({ path: info.outputPath('model-settings.png'), animations: 'disabled' });
  await model.fill('gpt-4.1');
  await page.getByRole('button', { name: '保存模型' }).click();
  await page.goBack();
  await modelButton(page).click();
  await expect(page.getByTestId('composer-model-panel')).toContainText('gpt-4.1');
  await expect(slider(page)).toHaveCount(0);
  await page.keyboard.press('Escape');
  await send(page, '切換模型後送出');
  await expect.poll(() => bodies.length).toBe(1);
  expect(bodies[0].model).toBe('gpt-4.1');
  expect(bodies[0]).not.toHaveProperty('reasoning_effort');
  await expect(page.getByText('合成回覆 1', { exact: true })).toBeVisible();
  await writeFile(info.outputPath('model-switch-request.json'), JSON.stringify({
    model: bodies[0].model, hasReasoningEffort: Object.hasOwn(bodies[0], 'reasoning_effort'),
  }, null, 2));
});
