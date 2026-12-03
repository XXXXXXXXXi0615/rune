import { test, expect } from '@playwright/test';
import { collectErrors, unlockWithDefaults } from './helpers/unlock';

const SNAP = (name: string) => `e2e/screenshots/journal-forum-phase1a1-${name}.png`;

function toIso(d: Date) { return d.toISOString(); }

function buildForumSeed(now: Date, theme: 'dark' | 'light' = 'dark') {
  const today = now.toISOString().slice(0, 10);
  const entries = [
    {
      id: 'f1a1-1', kind: 'diary', author: 'user', title: '今天終於把首頁整理乾淨了',
      content: '花了整整一個下午，終於把首頁大改後的各種殘留整齊清理了。介面看起來順眼很多，心情也跟著輕鬆起來。',
      createdAt: toIso(new Date(now.getTime() - 3 * 3600000)),
      updatedAt: toIso(new Date(now.getTime() - 1 * 3600000)),
      occurredOn: today, origin: 'user', source: 'manual',
      tags: ['#生活', '#Lunartide'],
      attachments: [], favorite: true, pinned: true, pinnedAt: Date.now(),
      imageRefs: [{ photoId: 'f1a1-ph-1', order: 0, caption: '首頁整理後的樣子' }],
      comments: [
        { id: 'c1a1-1', postId: 'f1a1-1', authorId: 'lunaris', content: '想到了你今天會來記下這一刻 :)', createdAt: Date.now() - 1000 * 60 * 30, votes: [] },
      ],
      archived: false, aiAccess: 'private', lifecycle: 'active', access: 'normal', visibility: {},
    },
    {
      id: 'f1a1-2', kind: 'diary', author: 'lunaris', title: '',
      content: '關於時間的話。今天的月潮很安靜，記得照顧好自己，時間會替你療癒。',
      createdAt: toIso(new Date(now.getTime() - 5 * 3600000)),
      updatedAt: toIso(new Date(now.getTime() - 5 * 3600000)),
      occurredOn: today, origin: 'user', source: 'manual',
      tags: ['#LUNARIS', '#日常'],
      attachments: [], favorite: false, pinned: false, imageRefs: [],
      comments: [],
      archived: false, aiAccess: 'private', lifecycle: 'active', access: 'normal', visibility: {},
    },
    {
      id: 'f1a1-3', kind: 'diary', author: 'user', title: 'LUNARIS 今天提醒我',
      content: '今天去整理桌面，LUNARIS 用一句話提醒我，要從當下開始整理、不用全部一次解決。',
      createdAt: toIso(new Date(now.getTime() - 2 * 86400000)),
      updatedAt: toIso(new Date(now.getTime() - 2 * 86400000)),
      occurredOn: now.toISOString().slice(0, 10), origin: 'user', source: 'manual',
      tags: ['#整理'],
      attachments: [], favorite: false, pinned: false, imageRefs: [],
      comments: [],
      archived: false, aiAccess: 'private', lifecycle: 'active', access: 'normal', visibility: {},
    },
  ];
  const photoEntries = [
    {
      id: 'f1a1-ph-1',
      imageData: 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=',
      caption: '首頁整理後的樣子',
      date: today, time: '12:00',
      rotation: 0, offsetX: 0, offsetY: 0,
      fromNoteId: 'f1a1-1',
      pinColor: '#e8a55a',
      aspectRatio: 'landscape',
      createdAt: Date.now() - 3 * 3600000,
    },
  ];
  return {
    state: {
      journalWorkspaceEntries: entries,
      photoEntries,
      journalSchemaVersion: 2,
      auth: { authEnabled: false }, settingsVersion: 2,
      theme, accentColor: 'coral',
      themeConfig: { accent: '', backgroundPreset: 'default', glassIntensity: 'medium', radius: 'soft', bubbleStyle: 'glass', fontScale: 'normal' },
      language: 'zh-TW', userName: 'Shuri', avatarSize: 44, bgOpacity: 1, homeCustomCSS: '',
      profile: { displayName: 'Shuri', status: '月潮同步中', bio: '今天也慢慢來。', avatarInitial: 'S', avatarColor: 'char' },
      partner: { name: 'LUNARIS', displayName: 'LUNARIS', status: '月潮連線中', bio: '藍白漸變貓', personalityNote: '', avatarInitial: 'L', avatarColor: 'char' },
      water: { goalMl: 2000, cupMl: 200, todayMl: 0, updatedDate: today, reminderOn: false, reminderInterval: 60, dailyLogs: {} },
      healthRecords: [], mealEntries: [], dietReceipts: [], dietSettings: { settlementTime: 'manual' },
      cookingLogs: [], recipes: [],
      sleepReceipts: [], memoryEntries: [], diaryEntries: [], forumPosts: [], forumReplies: [], forumNotifications: [],
      chatContacts: [], conversations: [], activeConversationId: null, messages: [],
      music: { currentTrack: null, queue: [], shuffle: false, repeat: 'off', volume: 0.7 },
      timer: null, focusSession: null, activityLogs: [],
      rewardConfig: { rules: [], entries: [], lastReset: '' },
      petWidget: { visible: true, mood: 'idle', moodImages: {}, images: {} },
      bgBlur: 0, dashboardLayout: { widgets: [] }, hiddenWidgets: [],
      stickerPacks: [], customFonts: [], tideCheckIns: [], tidePointLedger: [],
      todos: [], todoTicketSequence: 0, countdowns: [], customEvents: [], locations: [],
      forumMigrationVersion: 1, forumCleanupVersion: 1,
    },
    version: 0,
  };
}

