import { test, expect } from '@playwright/test';
import { collectErrors } from './helpers/unlock';

const SNAP = (name: string) => `e2e/screenshots/chat-call-phase2a-${name}.png`;

function buildBaseState() {
  const now = new Date();
  return {
    journalWorkspaceEntries: [], journalSchemaVersion: 2,
    auth: { authEnabled: false }, settingsVersion: 2,
    theme: 'dark', accentColor: 'coral',
    language: 'zh-TW', userName: 'Shuri',
    profile: { displayName: 'Shuri', status: '在線', bio: '', avatarInitial: 'S', avatarColor: 'char' },
    partner: { name: 'LUNARIS', displayName: 'LUNARIS', status: '連線中', bio: '', avatarInitial: 'L', avatarColor: 'char' },
    chatContacts: [{ id: 'lunaris', name: 'LUNARIS', kind: 'lunaris' as const, isPinned: true, unread: 0, displayName: 'LUNARIS', avatarInitial: 'L', avatarColor: 'char' }],
    conversations: [{ id: 'cv-call2a', kind: 'lunaris' as const, participantIds: ['lunaris'], isPinned: true, isArchived: false, createdAt: now.toISOString(), updatedAt: now.toISOString(), lastMessage: null, unread: 0, title: 'LUNARIS', settings: {} }],
    activeConversationId: 'cv-call2a', messages: [],
    providers: [], memories: [],
    water: { goalMl: 2000, cupMl: 200, todayMl: 0, updatedDate: now.toISOString().slice(0, 10), reminderOn: false, reminderInterval: 60, dailyLogs: {} },
    healthRecords: [], mealEntries: [], dietReceipts: [], dietSettings: { settlementTime: 'manual' },
    cookingLogs: [], recipes: [],
    activityLogs: [], checkInData: { lastCheckIn: now.toISOString().split('T')[0], streak: 1, monthlyDays: [] },
    sleepReceipts: [], memoryEntries: [], diaryEntries: [], forumPosts: [], forumReplies: [], forumNotifications: [],
    subscriptions: [], agentTools: [],
    bgBlur: 0, dashboardLayout: { widgets: [] }, hiddenWidgets: [],
    stickerPacks: [], customFonts: [], tideCheckIns: [], tidePointLedger: [],
    todos: [], todoTicketSequence: 0, countdowns: [], customEvents: [], locations: [],
    forumMigrationVersion: 1, forumCleanupVersion: 1,
  };
}

async function seedApp(page: import('@playwright/test').Page) {
  const seed = { state: buildBaseState(), version: 0 };
  await page.addInitScript((data) => {
    if (!localStorage.getItem('lunartide_data')) localStorage.setItem('lunartide_data', JSON.stringify(data));
    localStorage.setItem('lunartide_update_seen_version_v1', '2026.06.15');
    sessionStorage.setItem('lunartide_session', 'true');
    sessionStorage.setItem('lunartide_auth_unlocked', 'true');
  }, seed);
}

/** Wait for the ChatCallHost to mount and expose __chatCallStore */
async function waitForStore(page: import('@playwright/test').Page) {
  await page.waitForTimeout(1000);
  await page.waitForFunction(() => !!(window as any).__chatCallStore, null, { timeout: 8000 });
}

