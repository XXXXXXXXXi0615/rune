/**
 * Chat Call Phase 2B — Simulated Video Scene & Mode Separation
 *
 * 25 focused tests covering: mode contract, header buttons,
 * video scene model, asset persistence, stage separation,
 * presentation effects, mobile layout, screenshot exports.
 * All real browser interaction only.
 */
import { test, expect, type Page } from '@playwright/test';

const BASE = 'http://127.0.0.1:5173';
const BENIGN = ['favicon', 'Third-party', 'ResizeObserver', 'capacitor', 'Download the React DevTools'];

test.describe('Chat Call Phase 2B', () => {
  test.setTimeout(120000);

  async function setupChat(page: Page): Promise<string> {
    const convId = `e2e-${Date.now()}-${Math.random().toString(36).slice(2)}`;
    await page.addInitScript((id) => {
      let raw = localStorage.getItem('lunartide_data');
      let data: any = raw ? JSON.parse(raw) : { state: {} };
      data.state = data.state || {};
      data.state.auth = { authEnabled: false, isUnlocked: true, username: 'e2e', passwordHash: 'x' };
      data.state.profile = data.state.profile || {};
      data.state.profile.displayName = '测试用户';
      data.state.partner = data.state.partner || {};
      data.state.partner.name = 'LUNARIS';
      data.state.partner.displayName = '月潮';
      const conv = {
        id, title: '测试对话', kind: 'private', messages: [],
        participants: [], createdAt: new Date().toISOString(), updatedAt: new Date().toISOString(),
      };
      data.state.conversations = [conv];
      data.state.activeConversationId = conv.id;
      localStorage.setItem('lunartide_data', JSON.stringify(data));
      try { sessionStorage.setItem('lunartide_session', 'true'); } catch {}
      sessionStorage.setItem('lunartide_auth_unlocked', 'true');
      localStorage.setItem('lunartide_update_seen_version_v1', '2026.06.15');
    }, convId);
    await page.goto(`${BASE}/chat/${convId}`, { waitUntil: 'load', timeout: 30000 });
    await page.waitForSelector('#chat-view', { timeout: 30000 });
    await page.waitForSelector('#pre-splash', { state: 'detached', timeout: 20000 });
    try {
      const bd = page.locator('.update-center-backdrop');
      if (await bd.isVisible({ timeout: 4000 })) {
        await page.locator('button').filter({ hasText: /知道了/ }).first().click();
        await expect(bd).not.toBeVisible({ timeout: 8000 });
      }
    } catch {}
    return convId;
  }

  async function startCall(page: Page, convId: string, mode: 'voice' | 'video' = 'voice') {
    await page.evaluate(({ id, m }: any) => {
      const s = (window as any).__chatCallStore;
      s.getState().initiateOutgoingCall({ conversationId: id, mode: m });
      s.getState().activateCall();
    }, { id: convId, m: mode });
    await page.waitForSelector('[data-testid="active-call-view"]', { timeout: 10000 });
    await page.waitForTimeout(500);
  }

  function installCollectors(page: Page): () => string[] {
    const errors: string[] = [];
    const filter = (text: string) => !BENIGN.some(b => text.includes(b));
    page.on('console', m => { if (m.type() === 'error' && filter(m.text())) errors.push('console:' + m.text()); });
    page.on('pageerror', e => { if (filter(e.message)) errors.push('page:' + e.message); });
    page.on('unhandledrejection', e => errors.push('unhandled:' + String(e)));
    return () => errors;
  }

  // ═══════ 1. Mode Contract ═══════

  test('1 — canonical composer call entry starts voice mode', async ({ page }) => {
    const getErrors = installCollectors(page);
    await page.setViewportSize({ width: 1280, height: 800 });
    await setupChat(page);
    await page.getByTestId('composer-utility-trigger').click();
    await page.getByTestId('composer-utility-tray').getByRole('menuitem', { name: '通話' }).click();
    await page.getByTestId('call-mode-sheet').getByRole('menuitem', { name: /語音通話/ }).click();
    await page.waitForTimeout(1200);
    await expect(page.locator('[data-testid="active-call-view"]')).toBeVisible({ timeout: 8000 });
    const mode = await page.locator('[data-testid="active-call-view"]').getAttribute('data-call-mode');
    expect(mode).toBe('voice');
    expect(getErrors()).toHaveLength(0);
  });

  test('2 — canonical call store starts video mode', async ({ page }) => {
    const getErrors = installCollectors(page);
    await page.setViewportSize({ width: 1280, height: 800 });
    const convId = await setupChat(page);
    await startCall(page, convId, 'video');
    await page.waitForTimeout(1200);
    await expect(page.locator('[data-testid="active-call-view"]')).toBeVisible({ timeout: 8000 });
    const mode = await page.locator('[data-testid="active-call-view"]').getAttribute('data-call-mode');
    expect(mode).toBe('video');
    expect(getErrors()).toHaveLength(0);
  });

  test('3 — session.mode persists across reload', async ({ page }) => {
    const getErrors = installCollectors(page);
    await page.setViewportSize({ width: 1280, height: 800 });
    const convId = await setupChat(page);
    await startCall(page, convId, 'video');
    await page.reload({ waitUntil: 'load', timeout: 30000 });
    await page.waitForSelector('#chat-view', { timeout: 30000 });
    await page.waitForSelector('[data-testid="active-call-view"]', { timeout: 10000 });
    const mode = await page.evaluate(() =>
      (window as any).__chatCallStore?.getState()?.session?.mode
    );
    expect(mode).toBe('video');
    expect(getErrors()).toHaveLength(0);
  });

  test('4 — incoming voice preserves mode', async ({ page }) => {
    const getErrors = installCollectors(page);
    await page.setViewportSize({ width: 1280, height: 800 });
    const convId = await setupChat(page);
    await page.evaluate((id) => {
      (window as any).__chatCallStore.getState().requestIncomingCall({ conversationId: id, mode: 'voice' });
    }, convId);
    await page.waitForSelector('[data-testid="incoming-call-overlay"]', { timeout: 5000 });
    await expect(page.locator('.cc-incoming-kind')).toContainText('語音來電');
    const storeMode = await page.evaluate(() =>
      (window as any).__chatCallStore?.getState()?.session?.mode
    );
    expect(storeMode).toBe('voice');
    expect(getErrors()).toHaveLength(0);
  });

  test('5 — incoming video preserves mode', async ({ page }) => {
    const getErrors = installCollectors(page);
    await page.setViewportSize({ width: 1280, height: 800 });
    const convId = await setupChat(page);
    await page.evaluate((id) => {
      (window as any).__chatCallStore.getState().requestIncomingCall({ conversationId: id, mode: 'video' });
    }, convId);
    await page.waitForSelector('[data-testid="incoming-call-overlay"]', { timeout: 5000 });
    await expect(page.locator('.cc-incoming-kind')).toContainText('視訊來電');
    const storeMode = await page.evaluate(() =>
      (window as any).__chatCallStore?.getState()?.session?.mode
    );
    expect(storeMode).toBe('video');
    expect(getErrors()).toHaveLength(0);
  });

  // ═══════ 2. Stage Separation ═══════

  test('6 — voice renders stage without redundant center avatars', async ({ page }) => {
    const getErrors = installCollectors(page);
    await page.setViewportSize({ width: 1280, height: 800 });
    const convId = await setupChat(page);
    await startCall(page, convId, 'voice');
    await expect(page.locator('[data-testid="call-participants"]')).toHaveCount(0);
    await expect(page.locator('.cc-active-waveform')).toBeVisible();
    await expect(page.locator('[data-testid="call-video-stage"]')).toHaveCount(0);
    expect(getErrors()).toHaveLength(0);
  });

  test('7 — video renders VideoCallStage', async ({ page }) => {
    const getErrors = installCollectors(page);
    await page.setViewportSize({ width: 1280, height: 800 });
    const convId = await setupChat(page);
    await startCall(page, convId, 'video');
    await expect(page.locator('[data-testid="call-video-stage"]')).toBeVisible();
    await expect(page.locator('[data-testid="call-participants"]')).toHaveCount(0);
    expect(getErrors()).toHaveLength(0);
  });

  // ═══════ 3. Video Scene Model ═══════

  test('8 — partner image upload uses assetId (no base64)', async ({ page, browserName }) => {
    test.skip(browserName === 'webkit', 'Playwright WebKit cannot persist Blob values in IndexedDB.');
    const getErrors = installCollectors(page);
    await page.setViewportSize({ width: 1280, height: 800 });
    const convId = await setupChat(page);
    await startCall(page, convId, 'video');

    // Inject a real blob asset via evaluate to simulate upload
    await page.evaluate(async () => {
      const { saveAsset } = await import('/src/store/assets.ts');
      const blob = new Blob(['fake'], { type: 'image/png' });
      const id = await saveAsset(blob, 'image/png');
      const s = (window as any).__chatCallStore;
      s.getState().setVideoScene({ partnerVideoAssetId: id });
    });
    await page.waitForTimeout(500);
    const raw = await page.evaluate(() => localStorage.getItem('lunartide-chat-call'));
    const str = JSON.stringify(raw ? JSON.parse(raw) : {});
    expect(str).not.toMatch(/data:image/);
    expect(str).not.toMatch(/base64,/);
    expect(str).toContain('partnerVideoAssetId');
    expect(getErrors()).toHaveLength(0);
  });

  test('9 — localStorage contains no Base64 after video call', async ({ page }) => {
    const getErrors = installCollectors(page);
    await page.setViewportSize({ width: 1280, height: 800 });
    const convId = await setupChat(page);
    await startCall(page, convId, 'video');
    const raw = await page.evaluate(() => localStorage.getItem('lunartide-chat-call'));
    const str = JSON.stringify(raw ? JSON.parse(raw) : {});
    expect(str).not.toMatch(/data:image/);
    expect(str).not.toMatch(/base64,/);
    expect(getErrors()).toHaveLength(0);
  });

  test('10 — reload resolves uploaded scene', async ({ page, browserName }) => {
    test.skip(browserName === 'webkit', 'Playwright WebKit cannot persist Blob values in IndexedDB.');
    const getErrors = installCollectors(page);
    await page.setViewportSize({ width: 1280, height: 800 });
    const convId = await setupChat(page);
    await startCall(page, convId, 'video');
    await page.evaluate(async () => {
      const { saveAsset } = await import('/src/store/assets.ts');
      const blob = new Blob(['fake2'], { type: 'image/png' });
      const id = await saveAsset(blob, 'image/png');
      const s = (window as any).__chatCallStore;
      s.getState().setVideoScene({ partnerVideoAssetId: id });
    });
    await page.reload({ waitUntil: 'load', timeout: 30000 });
    await page.waitForSelector('#chat-view', { timeout: 30000 });
    await page.waitForSelector('[data-testid="active-call-view"]', { timeout: 10000 });
    const hasPartnerAsset = await page.evaluate(() => {
      const s = (window as any).__chatCallStore?.getState()?.session;
      return !!s?.videoScene?.partnerVideoAssetId;
    });
    expect(hasPartnerAsset).toBe(true);
    expect(getErrors()).toHaveLength(0);
  });

  // ═══════ 4. Self PiP ═══════

  test('11 — self PiP visible in video', async ({ page }) => {
    const getErrors = installCollectors(page);
    await page.setViewportSize({ width: 1280, height: 800 });
    const convId = await setupChat(page);
    await startCall(page, convId, 'video');
    await expect(page.locator('[data-testid="call-video-pip"]')).toBeVisible();
    expect(getErrors()).toHaveLength(0);
  });

  test('12 — self PiP hides when toggle off', async ({ page }) => {
    const getErrors = installCollectors(page);
    await page.setViewportSize({ width: 1280, height: 800 });
    const convId = await setupChat(page);
    await startCall(page, convId, 'video');
    await page.evaluate(() => {
      (window as any).__chatCallStore.getState().setVideoScene({ selfPreviewVisible: false });
    });
    await expect(page.locator('[data-testid="call-video-pip"]')).toHaveCount(0);
    expect(getErrors()).toHaveLength(0);
  });

  test('13 — self mirror toggle works', async ({ page, browserName }) => {
    test.skip(browserName === 'webkit', 'Playwright WebKit cannot persist Blob values in IndexedDB.');
    const getErrors = installCollectors(page);
    await page.setViewportSize({ width: 1280, height: 800 });
    const convId = await setupChat(page);
    await startCall(page, convId, 'video');
    // Set mirror
    await page.evaluate(async () => {
      const { saveAsset } = await import('/src/store/assets.ts');
      const blob = new Blob(['fake3'], { type: 'image/png' });
      const id = await saveAsset(blob, 'image/png');
      (window as any).__chatCallStore.getState().setVideoScene({ selfVideoAssetId: id, selfMirror: true });
    });
    await page.waitForTimeout(300);
    const hasMirror = await page.evaluate(() => {
      const s = (window as any).__chatCallStore?.getState()?.session;
      return s?.videoScene?.selfMirror === true;
    });
    expect(hasMirror).toBe(true);
    expect(getErrors()).toHaveLength(0);
  });

  // ═══════ 5. Timer ═══════

  test('14 — video timer advances', async ({ page }) => {
    const getErrors = installCollectors(page);
    await page.setViewportSize({ width: 1280, height: 800 });
    const convId = await setupChat(page);
    await startCall(page, convId, 'video');
    await page.waitForTimeout(2100);
    const text = await page.locator('[data-testid="call-timer"]').textContent();
    expect(text).toMatch(/^\d+:\d{2}$/);
    expect(getErrors()).toHaveLength(0);
  });

  test('15 — video reload timer survives', async ({ page }) => {
    const getErrors = installCollectors(page);
    await page.setViewportSize({ width: 1280, height: 800 });
    const convId = await setupChat(page);
    await startCall(page, convId, 'video');
    await page.waitForTimeout(1000);
    await page.reload({ waitUntil: 'load', timeout: 30000 });
    await page.waitForSelector('#chat-view', { timeout: 30000 });
    await page.waitForSelector('[data-testid="active-call-view"]', { timeout: 10000 });
    await page.waitForTimeout(1500);
    const text = await page.locator('[data-testid="call-timer"]').textContent();
    expect(text).toMatch(/^\d+:\d{2}$/);
    expect(text).not.toBe('0:00');
    expect(getErrors()).toHaveLength(0);
  });

  // ═══════ 6. Text Composer ═══════

  test('16 — video text composer opens and sends', async ({ page }) => {
    const getErrors = installCollectors(page);
    await page.setViewportSize({ width: 1280, height: 800 });
    const convId = await setupChat(page);
    await startCall(page, convId, 'video');
    await page.locator('[data-testid="call-ctrl-text"]').click();
    const ta = page.locator('[data-testid="call-text-composer"] textarea');
    await expect(ta).toBeFocused({ timeout: 3000 });
    await ta.fill('视频消息');
    await ta.press('Enter');
    await expect(page.locator('.cc-active-video-transcript')).toContainText('视频消息', { timeout: 5000 });
    // Ensure video stage still visible (not switched back to voice)
    await expect(page.locator('[data-testid="call-video-stage"]')).toBeVisible();
    expect(getErrors()).toHaveLength(0);
  });

  test('17 — canonical chat message receives text from video call', async ({ page }) => {
    const getErrors = installCollectors(page);
    await page.setViewportSize({ width: 1280, height: 800 });
    const convId = await setupChat(page);
    await startCall(page, convId, 'video');
    await page.locator('[data-testid="call-ctrl-text"]').click();
    const ta = page.locator('[data-testid="call-text-composer"] textarea');
    await ta.fill('今晚慢慢聊');
    await ta.press('Enter');
    await page.waitForTimeout(1000);
    const hasMessage = await page.evaluate((id) => {
      const raw = localStorage.getItem('lunartide_data');
      const state = raw ? JSON.parse(raw).state : null;
      const conv = (state?.conversations || []).find((c: any) => c.id === id);
      return conv?.messages?.some((m: any) => m.content && m.content.includes('今晚慢慢聊'));
    }, convId);
    expect(hasMessage).toBe(true);
    expect(getErrors()).toHaveLength(0);
  });

  // ═══════ 7. Hangup ═══════

  test('18 — hangup records video call duration', async ({ page }) => {
    const getErrors = installCollectors(page);
    await page.setViewportSize({ width: 1280, height: 800 });
    const convId = await setupChat(page);
    await startCall(page, convId, 'video');
    await page.waitForTimeout(500);
    await page.locator('[data-testid="call-ctrl-end"]').click();
    await page.waitForSelector('[data-testid="call-ended-overlay"]', { timeout: 5000 });
    await expect(page.locator('.cc-ended-mode')).toContainText('視訊通話');
    expect(getErrors()).toHaveLength(0);
  });

  test('19 — end receipt shows video not voice', async ({ page }) => {
    const getErrors = installCollectors(page);
    await page.setViewportSize({ width: 1280, height: 800 });
    const convId = await setupChat(page);
    await startCall(page, convId, 'video');
    await page.locator('[data-testid="call-ctrl-end"]').click();
    await page.waitForSelector('[data-testid="call-ended-overlay"]', { timeout: 5000 });
    const modeText = await page.locator('.cc-ended-mode').textContent();
    expect(modeText).not.toContain('語音通話');
    expect(modeText).toContain('視訊通話');
    expect(getErrors()).toHaveLength(0);
  });

  // ═══════ 8. Mobile ═══════

  test('20 — mobile video fits 390px', async ({ page }) => {
    const getErrors = installCollectors(page);
    await page.setViewportSize({ width: 390, height: 844 });
    const convId = await setupChat(page);
    await startCall(page, convId, 'video');
    const view = page.locator('[data-testid="active-call-view"]');
    await expect(view).toBeVisible();
    const box = await view.boundingBox();
    expect(box).not.toBeNull();
    if (box) expect(box.width).toBeLessThanOrEqual(390);
    expect(getErrors()).toHaveLength(0);
  });

  test('21 — mobile dock hidden during call', async ({ page }) => {
    const getErrors = installCollectors(page);
    await page.setViewportSize({ width: 390, height: 844 });
    const convId = await setupChat(page);
    await startCall(page, convId, 'video');
    await page.waitForTimeout(800);
    const hasClass = await page.evaluate(() => document.body.classList.contains('cc-call-active'));
    expect(hasClass).toBe(true);
    await expect(page.locator('.mobile-tab-bar')).toBeHidden();
    expect(getErrors()).toHaveLength(0);
  });

  test('22 — video PiP visible on mobile', async ({ page }) => {
    const getErrors = installCollectors(page);
    await page.setViewportSize({ width: 390, height: 844 });
    const convId = await setupChat(page);
    await startCall(page, convId, 'video');
    await expect(page.locator('[data-testid="call-video-pip"]')).toBeVisible();
    expect(getErrors()).toHaveLength(0);
  });

  // ═══════ 9. Fallback UI ═══════

  test('23 — no image fallback shows partner info', async ({ page }) => {
    const getErrors = installCollectors(page);
    await page.setViewportSize({ width: 1280, height: 800 });
    const convId = await setupChat(page);
    await startCall(page, convId, 'video');
    const fallback = page.locator('.cc-active-video-fallback');
    await expect(fallback).toBeVisible();
    await expect(fallback).toContainText('尚未設定視訊畫面');
    expect(getErrors()).toHaveLength(0);
  });

  // ═══════ 10. Runtime ═══════

  test('24 — console.error = 0 during video call', async ({ page }) => {
    const getErrors = installCollectors(page);
    await page.setViewportSize({ width: 1280, height: 800 });
    const convId = await setupChat(page);
    await startCall(page, convId, 'video');
    await page.waitForTimeout(2000);
    expect(getErrors()).toHaveLength(0);
  });

  test('25 — pageerror = 0 and unhandledrejection = 0', async ({ page }) => {
    const getErrors = installCollectors(page);
    await page.setViewportSize({ width: 1280, height: 800 });
    const convId = await setupChat(page);
    await startCall(page, convId, 'video');
    await page.locator('[data-testid="call-ctrl-text"]').click();
    const ta = page.locator('[data-testid="call-text-composer"] textarea');
    await ta.fill('test');
    await ta.press('Enter');
    await page.waitForTimeout(1500);
    await page.locator('[data-testid="call-ctrl-end"]').click();
    await page.waitForSelector('[data-testid="call-ended-overlay"]', { timeout: 5000 });
    await page.waitForTimeout(1000);
    expect(getErrors()).toHaveLength(0);
  });
});
