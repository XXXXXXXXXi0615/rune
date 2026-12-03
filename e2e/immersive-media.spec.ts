import { expect, test, type Page } from '@playwright/test';

interface ErrorCollectors {
  consoleErrors: string[];
  pageErrors: string[];
}

function collectErrors(page: Page): ErrorCollectors {
  const consoleErrors: string[] = [];
  const pageErrors: string[] = [];
  page.on('console', (message) => { if (message.type() === 'error') consoleErrors.push(message.text()); });
  page.on('pageerror', (error) => pageErrors.push(String(error)));
  return { consoleErrors, pageErrors };
}

async function prepareChat(page: Page) {
  await page.addInitScript(() => {
    sessionStorage.setItem('lunartide_auth_unlocked', 'true');
    if (!localStorage.getItem('lunartide_data')) {
      localStorage.setItem('lunartide_data', JSON.stringify({ state: { auth: { authEnabled: false, username: '', passwordHash: '', isUnlocked: false } }, version: 0 }));
    }
    localStorage.setItem('lunartide_update_seen_version_v1', '2026.06.15');
  });
  await page.goto('/chat');
  await expect(page.locator('.chat-composer-shell')).toBeVisible();
  if (await page.locator('.message-list .message-row').count() === 0) {
    const plusMenu = page.locator('.cw-pill-actions').getByRole('button', { name: '開啟新增選單' });
    if (await plusMenu.isVisible().catch(() => false)) {
      await plusMenu.click();
      await page.getByRole('menuitem', { name: '新對話' }).click();
    } else {
      const emptyStart = page.getByRole('button', { name: '開始新對話' }).filter({ visible: true }).first();
      if (await emptyStart.isVisible().catch(() => false)) await emptyStart.click({ force: true });
    }
  }
}

async function persistedVoicePayload(page: Page) {
  return page.evaluate(() => {
    const raw = localStorage.getItem('lunartide_data');
    const parsed = raw ? JSON.parse(raw) : null;
    const conversations = parsed?.state?.conversations || [];
    const messages = conversations.flatMap((conversation: { messages?: unknown[] }) => conversation.messages || []);
    return messages.filter((message: { type?: string }) => message.type === 'voice').at(-1) || null;
  });
}

async function expectNoBase64InPersist(page: Page) {
  expect(await page.evaluate(() => {
    for (let index = 0; index < localStorage.length; index++) {
      const value = localStorage.getItem(localStorage.key(index) || '') || '';
      if (value.includes('data:audio/') || value.includes('data:image/')) return localStorage.key(index);
    }
    return null;
  })).toBeNull();
}

async function expectNoHorizontalOverflow(page: Page) {
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
}

async function sendScriptedVoice(page: Page, text: string) {
  await page.getByRole('button', { name: '按住錄音' }).click();
  await expect(page.getByTestId('voice-mode-sheet')).toBeVisible();
  await page.getByRole('menuitem', { name: '文字演繹' }).click();
  await expect(page.getByTestId('scripted-voice-editor')).toBeVisible();
  // Simplified tool panel: no 語氣 option; empty content disables 試聽 + 送出.
  await expect(page.getByTestId('scripted-voice-editor').getByText('語氣')).toHaveCount(0);
  await expect(page.getByTestId('scripted-voice-send')).toBeDisabled();
  await expect(page.getByRole('button', { name: '試聽' })).toBeDisabled();
  // Pet recedes while the voice editor is open.
  expect(await page.evaluate(() => document.body.classList.contains('pet-recede'))).toBe(true);
  await page.getByTestId('scripted-voice-text').fill(text);
  await expect(page.getByTestId('scripted-voice-duration')).not.toContainText('—');
  await expect(page.getByTestId('scripted-voice-send')).toBeEnabled();
  await page.getByTestId('scripted-voice-send').click();
  await expect(page.locator('.chat-voice-bubble.is-scripted').last()).toBeVisible();
  expect(await page.evaluate(() => document.body.classList.contains('pet-recede'))).toBe(false);
}

async function startVideoCall(page: Page) {
  await page.locator('.cw-pill-actions').getByRole('button', { name: '開啟新增選單' }).click();
  await page.getByRole('menuitem', { name: '影片通話' }).click();
  await expect(page).toHaveURL(/\/call$/);
  await expect(page.getByTestId('call-ringing')).toBeVisible();
}

