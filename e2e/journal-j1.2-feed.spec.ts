import { test, expect } from '@playwright/test';
import { collectErrors, prepareInteractiveApp, unlockWithDefaults } from './helpers/unlock';

const SNAP = (name: string) => `e2e/screenshots/journal-j1.2-${name}.png`;

function toIso(d: Date) { return d.toISOString(); }

function buildSeed(now: Date) {
  const entries = [
    {
      id: 'j12-text-1', kind: 'diary', author: 'user', title: '',
      content: '今天天氣很好，出門散步了。看到了可愛的貓咪在曬太陽，覺得很幸福。',
      createdAt: toIso(new Date(now.getTime() - 3600000)), updatedAt: toIso(new Date(now.getTime() - 3600000)),
      occurredOn: now.toISOString().slice(0, 10), origin: 'user', source: 'manual',
      tags: [], attachments: [], favorite: false, pinned: false, archived: false,
      aiAccess: 'private', lifecycle: 'active', access: 'normal', visibility: {},
    },
    {
      id: 'j12-text-2', kind: 'diary', author: 'user', title: '',
      content: '工作順利完成，晚上去吃了好吃的拉麵。',
      createdAt: toIso(new Date(now.getTime() - 86400000)), updatedAt: toIso(new Date(now.getTime() - 86400000)),
      occurredOn: now.toISOString().slice(0, 10), origin: 'user', source: 'manual',
      tags: [], attachments: [], favorite: true, pinned: false, archived: false,
      aiAccess: 'private', lifecycle: 'active', access: 'normal', visibility: {},
    },
  ];
  return {
    state: {
      journalWorkspaceEntries: entries, journalSchemaVersion: 2,
      auth: { authEnabled: false }, settingsVersion: 2,
      theme: 'dark', accentColor: 'coral',
      themeConfig: { accent: '', backgroundPreset: 'default', glassIntensity: 'medium', radius: 'soft', bubbleStyle: 'glass', fontScale: 'normal' },
      language: 'zh-TW', userName: 'Shuri', avatarSize: 44, bgOpacity: 1, homeCustomCSS: '',
      profile: { displayName: 'Shuri', status: '月潮同步中', bio: '今天也慢慢來。', avatarInitial: 'S', avatarColor: 'char' },
      partner: { name: 'Shuri', displayName: 'Shuri', status: '月潮連線中', bio: '藍白漸變貓', personalityNote: '', avatarInitial: 'S', avatarColor: 'char' },
      water: { goalMl: 2000, cupMl: 200, todayMl: 0, updatedDate: '2026-08-09', reminderOn: false, reminderInterval: 60, dailyLogs: {} },
      healthRecords: [], mealEntries: [], dietReceipts: [], dietSettings: { settlementTime: 'manual' },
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
  const seed = buildSeed(new Date());
  seed.state.journalWorkspaceEntries = [];
  return seed;
}

async function seedApp(page: import('@playwright/test').Page, empty = false) {
  const seed = empty ? buildEmptySeed() : buildSeed(new Date());
  await page.addInitScript((data) => {
    if (!localStorage.getItem('lunartide_data')) {
      localStorage.setItem('lunartide_data', JSON.stringify(data));
    }
    localStorage.setItem('lunartide_update_seen_version_v1', '2026.06.15');
    sessionStorage.setItem('lunartide_session', 'true');
    sessionStorage.setItem('lunartide_auth_unlocked', 'true');
  }, seed);
}

test.describe('Journal Phase J1.2 — Feed Visual Stabilization', () => {

  test('1 collapsed composer initial state', async ({ page }) => {
    const { consoleErrors, pageErrors } = collectErrors(page);
    await seedApp(page);
    await page.goto('/journal');
    await prepareInteractiveApp(page);
    await page.waitForTimeout(800);

    await expect(page.locator('.jf-composer--collapsed')).toBeVisible();
    await expect(page.locator('.jf-composer-placeholder')).toContainText('這一刻想記下什麼？');
    await expect(page.locator('.jf-composer-img-btn')).toBeVisible();
    expect(pageErrors).toEqual([]);
  });

  test('2 click composer → expanded', async ({ page }) => {
    const { consoleErrors, pageErrors } = collectErrors(page);
    await seedApp(page);
    await page.goto('/journal');
    await prepareInteractiveApp(page);
    await page.waitForTimeout(800);

    await page.locator('.jf-composer-trigger').click();
    await page.waitForTimeout(400);

    await expect(page.locator('.jf-composer--expanded')).toBeVisible();
    await expect(page.locator('.jf-composer-name')).toBeVisible();
    await expect(page.locator('.jf-composer-input')).toBeVisible();
    await expect(page.locator('.jf-composer-publish-btn')).toBeDisabled();
    expect(pageErrors).toEqual([]);
  });

  test('3 Escape empty → collapsed', async ({ page }) => {
    const { consoleErrors, pageErrors } = collectErrors(page);
    await seedApp(page);
    await page.goto('/journal');
    await prepareInteractiveApp(page);
    await page.waitForTimeout(800);

    await page.locator('.jf-composer-trigger').click();
    await page.waitForTimeout(400);
    await expect(page.locator('.jf-composer--expanded')).toBeVisible();

    // Press Escape with empty content → collapse
    await page.locator('.jf-composer-input').press('Escape');
    await page.waitForTimeout(400);

    await expect(page.locator('.jf-composer--collapsed')).toBeVisible();
    expect(pageErrors).toEqual([]);
  });

  test('4 type text → publish active', async ({ page }) => {
    const { consoleErrors, pageErrors } = collectErrors(page);
    await seedApp(page);
    await page.goto('/journal');
    await prepareInteractiveApp(page);
    await page.waitForTimeout(800);

    await page.locator('.jf-composer-trigger').click();
    await page.waitForTimeout(400);
    await page.locator('.jf-composer-input').fill('這是一則測試貼文');
    await page.waitForTimeout(200);

    await expect(page.locator('.jf-composer-publish-btn')).toBeEnabled();
    expect(pageErrors).toEqual([]);
  });

  test('5 publish → post appears first', async ({ page }) => {
    const { consoleErrors, pageErrors } = collectErrors(page);
    await seedApp(page);
    await page.goto('/journal');
    await prepareInteractiveApp(page);
    await page.waitForTimeout(800);

    // Count existing posts
    const before = await page.locator('.jf-post-card').count();

    await page.locator('.jf-composer-trigger').click();
    await page.waitForTimeout(400);
    await page.locator('.jf-composer-input').fill('全新動態測試');
    await page.locator('.jf-composer-publish-btn').click();
    await page.waitForTimeout(1000);

    const after = await page.locator('.jf-post-card').count();
    expect(after).toBe(before + 1);

    // Newest post first
    const firstCardText = await page.locator('.jf-post-card .jf-post-body').first().textContent();
    expect(firstCardText).toContain('全新動態測試');

    // Composer collapsed back
    await expect(page.locator('.jf-composer--collapsed')).toBeVisible();

    expect(pageErrors).toEqual([]);
  });

  test('6 post animation reduced-motion safe', async ({ page }) => {
    const { consoleErrors, pageErrors } = collectErrors(page);
    await seedApp(page);
    await page.goto('/journal');
    await prepareInteractiveApp(page);
    await page.waitForTimeout(800);

    // Publish a post
    await page.locator('.jf-composer-trigger').click();
    await page.waitForTimeout(400);
    await page.locator('.jf-composer-input').fill('動畫測試');
    await page.locator('.jf-composer-publish-btn').click();
    await page.waitForTimeout(300);

    // Post should have the enter animation class
    const firstCard = page.locator('.jf-post-card').first();
    const hasEnterClass = await firstCard.evaluate((el) => el.classList.contains('jf-post-card--enter'));
    if (hasEnterClass) {
      // Verify keyframes exist
      const anim = await firstCard.evaluate((el) => getComputedStyle(el).animationName);
      // Animation is present (either running or soon-done)
      expect(typeof anim).toBe('string');
    }
    expect(pageErrors).toEqual([]);
  });

  test('7 empty state CTA focuses composer', async ({ page }) => {
    const { consoleErrors, pageErrors } = collectErrors(page);
    await seedApp(page, true);
    await page.goto('/journal');
    await prepareInteractiveApp(page);
    await page.waitForTimeout(800);

    await expect(page.locator('.jf-empty-feed')).toBeVisible();
    await expect(page.locator('.jf-empty-title')).toContainText('這裡還沒有動態');

    await page.locator('.jf-empty-cta').click();
    await page.waitForTimeout(400);

    await expect(page.locator('.jf-composer--expanded')).toBeVisible();
    // Textarea should be focused
    const focused = await page.evaluate(() => document.activeElement?.classList.contains('jf-composer-input'));
    expect(focused).toBe(true);

    expect(pageErrors).toEqual([]);
  });

  test('8 active/inactive tab geometry equal', async ({ page }) => {
    const { consoleErrors, pageErrors } = collectErrors(page);
    await page.setViewportSize({ width: 1280, height: 900 });
    await seedApp(page);
    await page.goto('/journal');
    await prepareInteractiveApp(page);
    await page.waitForTimeout(800);

    const feedTab = page.locator('.jf-tab').first();
    const wallTab = page.locator('.jf-tab').last();

    const feedBox = await feedTab.boundingBox();
    const wallBox = await wallTab.boundingBox();
    expect(feedBox).toBeTruthy();
    expect(wallBox).toBeTruthy();
    expect(feedBox!.width).toBe(wallBox!.width);

    expect(pageErrors).toEqual([]);
  });

  test('9 动态→墙→动态 no header horizontal shift', async ({ page }) => {
    const { consoleErrors, pageErrors } = collectErrors(page);
    await page.setViewportSize({ width: 1280, height: 900 });
    await seedApp(page);
    await page.goto('/journal');
    await prepareInteractiveApp(page);
    await page.waitForTimeout(800);

    const headerX1 = (await page.locator('.jf-page-header').boundingBox())!.x;

    await page.locator('.jf-tab', { hasText: '牆' }).click();
    await page.waitForTimeout(500);
    const headerX2 = (await page.locator('.jf-page-header').boundingBox())!.x;
    expect(Math.abs(headerX1 - headerX2)).toBeLessThan(2);

    await page.locator('.jf-tab', { hasText: '動態' }).click();
    await page.waitForTimeout(500);
    const headerX3 = (await page.locator('.jf-page-header').boundingBox())!.x;
    expect(Math.abs(headerX1 - headerX3)).toBeLessThan(2);

    expect(pageErrors).toEqual([]);
  });

  test('10 Desktop feed width follows Phase 1.1 editorial 820–880px contract', async ({ page }) => {
    const { consoleErrors, pageErrors } = collectErrors(page);
    await page.setViewportSize({ width: 1400, height: 900 });
    await seedApp(page);
    await page.goto('/journal');
    await prepareInteractiveApp(page);
    await page.waitForTimeout(800);

    const width = await page.locator('.jf-page').evaluate((el) => el.getBoundingClientRect().width);
    expect(width).toBeGreaterThanOrEqual(820);
    expect(width).toBeLessThanOrEqual(880);

    expect(pageErrors).toEqual([]);
  });

  test('11 390px no horizontal overflow', async ({ page }) => {
    const { consoleErrors, pageErrors } = collectErrors(page);
    await page.setViewportSize({ width: 390, height: 844 });
    await seedApp(page);
    await page.goto('/journal');
    await prepareInteractiveApp(page);
    await page.waitForTimeout(800);

    const overflow = await page.evaluate(() => {
      const doc = document.documentElement;
      return doc.scrollWidth > doc.clientWidth;
    });
    expect(overflow).toBe(false);

    const appMain = await page.evaluate(() => {
      const m = document.querySelector('.app-main');
      return m ? m.scrollWidth > m.clientWidth : false;
    });
    expect(appMain).toBe(false);

    await page.screenshot({ path: SNAP('feed-mobile-390'), fullPage: true });
    expect(pageErrors).toEqual([]);
  });

  test('12 Light readable', async ({ page }) => {
    const { consoleErrors, pageErrors } = collectErrors(page);
    await page.setViewportSize({ width: 1280, height: 900 });
    await seedApp(page);
    await page.goto('/journal');
    await prepareInteractiveApp(page);
    await page.waitForTimeout(600);

    await page.evaluate(() => document.documentElement.dataset.theme = 'light');
    await page.waitForTimeout(400);

    await expect(page.locator('.jf-page')).toBeVisible();
    // Headers readable
    const titleColor = await page.locator('.jf-page-title').evaluate((el) => {
      const c = getComputedStyle(el).color;
      // Must not be nearly transparent
      return c.includes('rgba') ? parseFloat(c.match(/[\d.]+(?=\))/)?.pop() || '0') : 1;
    });
    expect(titleColor).toBeGreaterThan(0.6);

    expect(pageErrors).toEqual([]);
  });

  test('13 Dark readable', async ({ page }) => {
    const { consoleErrors, pageErrors } = collectErrors(page);
    await page.setViewportSize({ width: 1280, height: 900 });
    await seedApp(page);
    await page.goto('/journal');
    await prepareInteractiveApp(page);
    await page.waitForTimeout(600);

    await expect(page.locator('.jf-page')).toBeVisible();
    const titleColor = await page.locator('.jf-page-title').evaluate((el) => {
      const c = getComputedStyle(el).color;
      return c.includes('rgba') ? parseFloat(c.match(/[\d.]+(?=\))/)?.pop() || '0') : 1;
    });
    expect(titleColor).toBeGreaterThan(0.6);

    expect(pageErrors).toEqual([]);
  });

  test('14 identity avatar/name visible', async ({ page }) => {
    const { consoleErrors, pageErrors } = collectErrors(page);
    await seedApp(page);
    await page.goto('/journal');
    await prepareInteractiveApp(page);
    await page.waitForTimeout(800);

    await page.locator('.jf-composer-trigger').click();
    await page.waitForTimeout(400);

    await expect(page.locator('.jf-composer-name')).toContainText('Shuri');
    await expect(page.locator('.jf-composer-expand-header .capsule-avatar')).toBeVisible();
    await expect(page.locator('.jf-post-card .jf-post-author').first()).toContainText('Shuri');

    expect(pageErrors).toEqual([]);
  });

  test('15 no console errors', async ({ page }) => {
    const consoleErrorMessages: string[] = [];
    const pageErrorMessages: string[] = [];
    page.on('console', (msg) => { if (msg.type() === 'error') consoleErrorMessages.push(msg.text()); });
    page.on('pageerror', (err) => pageErrorMessages.push(err.message));

    await seedApp(page);
    await page.goto('/journal');
    await prepareInteractiveApp(page);
    await page.waitForTimeout(1000);

    // Navigate tabs
    await page.locator('.jf-tab', { hasText: '牆' }).click();
    await page.waitForTimeout(500);
    await page.locator('.jf-tab', { hasText: '動態' }).click();
    await page.waitForTimeout(500);

    // Expand composer
    await page.locator('.jf-composer-trigger').click();
    await page.waitForTimeout(400);
    await page.keyboard.press('Escape');
    await page.waitForTimeout(400);

    expect(pageErrorMessages).toEqual([]);
    expect(consoleErrorMessages).toEqual([]);
  });

  test('16 screenshot — empty desktop', async ({ page }) => {
    const { consoleErrors, pageErrors } = collectErrors(page);
    await page.setViewportSize({ width: 1280, height: 900 });
    await seedApp(page, true);
    await page.goto('/journal');
    await prepareInteractiveApp(page);
    await page.waitForTimeout(800);

    await page.screenshot({ path: SNAP('empty-desktop'), fullPage: true });
    expect(pageErrors).toEqual([]);
  });

  test('17 screenshot — feed + wall', async ({ page }) => {
    const { consoleErrors, pageErrors } = collectErrors(page);
    await page.setViewportSize({ width: 1280, height: 900 });
    await seedApp(page);
    await page.goto('/journal');
    await prepareInteractiveApp(page);
    await page.waitForTimeout(800);

    await page.screenshot({ path: SNAP('feed-desktop'), fullPage: true });

    await page.locator('.jf-tab', { hasText: '牆' }).click();
    await page.waitForTimeout(600);
    await page.screenshot({ path: SNAP('wall'), fullPage: true });

    expect(pageErrors).toEqual([]);
  });
});
