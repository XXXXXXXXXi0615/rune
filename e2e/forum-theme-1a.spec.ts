import { test, expect } from '@playwright/test';
import { collectErrors, unlockWithDefaults } from './helpers/unlock';

const SHOT_DIR = 'docs/screenshots/forum-theme';

function buildSeed(now: Date, theme: 'light' | 'dark') {
  const today = now.toISOString().slice(0, 10);
  const entries = [
    {
      id: 'theme-e-1', kind: 'diary', author: 'user', title: '今天終於把首頁整理乾淨了',
      content: '花了整整一個下午，終於把首頁大改後的各種殘留整齊清理了。介面看起來順眼很多，心情也跟著輕鬆起來。',
      createdAt: toIso(new Date(now.getTime() - 3 * 3600000)),
      updatedAt: toIso(new Date(now.getTime() - 1 * 3600000)),
      occurredOn: today, origin: 'user', source: 'manual',
      tags: ['#生活', '#Lunartide'],
      attachments: [], favorite: true, pinned: true, pinnedAt: Date.now(),
      imageRefs: [
        { photoId: 'theme-photo-1', order: 0, caption: '首頁整理後的樣子' },
      ],
      comments: [
        { id: 'c-1', postId: 'theme-e-1', authorId: 'lunaris', content: '想到了你今天會來記下這一刻 :)', createdAt: Date.now() - 1000 * 60 * 30, votes: [] },
      ],
      archived: false, aiAccess: 'private', lifecycle: 'active', access: 'normal', visibility: {},
    },
    {
      id: 'theme-e-2', kind: 'diary', author: 'lunaris', title: '',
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
      id: 'theme-e-3', kind: 'diary', author: 'user', title: 'LUNARIS 今天提醒我',
      content: '今天去整理桌面，LUNARIS 用一句話提醒我，要從當下開始整理、不用全部一次解決。',
      createdAt: toIso(new Date(now.getTime() - 2 * 86400000)),
      updatedAt: toIso(new Date(now.getTime() - 2 * 86400000)),
      occurredOn: today, origin: 'user', source: 'manual',
      tags: ['#整理'],
      attachments: [], favorite: false, pinned: false, imageRefs: [],
      comments: [],
      archived: false, aiAccess: 'private', lifecycle: 'active', access: 'normal', visibility: {},
    },
  ];
  const photoEntries = [
    {
      id: 'theme-photo-1',
      imageData: 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=',
      caption: '首頁整理後的樣子',
      date: today,
      time: '12:00',
      rotation: 0, offsetX: 0, offsetY: 0,
      fromNoteId: 'theme-e-1',
      pinColor: '#b98f4e',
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
      theme,
      accentColor: 'coral',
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

function toIso(d: Date) { return d.toISOString(); }

async function seedApp(page: import('@playwright/test').Page, theme: 'light' | 'dark' = 'light') {
  const seed = buildSeed(new Date(), theme);
  await page.addInitScript((data) => {
    if (!localStorage.getItem('lunartide_data')) {
      localStorage.setItem('lunartide_data', JSON.stringify(data));
    }
    localStorage.setItem('lunartide_update_seen_version_v1', '2026.06.15');
    sessionStorage.setItem('lunartide_session', 'true');
    sessionStorage.setItem('lunartide_auth_unlocked', 'true');
  }, seed);
}

test.describe('Forum Theme Phase 1A — sidebar rename + themed surfaces', () => {

  test('1 Sidebar 手記 renamed to 論壇 (desktop nav, no 手記)', async ({ page }) => {
    await seedApp(page);
    await page.goto('/');
    await unlockWithDefaults(page);
    await page.waitForTimeout(800);
    const navItems = page.locator('.desktop-nav .desktop-nav-item');
    await expect(navItems.locator('.desktop-nav-label', { hasText: '論壇' })).toBeVisible();
    const labels = await navItems.locator('.desktop-nav-label').allTextContents();
    expect(labels).not.toContain('手記');
  });

  test('2 Forum index — paper theme tokens applied; header keeps 月潮手記', async ({ page }) => {
    const { pageErrors, consoleErrors } = collectErrors(page);
    await seedApp(page);
    await page.goto('/journal');
    await page.waitForTimeout(1000);

    await expect(page.locator('[data-testid="forum-home"]')).toBeVisible();
    await expect(page.locator('.forum-home-title')).toContainText('月潮手記');

    const bg = await page.evaluate(() => {
      const el = document.querySelector('.forum-home');
      const cs = el ? getComputedStyle(el) : null;
      const title = document.querySelector('.forum-home-title-mark');
      return {
        paper: cs ? cs.backgroundColor : '',
        titleMarkBg: title ? getComputedStyle(title).backgroundColor : '',
        ink: cs ? cs.color : '',
      };
    });
    // light theme cream paper #f6f0e4
    expect(bg.paper).toBe('rgb(246, 240, 228)');

    await expect(page.locator('.forum-board-panel')).toBeVisible();
    await expect(page.locator('.forum-topic-list')).toBeVisible();
    await expect(page.locator('.forum-right-panel')).toBeVisible();
    await expect(page.locator('[data-testid="forum-topic-theme-e-1"]')).toContainText('把首頁整理');
    expect(pageErrors).toEqual([]);
    expect(consoleErrors).toEqual([]);
  });

  test('3 Thread detail — paper post card + breadcrumb + replies themed', async ({ page }) => {
    const { pageErrors, consoleErrors } = collectErrors(page);
    await seedApp(page);
    await page.goto('/journal');
    await page.waitForTimeout(900);
    await page.locator('[data-testid="forum-topic-theme-e-1"]').locator('.forum-topic-row-main').click();
    await page.waitForURL(/\/journal\/post\/theme-e-1/, { timeout: 5000 });
    await page.waitForTimeout(600);

    const main = page.locator('.jf-thread-page');
    await expect(main).toBeVisible();
    await expect(main.locator('.jf-breadcrumb')).toBeVisible();
    await expect(main.locator('.jf-breadcrumb')).toContainText('論壇');
    await expect(main.locator('.jf-breadcrumb-current')).toContainText('討論串');
    await expect(main.locator('.jf-post-card')).toBeVisible();
    await expect(main.locator('.jf-thread')).toBeVisible();
    await expect(main.locator('.jf-comment')).toHaveCount(1);

    const paper = await page.evaluate(() => {
      const el = document.querySelector('.jf-thread-page');
      return el ? getComputedStyle(el).backgroundColor : '';
    });
    expect(paper).toBe('rgb(246, 240, 228)');
    expect(pageErrors).toEqual([]);
    expect(consoleErrors).toEqual([]);
  });

  test('4 New post — themed placeholder card', async ({ page }) => {
    const { pageErrors, consoleErrors } = collectErrors(page);
    await seedApp(page);
    await page.goto('/journal/new');
    await page.waitForTimeout(700);
    await expect(page.locator('[data-testid="journal-new-page"]')).toBeVisible();
    await expect(page.locator('.journal-new-card')).toBeVisible();
    await expect(page.locator('.journal-new-card-title')).toContainText('完整發帖介面即將到來');
    expect(pageErrors).toEqual([]);
    expect(consoleErrors).toEqual([]);
  });

  test('5 Dark mode — tokens switch to warm dark paper', async ({ page }) => {
    const { pageErrors } = collectErrors(page);
    await seedApp(page, 'dark');
    await page.goto('/journal');
    await page.waitForTimeout(900);
    const paper = await page.evaluate(() => {
      const el = document.querySelector('.forum-home');
      return el ? getComputedStyle(el).backgroundColor : '';
    });
    expect(paper).toBe('rgb(22, 18, 14)');
    expect(pageErrors).toEqual([]);
  });

  test('6 Mobile 390 — themed forum no horizontal overflow', async ({ page }) => {
    const { pageErrors } = collectErrors(page);
    await seedApp(page);
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/journal');
    await page.waitForTimeout(900);
    const overflow = await page.evaluate(() => {
      const el = document.querySelector('[data-testid="forum-home"]');
      return el ? (el as HTMLElement).scrollWidth - (el as HTMLElement).clientWidth : null;
    });
    expect(overflow).not.toBeNull();
    expect(overflow!).toBeLessThanOrEqual(1);
    expect(pageErrors).toEqual([]);
  });

  test('7 Screenshots — forum-index / forum-detail / forum-new-post (desktop 1440×900)', async ({ page }) => {
    await seedApp(page);
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto('/journal');
    await page.waitForTimeout(1400);
    await page.screenshot({ path: `${SHOT_DIR}/forum-index-themed-desktop.png`, fullPage: true });

    await page.locator('[data-testid="forum-topic-theme-e-1"]').locator('.forum-topic-row-main').click();
    await page.waitForURL(/\/journal\/post\/theme-e-1/, { timeout: 5000 });
    await page.waitForTimeout(900);
    await page.screenshot({ path: `${SHOT_DIR}/forum-detail-themed-desktop.png`, fullPage: true });

    await page.goto('/journal/new');
    await page.waitForTimeout(800);
    await page.screenshot({ path: `${SHOT_DIR}/forum-new-post-themed-desktop.png`, fullPage: true });
  });
});
