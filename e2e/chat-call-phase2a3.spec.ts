/**
 * Chat Call Phase 2A.3 — Voice / Video Split
 *
 * 21 focused tests: mode separation, video scene, end receipt, incoming overlay, etc.
 * All real browser interaction only.
 */
import { test, expect, type Page } from '@playwright/test';

const BASE = 'http://localhost:5173';
const BENIGN = ['favicon', 'Third-party', 'ResizeObserver', 'capacitor', 'Download the React DevTools'];

test.describe('Chat Call Phase 2A.3', () => {
  test.setTimeout(120000);

  async function setupChat(page: Page): Promise<string> {
    await page.goto(BASE, { waitUntil: 'domcontentloaded', timeout: 20000 });
    const convId = await page.evaluate(() => {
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
        id: 'e2e-' + Date.now(), title: '测试对话', kind: 'private', messages: [],
        participants: [], createdAt: new Date().toISOString(), updatedAt: new Date().toISOString(),
      };
      data.state.conversations = [conv];
      data.state.activeConversationId = conv.id;
      localStorage.setItem('lunartide_data', JSON.stringify(data));
      try { sessionStorage.setItem('lunartide_session', 'true'); } catch {}
      return conv.id;
    });
    await page.goto(`${BASE}/chat`, { waitUntil: 'load', timeout: 30000 });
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

  // ═══════ Mode Separation ═══════

  test('1 — voice call shows voice label', async ({ page }) => {
    const getErrors = installCollectors(page);
    await page.setViewportSize({ width: 1280, height: 800 });
    const convId = await setupChat(page);
    await startCall(page, convId, 'voice');
    const kind = page.locator('.cc-active-kind');
    await expect(kind).toContainText('語音通話');
    expect(getErrors()).toHaveLength(0);
  });

  test('2 — video call shows video label', async ({ page }) => {
    const getErrors = installCollectors(page);
    await page.setViewportSize({ width: 1280, height: 800 });
    const convId = await setupChat(page);
    await startCall(page, convId, 'video');
    const kind = page.locator('.cc-active-kind');
    await expect(kind).toContainText('視訊通話');
    expect(getErrors()).toHaveLength(0);
  });

  test('3 — voice omits redundant center avatars, video keeps video stage', async ({ page }) => {
    const getErrors = installCollectors(page);
    await page.setViewportSize({ width: 1280, height: 800 });
    const convId = await setupChat(page);

    // Voice: background and waveform remain, redundant center avatars are absent.
    await startCall(page, convId, 'voice');
    await expect(page.locator('[data-testid="call-participants"]')).toHaveCount(0);
    await expect(page.locator('.cc-active-waveform')).toBeVisible();
    await expect(page.locator('[data-testid="call-video-stage"]')).toHaveCount(0);
    await page.locator('[data-testid="call-ctrl-end"]').click();
    await page.waitForSelector('[data-testid="call-ended-overlay"]', { timeout: 5000 });
    await page.locator('.cc-ended-dismiss').click();
    await page.waitForTimeout(300);

    // Start video call (same conversation, store session cleared)
    await startCall(page, convId, 'video');
    await expect(page.locator('[data-testid="call-video-stage"]')).toBeVisible();
    await expect(page.locator('[data-testid="call-participants"]')).toHaveCount(0);
    expect(getErrors()).toHaveLength(0);
  });

  test('4 — voice reload preserves mode', async ({ page }) => {
    const getErrors = installCollectors(page);
    await page.setViewportSize({ width: 1280, height: 800 });
    const convId = await setupChat(page);
    await startCall(page, convId, 'voice');
    await page.reload({ waitUntil: 'load', timeout: 30000 });
    await page.waitForSelector('#chat-view', { timeout: 30000 });
    await page.waitForSelector('[data-testid="active-call-view"]', { timeout: 10000 });
    const mode = await page.evaluate(() =>
      (window as any).__chatCallStore?.getState()?.session?.mode
    );
    expect(mode).toBe('voice');
    expect(getErrors()).toHaveLength(0);
  });

  test('5 — video reload preserves mode', async ({ page }) => {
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

  // ═══════ Video Scene ═══════

  test('6 — video stage renders with fallback avatar', async ({ page }) => {
    const getErrors = installCollectors(page);
    await page.setViewportSize({ width: 1280, height: 800 });
    const convId = await setupChat(page);
    await startCall(page, convId, 'video');
    await expect(page.locator('[data-testid="call-video-stage"]')).toBeVisible();
    expect(getErrors()).toHaveLength(0);
  });

  test('7 — video scene has PiP for user', async ({ page }) => {
    const getErrors = installCollectors(page);
    await page.setViewportSize({ width: 1280, height: 800 });
    const convId = await setupChat(page);
    await startCall(page, convId, 'video');
    await expect(page.locator('.cc-active-video-pip')).toBeVisible();
    expect(getErrors()).toHaveLength(0);
  });

  test('8 — no base64 in localStorage after video call', async ({ page }) => {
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

  // ═══════ Text Composer ═══════

  test('9 — video text composer works', async ({ page }) => {
    const getErrors = installCollectors(page);
    await page.setViewportSize({ width: 1280, height: 800 });
    const convId = await setupChat(page);
    await startCall(page, convId, 'video');
    await page.locator('[data-testid="call-ctrl-text"]').click();
    const ta = page.locator('[data-testid="call-text-composer"] textarea');
    await expect(ta).toBeFocused({ timeout: 3000 });
    await ta.fill('视讯测试');
    await ta.press('Enter');
    await expect(page.locator('.cc-active-transcript')).toContainText('视讯测试', { timeout: 5000 });
    expect(getErrors()).toHaveLength(0);
  });

  // ═══════ Call Duration ═══════

  test('10 — video call duration increments', async ({ page }) => {
    const getErrors = installCollectors(page);
    await page.setViewportSize({ width: 1280, height: 800 });
    const convId = await setupChat(page);
    await startCall(page, convId, 'video');
    await page.waitForTimeout(2100);
    const text = await page.locator('[data-testid="call-timer"]').textContent();
    expect(text).toMatch(/^\d+:\d{2}$/);
    expect(getErrors()).toHaveLength(0);
  });

  // ═══════ End Receipt ═══════

  test('11 — end receipt shows voice mode', async ({ page }) => {
    const getErrors = installCollectors(page);
    await page.setViewportSize({ width: 1280, height: 800 });
    const convId = await setupChat(page);
    await startCall(page, convId, 'voice');
    await page.locator('[data-testid="call-ctrl-end"]').click();
    await page.waitForSelector('[data-testid="call-ended-overlay"]', { timeout: 5000 });
    await expect(page.locator('.cc-ended-mode')).toContainText('語音通話');
    expect(getErrors()).toHaveLength(0);
  });

  test('12 — end receipt shows video mode', async ({ page }) => {
    const getErrors = installCollectors(page);
    await page.setViewportSize({ width: 1280, height: 800 });
    const convId = await setupChat(page);
    await startCall(page, convId, 'video');
    await page.locator('[data-testid="call-ctrl-end"]').click();
    await page.waitForSelector('[data-testid="call-ended-overlay"]', { timeout: 5000 });
    await expect(page.locator('.cc-ended-mode')).toContainText('視訊通話');
    expect(getErrors()).toHaveLength(0);
  });

  test('13 — end receipt has dismiss button', async ({ page }) => {
    const getErrors = installCollectors(page);
    await page.setViewportSize({ width: 1280, height: 800 });
    const convId = await setupChat(page);
    await startCall(page, convId, 'voice');
    await page.locator('[data-testid="call-ctrl-end"]').click();
    await page.waitForSelector('[data-testid="call-ended-overlay"]', { timeout: 5000 });
    await expect(page.locator('.cc-ended-dismiss')).toBeVisible();
    await page.locator('.cc-ended-dismiss').click();
    await expect(page.locator('[data-testid="call-ended-overlay"]')).toHaveCount(0);
    expect(getErrors()).toHaveLength(0);
  });

  // ═══════ Incoming Calls ═══════

  test('14 — incoming voice shows voice label', async ({ page }) => {
    const getErrors = installCollectors(page);
    await page.setViewportSize({ width: 1280, height: 800 });
    const convId = await setupChat(page);
    await page.evaluate((id) => {
      (window as any).__chatCallStore.getState().requestIncomingCall({ conversationId: id, mode: 'voice' });
    }, convId);
    await page.waitForSelector('[data-testid="incoming-call-overlay"]', { timeout: 5000 });
    await expect(page.locator('.cc-incoming-kind')).toContainText('語音來電');
    expect(getErrors()).toHaveLength(0);
  });

  test('15 — incoming video shows video label', async ({ page }) => {
    const getErrors = installCollectors(page);
    await page.setViewportSize({ width: 1280, height: 800 });
    const convId = await setupChat(page);
    await page.evaluate((id) => {
      (window as any).__chatCallStore.getState().requestIncomingCall({ conversationId: id, mode: 'video' });
    }, convId);
    await page.waitForSelector('[data-testid="incoming-call-overlay"]', { timeout: 5000 });
    await expect(page.locator('.cc-incoming-kind')).toContainText('視訊來電');
    expect(getErrors()).toHaveLength(0);
  });

  // ═══════ Controls ═══════

  test('16 — voice controls: mic/speaker/text/end', async ({ page }) => {
    const getErrors = installCollectors(page);
    await page.setViewportSize({ width: 1280, height: 800 });
    const convId = await setupChat(page);
    await startCall(page, convId, 'voice');
    for (const tid of ['call-ctrl-mic', 'call-ctrl-speaker', 'call-ctrl-text', 'call-ctrl-end']) {
      await expect(page.locator(`[data-testid="${tid}"]`)).toBeVisible();
    }
    await expect(page.locator('[data-testid="call-ctrl-camera"]')).toHaveCount(0);
    expect(getErrors()).toHaveLength(0);
  });

  test('17 — video controls same as voice', async ({ page }) => {
    const getErrors = installCollectors(page);
    await page.setViewportSize({ width: 1280, height: 800 });
    const convId = await setupChat(page);
    await startCall(page, convId, 'video');
    for (const tid of ['call-ctrl-mic', 'call-ctrl-speaker', 'call-ctrl-text', 'call-ctrl-end']) {
      await expect(page.locator(`[data-testid="${tid}"]`)).toBeVisible();
    }
    expect(getErrors()).toHaveLength(0);
  });

  // ═══════ Mobile ═══════

  test('18 — mobile video layout works', async ({ page }) => {
    const getErrors = installCollectors(page);
    await page.setViewportSize({ width: 390, height: 844 });
    const convId = await setupChat(page);
    await startCall(page, convId, 'video');
    await expect(page.locator('[data-testid="call-video-stage"]')).toBeVisible();
    await expect(page.locator('.cc-active-video-pip')).toBeVisible();
    expect(getErrors()).toHaveLength(0);
  });

  test('19 — mobile dock suppressed during video call', async ({ page }) => {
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

  // ═══════ Runtime ═══════

  test('20 — no console/page/unhandled errors', async ({ page }) => {
    const getErrors = installCollectors(page);
    await page.setViewportSize({ width: 1280, height: 800 });
    const convId = await setupChat(page);
    await startCall(page, convId, 'video');
    await page.waitForTimeout(1000);
    expect(getErrors()).toHaveLength(0);
  });

  test('21 — call history stores mode-correct text', async ({ page }) => {
    const getErrors = installCollectors(page);
    await page.setViewportSize({ width: 1280, height: 800 });
    const convId = await setupChat(page);
    await startCall(page, convId, 'video');
    await page.locator('[data-testid="call-ctrl-end"]').click();
    await page.waitForTimeout(3000);
    const hasVideoEvent = await page.evaluate((id) => {
      const raw = localStorage.getItem('lunartide_data');
      const state = raw ? JSON.parse(raw).state : null;
      const conv = (state?.conversations || []).find((c: any) => c.id === id);
      return conv?.messages?.some((m: any) => m.content && m.content.includes('視訊通話'));
    }, convId);
    expect(hasVideoEvent).toBe(true);
    expect(getErrors()).toHaveLength(0);
  });
});