test.describe('Immersive Media Phase 1 — scripted voice', () => {
  test('scripted voice mode: create, persist without audio asset, local playback, reload stability', async ({ page }) => {
    const { consoleErrors, pageErrors } = collectErrors(page);
    await prepareChat(page);

    await expect(page.locator('.chat-voice-recording')).toHaveCount(0);

    await sendScriptedVoice(page, '今晚的潮水很安靜，我想留一句話給你。');
    await expect(page.locator('.chat-voice-bubble.is-scripted .chat-voice-bubble__badge')).toHaveText('演繹');

    const payload = await persistedVoicePayload(page);
    expect(payload.source).toBe('scripted');
    expect(payload.audioAssetId).toBeUndefined();
    expect(payload.textSnapshot).toBe('今晚的潮水很安靜，我想留一句話給你。');
    expect(payload.waveform).toHaveLength(64);
    expect(payload.durationMs).toBeGreaterThan(0);
    expect(payload.voiceSnapshot).toBeTruthy();

    const bubble = page.locator('.chat-voice-bubble.is-scripted').last();
    await expect(bubble).toHaveAttribute('aria-label', /文字演繹語音/);
    const playButton = bubble.getByRole('button', { name: '播放文字演繹語音' });
    await playButton.click();
    await expect(bubble.getByRole('button', { name: '停止文字演繹語音' })).toBeVisible();
    await bubble.getByRole('button', { name: '停止文字演繹語音' }).click();
    await expect(bubble.getByRole('button', { name: '播放文字演繹語音' })).toBeVisible();

    // 「字」captions toggle is gone; 語音轉文本 lives in the message action menu.
    await expect(bubble.getByRole('button', { name: '顯示字幕' })).toHaveCount(0);
    await page.locator('.message-row', { has: bubble }).last().dispatchEvent('contextmenu');
    const toTextAction = page.getByRole('button', { name: '語音轉文本' });
    await expect(toTextAction).toBeVisible();
    await toTextAction.click();
    await expect(bubble.getByTestId('voice-to-text')).toBeVisible();
    await expect(bubble.getByTestId('voice-to-text')).toContainText('今晚的潮水很安靜');
    await bubble.getByRole('button', { name: '收起語音文本' }).click();
    await expect(bubble.getByTestId('voice-to-text')).toHaveCount(0);

    await page.reload();
    await expect(page.locator('.chat-voice-bubble.is-scripted').last()).toBeVisible();
    const reloaded = await persistedVoicePayload(page);
    expect(reloaded.waveform).toEqual(payload.waveform);
    expect(reloaded.audioAssetId).toBeUndefined();

    await expectNoBase64InPersist(page);
    await expectNoHorizontalOverflow(page);
    expect(consoleErrors).toEqual([]);
    expect(pageErrors).toEqual([]);
  });

  test('header cleanup: model pill renders as a pill and does not overlap the context chip; idle shows no recording bar', async ({ page }) => {
    await prepareChat(page);
    const modelPill = page.locator('.cw-model-pill');
    const memoryPill = page.locator('.cw-memory-pill');
    await expect(modelPill).toBeVisible();
    const modelBox = await modelPill.boundingBox();
    const memoryBox = await memoryPill.boundingBox();
    expect(modelBox).toBeTruthy();
    expect(memoryBox).toBeTruthy();
    expect(modelBox!.width).toBeGreaterThan(40);
    expect(modelBox!.x + modelBox!.width).toBeLessThanOrEqual(memoryBox!.x + 1);
    await expect(page.locator('.chat-voice-recording')).toHaveCount(0);
    await expectNoHorizontalOverflow(page);
  });
});

