import { expect, test, type Page } from '@playwright/test';

const themeKey = 'lunartide-chat-theme-v1';
const wallpaperKey = 'lunartide_chat_bg_v2';
const canary = 'PRIVATE-BUBBLE-QA-CANARY';

async function openStudio(page: Page) {
  await page.goto('/stash');
  await page.locator('#pre-splash').waitFor({ state: 'detached' });
  await page.locator('[data-stash-tool=chat]').click();
  return page.getByRole('dialog', { name: '聊天外觀編輯器' });
}

function preferences(page: Page) {
  return page.evaluate(keys => keys.map(key => localStorage.getItem(key)), [themeKey, wallpaperKey, 'lunartide-wallpaper-settings-v1']);
}

test.beforeEach(async ({ page }) => {
  await page.route('**/*', route => {
    if (new URL(route.request().url()).origin === 'http://127.0.0.1:5173') return route.continue();
    return route.abort();
  });
  await page.addInitScript(() => {
    if (sessionStorage.getItem('bubble-integration')) return;
    sessionStorage.setItem('bubble-integration', '1');
    sessionStorage.setItem('lunartide_auth_unlocked', 'true');
    sessionStorage.setItem('lunartide_session', 'true');
    localStorage.setItem('lunartide_update_seen_version_v1', '2026.06.15');
    localStorage.setItem('lunartide_data', JSON.stringify({ state: {
      auth: { authEnabled: false }, theme: 'dark', language: 'zh-TW', conversations: [], messages: [],
      providers: [], memoryEntries: [], activityLogs: [], subscriptions: [], agentTools: [],
    }, version: 2 }));
  });
});

test('synthetic scene is independent of conversation and clipboard / HTML never writes preferences', async ({ page, context, browserName }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const studio = await openStudio(page);
  const scene = studio.locator('.cts-scene');
  await expect(scene.locator('.message-row.me')).toHaveCount(3);
  await expect(scene.locator('.message-row.friend')).toHaveCount(2);
  await expect(scene.getByRole('link', { name: '連結示例' })).toBeVisible();
  await expect(scene.locator('code')).toHaveText('hello()');
  const samples = await scene.innerText();
  const before = await preferences(page);

  // Change real store state with disposable sentinels. Neither scenario may affect the preview.
  await page.evaluate(async (secret) => {
    const path = '/src/store/useAppStore.ts';
    const { useAppStore } = await import(path);
    const now = Date.now();
    useAppStore.setState((state: { partner: object }) => ({
      activeConversationId: 'qa-private-group',
      partner: { ...state.partner, characterVoice: { enabled: true } },
      conversations: [{
        id: 'qa-private-group', title: secret, kind: 'group', type: 'group',
        participantIds: [], participants: [], participantReadCursors: {}, createdAt: now, updatedAt: now,
        messages: [{ id: 'private-test-message', sender: 'me', content: secret, type: 'text', time: new Date(now).toISOString(), status: 'read' }],
      }],
    }));
  }, canary);
  await studio.getByRole('combobox', { name: '明暗', exact: true }).selectOption('light');
  expect(await scene.innerText()).toBe(samples);
  await expect(studio.getByText(canary)).toHaveCount(0);
  await expect(studio.getByRole('button', { name: '播放語音' })).toHaveCount(0);
  const chatBefore = await page.evaluate(() => localStorage.getItem('lunartide_data'));
  await studio.getByRole('combobox', { name: '文字', exact: true }).selectOption('200');
  await studio.getByRole('combobox', { name: '背景', exact: true }).selectOption('stars');
  expect(await scene.evaluate(n => n.scrollWidth - n.clientWidth)).toBeLessThanOrEqual(1);

  const imageTrigger = studio.getByRole('button', { name: '查看完整圖片 Prompt' });
  await imageTrigger.focus();
  await imageTrigger.press('Enter');
  const prompt = page.getByRole('dialog', { name: '完整 Prompt' });
  await expect(prompt.getByRole('textbox')).toHaveValue(/請以我附上的圖為主.*透明背景的 PNG/s);
  await page.keyboard.press('Escape');
  await expect(imageTrigger).toBeFocused();
  await expect(studio).toBeVisible();

  if (browserName === 'chromium') await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  await studio.getByRole('button', { name: '複製 HTML Prompt', exact: true }).click();
  await expect(studio.getByText('已複製', { exact: true })).toBeVisible();
  if (browserName === 'chromium') {
    const copied = await page.evaluate(() => navigator.clipboard.readText());
    expect(copied).toContain('請根據我們剛才生成的圖片');
    expect(copied).toContain('星塵');
    expect(copied).toContain('200%');
    expect(copied).not.toContain(canary);
  }
  await page.evaluate(() => {
    Object.defineProperty(navigator.clipboard, 'writeText', { configurable: true, value: () => Promise.reject(new Error('denied')) });
  });
  await studio.getByRole('button', { name: '複製圖片 Prompt', exact: true }).click();
  await expect(prompt.getByText(/請手動複製已選取的文字/)).toBeVisible();
  await expect.poll(() => prompt.getByRole('textbox').evaluate((field: HTMLTextAreaElement) =>
    field.selectionEnd - field.selectionStart === field.value.length)).toBe(true);
  await prompt.getByRole('button', { name: '收合文字' }).click();

  const attempted: string[] = [];
  page.on('request', request => { if (request.url().includes('bubble-leak')) attempted.push(request.url()); });
  await studio.getByText('隔離預覽 HTML（選用）', { exact: true }).click();
  await studio.getByLabel('貼上 HTML').fill(`<p onclick="parent.postMessage('unsafe','*')" style="color:rgb(10, 20, 30);background-image:url(/bubble-leak-inline)">SAFE SAMPLE</p>
    <script>parent.document.body.dataset.bubbleLeak='true';fetch('/bubble-leak-script')</script>
    <style>@import url('/bubble-leak-css'); p { background-image:url('/bubble-leak-image'); }</style>
    <img src="/bubble-leak-tag"><a href="https://example.invalid/bubble-leak-link">連結</a><form action="/bubble-leak-form"><input></form>`);
  await studio.getByRole('button', { name: '預覽貼上的 HTML' }).click();
  const frame = studio.locator('iframe[title="隔離 HTML 靜態預覽"]');
  await expect(frame).toHaveAttribute('sandbox', '');
  const content = frame.contentFrame();
  await expect(content.getByText('SAFE SAMPLE')).toBeVisible();
  await expect(content.getByText('SAFE SAMPLE')).toHaveCSS('color', 'rgb(10, 20, 30)');
  await expect(content.locator('script,img,form,[onclick],a[href]')).toHaveCount(0);
  expect(await frame.evaluate((element: HTMLIFrameElement) => element.contentDocument === null)).toBe(true);
  expect(attempted).toEqual([]);
  expect(await page.locator('body').getAttribute('data-bubble-leak')).toBeNull();
  expect(await preferences(page)).toEqual(before);
  expect(await page.evaluate(() => localStorage.getItem('lunartide_data'))).toBe(chatBefore);
});

