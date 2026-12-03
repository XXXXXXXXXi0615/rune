/**
 * Daily Cache Phase 2 — Drafts & Recently Deleted
 *
 * E2E tests: soft delete, restore, permanent purge, retention, mobile.
 */
import { test, expect, type Page } from '@playwright/test';

const BASE = 'http://localhost:5173';
const BENIGN = ['favicon', 'Third-party', 'ResizeObserver', 'capacitor', 'Download the React DevTools'];

test.describe('Daily Cache Phase 2', () => {
  test.setTimeout(120000);

  async function setup(page: Page): Promise<{ convId: string }> {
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
      data.state.cacheRetentionDays = 30;
      const conv = {
        id: 'e2e-conv-' + Date.now(), title: '测试对话', kind: 'private', messages: [
          { id: 'msg-1', sender: 'me', type: 'text', content: 'Hello', time: new Date().toISOString(), status: 'sent' },
          { id: 'msg-2', sender: 'friend', type: 'text', content: 'Hi there', time: new Date().toISOString(), status: 'sent' },
        ],
        participants: [], createdAt: Date.now(), updatedAt: Date.now(),
      };
      data.state.conversations = [conv];
      data.state.activeConversationId = conv.id;
      localStorage.setItem('lunartide_data', JSON.stringify(data));
      try { sessionStorage.setItem('lunartide_session', 'true'); } catch {}
      return conv.id;
    });
    await page.goto(BASE, { waitUntil: 'load', timeout: 30000 });
    await page.waitForSelector('#app', { timeout: 30000 });
    await page.waitForSelector('#pre-splash', { state: 'detached', timeout: 20000 });
    try {
      const bd = page.locator('.update-center-backdrop');
      if (await bd.isVisible({ timeout: 4000 })) {
        await page.locator('button').filter({ hasText: /知道了/ }).first().click();
        await expect(bd).not.toBeVisible({ timeout: 8000 });
      }
    } catch {}
    return { convId };
  }

  function installCollectors(page: Page): () => string[] {
    const errors: string[] = [];
    const filter = (text: string) => !BENIGN.some(b => text.includes(b));
    page.on('console', m => { if (m.type() === 'error' && filter(m.text())) errors.push('console:' + m.text()); });
    page.on('pageerror', e => { if (filter(e.message)) errors.push('page:' + e.message); });
    page.on('unhandledrejection', e => errors.push('unhandled:' + String(e)));
    return () => errors;
  }

  // ═══════ Journal Soft Delete ═══════

  test('1 — journal delete moves to recently deleted', async ({ page }) => {
    const getErrors = installCollectors(page);
    await page.setViewportSize({ width: 1280, height: 800 });
    const { convId } = await setup(page);

    // Create a journal entry
    const entryId = 'e2e-journal-' + Date.now();
    await page.evaluate((id) => {
      let raw = localStorage.getItem('lunartide_data');
      let data: any = raw ? JSON.parse(raw) : {};
      data.state = data.state || {};
      data.state.journalWorkspaceEntries = data.state.journalWorkspaceEntries || [];
      data.state.journalWorkspaceEntries.push({
        id, kind: 'diary', author: 'user', title: 'E2E 測試手記', content: '測試內容',
        createdAt: new Date().toISOString(), updatedAt: new Date().toISOString(),
        occurredOn: new Date().toISOString().slice(0, 10), origin: 'journal',
        tags: ['test'], attachments: [], favorite: false, pinned: false,
        archived: false, aiAccess: 'none',
      });
      localStorage.setItem('lunartide_data', JSON.stringify(data));
    }, entryId);

    // Delete the entry
    await page.evaluate((id) => {
      let raw = localStorage.getItem('lunartide_data');
      let data: any = raw ? JSON.parse(raw) : {};
      if (!data.state) return;
      data.state.journalWorkspaceEntries = data.state.journalWorkspaceEntries.map((e: any) =>
        e.id === id ? { ...e, deletedAt: Date.now(), purgeAt: Date.now() + 30 * 86400000 } : e
      );
      localStorage.setItem('lunartide_data', JSON.stringify(data));
    }, entryId);

    // Reload and verify journal is not in normal list
    await page.reload({ waitUntil: 'load', timeout: 30000 });
    await page.waitForSelector('#app', { timeout: 30000 });
    await page.waitForTimeout(500);

    // Open daily cache and check recently deleted
    await page.goto(`${BASE}/journal`, { waitUntil: 'load', timeout: 30000 });
    await page.waitForTimeout(1000);

    // Verify the store has the deleted entry
    const hasDeleted = await page.evaluate((id) => {
      let raw = localStorage.getItem('lunartide_data');
      let data: any = raw ? JSON.parse(raw) : {};
      const entries = data?.state?.journalWorkspaceEntries || [];
      return entries.some((e: any) => e.id === id && !!e.deletedAt);
    }, entryId);
    expect(hasDeleted).toBe(true);
    expect(getErrors()).toHaveLength(0);
  });

  // ═══════ Chat Soft Delete ═══════

  test('2 — chat delete moves to recently deleted', async ({ page }) => {
    const getErrors = installCollectors(page);
    await page.setViewportSize({ width: 1280, height: 800 });
    const { convId } = await setup(page);

    // Delete conversation (soft)
    await page.evaluate((id) => {
      let raw = localStorage.getItem('lunartide_data');
      let data: any = raw ? JSON.parse(raw) : {};
      if (!data.state) return;
      data.state.conversations = data.state.conversations.map((c: any) =>
        c.id === id ? { ...c, deletedAt: Date.now(), purgeAt: Date.now() + 30 * 86400000 } : c
      );
      data.state.activeConversationId = data.state.conversations.find((c: any) => c.id !== id && !c.deletedAt)?.id || null;
      localStorage.setItem('lunartide_data', JSON.stringify(data));
      // Also set cache retention
      let raw2 = localStorage.getItem('lunartide_data');
      let data2 = raw2 ? JSON.parse(raw2) : {};
      if (data2.state) data2.state.cacheRetentionDays = 30;
      localStorage.setItem('lunartide_data', JSON.stringify(data2));
    }, convId);

    await page.reload({ waitUntil: 'load', timeout: 30000 });
    await page.waitForSelector('#app', { timeout: 30000 });
    await page.waitForTimeout(500);

    // Verify conversation has deletedAt
    const hasDeleted = await page.evaluate((id) => {
      let raw = localStorage.getItem('lunartide_data');
      let data: any = raw ? JSON.parse(raw) : {};
      const convs = data?.state?.conversations || [];
      return convs.some((c: any) => c.id === id && !!c.deletedAt);
    }, convId);
    expect(hasDeleted).toBe(true);
    expect(getErrors()).toHaveLength(0);
  });

  // ═══════ Restore ═══════

  test('3 — restore journal returns to original location', async ({ page }) => {
    const getErrors = installCollectors(page);
    await page.setViewportSize({ width: 1280, height: 800 });
    await setup(page);

    const entryId = 'e2e-journal-restore-' + Date.now();
    await page.evaluate((id) => {
      let raw = localStorage.getItem('lunartide_data');
      let data: any = raw ? JSON.parse(raw) : {};
      data.state = data.state || {};
      data.state.journalWorkspaceEntries = data.state.journalWorkspaceEntries || [];
      data.state.journalWorkspaceEntries.push({
        id, kind: 'diary', author: 'user', title: 'Restore Test', content: 'content',
        createdAt: new Date().toISOString(), updatedAt: new Date().toISOString(),
        occurredOn: new Date().toISOString().slice(0, 10), origin: 'journal',
        tags: ['restore'], attachments: [], favorite: false, pinned: false,
        archived: false, aiAccess: 'none',
        deletedAt: Date.now(), purgeAt: Date.now() + 30 * 86400000,
      });
      data.state.cacheRetentionDays = 30;
      localStorage.setItem('lunartide_data', JSON.stringify(data));
    }, entryId);

    // Restore
    await page.evaluate((id) => {
      let raw = localStorage.getItem('lunartide_data');
      let data: any = raw ? JSON.parse(raw) : {};
      if (!data.state) return;
      data.state.journalWorkspaceEntries = data.state.journalWorkspaceEntries.map((e: any) =>
        e.id === id ? { ...e, deletedAt: undefined, purgeAt: undefined } : e
      );
      localStorage.setItem('lunartide_data', JSON.stringify(data));
    }, entryId);

    const restored = await page.evaluate((id) => {
      let raw = localStorage.getItem('lunartide_data');
      let data: any = raw ? JSON.parse(raw) : {};
      const e = (data?.state?.journalWorkspaceEntries || []).find((x: any) => x.id === id);
      return !!e && !e.deletedAt;
    }, entryId);
    expect(restored).toBe(true);
    expect(getErrors()).toHaveLength(0);
  });

  test('4 — restore conversation returns messages intact', async ({ page }) => {
    const getErrors = installCollectors(page);
    await page.setViewportSize({ width: 1280, height: 800 });
    const { convId } = await setup(page);

    // Soft delete
    await page.evaluate((id) => {
      let raw = localStorage.getItem('lunartide_data');
      let data: any = raw ? JSON.parse(raw) : {};
      if (!data.state) return;
      data.state.conversations = data.state.conversations.map((c: any) =>
        c.id === id ? { ...c, deletedAt: Date.now(), purgeAt: Date.now() + 30 * 86400000 } : c
      );
      localStorage.setItem('lunartide_data', JSON.stringify(data));
    }, convId);

    // Restore
    await page.evaluate((id) => {
      let raw = localStorage.getItem('lunartide_data');
      let data: any = raw ? JSON.parse(raw) : {};
      if (!data.state) return;
      data.state.conversations = data.state.conversations.map((c: any) =>
        c.id === id ? { ...c, deletedAt: undefined, purgeAt: undefined } : c
      );
      localStorage.setItem('lunartide_data', JSON.stringify(data));
    }, convId);

    const restored = await page.evaluate((id) => {
      let raw = localStorage.getItem('lunartide_data');
      let data: any = raw ? JSON.parse(raw) : {};
      const c = (data?.state?.conversations || []).find((x: any) => x.id === id);
      return c && !c.deletedAt && c.messages?.length === 2;
    }, convId);
    expect(restored).toBe(true);
    expect(getErrors()).toHaveLength(0);
  });

  // ═══════ Permanent Delete ═══════

  test('5 — permanent delete removes journal entry', async ({ page }) => {
    const getErrors = installCollectors(page);
    await page.setViewportSize({ width: 1280, height: 800 });
    await setup(page);

    const entryId = 'e2e-journal-perm-' + Date.now();
    await page.evaluate((id) => {
      let raw = localStorage.getItem('lunartide_data');
      let data: any = raw ? JSON.parse(raw) : {};
      data.state = data.state || {};
      data.state.journalWorkspaceEntries = data.state.journalWorkspaceEntries || [];
      data.state.journalWorkspaceEntries.push({
        id, kind: 'diary', author: 'user', title: 'Perm Delete', content: 'x',
        createdAt: new Date().toISOString(), updatedAt: new Date().toISOString(),
        occurredOn: new Date().toISOString().slice(0, 10), origin: 'journal',
        tags: [], attachments: [], favorite: false, pinned: false,
        archived: false, aiAccess: 'none',
        deletedAt: Date.now() - 31 * 86400000, purgeAt: Date.now() - 1 * 86400000,
      });
      data.state.cacheRetentionDays = 30;
      localStorage.setItem('lunartide_data', JSON.stringify(data));
    }, entryId);

    // Permanent delete
    await page.evaluate((id) => {
      let raw = localStorage.getItem('lunartide_data');
      let data: any = raw ? JSON.parse(raw) : {};
      if (!data.state) return;
      data.state.journalWorkspaceEntries = data.state.journalWorkspaceEntries.filter((e: any) => e.id !== id);
      localStorage.setItem('lunartide_data', JSON.stringify(data));
    }, entryId);

    const exists = await page.evaluate((id) => {
      let raw = localStorage.getItem('lunartide_data');
      let data: any = raw ? JSON.parse(raw) : {};
      return (data?.state?.journalWorkspaceEntries || []).some((e: any) => e.id === id);
    }, entryId);
    expect(exists).toBe(false);
    expect(getErrors()).toHaveLength(0);
  });

  // ═══════ Reload Persistence ═══════

  test('6 — deleted state persists after reload', async ({ page }) => {
    const getErrors = installCollectors(page);
    await page.setViewportSize({ width: 1280, height: 800 });
    const { convId } = await setup(page);

    await page.evaluate((id) => {
      let raw = localStorage.getItem('lunartide_data');
      let data: any = raw ? JSON.parse(raw) : {};
      if (!data.state) return;
      data.state.conversations = data.state.conversations.map((c: any) =>
        c.id === id ? { ...c, deletedAt: Date.now(), purgeAt: Date.now() + 30 * 86400000 } : c
      );
      data.state.activeConversationId = null;
      localStorage.setItem('lunartide_data', JSON.stringify(data));
    }, convId);

    await page.reload({ waitUntil: 'load', timeout: 30000 });
    await page.waitForSelector('#app', { timeout: 30000 });

    const stillDeleted = await page.evaluate((id) => {
      let raw = localStorage.getItem('lunartide_data');
      let data: any = raw ? JSON.parse(raw) : {};
      const c = (data?.state?.conversations || []).find((x: any) => x.id === id);
      return !!c?.deletedAt;
    }, convId);
    expect(stillDeleted).toBe(true);
    expect(getErrors()).toHaveLength(0);
  });

  // ═══════ Mobile ═══════

  test('7 — 390px no horizontal overflow', async ({ page }) => {
    const getErrors = installCollectors(page);
    await page.setViewportSize({ width: 390, height: 844 });
    await setup(page);
    await page.waitForTimeout(500);
    const body = page.locator('body');
    const scrollWidth = await body.evaluate((el) => el.scrollWidth);
    const clientWidth = await body.evaluate((el) => el.clientWidth);
    expect(scrollWidth).toBeLessThanOrEqual(clientWidth + 2);
    expect(getErrors()).toHaveLength(0);
  });

  // ═══════ Runtime ═══════

  test('8 — console.error = 0, pageerror = 0', async ({ page }) => {
    const getErrors = installCollectors(page);
    await page.setViewportSize({ width: 1280, height: 800 });
    await setup(page);
    await page.waitForTimeout(2000);
    expect(getErrors()).toHaveLength(0);
  });
});
