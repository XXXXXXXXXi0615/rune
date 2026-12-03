import { expect, test, type Page } from '@playwright/test';

async function prepareChat(page: Page) {
  await page.addInitScript(() => {
    sessionStorage.setItem('lunartide_auth_unlocked', 'true');
    localStorage.setItem('lunartide_data', JSON.stringify({ state: { auth: { authEnabled: false, username: '', passwordHash: '', isUnlocked: false } }, version: 0 }));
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

async function holdMic(page: Page, milliseconds = 900) {
  const mic = page.getByRole('button', { name: '按住錄音，左滑取消，上滑鎖定' });
  const box = await mic.boundingBox();
  if (!box) throw new Error('microphone button has no bounding box');
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await expect(page.locator('.chat-voice-recording')).toBeVisible();
  await expect(page.locator('.chat-voice-recording')).not.toHaveAttribute('data-recording-state', 'requesting-permission');
  await page.waitForTimeout(milliseconds);
  return { mic, box };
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

test.describe('Group Chat Presence & Voice Phase 3', () => {
  test('records real fake-device amplitude, persists Blob and plays one voice at a time', async ({ page }) => {
    const consoleErrors: string[] = [];
    const pageErrors: string[] = [];
    page.on('console', (message) => { if (message.type() === 'error') consoleErrors.push(message.text()); });
    page.on('pageerror', (error) => pageErrors.push(String(error)));
    await prepareChat(page);

    await holdMic(page, 1100);
    const liveHeights = await page.locator('.chat-voice-recording__wave i').evaluateAll((bars) => bars.map((bar) => getComputedStyle(bar).height));
    expect(new Set(liveHeights).size).toBeGreaterThan(2);
    await page.mouse.up();
    await expect(page.locator('.chat-voice-bubble')).toHaveCount(1);

    const payload = await persistedVoicePayload(page);
    expect(payload.audioAssetId).toBeTruthy();
    expect(payload.durationMs).toBeGreaterThanOrEqual(600);
    expect(payload.waveform).toHaveLength(64);
    expect(Math.max(...payload.waveform)).toBeGreaterThan(0);
    console.log(JSON.stringify({ durationMs: payload.durationMs, waveformLength: payload.waveform.length, waveformMin: Math.min(...payload.waveform), waveformMax: Math.max(...payload.waveform), uniquePeaks: new Set(payload.waveform).size }));
    expect(await page.evaluate(() => {
      for (let index = 0; index < localStorage.length; index++) {
        const value = localStorage.getItem(localStorage.key(index) || '') || '';
        if (value.includes('data:audio/')) return true;
      }
      return false;
    })).toBe(false);
    expect(await page.evaluate(async (assetId) => new Promise<boolean>((resolve, reject) => {
      const request = indexedDB.open('lunartide-assets', 1);
      request.onerror = () => reject(request.error);
      request.onsuccess = () => {
        const get = request.result.transaction('assets', 'readonly').objectStore('assets').get(assetId);
        get.onsuccess = () => resolve(get.result?.data instanceof Blob && get.result.data.size > 0);
        get.onerror = () => reject(get.error);
      };
    }), payload.audioAssetId)).toBe(true);

    const firstPlay = page.getByRole('button', { name: '播放語音' }).first();
    await firstPlay.click();
    await expect(page.getByRole('button', { name: '暫停語音' }).first()).toBeVisible();
    await page.getByRole('button', { name: '切換播放速度' }).first().click();
    await expect(page.getByRole('button', { name: '切換播放速度' }).first()).toHaveText('1.5×');
    await page.getByRole('button', { name: '切換播放速度' }).first().click();
    await expect(page.getByRole('button', { name: '切換播放速度' }).first()).toHaveText('2×');
    await page.getByRole('button', { name: '暫停語音' }).first().click();

    await holdMic(page, 850);
    await page.mouse.up();
    await expect(page.locator('.chat-voice-bubble')).toHaveCount(2);
    await page.getByRole('button', { name: '播放語音' }).first().click();
    await page.getByRole('button', { name: '播放語音' }).nth(1).click();
    await expect(page.getByRole('button', { name: '播放語音' }).first()).toBeVisible();
    await page.screenshot({ path: 'screenshots/voice-phase3-desktop.png', fullPage: true });

    expect(consoleErrors).toEqual([]);
    expect(pageErrors).toEqual([]);
  });

  test('left swipe cancels and upward swipe locks, pauses, resumes and sends', async ({ page }) => {
    await prepareChat(page);
    const before = await page.locator('.chat-voice-bubble').count();
    const { box } = await holdMic(page, 700);
    await page.mouse.move(box.x - 90, box.y + box.height / 2, { steps: 4 });
    await expect(page.locator('[data-recording-state="cancelling"]')).toContainText('放開取消');
    await page.mouse.up();
    await expect(page.locator('.chat-voice-recording')).toHaveCount(0);
    await expect(page.locator('.chat-voice-bubble')).toHaveCount(before);

    const locked = await holdMic(page, 700);
    await page.mouse.move(locked.box.x + locked.box.width / 2, locked.box.y - 90, { steps: 4 });
    await expect(page.locator('[data-recording-state="locked"]')).toBeVisible();
    await page.mouse.up();
    await expect(page.locator('[data-recording-state="locked"]')).toBeVisible();
    await page.getByRole('button', { name: '暫停', exact: true }).click();
    await expect(page.locator('[data-recording-state="paused"]')).toBeVisible();
    await page.getByRole('button', { name: '繼續', exact: true }).click();
    await page.getByRole('button', { name: '發送', exact: true }).click();
    await expect(page.locator('.chat-voice-bubble')).toHaveCount(before + 1);
  });

  test('permission denial leaves text composer usable and creates no voice message', async ({ page }) => {
    await page.addInitScript(() => {
      Object.defineProperty(navigator, 'mediaDevices', {
        configurable: true,
        value: { getUserMedia: () => Promise.reject(new DOMException('Permission denied', 'NotAllowedError')) },
      });
    });
    await prepareChat(page);
    const mic = page.getByRole('button', { name: '按住錄音，左滑取消，上滑鎖定' });
    await mic.dispatchEvent('pointerdown', { pointerId: 1, clientX: 100, clientY: 100, pointerType: 'mouse' });
    await expect(page.getByText('麥克風權限被拒絕，請在瀏覽器設定中允許後再試。')).toBeVisible();
    await expect(page.locator('.chat-voice-recording')).toHaveCount(0);
    await page.getByRole('textbox', { name: '輸入訊息' }).fill('文字仍然可用');
    await page.getByRole('button', { name: '發送' }).click();
    await expect(page.locator('.message-bubble', { hasText: '文字仍然可用' })).toBeVisible();
    await expect(page.locator('.chat-voice-bubble')).toHaveCount(0);
  });

  test('390px locked recorder and voice bubble do not overflow', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await prepareChat(page);
    const locked = await holdMic(page, 700);
    await page.mouse.move(locked.box.x + locked.box.width / 2, locked.box.y - 90, { steps: 4 });
    await page.mouse.up();
    await expect(page.locator('[data-recording-state="locked"]')).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
    await page.getByRole('button', { name: '發送', exact: true }).click();
    await expect(page.locator('.chat-voice-bubble')).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
    await page.screenshot({ path: 'screenshots/voice-phase3-390.png', fullPage: true });
  });
});