test('existing live colors, image draft cancel and explicit apply preserve Theme ownership', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  const studio = await openStudio(page);
  const studioStorage = async () => (await preferences(page))[0];
  const original = await studioStorage();
  await studio.getByRole('button', { name: '聊天背景', exact: true }).click();
  await studio.getByRole('button', { name: '純色背景', exact: true }).click();
  await studio.getByLabel('背景顏色 HEX').fill('#B2BBD5');
  const live = await studioStorage();
  expect(live).not.toBe(original);
  expect(JSON.parse(live!).state.currentTheme.background).toEqual({ mode: 'solid', color: '#B2BBD5' });
  await studio.getByRole('button', { name: '氣泡外觀', exact: true }).click();
  await studio.getByRole('button', { name: '圖片外觀', exact: true }).click();
  const png = await page.evaluate(() => {
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 32;
    const ctx = canvas.getContext('2d')!;
    ctx.fillStyle = '#b2bbd5';
    ctx.fillRect(1, 1, 30, 30);
    return canvas.toDataURL('image/png').split(',')[1];
  });
  const input = { name: 'fixture.png', mimeType: 'image/png', buffer: Buffer.from(png, 'base64') };
  const setImages = async () => {
    await studio.getByLabel('選擇我的氣泡圖片').setInputFiles(input);
    await expect(studio.getByText(/PNG · 32 × 32/)).toHaveCount(1);
    await studio.getByLabel('選擇Rune 的氣泡圖片').setInputFiles(input);
    await expect(studio.getByText(/PNG · 32 × 32/)).toHaveCount(2);
  };
  await setImages();
  await expect(studio.locator('.cts-scene [data-bubble-skin=image]')).toHaveCount(5);
  expect(await studioStorage()).toBe(live);
  await studio.getByRole('button', { name: '取消', exact: true }).click();
  await expect(studio.locator('.cts-scene [data-bubble-skin=image]')).toHaveCount(0);
  expect(await studioStorage()).toBe(live);

  await studio.getByRole('button', { name: '圖片外觀', exact: true }).click();
  await setImages();
  await studio.getByRole('button', { name: '使用', exact: true }).click();
  await expect(studio).toBeHidden();
  const applied = JSON.parse((await studioStorage())!);
  expect(applied.state.currentTheme.bubbleSkin.mode).toBe('image');
  expect(applied.state.currentTheme.bubbleSkin.source.assetId).toBeTruthy();
  expect(applied.state.currentTheme.bubbleSkin.mirror.leftAsset.assetId).toBeTruthy();
  expect(applied.state.currentTheme.background.color).toBe('#B2BBD5');

  const reopened = await openStudio(page);
  await reopened.getByRole('button', { name: '已存主題', exact: true }).click();
  page.once('dialog', dialog => dialog.accept('QA 氣泡主題'));
  await reopened.getByRole('button', { name: '儲存目前主題' }).click();
  const saved = JSON.parse((await studioStorage())!).state.savedThemes[0];
  expect(saved.name).toBe('QA 氣泡主題');
  expect(saved.bubbleSkin.source.assetId).toBe(applied.state.currentTheme.bubbleSkin.source.assetId);
  await reopened.getByRole('button', { name: '恢復 Rune 預設外觀' }).click();
  await reopened.getByRole('button', { name: '使用此主題' }).click();
  expect(JSON.parse((await studioStorage())!).state.currentTheme.id).toBe(saved.id);

  const beforeSeed = await studioStorage();
  await page.evaluate(() => history.replaceState({ ...history.state, usr: {
    chatThemeDraftSeed: { source: 'rune-stash', colors: ['#112244'] },
    returnTo: '/stash',
  } }, '', '/stash?studio=chat'));
  await page.reload();
  await expect(reopened.getByText(/來自 Rune Stash/)).toBeVisible();
  expect(await studioStorage()).toBe(beforeSeed);
  await reopened.getByRole('button', { name: '套用主題', exact: true }).click();
  const seeded = JSON.parse((await studioStorage())!).state;
  expect(seeded.currentTheme.myBubble.fill.color).toBe('#112244');
  expect(seeded.savedThemes[0].id).toBe(saved.id);
});
