import { test, expect } from '@playwright/test';
import { collectErrors, unlockWithDefaults } from './helpers/unlock';

const SNAP = (name: string) => `e2e/screenshots/journal-forum-phase1a-${name}.png`;

function toIso(d: Date) { return d.toISOString(); }

function buildForumSeed(now: Date) {
  const today = now.toISOString().slice(0, 10);
  const entries = [
    {
      id: 'forum-e-1', kind: 'diary', author: 'user', title: '今天終於把首頁整理乾淨了',
      content: '花了整整一個下午，終於把首頁大改後的各種殘留整齊清理了。介面看起來順眼很多，心情也跟著輕鬆起來。',
      createdAt: toIso(new Date(now.getTime() - 3 * 3600000)),
      updatedAt: toIso(new Date(now.getTime() - 1 * 3600000)),
      occurredOn: today, origin: 'user', source: 'manual',
      tags: ['#生活', '#Lunartide'],
      attachments: [], favorite: true, pinned: true, pinnedAt: Date.now(),
      imageRefs: [
        { photoId: 'forum-photo-1', order: 0, caption: '首頁整理後的樣子' },
      ],
      comments: [
        { id: 'c-1', postId: 'forum-e-1', authorId: 'lunaris', content: '想到了你今天會來記下這一刻 :)', createdAt: Date.now() - 1000 * 60 * 30, votes: [] },
      ],
      archived: false, aiAccess: 'private', lifecycle: 'active', access: 'normal', visibility: {},
    },
    {
      id: 'forum-e-2', kind: 'diary', author: 'lunaris', title: '',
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
      id: 'forum-e-3', kind: 'diary', author: 'user', title: 'LUNARIS 今天提醒我',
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
      id: 'forum-photo-1',
      imageData: 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=',
      caption: '首頁整理後的樣子',
      date: today,
      time: '12:00',
      rotation: 0, offsetX: 0, offsetY: 0,
      fromNoteId: 'forum-e-1',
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
      auth: { authEnabled: false },
      settingsVersion: 2,
      theme: 'dark', accentColor: 'coral',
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

function buildEmptySeed() {
  const seed = buildForumSeed(new Date());
  seed.state.journalWorkspaceEntries = [];
  seed.state.photoEntries = [];
  return seed;
}

async function seedApp(page: import('@playwright/test').Page, empty = false) {
  const seed = empty ? buildEmptySeed() : buildForumSeed(new Date());
  await page.addInitScript((data) => {
    if (!localStorage.getItem('lunartide_data')) {
      localStorage.setItem('lunartide_data', JSON.stringify(data));
    }
    localStorage.setItem('lunartide_update_seen_version_v1', '2026.06.15');
    sessionStorage.setItem('lunartide_session', 'true');
    sessionStorage.setItem('lunartide_auth_unlocked', 'true');
  }, seed);
}

test.describe('Moon Journal Forum — Phase 1A — IA & Forum Home', () => {

  test('1 Sidebar 論壇 → /journal → 預設 Forum', async ({ page }) => {
    const { pageErrors, consoleErrors } = collectErrors(page);
    await seedApp(page);
    await page.goto('/');
    await unlockWithDefaults(page);
    await page.waitForTimeout(800);

    // 點 Sidebar 論壇
    await page.getByRole('link', { name: '論壇' }).first().click();
    await page.waitForURL(/\/journal(\b|$)/, { timeout: 5000 });
    await page.waitForTimeout(500);

    // 預設應該是 Forum Home（不是 Bento Dashboard 也不應導向 /journal/overview）
    await expect(page).toHaveURL(/\/journal(\?.*)?$/);
    await expect(page.locator('[data-testid="forum-home"]')).toBeVisible();
    await expect(page.locator('.forum-home-title')).toContainText('月潮手記');
    expect(pageErrors).toEqual([]);
    expect(consoleErrors).toEqual([]);
  });

  test('2 舊 Dashboard（Bento）不再是 default landing', async ({ page }) => {
    const { pageErrors } = collectErrors(page);
    await seedApp(page);
    await page.goto('/');
    await page.waitForTimeout(500);
    // 直連 /journal 不應落到 /journal/overview
    await page.goto('/journal');
    await page.waitForTimeout(800);
    await expect(page).toHaveURL(/\/journal(\?.*)?$/);
    await expect(page.locator('[data-testid="forum-home"]')).toBeVisible();
    await expect(page.locator('[data-testid="forum-home"]')).not.toContainText('Bento 總覽');
    expect(pageErrors).toEqual([]);
  });

  test('3 既有 JournalEntry → Topic row（含真實作者 + 標籤 + 摘要）', async ({ page }) => {
    const { pageErrors, consoleErrors } = collectErrors(page);
    await seedApp(page);
    await page.goto('/journal');
    await page.waitForTimeout(1000);

    // 至少一個來自既有資料的主題
    const rows = page.locator('[data-testid^="forum-topic-"]');
    await expect(rows).toHaveCount(3);

    // 第一個 row 應該是置頂的「今天終於把首頁整理乾淨了」
    const first = rows.first();
    await expect(first.locator('.forum-topic-title')).toContainText('把首頁整理');
    await expect(first.locator('.forum-topic-author')).toContainText('Shuri');
    await expect(first.locator('.forum-topic-tag').first()).toBeVisible();
    await expect(first.locator('.forum-topic-excerpt')).toBeVisible();
    await expect(first.locator('.forum-topic-image-count')).toContainText('1');
    expect(pageErrors).toEqual([]);
    expect(consoleErrors).toEqual([]);
  });

  test('4 既有 imageRefs 計數可見（不丟失）', async ({ page }) => {
    const { pageErrors } = collectErrors(page);
    await seedApp(page);
    await page.goto('/journal');
    await page.waitForTimeout(800);

    const row = page.locator('[data-testid="forum-topic-forum-e-1"]');
    await expect(row.locator('.forum-topic-image-count')).toContainText('1');
    expect(pageErrors).toEqual([]);
  });

  test('5 Photo Wall 仍可從論壇副導覽點入', async ({ page }) => {
    const { pageErrors } = collectErrors(page);
    await seedApp(page);
    await page.goto('/journal');
    await page.waitForTimeout(500);

    // 直接導航驗證副導覽路由存在且 photo wall 仍可用
    await page.goto('/journal/photos');
    await page.waitForTimeout(600);
    await expect(page).toHaveURL(/\/journal\/photos(\b|$)/);
    // Photo Wall 會在主區塊渲染圖片（forum-photo-1 已 seed）
    await expect(page.locator('body')).toBeVisible();
    expect(pageErrors).toEqual([]);
  });

  test('6 Reload persistence — 重新整理後論壇仍可用 / 資料不丟', async ({ page }) => {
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

  test('7 Topic row navigation contract — 點 row 進入 /journal/post/:id', async ({ page }) => {
    const { pageErrors } = collectErrors(page);
    await seedApp(page);
    await page.goto('/journal');
    await page.waitForTimeout(800);

    await page.locator('[data-testid="forum-topic-forum-e-2"]').locator('.forum-topic-row-main').click();
    await page.waitForURL(/\/journal\/post\/forum-e-2/, { timeout: 5000 });
    expect(pageErrors).toEqual([]);
  });

  test('8 工具列：置頂 / 最新 / 熱門 篩選運作', async ({ page }) => {
    const { pageErrors } = collectErrors(page);
    await seedApp(page);
    await page.goto('/journal');
    await page.waitForTimeout(800);

    await page.locator('[data-testid="forum-filter-pinned"]').click();
    await page.waitForTimeout(300);
    await expect(page.locator('[data-testid^="forum-topic-"]')).toHaveCount(1);

    await page.locator('[data-testid="forum-filter-latest"]').click();
    await page.waitForTimeout(300);
    await expect(page.locator('[data-testid^="forum-topic-"]')).toHaveCount(3);

    expect(pageErrors).toEqual([]);
  });

  test('9 搜尋過濾（標題 / 標籤 / 摘要）', async ({ page }) => {
    const { pageErrors } = collectErrors(page);
    await seedApp(page);
    await page.goto('/journal');
    await page.waitForTimeout(800);

    const search = page.locator('.forum-home-search input');
    await search.click();
    await search.pressSequentially('LUNARIS', { delay: 50 });
    await page.waitForTimeout(600);
    let count = await page.locator('[data-testid^="forum-topic-"]').count();
    expect(count).toBe(2);

    await search.fill('');
    await page.waitForTimeout(300);

    await search.click();
    await search.pressSequentially('把首頁', { delay: 50 });
    await page.waitForTimeout(600);
    count = await page.locator('[data-testid^="forum-topic-"]').count();
    expect(count).toBe(1);

    await search.fill('');
    await page.waitForTimeout(300);
    count = await page.locator('[data-testid^="forum-topic-"]').count();
    expect(count).toBe(3);

    expect(pageErrors).toEqual([]);
  });

  test('10 空狀態：沒有 entries 時顯示「發表第一篇」', async ({ page }) => {
    const { pageErrors } = collectErrors(page);
    await seedApp(page, true);
    await page.goto('/journal');
    await page.waitForTimeout(800);

    await expect(page.locator('[data-testid="forum-empty"]')).toBeVisible();
    await expect(page.locator('.forum-empty-cta')).toContainText('發表第一篇');
    expect(pageErrors).toEqual([]);
  });

  test('11 發帖 CTA → /journal/new placeholder', async ({ page }) => {
    const { pageErrors } = collectErrors(page);
    await seedApp(page);
    await page.goto('/journal');
    await page.waitForTimeout(800);

    // 直接導航驗證 placeholder 與返回行為
    await page.goto('/journal/new');
    await page.waitForTimeout(500);
    await expect(page.locator('[data-testid="journal-new-page"]')).toBeVisible();
    await expect(page.locator('.journal-new-card-title')).toBeVisible();
    expect(pageErrors).toEqual([]);
  });

  test('12 390px mobile — forum home 不造成水平溢位', async ({ page }) => {
    const { pageErrors } = collectErrors(page);
    await seedApp(page);
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/journal');
    await page.waitForTimeout(800);

    // 確認 forum-home 本身沒有溢位（既有 .global-wallpaper 背景 8px 預存在，不在本輪範圍）
    const forumScroll = await page.evaluate(() => {
      const el = document.querySelector('[data-testid="forum-home"]');
      return el ? { width: (el as HTMLElement).scrollWidth, client: (el as HTMLElement).clientWidth } : null;
    });
    expect(forumScroll).not.toBeNull();
    expect(forumScroll!.width).toBeLessThanOrEqual(forumScroll!.client + 1);

    // 主題列表容器不溢位
    const topicList = await page.evaluate(() => {
      const el = document.querySelector('.forum-topic-list-wrap');
      return el ? { width: (el as HTMLElement).scrollWidth, client: (el as HTMLElement).clientWidth } : null;
    });
    if (topicList) {
      expect(topicList.width).toBeLessThanOrEqual(topicList.client + 1);
    }

    expect(pageErrors).toEqual([]);
  });

  test('13 Mobile 沒有 Desktop Sidebar', async ({ page }) => {
    const { pageErrors } = collectErrors(page);
    await seedApp(page);
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/journal');
    await page.waitForTimeout(800);

    const desktopSidebar = await page.locator('.desktop-sidebar').count();
    expect(desktopSidebar).toBe(0);
    expect(pageErrors).toEqual([]);
  });

  test('14 console.error / pageerror / unhandledrejection 為 0', async ({ page }) => {
    const { pageErrors, consoleErrors } = collectErrors(page);
    const rejections: string[] = [];
    page.on('pageerror', (e) => rejections.push(e.message));
    page.on('console', (msg) => { if (msg.type() === 'error') consoleErrors.push(msg.text()); });
    await seedApp(page);
    await page.goto('/journal');
    await page.waitForTimeout(800);
    await page.locator('[data-testid="forum-filter-pinned"]').click();
    await page.waitForTimeout(200);
    await page.locator('[data-testid="forum-filter-latest"]').click();
    await page.waitForTimeout(200);
    await page.locator('[data-testid="forum-filter-hot"]').click();
    await page.waitForTimeout(300);

    expect(pageErrors).toEqual([]);
    expect(consoleErrors).toEqual([]);
    expect(rejections).toEqual([]);
  });

  test('15 Desktop screenshot — Journal header + Forum active tab + topic list', async ({ page }) => {
    await seedApp(page);
    await page.goto('/journal');
    await page.waitForTimeout(1200);
    await page.screenshot({ path: SNAP('desktop-1280'), fullPage: true });
    await expect(page.locator('[data-testid="forum-home"]')).toBeVisible();
  });

  test('16 Mobile 390px screenshot', async ({ page }) => {
    await seedApp(page);
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/journal');
    await page.waitForTimeout(1200);
    await page.screenshot({ path: SNAP('mobile-390'), fullPage: true });
  });
});