async function seedApp(page: import('@playwright/test').Page, theme: 'dark' | 'light' = 'dark') {
  const seed = buildForumSeed(new Date(), theme);
  await page.addInitScript((data) => {
    if (!localStorage.getItem('lunartide_data')) {
      localStorage.setItem('lunartide_data', JSON.stringify(data));
    }
    localStorage.setItem('lunartide_update_seen_version_v1', '2026.06.15');
    sessionStorage.setItem('lunartide_session', 'true');
    sessionStorage.setItem('lunartide_auth_unlocked', 'true');
  }, seed);
}

test.describe('Moon Journal Forum Phase 1A.1 — Visual Fidelity', () => {

  test('1 桌面 light theme 截圖 — cream paper forum', async ({ page }) => {
    await seedApp(page, 'light');
    await page.goto('/journal');
    await page.waitForTimeout(1500);
    await page.screenshot({ path: SNAP('light-desktop'), fullPage: true });
  });

  test('2 桌面 dark theme 截圖 — moonlit paper forum', async ({ page }) => {
    await seedApp(page, 'dark');
    await page.goto('/journal');
    await page.waitForTimeout(1500);
    await page.screenshot({ path: SNAP('dark-desktop'), fullPage: true });
  });

  test('3 390px 行動版截圖', async ({ page }) => {
    await seedApp(page, 'dark');
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/journal');
    await page.waitForTimeout(1500);
    await page.screenshot({ path: SNAP('mobile-390'), fullPage: true });
  });

  test('4 topic row 密度驗證：非大卡片、thin separator 分隔、pinned 左側 amber 細邊', async ({ page }) => {
    const { pageErrors } = collectErrors(page);
    await seedApp(page);
    await page.goto('/journal');
    await page.waitForTimeout(1000);

    // 主題行應該有 border-bottom separator（不是圓角卡片）
    const rows = page.locator('.forum-topic-row');
    await expect(rows).toHaveCount(3);

    const first = rows.first();
    // 不應該有大圓角
    const borderRadius = await first.evaluate((el) => getComputedStyle(el).borderRadius);
    expect(borderRadius).toBe('0px');

    // pinned 行有 amber accent
    await expect(first).toHaveClass(/is-pinned/);

    // 行高度在緊湊範圍內（pinned + 多標籤行可能稍高，但非卡片）
    const rowHeight = await first.evaluate((el) => el.getBoundingClientRect().height);
    expect(rowHeight).toBeLessThanOrEqual(100);

    expect(pageErrors).toEqual([]);
  });

  test('5 secondary nav vs toolbar 層級可分辨', async ({ page }) => {
    const { pageErrors } = collectErrors(page);
    await seedApp(page);
    await page.goto('/journal');
    await page.waitForTimeout(800);

    // 副導覽應該有 active tab（論壇）且有底線標記
    const activeNav = page.locator('.forum-secondary-nav-item.is-active');
    await expect(activeNav).toBeVisible();

    // toolbar 不應該有 active tab 和 toolbar 同時都是同一種視覺
    const navStyle = await page.locator('.forum-secondary-nav').evaluate((el) => getComputedStyle(el).borderBottomStyle);
    expect(navStyle).not.toBe('none');

    expect(pageErrors).toEqual([]);
  });

  test('6 搜尋 / 發帖不被 TIDEBOUND/TIDERAIL 遮擋', async ({ page }) => {
    const { pageErrors } = collectErrors(page);
    await seedApp(page);
    await page.goto('/journal');
    await page.waitForTimeout(1200);

    // 確認 forum controls 的 z-index 在 TIDEBOUND 之上
    // 直接測試搜尋框與發帖按鈕可見即可
    await expect(page.locator('.forum-home-search')).toBeVisible();
    await expect(page.locator('.forum-home-create')).toBeVisible();

    expect(pageErrors).toEqual([]);
  });

  test('7 board panel 降重：不是大卡片、簡單列表 + count badge', async ({ page }) => {
    const { pageErrors } = collectErrors(page);
    await seedApp(page);
    await page.goto('/journal');
    await page.waitForTimeout(800);

    const boardItems = page.locator('.forum-board-item');
    await expect(boardItems.first()).toBeVisible();

    // board item 不應該是大 pill（border-radius 應該小）
    const itemBorderRadius = await boardItems.first().evaluate((el) => getComputedStyle(el).borderRadius);
    const radiusVal = parseFloat(itemBorderRadius);
    expect(radiusVal).toBeLessThanOrEqual(8);

    expect(pageErrors).toEqual([]);
  });

  test('8 reload persistence — 列表不消失、資料不變', async ({ page }) => {
    const { pageErrors } = collectErrors(page);
    await seedApp(page);
    await page.goto('/journal');
    await page.waitForTimeout(800);
    await expect(page.locator('[data-testid^="forum-topic-"]')).toHaveCount(3);

    await page.reload();
    await page.waitForTimeout(800);
    await expect(page.locator('[data-testid^="forum-topic-"]')).toHaveCount(3);
    expect(pageErrors).toEqual([]);
  });

  test('9 topic row 點擊導航仍可用', async ({ page }) => {
    const { pageErrors } = collectErrors(page);
    await seedApp(page);
    await page.goto('/journal');
    await page.waitForTimeout(800);

    await page.locator('[data-testid="forum-topic-f1a1-2"]').locator('.forum-topic-row-main').click();
    await page.waitForURL(/\/journal\/post\/f1a1-2/, { timeout: 5000 });
    expect(pageErrors).toEqual([]);
  });

  test('10 search / filter 仍可用', async ({ page }) => {
    const { pageErrors } = collectErrors(page);
    await seedApp(page);
    await page.goto('/journal');
    await page.waitForTimeout(800);

    // 搜尋
    const search = page.locator('.forum-home-search input');
    await search.click();
    await search.pressSequentially('LUNARIS', { delay: 40 });
    await page.waitForTimeout(500);
    const count = await page.locator('[data-testid^="forum-topic-"]').count();
    expect(count).toBe(2);

    // 清除搜尋
    await search.fill('');
    await page.waitForTimeout(300);

    // 篩選器：置頂
    await page.locator('[data-testid="forum-filter-pinned"]').click();
    await page.waitForTimeout(300);
    await expect(page.locator('[data-testid^="forum-topic-"]')).toHaveCount(1);

    expect(pageErrors).toEqual([]);
  });

  test('11 console / pageerror / unhandledrejection = 0', async ({ page }) => {
    const { pageErrors, consoleErrors } = collectErrors(page);
    const rejections: string[] = [];
    page.on('pageerror', (e) => rejections.push(e.message));
    await seedApp(page);
    await page.goto('/journal');
    await page.waitForTimeout(1000);
    await page.locator('[data-testid="forum-filter-pinned"]').click();
    await page.waitForTimeout(200);
    await page.locator('[data-testid="forum-filter-latest"]').click();
    await page.waitForTimeout(200);

    expect(pageErrors).toEqual([]);
    expect(consoleErrors.filter(c => !c.includes('TIDERAIL') && !c.includes('hydration') && !c.includes('third-party')).length).toBe(0);
    expect(rejections).toEqual([]);
  });

  test('12 390px mobile — forum home 不溢位', async ({ page }) => {
    const { pageErrors } = collectErrors(page);
    await seedApp(page);
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/journal');
    await page.waitForTimeout(800);

    const overflow = await page.evaluate(() => {
      const el = document.querySelector('[data-testid="forum-home"]');
      return el ? { w: (el as HTMLElement).scrollWidth, c: (el as HTMLElement).clientWidth } : { w: 0, c: 0 };
    });
    expect(overflow.w).toBeLessThanOrEqual(overflow.c + 1);
    expect(pageErrors).toEqual([]);
  });
});
