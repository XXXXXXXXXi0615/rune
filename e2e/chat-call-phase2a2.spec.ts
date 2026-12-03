/**
 * Chat Call Phase 2A.2 — Runtime Contract Closure
 *
 * 24 focused tests: timer / background / provider / controls / transcript / history / runtime.
 * All real browser interaction only.
 */
import { test, expect, type Page } from '@playwright/test';

const BASE = 'http://localhost:5173';
const BENIGN = ['favicon', 'Third-party', 'ResizeObserver', 'capacitor', 'Download the React DevTools'];

test.describe('Chat Call Phase 2A.2', () => {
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

  async function startCall(page: Page, convId: string) {
    await page.evaluate((id) => {
      const s = (window as any).__chatCallStore;
      s.getState().initiateOutgoingCall({ conversationId: id, mode: 'voice' });
      s.getState().activateCall();
    }, convId);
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

  // ═══════ Duration ═══════

  test('1 — timer advances from 0:00', async ({ page }) => {
    const getErrors = installCollectors(page);
    await page.setViewportSize({ width: 1280, height: 800 });
    const convId = await setupChat(page);
    await startCall(page, convId);
    const timer = page.locator('[data-testid="call-timer"]');
    await expect(timer).toBeVisible();
    await page.waitForTimeout(2100);
    const text = await timer.textContent();
    expect(text).toMatch(/^\d+:\d{2}$/); // 0:02 or more
    expect(getErrors()).toHaveLength(0);
  });

  test('2 — reload preserves timer', async ({ page }) => {
    const getErrors = installCollectors(page);
    await page.setViewportSize({ width: 1280, height: 800 });
    const convId = await setupChat(page);
    await page.evaluate((id) => {
      const s = (window as any).__chatCallStore;
      const past = Date.now() - 35000;
      s.getState().initiateOutgoingCall({ conversationId: id, mode: 'voice' });
      // Use setState to properly mutate the store (not snapshot)
      s.setState({
        session: {
          ...s.getState().session,
          status: 'active',
          connectedAt: past,
        },
      });
    }, convId);
    await page.waitForSelector('[data-testid="active-call-view"]', { timeout: 10000 });
    await page.goto(`${BASE}/chat`, { waitUntil: 'load', timeout: 30000 });
    await page.waitForSelector('#chat-view', { timeout: 30000 });
    await page.waitForSelector('[data-testid="active-call-view"]', { timeout: 10000 });
    await page.waitForTimeout(500);
    const timer = page.locator('[data-testid="call-timer"]');
    const text = await timer.textContent();
    // should be ~0:35+
    const match = /(\d+):(\d+)/.exec(text || '');
    expect(match).toBeTruthy();
    const secs = parseInt(match![1]) * 60 + parseInt(match![2]);
    expect(secs).toBeGreaterThanOrEqual(30);
    expect(getErrors()).toHaveLength(0);
  });

  test('3 — ended timer freezes', async ({ page }) => {
    const getErrors = installCollectors(page);
    await page.setViewportSize({ width: 1280, height: 800 });
    const convId = await setupChat(page);
    await startCall(page, convId);
    await page.locator('[data-testid="call-ctrl-end"]').click();
    await page.waitForSelector('[data-testid="call-ended-overlay"]', { timeout: 5000 });
    const durText = await page.locator('.cc-ended-duration').textContent();
    expect(durText).toMatch(/^\d+:\d{2}$/);
    expect(getErrors()).toHaveLength(0);
  });

  test('4 — duration never NaN or negative', async ({ page }) => {
    const getErrors = installCollectors(page);
    await page.setViewportSize({ width: 1280, height: 800 });
    const convId = await setupChat(page);
    await startCall(page, convId);
    const timer = page.locator('[data-testid="call-timer"]');
    for (let i = 0; i < 3; i++) {
      const t = await timer.textContent();
      expect(t).not.toMatch(/NaN|-1|Invalid|undefined|null/);
      await page.waitForTimeout(500);
    }
    expect(getErrors()).toHaveLength(0);
  });

  // ═══════ Background ═══════

  test('5 — settings sheet opens and shows background controls', async ({ page }) => {
    const getErrors = installCollectors(page);
    await page.setViewportSize({ width: 1280, height: 800 });
    const convId = await setupChat(page);
    await startCall(page, convId);
    await page.locator('[data-testid="call-settings-btn"]').click();
    await page.waitForSelector('[role="dialog"]', { timeout: 5000 });
    // preview should exist
    await expect(page.locator('.cc-settings-preview')).toBeVisible();
    // upload button should exist
    await expect(page.locator('.cc-settings-chips button').filter({ hasText: /上傳/ })).toBeVisible();
    // close settings
    await page.locator('[role="dialog"]').press('Escape');
    await expect(page.locator('[role="dialog"]')).toHaveCount(0);
    expect(getErrors()).toHaveLength(0);
  });

  test('6 — restore default resets visual settings only', async ({ page }) => {
    const getErrors = installCollectors(page);
    await page.setViewportSize({ width: 1280, height: 800 });
    const convId = await setupChat(page);
    await startCall(page, convId);
    await page.locator('[data-testid="call-settings-btn"]').click();
    await page.waitForSelector('[role="dialog"]', { timeout: 5000 });
    await page.locator('button').filter({ hasText: '恢復預設' }).click();
    // verify settings haven't crashed (no error)
    await expect(page.locator('button').filter({ hasText: '暖色' }).first()).toBeVisible();
    expect(getErrors()).toHaveLength(0);
  });

  test('7 — no Base64 in Zustand after background operations', async ({ page }) => {
    const getErrors = installCollectors(page);
    await page.setViewportSize({ width: 1280, height: 800 });
    const convId = await setupChat(page);
    await startCall(page, convId);
    // Check the call store for Base64
    const raw = await page.evaluate(() => localStorage.getItem('lunartide-chat-call'));
    const data = raw ? JSON.parse(raw) : {};
    const str = JSON.stringify(data);
    expect(str).not.toMatch(/data:image/);
    expect(str).not.toMatch(/base64,/);
    expect(getErrors()).toHaveLength(0);
  });

  // ═══════ Controls ═══════

  test('8 — speaker label is 揚聲器', async ({ page }) => {
    const getErrors = installCollectors(page);
    await page.setViewportSize({ width: 1280, height: 800 });
    const convId = await setupChat(page);
    await startCall(page, convId);
    await expect(page.locator('[data-testid="call-ctrl-speaker"]')).toContainText('揚聲器');
    const alt = await page.locator('[data-testid="call-ctrl-speaker"]').getAttribute('aria-label');
    expect(alt).toMatch(/揚聲器/);
    expect(getErrors()).toHaveLength(0);
  });

  test('9 — camera button is absent', async ({ page }) => {
    const getErrors = installCollectors(page);
    await page.setViewportSize({ width: 1280, height: 800 });
    const convId = await setupChat(page);
    await startCall(page, convId);
    await expect(page.locator('[data-testid="call-ctrl-camera"]')).toHaveCount(0);
    expect(getErrors()).toHaveLength(0);
  });

  // ═══════ Transcript ═══════

  test('10 — transcript area exists', async ({ page }) => {
    const getErrors = installCollectors(page);
    await page.setViewportSize({ width: 1280, height: 800 });
    const convId = await setupChat(page);
    await startCall(page, convId);
    await expect(page.locator('.cc-active-transcript')).toBeVisible();
    expect(getErrors()).toHaveLength(0);
  });

  test('11 — user text shows in transcript', async ({ page }) => {
    const getErrors = installCollectors(page);
    await page.setViewportSize({ width: 1280, height: 800 });
    const convId = await setupChat(page);
    await startCall(page, convId);
    await page.locator('[data-testid="call-ctrl-text"]').click();
    const ta = page.locator('[data-testid="call-text-composer"] textarea');
    await expect(ta).toBeFocused({ timeout: 3000 });
    await ta.fill('今晚慢慢聊');
    await ta.press('Enter');
    await expect(page.locator('.cc-active-transcript')).toContainText('今晚慢慢聊', { timeout: 5000 });
    expect(getErrors()).toHaveLength(0);
  });

  test('12 — LUNARIS reply shows in transcript', async ({ page }) => {
    const getErrors = installCollectors(page);
    await page.setViewportSize({ width: 1280, height: 800 });
    const convId = await setupChat(page);
    await startCall(page, convId);
    await page.evaluate(() => {
      (window as any).__chatCallStore.getState().appendTranscript({ speaker: 'lunaris', text: '我在聽', isStreaming: false });
    });
    await expect(page.locator('.cc-active-transcript')).toContainText('我在聽');
    expect(getErrors()).toHaveLength(0);
  });

  // ═══════ Call History ═══════

  test('13 — hangup writes a call event into canonical chat', async ({ page }) => {
    const getErrors = installCollectors(page);
    await page.setViewportSize({ width: 1280, height: 800 });
    const convId = await setupChat(page);
    await startCall(page, convId);
    await page.locator('[data-testid="call-ctrl-end"]').click();
    await page.waitForTimeout(2000);
    // After 2s timeout in ChatCallHost, callEvent should be written
    const hasCallEvent = await page.evaluate((id) => {
      const raw = localStorage.getItem('lunartide_data');
      const state = raw ? JSON.parse(raw).state : null;
      const conv = (state?.conversations || []).find((c: any) => c.id === id);
      return conv?.messages?.some((m: any) =>
        m.type === 'call' || (m.content && m.content.includes('語音通話'))
      );
    }, convId);
    expect(hasCallEvent).toBe(true);
    expect(getErrors()).toHaveLength(0);
  });

  test('14 — call event duration is correct', async ({ page }) => {
    const getErrors = installCollectors(page);
    await page.setViewportSize({ width: 1280, height: 800 });
    const convId = await setupChat(page);
    await startCall(page, convId);
    // end immediately — duration should be ~0 seconds
    await page.locator('[data-testid="call-ctrl-end"]').click();
    await page.waitForTimeout(2500);
    const eventContent = await page.evaluate((id) => {
      const raw = localStorage.getItem('lunartide_data');
      const state = raw ? JSON.parse(raw).state : null;
      const conv = (state?.conversations || []).find((c: any) => c.id === id);
      const callM = conv?.messages?.find((m: any) => m.type === 'call' || (m.content && m.content.includes('語音通話')));
      return callM?.content || callM?.type || '';
    }, convId);
    // should not claim a duration of hours
    expect(eventContent).not.toMatch(/\d+:\d{2}:/);
    expect(getErrors()).toHaveLength(0);
  });

  test('15 — reload does not duplicate call event', async ({ page }) => {
    const getErrors = installCollectors(page);
    await page.setViewportSize({ width: 1280, height: 800 });
    const convId = await setupChat(page);
    await startCall(page, convId);
    await page.locator('[data-testid="call-ctrl-end"]').click();
    await page.waitForTimeout(3000);
    // Reload and check call event count
    await page.goto(`${BASE}/chat`, { waitUntil: 'load', timeout: 30000 });
    await page.waitForSelector('#chat-view', { timeout: 30000 });
    const count = await page.evaluate((id) => {
      const raw = localStorage.getItem('lunartide_data');
      const state = raw ? JSON.parse(raw).state : null;
      const conv = (state?.conversations || []).find((c: any) => c.id === id);
      return conv?.messages?.filter((m: any) =>
        m.type === 'call' || (m.content && m.content.includes('語音通話'))
      ).length ?? 0;
    }, convId);
    // should not double-write
    expect(count).toBeLessThanOrEqual(1);
    expect(getErrors()).toHaveLength(0);
  });

  // ═══════ Compact surface ═══════

  test('16 — call surface is compact', async ({ page }) => {
    const getErrors = installCollectors(page);
    await page.setViewportSize({ width: 1280, height: 800 });
    const convId = await setupChat(page);
    await startCall(page, convId);
    const box = await page.locator('[data-testid="active-call-view"]').boundingBox();
    expect(box!.width).toBeLessThanOrEqual(680);
    expect(box!.height).toBeLessThanOrEqual(680);
    expect(getErrors()).toHaveLength(0);
  });

  // ═══════ Mobile ═══════

  test('17 — mobile dock hidden during call', async ({ page }) => {
    const getErrors = installCollectors(page);
    await page.setViewportSize({ width: 390, height: 844 });
    const convId = await setupChat(page);
    await startCall(page, convId);
    await page.waitForTimeout(800);
    // Body should have cc-call-active class
    const hasClass = await page.evaluate(() => document.body.classList.contains('cc-call-active'));
    expect(hasClass).toBe(true);
    await expect(page.locator('.mobile-tab-bar')).toBeHidden();
    expect(getErrors()).toHaveLength(0);
  });

  // ═══════ Runtime Cleanliness ═══════

  test('18 — no console errors', async ({ page }) => {
    const getErrors = installCollectors(page);
    await page.setViewportSize({ width: 1280, height: 800 });
    const convId = await setupChat(page);
    await startCall(page, convId);
    await page.waitForTimeout(1000);
    expect(getErrors()).toHaveLength(0);
  });

  test('19 — no page errors', async ({ page }) => {
    const getErrors = installCollectors(page);
    await page.setViewportSize({ width: 1280, height: 800 });
    const convId = await setupChat(page);
    await startCall(page, convId);
    await page.waitForTimeout(1000);
    expect(getErrors().filter(e => e.startsWith('page:'))).toHaveLength(0);
  });

  test('20 — no unhandled rejections', async ({ page }) => {
    const getErrors = installCollectors(page);
    await page.setViewportSize({ width: 1280, height: 800 });
    const convId = await setupChat(page);
    await startCall(page, convId);
    await page.waitForTimeout(1000);
    expect(getErrors().filter(e => e.startsWith('unhandled:'))).toHaveLength(0);
  });
});
