/**
 * Chat Call Phase 2A.1B — Interaction Closure
 *
 * All tests use ONLY real browser interaction (click / focus / fill / keyboard).
 * No jsClick, no force:true, no evaluate-click workarounds.
 */
import { test, expect, type Page } from '@playwright/test';

const BASE = 'http://localhost:5173';

const BENIGN = [
  'favicon',
  'Third-party',
  'ResizeObserver',
  'capacitor',
  'Download the React DevTools',
];

test.describe('Chat Call Phase 2A.1B', () => {
  test.setTimeout(120000);

  /** One-shot per-test setup: bypass auth, create conversation, navigate to /chat,
   *  and wait for the boot splash + update center to fully resolve. */
  async function setupChat(page: Page): Promise<string> {
    // 1. Seed localStorage (auth bypass, conversation) on the root page.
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
        id: 'e2e-' + Date.now(),
        title: '测试对话',
        kind: 'private',
        messages: [],
        participants: [],
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      };
      data.state.conversations = [conv];
      data.state.activeConversationId = conv.id;
      localStorage.setItem('lunartide_data', JSON.stringify(data));
      try { sessionStorage.setItem('lunartide_session', 'true'); } catch {}
      return conv.id;
    });

    // 2. Navigate to /chat — boot splash lifecycle starts over.
    await page.goto(`${BASE}/chat`, { waitUntil: 'load', timeout: 30000 });
    await page.waitForSelector('#chat-view', { timeout: 30000 });

    // 3. Wait for boot-splash to be removed from DOM.
    //    While #pre-splash exists it covers the viewport (z-index 9999) and #root carries
    //    [inert], silently blocking element.focus() for every descendant.
    await page.waitForSelector('#pre-splash', { state: 'detached', timeout: 20000 });

    // 4. Dismiss Update Center if it rendered.
    try {
      const backdrop = page.locator('.update-center-backdrop');
      if (await backdrop.isVisible({ timeout: 4000 })) {
        const dismissBtn = page.locator('button').filter({ hasText: /知道了/ }).first();
        if (await dismissBtn.isVisible({ timeout: 3000 })) {
          await dismissBtn.click();
          await expect(backdrop).not.toBeVisible({ timeout: 8000 });
        }
      }
    } catch {}

    return convId;
  }

  /** Drive the store into an active call for a given conversation. */
  async function startCall(page: Page, convId: string): Promise<void> {
    await page.evaluate((id) => {
      const store = (window as any).__chatCallStore;
      store.getState().initiateOutgoingCall({ conversationId: id, mode: 'voice' });
      store.getState().activateCall();
    }, convId);
    await page.waitForSelector('[data-testid="active-call-view"]', { timeout: 10000 });
    await page.waitForTimeout(300);
  }

  // ── Error collectors ──
  function installCollectors(page: Page): () => string[] {
    const errors: string[] = [];
    const filter = (text: string) => !BENIGN.some((b) => text.includes(b));
    page.on('console', (msg) => { if (msg.type() === 'error' && filter(msg.text())) errors.push('console:' + msg.text()); });
    page.on('pageerror', (err) => { if (filter(err.message)) errors.push('page:' + err.message); });
    page.on('unhandledrejection', (ev) => { errors.push('unhandled:' + String(ev)); });
    return () => errors;
  }

  // ═══════════════════════════════════════════════
  //  Phase 2A.1B — Real Interaction Tests
  // ═══════════════════════════════════════════════

  // 1. Dismissed overlay no longer intercepts pointer
  test('1 — dismissed overlay no longer intercepts pointer', async ({ page }) => {
    const getErrors = installCollectors(page);
    await page.setViewportSize({ width: 1280, height: 800 });
    const convId = await setupChat(page);
    await startCall(page, convId);

    // Click the text button — this opens the composer.
    const textBtn = page.locator('[data-testid="call-ctrl-text"]');
    await page.locator('[data-testid="call-ctrl-text"]').click();
    const composer = page.locator('[data-testid="call-text-composer"]');
    await expect(composer).toBeVisible({ timeout: 5000 });

    const ta = page.locator('[data-testid="call-text-composer"] textarea');
    await expect(ta).toBeVisible({ timeout: 3000 });
    await expect(ta).toBeFocused({ timeout: 3000 });
    // Verify the textarea itself is the hit target at its center.
    const topEl = await ta.evaluate((el) => {
      const r = el.getBoundingClientRect();
      const cx = r.x + r.width / 2;
      const cy = r.y + r.height / 2;
      return document.elementFromPoint(cx, cy)?.tagName ?? 'null';
    });
    // Should be TEXTAREA (or its parent FORM which contains it)
    expect(['TEXTAREA', 'FORM']).toContain(topEl);
    expect(getErrors()).toHaveLength(0);
  });

  // 2. Text button real click opens composer
  test('2 — text button real click opens composer', async ({ page }) => {
    const getErrors = installCollectors(page);
    await page.setViewportSize({ width: 1280, height: 800 });
    const convId = await setupChat(page);
    await startCall(page, convId);

    await expect(page.locator('[data-testid="call-text-composer"]')).toHaveCount(0);

    const textBtn = page.locator('[data-testid="call-ctrl-text"]');
    await textBtn.click();
    await expect(page.locator('[data-testid="call-text-composer"]')).toBeVisible({ timeout: 3000 });
    await expect(page.locator('[data-testid="call-text-send"]')).toBeVisible();
    expect(getErrors()).toHaveLength(0);
  });

  // 3. Textarea receives auto-focus on open
  test('3 — textarea receives auto-focus', async ({ page }) => {
    const getErrors = installCollectors(page);
    await page.setViewportSize({ width: 1280, height: 800 });
    const convId = await setupChat(page);
    await startCall(page, convId);

    const textBtn = page.locator('[data-testid="call-ctrl-text"]');
    await textBtn.click();
    const ta = page.locator('[data-testid="call-text-composer"] textarea');
    await expect(ta).toBeVisible({ timeout: 3000 });
    await expect(ta).toBeFocused({ timeout: 3000 });
    expect(getErrors()).toHaveLength(0);
  });

  // 4. Textarea receives manual mouse focus
  test('4 — textarea receives mouse focus', async ({ page }) => {
    const getErrors = installCollectors(page);
    await page.setViewportSize({ width: 1280, height: 800 });
    const convId = await setupChat(page);
    await startCall(page, convId);

    // Open then close to clear auto-focus state
    await page.locator('[data-testid="call-ctrl-text"]').click();
    await page.locator('[data-testid="call-text-composer"] textarea').press('Escape');
    await page.waitForTimeout(200);

    // Now click text button again and then manually click the textarea
    await page.locator('[data-testid="call-ctrl-text"]').click();
    const ta = page.locator('[data-testid="call-text-composer"] textarea');
    await expect(ta).toBeVisible({ timeout: 3000 });
    await ta.click();
    // After manual click, it should be focused
    await expect(ta).toBeFocused({ timeout: 2000 });
    expect(getErrors()).toHaveLength(0);
  });

  // 5. Keyboard typing works
  test('5 — keyboard typing works', async ({ page }) => {
    const getErrors = installCollectors(page);
    await page.setViewportSize({ width: 1280, height: 800 });
    const convId = await setupChat(page);
    await startCall(page, convId);

    await page.locator('[data-testid="call-ctrl-text"]').click();
    const ta = page.locator('[data-testid="call-text-composer"] textarea');
    await expect(ta).toBeFocused({ timeout: 3000 });
    await ta.fill('今晚慢慢聊');
    await expect(ta).toHaveValue('今晚慢慢聊');
    expect(getErrors()).toHaveLength(0);
  });

  // 6. Enter sends
  test('6 — Enter sends', async ({ page }) => {
    const getErrors = installCollectors(page);
    await page.setViewportSize({ width: 1280, height: 800 });
    const convId = await setupChat(page);
    await startCall(page, convId);

    await page.locator('[data-testid="call-ctrl-text"]').click();
    const ta = page.locator('[data-testid="call-text-composer"] textarea');
    await expect(ta).toBeFocused({ timeout: 3000 });
    await ta.fill('今晚慢慢聊');
    await ta.press('Enter');

    // Text should appear in transcript
    await expect(page.locator('.cc-active-transcript')).toContainText('今晚慢慢聊', { timeout: 5000 });
    // Textarea should be cleared
    await expect(ta).toHaveValue('', { timeout: 1000 });
    // Call still active
    await expect(page.locator('[data-testid="active-call-view"]')).toBeVisible();
    expect(getErrors()).toHaveLength(0);
  });

  // 7. Shift+Enter does NOT send
  test('7 — Shift+Enter does not send', async ({ page }) => {
    const getErrors = installCollectors(page);
    await page.setViewportSize({ width: 1280, height: 800 });
    const convId = await setupChat(page);
    await startCall(page, convId);

    await page.locator('[data-testid="call-ctrl-text"]').click();
    const ta = page.locator('[data-testid="call-text-composer"] textarea');
    await expect(ta).toBeFocused({ timeout: 3000 });
    await ta.fill('line1');
    // Shift+Enter → newline, not send
    await ta.press('Shift+Enter');
    await page.waitForTimeout(100);
    await ta.pressSequentially('line2', { delay: 10 });
    // Textarea should contain two lines
    const value = await ta.inputValue();
    expect(value).toContain('\n');
    expect(value).toContain('line1');
    expect(value).toContain('line2');
    // No transcript entry yet (not sent)
    const transcriptText = await page.locator('.cc-active-transcript').textContent();
    expect(transcriptText || '').not.toContain('line1');
    expect(getErrors()).toHaveLength(0);
  });

  // 8. Send button sends
  test('8 — send button sends', async ({ page }) => {
    const getErrors = installCollectors(page);
    await page.setViewportSize({ width: 1280, height: 800 });
    const convId = await setupChat(page);
    await startCall(page, convId);

    await page.locator('[data-testid="call-ctrl-text"]').click();
    const ta = page.locator('[data-testid="call-text-composer"] textarea');
    await expect(ta).toBeFocused({ timeout: 3000 });
    await ta.fill('测试消息');
    // Use send BUTTON instead of Enter
    const sendBtn = page.locator('[data-testid="call-text-send"]');
    await expect(sendBtn).toBeEnabled({ timeout: 1000 });
    await sendBtn.click();

    // Text should appear in transcript
    await expect(page.locator('.cc-active-transcript')).toContainText('测试消息', { timeout: 5000 });
    expect(getErrors()).toHaveLength(0);
  });

  // 9. Escape closes composer, call stays active
  test('9 — Escape closes composer, call stays active', async ({ page }) => {
    const getErrors = installCollectors(page);
    await page.setViewportSize({ width: 1280, height: 800 });
    const convId = await setupChat(page);
    await startCall(page, convId);

    await page.locator('[data-testid="call-ctrl-text"]').click();
    await expect(page.locator('[data-testid="call-text-composer"]')).toBeVisible();
    await page.locator('[data-testid="call-text-composer"] textarea').press('Escape');
    await expect(page.locator('[data-testid="call-text-composer"]')).toHaveCount(0);
    await expect(page.locator('[data-testid="active-call-view"]')).toBeVisible();
    expect(getErrors()).toHaveLength(0);
  });

  // 10. Canonical conversation receives USER message
  test('10 — canonical conversation receives USER message', async ({ page }) => {
    const getErrors = installCollectors(page);
    await page.setViewportSize({ width: 1280, height: 800 });
    const convId = await setupChat(page);
    await startCall(page, convId);

    await page.locator('[data-testid="call-ctrl-text"]').click();
    const ta = page.locator('[data-testid="call-text-composer"] textarea');
    await expect(ta).toBeFocused({ timeout: 3000 });
    await ta.fill('今晚慢慢聊');
    await ta.press('Enter');
    await page.waitForTimeout(300);

    // Verify canonical store has the message
    const hasMsg = await page.evaluate((id) => {
      const raw = localStorage.getItem('lunartide_data');
      const state = raw ? JSON.parse(raw).state : null;
      const conv = (state?.conversations || []).find((c: any) => c.id === id);
      return !!conv?.messages?.some((m: any) => m.content?.includes('今晚慢慢聊'));
    }, convId);
    expect(hasMsg).toBe(true);
    expect(getErrors()).toHaveLength(0);
  });

  // 11. Composer remains usable for second message
  test('11 — composer remains usable for second message', async ({ page }) => {
    const getErrors = installCollectors(page);
    await page.setViewportSize({ width: 1280, height: 800 });
    const convId = await setupChat(page);
    await startCall(page, convId);

    const textBtn = page.locator('[data-testid="call-ctrl-text"]');
    await textBtn.click();
    const ta = page.locator('[data-testid="call-text-composer"] textarea');
    await expect(ta).toBeFocused({ timeout: 3000 });

    // First message
    await ta.fill('你好');
    await ta.press('Enter');
    await page.waitForTimeout(200);
    await expect(page.locator('.cc-active-transcript')).toContainText('你好', { timeout: 3000 });

    // Second message — composer should still be open and focused
    await expect(ta).toBeFocused({ timeout: 3000 });
    await ta.fill('第二句');
    await ta.press('Enter');
    await page.waitForTimeout(200);
    await expect(page.locator('.cc-active-transcript')).toContainText('第二句', { timeout: 3000 });
    expect(getErrors()).toHaveLength(0);
  });

  // 12. Controls remain visible with composer open
  test('12 — controls remain visible with composer open', async ({ page }) => {
    const getErrors = installCollectors(page);
    await page.setViewportSize({ width: 1280, height: 800 });
    const convId = await setupChat(page);
    await startCall(page, convId);

    await page.locator('[data-testid="call-ctrl-text"]').click();
    await expect(page.locator('[data-testid="call-text-composer"]')).toBeVisible({ timeout: 3000 });

    for (const tid of ['call-ctrl-mic', 'call-ctrl-speaker', 'call-ctrl-text', 'call-ctrl-end']) {
      await expect(page.locator(`[data-testid="${tid}"]`)).toBeVisible();
    }
    expect(getErrors()).toHaveLength(0);
  });

  // 13. No overlap — composer does NOT cover end button
  test('13 — no overlap between composer and controls', async ({ page }) => {
    const getErrors = installCollectors(page);
    await page.setViewportSize({ width: 1280, height: 800 });
    const convId = await setupChat(page);
    await startCall(page, convId);

    await page.locator('[data-testid="call-ctrl-text"]').click();
    await expect(page.locator('[data-testid="call-text-composer"]')).toBeVisible({ timeout: 3000 });

    const endBox = await page.locator('[data-testid="call-ctrl-end"]').boundingBox();
    const composerBox = await page.locator('[data-testid="call-text-composer"]').boundingBox();
    // Composer should sit above the controls, not overlap them
    expect(composerBox!.y + composerBox!.height).toBeLessThanOrEqual(endBox!.y + 4);
    await expect(page.locator('[data-testid="call-ctrl-end"]')).toBeVisible();
    expect(getErrors()).toHaveLength(0);
  });

  // 14. Compact surface <= 680px wide
  test('14 — compact surface <= 680px wide', async ({ page }) => {
    const getErrors = installCollectors(page);
    await page.setViewportSize({ width: 1280, height: 800 });
    const convId = await setupChat(page);
    await startCall(page, convId);

    const box = await page.locator('[data-testid="active-call-view"]').boundingBox();
    expect(box).not.toBeNull();
    expect(box!.width).toBeLessThanOrEqual(680);
    expect(box!.width).toBeGreaterThanOrEqual(500);
    expect(getErrors()).toHaveLength(0);
  });

  // 15. Compact surface <= 680px tall when viewport permits
  test('15 — compact surface <= 680px tall', async ({ page }) => {
    const getErrors = installCollectors(page);
    await page.setViewportSize({ width: 1280, height: 800 });
    const convId = await setupChat(page);
    await startCall(page, convId);

    const box = await page.locator('[data-testid="active-call-view"]').boundingBox();
    expect(box).not.toBeNull();
    expect(box!.height).toBeLessThanOrEqual(680);
    expect(box!.height).toBeGreaterThanOrEqual(560);
    expect(getErrors()).toHaveLength(0);
  });

  // 16. Canonical Chat Composer suppressed during call
  test('16 — composer suppressed during active call', async ({ page }) => {
    const getErrors = installCollectors(page);
    await page.setViewportSize({ width: 1280, height: 800 });
    const convId = await setupChat(page);
    await startCall(page, convId);

    await expect(page.locator('[data-testid="active-call-view"]')).toBeVisible();
    const shell = page.locator('.chat-composer-shell');
    await expect(shell).toHaveCount(1);
    await expect(shell).toBeHidden();
    expect(getErrors()).toHaveLength(0);
  });

  // 17. console/pageerror/unhandledrejection = 0
  test('17 — no errors during call session', async ({ page }) => {
    const getErrors = installCollectors(page);
    await page.setViewportSize({ width: 1280, height: 800 });
    const convId = await setupChat(page);
    await startCall(page, convId);
    await page.waitForTimeout(1000);
    expect(getErrors()).toHaveLength(0);
  });
});