test.describe('Immersive Media Phase 1 — simulated video call', () => {
  test('full desktop call flow: ring, answer, type-to-talk, AI reply, captions, background, minimize, single session, hangup, save transcript', async ({ page }) => {
    const { consoleErrors, pageErrors } = collectErrors(page);
    await prepareChat(page);

    await startVideoCall(page);
    await page.getByTestId('call-answer').click();
    await expect(page.getByTestId('call-page')).toHaveAttribute('data-call-state', 'active', { timeout: 5000 });

    await page.getByTestId('call-transcript-toggle').click();
    await expect(page.getByTestId('call-transcript')).toBeVisible();
    await page.getByTestId('call-text-input').fill('你好，今晚想聊聊月亮');
    await page.getByTestId('call-text-send').click();
    await expect(page.locator('.call-transcript__entry.is-me').last()).toContainText('今晚想聊聊月亮');
    await expect(page.locator('.call-transcript__entry.is-ai').last()).toContainText(/./, { timeout: 6000 });
    const aiEntries = await page.locator('.call-transcript__entry.is-ai').count();
    expect(aiEntries).toBeGreaterThanOrEqual(1);

    await page.getByTestId('call-captions').click();
    await expect(page.getByTestId('call-caption')).toBeVisible();
    await page.getByTestId('call-captions').click();
    await expect(page.getByTestId('call-caption')).toHaveCount(0);

    await page.getByTestId('call-background').click();
    await expect(page.getByTestId('call-media-sheet')).toBeVisible();
    await page.getByTestId('call-bg-dusk').click();
    await expect(page.locator('.call-stage--dusk')).toBeVisible();
    await page.getByRole('button', { name: '關閉通話畫面設定' }).click();

    await page.getByTestId('call-mic').click();
    await expect(page.getByTestId('call-mic')).toHaveAttribute('aria-pressed', 'false');
    await page.getByTestId('call-camera').click();
    await expect(page.getByTestId('call-camera')).toHaveAttribute('aria-pressed', 'false');
    await page.getByTestId('call-camera').click();

    await page.getByTestId('call-minimize').click();
    await expect(page).toHaveURL(/\/chat/);
    await expect(page.getByTestId('call-mini-window')).toBeVisible();

    await page.locator('.cw-pill-actions').getByRole('button', { name: '開啟新增選單' }).click();
    await page.getByRole('menuitem', { name: '影片通話' }).click();
    await expect(page.getByText('已經有一通進行中的通話。')).toBeVisible();

    await page.getByRole('button', { name: '回到通話' }).click();
    await expect(page).toHaveURL(/\/call$/);
    await expect(page.getByTestId('call-page')).toHaveAttribute('data-call-state', 'active');

    await page.getByTestId('call-hangup').click();
    await expect(page.getByTestId('call-end-summary')).toBeVisible();

    await page.getByTestId('call-view-transcript').click();
    await expect(page.getByTestId('call-transcript')).toContainText('今晚想聊聊月亮');

    await page.getByTestId('call-save-journal').click();
    await expect(page.getByTestId('call-save-journal')).toContainText('已保存到手記');
    const journalCount = await page.evaluate(() => {
      const parsed = JSON.parse(localStorage.getItem('lunartide_data') || '{}');
      return (parsed?.state?.journalWorkspaceEntries || []).filter((entry: { tags?: string[] }) => entry.tags?.includes('通話')).length;
    });
    expect(journalCount).toBeGreaterThanOrEqual(1);

    const recordCheck = await page.evaluate(() => {
      const parsed = JSON.parse(localStorage.getItem('lunartide-calls') || '{}');
      const record = parsed?.state?.records?.[0];
      return record ? {
        participants: record.participants.length,
        transcript: record.transcript.length,
        events: record.events.length,
        durationMs: record.durationMs,
      } : null;
    });
    expect(recordCheck).toBeTruthy();
    expect(recordCheck!.participants).toBe(2);
    expect(recordCheck!.transcript).toBeGreaterThanOrEqual(2);
    expect(recordCheck!.events).toBeGreaterThan(0);

    await page.getByTestId('call-close-summary').click();
    await expect(page).toHaveURL(/\/chat/);
    await expect(page.getByTestId('call-mini-window')).toHaveCount(0);

    await expectNoBase64InPersist(page);
    expect(consoleErrors).toEqual([]);
    expect(pageErrors).toEqual([]);
  });

  test('390px call flow: ring, answer, controls, text sheet, hangup — zero horizontal overflow', async ({ page }) => {
    const { consoleErrors, pageErrors } = collectErrors(page);
    await page.setViewportSize({ width: 390, height: 844 });
    await prepareChat(page);

    await startVideoCall(page);
    await expectNoHorizontalOverflow(page);
    await page.getByTestId('call-answer').click();
    await expect(page.getByTestId('call-page')).toHaveAttribute('data-call-state', 'active', { timeout: 5000 });
    await expectNoHorizontalOverflow(page);

    await expect(page.getByTestId('call-mic')).toBeVisible();
    await expect(page.getByTestId('call-hangup')).toBeVisible();

    await page.getByTestId('call-transcript-toggle').click();
    await expect(page.getByTestId('call-side-panel')).toBeVisible();
    await page.getByTestId('call-text-input').fill('手機上也能打字說話');
    await page.getByTestId('call-text-send').click();
    await expect(page.locator('.call-transcript__entry.is-me').last()).toContainText('手機上也能打字說話');
    await expect(page.locator('.call-transcript__entry.is-ai').last()).toContainText(/./, { timeout: 6000 });
    await expectNoHorizontalOverflow(page);

    await page.getByRole('button', { name: '關閉字幕面板' }).click();
    await page.getByTestId('call-hangup').click();
    await expect(page.getByTestId('call-end-summary')).toBeVisible();
    await expectNoHorizontalOverflow(page);
    await page.getByTestId('call-close-summary').click();
    await expect(page).toHaveURL(/\/chat/);

    expect(consoleErrors).toEqual([]);
    expect(pageErrors).toEqual([]);
  });
});