test.describe('Chat Calls Phase 2A — Real Voice + Demo Removal', () => {

  test('1 來電沒有 default reason', async ({ page }) => {
    const { pageErrors } = collectErrors(page);
    await seedApp(page);
    await page.goto('/chat/cv-call2a');
    await waitForStore(page);
    await page.evaluate(() => {
      (window as any).__chatCallStore.getState().requestIncomingCall({ conversationId: 'cv-call2a', mode: 'voice' });
    });
    await page.waitForTimeout(800);

    await expect(page.locator('[data-testid="incoming-call-overlay"]')).toBeVisible({ timeout: 5000 });
    await expect(page.locator('.cc-incoming-reason')).not.toBeVisible();
    expect(pageErrors).toEqual([]);
  });

  test('2 有 callReason 時正確顯示', async ({ page }) => {
    await seedApp(page);
    await page.goto('/chat/cv-call2a');
    await waitForStore(page);
    await page.evaluate(() => {
      (window as any).__chatCallStore.getState().requestIncomingCall({
        conversationId: 'cv-call2a', mode: 'voice', reason: '想起了今天的天氣，想跟你說說話。',
      });
    });
    await page.waitForTimeout(800);
    await expect(page.locator('.cc-incoming-reason')).toBeVisible();
    await expect(page.locator('.cc-incoming-reason')).toContainText('今天的天氣');
  });

  test('3 ActiveCallView 沒有 demo 字', async ({ page }) => {
    const { pageErrors } = collectErrors(page);
    await seedApp(page);
    await page.goto('/chat/cv-call2a');
    await waitForStore(page);
    const now = Date.now();
    await page.evaluate((n) => {
      (window as any).__chatCallStore.setState({
        session: {
          id: 'call-demo', conversationId: 'cv-call2a', direction: 'outgoing', mode: 'voice',
          status: 'active', startedAt: n, connectedAt: n, initiator: 'user',
          muteState: false, speakerState: true, cameraState: false, transcript: [],
        },
      });
    }, now);
    await page.waitForTimeout(800);

    const bodyText = await page.locator('body').innerText();
    expect(bodyText).not.toContain('天刚亮');
    expect(bodyText).not.toContain('夜深了');
    expect(bodyText).not.toContain('回头再聊');
    expect(bodyText).not.toContain('字幕會顯示在這裡');
    expect(pageErrors).toEqual([]);
  });

  test('4 語音 shell 僅保留四個主要控制', async ({ page }) => {
    const { pageErrors } = collectErrors(page);
    await seedApp(page);
    await page.goto('/chat/cv-call2a');
    await waitForStore(page);
    await page.evaluate((n) => {
      (window as any).__chatCallStore.setState({
        session: {
          id: 'call-cam', conversationId: 'cv-call2a', direction: 'outgoing', mode: 'voice',
          status: 'active', startedAt: n, connectedAt: n, initiator: 'user',
          muteState: false, speakerState: true, cameraState: false, transcript: [],
        },
      });
    }, Date.now());
    await page.waitForTimeout(800);

    for (const id of ['call-ctrl-mic', 'call-ctrl-speaker', 'call-ctrl-text', 'call-ctrl-end']) {
      await expect(page.locator(`[data-testid="${id}"]`)).toBeVisible();
    }
    await expect(page.locator('[data-testid="call-ctrl-camera"]')).toHaveCount(0);
    expect(pageErrors).toEqual([]);
  });

  test('5 ended overlay 不顯示 bye', async ({ page }) => {
    const { pageErrors } = collectErrors(page);
    await seedApp(page);
    await page.goto('/chat/cv-call2a');
    await waitForStore(page);
    const now = Date.now();
    await page.evaluate((n) => {
      (window as any).__chatCallStore.setState({
        session: {
          id: 'call-ended', conversationId: 'cv-call2a', direction: 'outgoing', mode: 'voice',
          status: 'ended', startedAt: n - 180000, connectedAt: n - 170000, endedAt: n, initiator: 'user',
          muteState: false, speakerState: true, cameraState: false, transcript: [],
        },
      });
    }, now);
    await page.waitForTimeout(800);

    const ended = page.locator('[data-testid="call-ended-overlay"]');
    await expect(ended).toBeVisible({ timeout: 5000 });
    const txt = await ended.innerText();
    expect(txt).toContain('通話結束');
    expect(txt).not.toContain('回頭再聊');
    expect(pageErrors).toEqual([]);
  });

  test('6 reload 延續 30 分鐘內的 active call', async ({ page }) => {
    await seedApp(page);
    await page.goto('/chat/cv-call2a');
    await waitForStore(page);
    await expect(page.locator('[data-testid="active-call-view"]')).not.toBeVisible();

    const now = Date.now();
    await page.evaluate((n) => {
      (window as any).__chatCallStore.setState({
        session: {
          id: 'call-r6', conversationId: 'cv-call2a', direction: 'outgoing', mode: 'voice',
          status: 'active', startedAt: n, connectedAt: n, initiator: 'user',
          muteState: false, speakerState: true, cameraState: false, transcript: [],
        },
      });
    }, now);
    await page.waitForTimeout(600);
    await expect(page.locator('[data-testid="active-call-view"]')).toBeVisible();

    await page.reload();
    await page.waitForTimeout(1200);
    await expect(page.locator('[data-testid="active-call-view"]')).toBeVisible();
  });

  test('7 Desktop incoming clean screenshot', async ({ page }) => {
    await seedApp(page);
    await page.goto('/chat/cv-call2a');
    await waitForStore(page);
    await page.evaluate(() => {
      (window as any).__chatCallStore.getState().requestIncomingCall({
        conversationId: 'cv-call2a', mode: 'voice', reason: '今天過得怎麼樣？',
      });
    });
    await page.waitForTimeout(1200);
    await page.screenshot({ path: SNAP('incoming-clean'), fullPage: true });
  });

  test('8 Desktop active call transcript screenshot', async ({ page }) => {
    await seedApp(page);
    await page.goto('/chat/cv-call2a');
    await waitForStore(page);
    const now = Date.now();
    await page.evaluate((n) => {
      (window as any).__chatCallStore.setState({
        session: {
          id: 'call-scr', conversationId: 'cv-call2a', direction: 'outgoing', mode: 'voice',
          status: 'active', startedAt: n, connectedAt: n, initiator: 'user',
          muteState: false, speakerState: true, cameraState: false,
          transcript: [
            { id: '1', speaker: 'user', text: '今天天氣真好', at: n + 1000, isStreaming: false },
            { id: '2', speaker: 'lunaris', text: '我也覺得呢，很適合散步。', at: n + 4000, isStreaming: false },
          ],
        },
      });
    }, now);
    await page.waitForTimeout(1200);
    await page.screenshot({ path: SNAP('transcript'), fullPage: true });
  });

  test('9 390px mobile screenshot', async ({ page }) => {
    await seedApp(page);
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/chat/cv-call2a');
    await waitForStore(page);
    const now = Date.now();
    await page.evaluate((n) => {
      (window as any).__chatCallStore.setState({
        session: {
          id: 'call-mob', conversationId: 'cv-call2a', direction: 'outgoing', mode: 'voice',
          status: 'active', startedAt: n, connectedAt: n, initiator: 'user',
          muteState: false, speakerState: true, cameraState: false,
          transcript: [{ id: '1', speaker: 'user', text: '今天天氣真好', at: n + 1000, isStreaming: false }],
        },
      });
    }, now);
    await page.waitForTimeout(1500);
    await page.screenshot({ path: SNAP('mobile-390'), fullPage: true });
  });

  test('10 console / pageerror / unhandledrejection = 0', async ({ page }) => {
    const { pageErrors, consoleErrors } = collectErrors(page);
    const rejections: string[] = [];
    page.on('pageerror', (e) => rejections.push(e.message));
    await seedApp(page);
    await page.goto('/chat/cv-call2a');
    await waitForStore(page);
    await page.evaluate(() => {
      (window as any).__chatCallStore.getState().requestIncomingCall({ conversationId: 'cv-call2a', mode: 'voice' });
    });
    await page.waitForTimeout(1500);

    expect(pageErrors).toEqual([]);
    expect(consoleErrors.filter(c => !c.includes('TIDERAIL') && !c.includes('hydration') && !c.includes('third-party')).length).toBe(0);
    expect(rejections).toEqual([]);
  });
});
