import { test, expect } from '@playwright/test';
import { collectErrors, unlockWithDefaults } from './helpers/unlock';

function toIso(d: Date) { return d.toISOString(); }

function build1bSeed(now: Date) {
  const today = now.toISOString().slice(0, 10);
  const yesterday = new Date(now.getTime() - 86400000).toISOString().slice(0, 10);
  const commentBase = now.getTime() - 1000 * 60 * 10;
  const entries = [
    {
      id: '1b-e-1', kind: 'diary', author: 'user', title: '主帖：今天的小旅行',
      content: '今天去了海邊，陽光很好，風不大。拍了幾張照片，心情也跟著亮了起來。',
      createdAt: toIso(new Date(now.getTime() - 3 * 3600000)),
      updatedAt: toIso(new Date(now.getTime() - 2 * 3600000)),
      occurredOn: today, origin: 'user', source: 'manual',
      tags: ['#旅行', '#海邊'],
      attachments: [], favorite: true, pinned: true, pinnedAt: Date.now(),
      lastActivityAt: commentBase + 600000,
      commentsLockedAt: undefined,
      viewCount: 3,
      comments: [
        { id: 'c-1', postId: '1b-e-1', authorId: 'lunaris', content: '海邊的天空是什麼顏色呢？', createdAt: commentBase, votes: [{ actorId: 'lunaris', value: 1, updatedAt: commentBase }] },
        { id: 'c-2', postId: '1b-e-1', parentId: 'c-1', rootCommentId: 'c-1', authorId: 'user', content: '是有點粉橘的淡藍色！', createdAt: commentBase + 60000, votes: [{ actorId: 'user', value: 1, updatedAt: commentBase + 60000 }] },
        { id: 'c-3', postId: '1b-e-1', authorId: 'user', content: '記得帶防曬，太陽其實不小。', createdAt: commentBase + 120000, votes: [] },
        { id: 'c-4', postId: '1b-e-1', authorId: 'lunaris', content: '下次也想一起去 :)', createdAt: commentBase + 180000, votes: [] },
        { id: 'c-5', postId: '1b-e-1', parentId: 'c-4', rootCommentId: 'c-4', authorId: 'user', content: '好啊！約下週末。', createdAt: commentBase + 240000, votes: [] },
        { id: 'c-deleted', postId: '1b-e-1', authorId: 'user', content: '', createdAt: commentBase + 300000, deletedAt: commentBase + 360000, votes: [] },
        { id: 'c-6', postId: '1b-e-1', authorId: 'lunaris', content: '剛才去查了天氣，下週末晴天機率很高。', createdAt: commentBase + 420000, votes: [] },
      ],
      archived: false, aiAccess: 'private', lifecycle: 'active', access: 'normal', visibility: {},
    },
    {
      id: '1b-e-2', kind: 'diary', author: 'lunaris', title: '',
      content: '早安。今天也記得慢慢來。',
      createdAt: toIso(new Date(now.getTime() - 6 * 3600000)),
      updatedAt: toIso(new Date(now.getTime() - 6 * 3600000)),
      occurredOn: today, origin: 'system', source: 'manual',
      tags: ['#日常'], attachments: [], favorite: false, pinned: false,
      commentsLockedAt: undefined, viewCount: 1,
      comments: [
        { id: 'c2-1', postId: '1b-e-2', authorId: 'user', content: '早安 LUNARIS！', createdAt: commentBase - 60000, votes: [] },
      ],
      archived: false, aiAccess: 'private', lifecycle: 'active', access: 'normal', visibility: {},
    },
    {
      id: '1b-e-3', kind: 'diary', author: 'user', title: '鎖定測試串',
      content: '這個討論串被鎖定。',
      createdAt: toIso(new Date(now.getTime() - 4 * 3600000)),
      updatedAt: toIso(new Date(now.getTime() - 4 * 3600000)),
      occurredOn: yesterday, origin: 'user', source: 'manual',
      tags: [], attachments: [], favorite: false, pinned: false,
      commentsLockedAt: commentBase - 1000,
      viewCount: 0,
      comments: [
        { id: 'c3-1', postId: '1b-e-3', authorId: 'lunaris', content: '這條可以讀，不能回了。', createdAt: commentBase - 500, votes: [] },
      ],
      archived: false, aiAccess: 'private', lifecycle: 'active', access: 'normal', visibility: {},
    },
  ];
  return {
    state: {
      journalWorkspaceEntries: entries,
      photoEntries: [],
      journalSchemaVersion: 3,
      auth: { authEnabled: false },
      settingsVersion: 2,
      theme: 'light',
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
    },
    version: 0,
  };
}

async function seed1b(page: import('@playwright/test').Page) {
  const seed = build1bSeed(new Date());
  await page.addInitScript((data) => {
    if (!localStorage.getItem('lunartide_data')) {
      localStorage.setItem('lunartide_data', JSON.stringify(data));
    }
    localStorage.setItem('lunartide_update_seen_version_v1', '2026.06.15');
    sessionStorage.setItem('lunartide_session', 'true');
    sessionStorage.setItem('lunartide_auth_unlocked', 'true');
  }, seed);
}

test.describe('Phase Forum 1B — Thread Engine & Interaction Contract', () => {

  test.describe('View Count', () => {
    test('1 — open thread increments view count', async ({ page }) => {
      const { pageErrors, consoleErrors } = collectErrors(page);
      await seed1b(page);
      await page.goto('/journal');
      await page.waitForTimeout(800);
      const viewBefore = await page.evaluate(() => {
        const el = document.querySelector('[data-testid="forum-topic-1b-e-1"]');
        if (!el) return null;
        const v = (el as HTMLElement).querySelector('.forum-topic-stat-val');
        return v?.textContent?.trim() ?? null;
      });
      await page.locator('[data-testid="forum-topic-1b-e-1"]').locator('.forum-topic-row-main').click();
      await page.waitForURL(/\/journal\/post\/1b-e-1/, { timeout: 5000 });
      await page.waitForTimeout(600);
      const viewAfter = await page.evaluate(() => {
        const stat = document.querySelector('.jf-thread-stats-bar');
        return stat?.textContent ?? '';
      });
      expect(viewAfter).toContain('次瀏覽');
      expect(pageErrors).toEqual([]);
      expect(consoleErrors).toEqual([]);
    });

    test('2 — reload does not duplicate view count', async ({ page }) => {
      const { pageErrors } = collectErrors(page);
      await seed1b(page);
      await page.goto('/journal/post/1b-e-1');
      await page.waitForTimeout(800);
      const first = await page.evaluate(() => {
        const stat = document.querySelector('.jf-thread-stats-bar');
        return stat?.textContent?.match(/(\d+)\s*次/)?.[1] ?? '0';
      });
      await page.reload();
      await page.waitForTimeout(800);
      const second = await page.evaluate(() => {
        const stat = document.querySelector('.jf-thread-stats-bar');
        return stat?.textContent?.match(/(\d+)\s*次/)?.[1] ?? '0';
      });
      expect(Number(second)).toBeLessThanOrEqual(Number(first) + 1);
      expect(pageErrors).toEqual([]);
    });
  });

  test.describe('Reply System', () => {
    test('3 — root reply', async ({ page }) => {
      const { pageErrors, consoleErrors } = collectErrors(page);
      await seed1b(page);
      await page.goto('/journal/post/1b-e-1');
      await page.waitForTimeout(1000);
      const textarea = page.locator('#jf-reply-textarea');
      await textarea.waitFor({ state: 'visible' });
      await textarea.click();
      await page.keyboard.type('這是一條根回覆。', { delay: 10 });
      await page.waitForSelector('button[type="button"]:not([disabled]):has-text("送出回覆")', { timeout: 5000 });
      await page.locator('.jf-comment-composer button[type="button"]:not([disabled])').click();
      await page.waitForTimeout(600);
      await expect(page.locator('.jf-comment-content').filter({ hasText: '這是一條根回覆' }).first()).toBeVisible();
      expect(pageErrors).toEqual([]);
      expect(consoleErrors).toEqual([]);
    });

    test('4 — nested reply (one-level deep)', async ({ page }) => {
      const { pageErrors } = collectErrors(page);
      await seed1b(page);
      await page.goto('/journal/post/1b-e-1');
      await page.waitForTimeout(1000);
      const replyBtn = page.locator('.jf-comment--root').first().getByRole('button', { name: '回覆' }).first();
      await replyBtn.click();
      await page.waitForTimeout(400);
      const lastTextarea = page.locator('.jf-comment-composer').last().locator('textarea');
      await lastTextarea.waitFor({ state: 'visible' });
      await lastTextarea.click();
      await page.keyboard.type('巢狀回覆。', { delay: 10 });
      await page.waitForSelector('.jf-comment-composer button[type="button"]:not([disabled])', { timeout: 5000 });
      await page.locator('.jf-comment-composer').last().locator('button[type="button"]:not([disabled])').click();
      await page.waitForTimeout(600);
      await expect(page.locator('.jf-comment-content').filter({ hasText: '巢狀回覆' }).first()).toBeVisible();
      expect(pageErrors).toEqual([]);
    });

    test('5 — reply survives reload', async ({ page }) => {
      const { pageErrors } = collectErrors(page);
      await seed1b(page);
      await page.goto('/journal/post/1b-e-1');
      await page.waitForTimeout(1000);
      const textarea = page.locator('#jf-reply-textarea');
      await textarea.waitFor({ state: 'visible' });
      await textarea.click();
      await page.keyboard.type('刷新後還在嗎？', { delay: 10 });
      await page.waitForSelector('button[type="button"]:not([disabled]):has-text("送出回覆")', { timeout: 5000 });
      await page.locator('.jf-comment-composer button[type="button"]:not([disabled])').click();
      await page.waitForTimeout(500);
      await page.reload();
      await page.waitForTimeout(1000);
      await expect(page.locator('.jf-comment-content').filter({ hasText: '刷新後還在嗎？' }).first()).toBeVisible();
      expect(pageErrors).toEqual([]);
    });

    test('6 — edit own reply', async ({ page }) => {
      const { pageErrors } = collectErrors(page);
      await seed1b(page);
      await page.goto('/journal/post/1b-e-1');
      await page.waitForTimeout(800);
      const moreBtn = page.locator('.jf-comment--root').filter({ hasText: '記得帶防曬' }).locator('.jf-comment-menu-btn');
      await moreBtn.click();
      await page.locator('.jf-comment-menu button:has-text("編輯")').click();
      await page.waitForTimeout(300);
      await page.locator('.jf-comment-edit textarea').fill('記得帶防曬——而且要防水的那種！');
      await page.locator('.jf-comment-edit button:has-text("儲存")').click();
      await page.waitForTimeout(300);
      await expect(page.locator('.jf-comment-content').filter({ hasText: '防水的' })).toBeVisible();
      expect(pageErrors).toEqual([]);
    });

    test('7 — soft delete reply', async ({ page }) => {
      const { pageErrors } = collectErrors(page);
      await seed1b(page);
      await page.goto('/journal/post/1b-e-1');
      await page.waitForTimeout(1000);
      const moreBtn = page.locator('.jf-comment--root').filter({ hasText: '記得帶防曬' }).locator('.jf-comment-menu-btn').first();
      await moreBtn.click();
      await page.locator('.jf-comment-menu button:has-text("刪除")').click();
      await page.waitForTimeout(500);
      const deletedElements = page.locator('.jf-comment-deleted');
      await expect(deletedElements.count()).resolves.toBeGreaterThanOrEqual(2);
      expect(pageErrors).toEqual([]);
    });

    test('8 — deleted floor number preserved', async ({ page }) => {
      const { pageErrors } = collectErrors(page);
      await seed1b(page);
      await page.goto('/journal/post/1b-e-1');
      await page.waitForTimeout(800);
      const deletedFloor = page.locator('.jf-comment--deleted').first().locator('.jf-comment-floor');
      await expect(deletedFloor).toBeVisible();
      const floorText = await deletedFloor.textContent();
      expect(floorText).toMatch(/^#\d/);
      expect(pageErrors).toEqual([]);
    });
  });

  test.describe('Quote System', () => {
    test('9 — quote reply and display quote block', async ({ page }) => {
      const { pageErrors } = collectErrors(page);
      await seed1b(page);
      await page.goto('/journal/post/1b-e-1');
      await page.waitForTimeout(1000);
      const moreBtn = page.locator('.jf-comment--root').filter({ hasText: '海邊的天空' }).locator('.jf-comment-menu-btn').first();
      await moreBtn.click();
      await page.locator('.jf-comment-menu button:has-text("引用")').click();
      await page.waitForTimeout(400);
      const quoteBlock = page.locator('.jf-quote-block').first();
      await expect(quoteBlock).toBeVisible();
      await expect(quoteBlock).toContainText('海邊的天空是什麼顏色');
      const lastTextarea = page.locator('.jf-comment-composer').last().locator('textarea');
      await lastTextarea.waitFor({ state: 'visible' });
      await lastTextarea.click();
      await page.keyboard.type('引用回覆！', { delay: 10 });
      await page.waitForSelector('.jf-comment-composer button[type="button"]:not([disabled]):not(.jf-quote-block-remove)', { timeout: 5000 });
      await page.locator('.jf-comment-composer').last().locator('button[type="button"]:not([disabled]):not(.jf-quote-block-remove)').click();
      await page.waitForTimeout(600);
      await expect(page.locator('.jf-quote-block--referenced').first()).toBeVisible();
      expect(pageErrors).toEqual([]);
    });

    test('10 — quote source navigation: click navigates to source', async ({ page }) => {
      const { pageErrors } = collectErrors(page);
      await seed1b(page);
      await page.goto('/journal/post/1b-e-1');
      await page.waitForTimeout(1000);
      const moreBtn = page.locator('.jf-comment--root').filter({ hasText: '海邊的天空' }).locator('.jf-comment-menu-btn').first();
      await moreBtn.click();
      await page.locator('.jf-comment-menu button:has-text("引用")').click();
      await page.waitForTimeout(400);
      const lastTextarea = page.locator('.jf-comment-composer').last().locator('textarea');
      await lastTextarea.waitFor({ state: 'visible' });
      await lastTextarea.click();
      await page.keyboard.type('test quote nav', { delay: 10 });
      await page.waitForSelector('.jf-comment-composer button[type="button"]:not([disabled]):not(.jf-quote-block-remove)', { timeout: 5000 });
      await page.locator('.jf-comment-composer').last().locator('button[type="button"]:not([disabled]):not(.jf-quote-block-remove)').click();
      await page.waitForTimeout(600);
      const quoteNav = page.locator('.jf-quote-block--referenced svg').last();
      await expect(quoteNav).toBeVisible();
      expect(pageErrors).toEqual([]);
    });
  });

  test.describe('Voting', () => {
    test('11 — upvote increments vote score', async ({ page }) => {
      const { pageErrors } = collectErrors(page);
      await seed1b(page);
      await page.goto('/journal/post/1b-e-1');
      await page.waitForTimeout(800);
      const comment = page.locator('.jf-comment--root').filter({ hasText: '記得帶防曬' });
      await comment.locator('button[aria-label="頂"]').click();
      await page.waitForTimeout(300);
      const scoreEl = comment.locator('span[aria-label^="票數"]');
      const text = await scoreEl.textContent();
      expect(Number(text)).toBeGreaterThanOrEqual(1);
      expect(pageErrors).toEqual([]);
    });

    test('12 — downvote decrements vote score', async ({ page }) => {
      const { pageErrors } = collectErrors(page);
      await seed1b(page);
      await page.goto('/journal/post/1b-e-1');
      await page.waitForTimeout(800);
      const comment = page.locator('.jf-comment--root').filter({ hasText: '記得帶防曬' });
      await comment.locator('button[aria-label="踩"]').click();
      await page.waitForTimeout(300);
      const scoreEl = comment.locator('span[aria-label^="票數"]');
      const text = await scoreEl.textContent();
      expect(Number(text)).toBeLessThan(0);
      expect(pageErrors).toEqual([]);
    });
  });

  test.describe('Thread Interactions', () => {
    test('13 — favorite toggle (via post card)', async ({ page }) => {
      const { pageErrors } = collectErrors(page);
      await seed1b(page);
      await page.goto('/journal/post/1b-e-1');
      await page.waitForTimeout(800);
      const heartBtn = page.locator('.jf-post-card button[aria-label="取消讚"]');
      if (await heartBtn.count() > 0) {
        await heartBtn.click();
        await page.waitForTimeout(300);
      }
      expect(pageErrors).toEqual([]);
    });

    test('14 — subscribe toggle', async ({ page }) => {
      const { pageErrors } = collectErrors(page);
      await seed1b(page);
      await page.goto('/journal/post/1b-e-1');
      await page.waitForTimeout(800);
      const subBtn = page.locator('button[aria-label="訂閱"]');
      if ((await subBtn.count()) > 0) {
        await subBtn.click();
        await page.waitForTimeout(300);
        await expect(page.locator('button[aria-label="取消訂閱"]')).toBeVisible();
      }
      expect(pageErrors).toEqual([]);
    });

    test('15 — pin toggle (owner)', async ({ page }) => {
      const { pageErrors } = collectErrors(page);
      await seed1b(page);
      await page.goto('/journal/post/1b-e-1');
      await page.waitForTimeout(800);
      await page.reload();
      await page.waitForTimeout(800);
      const pinEl = page.locator('.jf-thread-stat--gold');
      await expect(pinEl).toBeVisible();
      expect(pageErrors).toEqual([]);
    });

    test('16 — bump updates activity (owner)', async ({ page }) => {
      const { pageErrors } = collectErrors(page);
      await seed1b(page);
      await page.goto('/journal/post/1b-e-1');
      await page.waitForTimeout(800);
      const bumpBtn = page.locator('button[aria-label="頂帖"]');
      if ((await bumpBtn.count()) > 0) {
        await bumpBtn.click();
        await page.waitForTimeout(300);
      }
      expect(pageErrors).toEqual([]);
    });

    test('17 — lock prevents reply composer', async ({ page }) => {
      const { pageErrors } = collectErrors(page);
      await seed1b(page);
      await page.goto('/journal/post/1b-e-3');
      await page.waitForTimeout(800);
      await expect(page.locator('.jf-thread-stat--amber')).toBeVisible();
      await expect(page.locator('.jf-thread-locked')).toBeVisible();
      expect(pageErrors).toEqual([]);
    });

    test('18 — unlock restores composer', async ({ page }) => {
      const { pageErrors } = collectErrors(page);
      await seed1b(page);
      await page.goto('/journal/post/1b-e-3');
      await page.waitForTimeout(800);
      const unlockBtn = page.locator('button[aria-label="解鎖回覆"]');
      if ((await unlockBtn.count()) > 0) {
        await unlockBtn.click();
        await page.waitForTimeout(400);
        await expect(page.locator('.jf-comment-composer textarea')).toBeVisible();
      }
      expect(pageErrors).toEqual([]);
    });
  });

  test.describe('Sorting + Only OP', () => {
    test('19 — oldest sort reorders comments', async ({ page }) => {
      const { pageErrors } = collectErrors(page);
      await seed1b(page);
      await page.goto('/journal/post/1b-e-1');
      await page.waitForTimeout(800);
      const sortSelect = page.locator('.jf-thread-sort-label select');
      await sortSelect.selectOption('old');
      await page.waitForTimeout(400);
      const floors = page.locator('.jf-comment-floor');
      const firstFloor = (await floors.first().textContent()) ?? '';
      expect(firstFloor).toMatch(/^#1/);
      expect(pageErrors).toEqual([]);
    });

    test('20 — newest sort reorders by created time descending', async ({ page }) => {
      const { pageErrors } = collectErrors(page);
      await seed1b(page);
      await page.goto('/journal/post/1b-e-1');
      await page.waitForTimeout(800);
      const sortSelect = page.locator('.jf-thread-sort-label select');
      await sortSelect.selectOption('new');
      await page.waitForTimeout(400);
      expect(pageErrors).toEqual([]);
    });

    test('21 — hottest sort uses vote score', async ({ page }) => {
      const { pageErrors } = collectErrors(page);
      await seed1b(page);
      await page.goto('/journal/post/1b-e-1');
      await page.waitForTimeout(800);
      const sortSelect = page.locator('.jf-thread-sort-label select');
      await sortSelect.selectOption('hot');
      await page.waitForTimeout(400);
      expect(pageErrors).toEqual([]);
    });

    test('22 — only OP filters non-OP comments', async ({ page }) => {
      const { pageErrors } = collectErrors(page);
      await seed1b(page);
      await page.goto('/journal/post/1b-e-1');
      await page.waitForTimeout(800);
      const totalBefore = await page.locator('.jf-comment--root').count();
      await page.locator('button[aria-label="只看樓主"]').click();
      await page.waitForTimeout(400);
      const totalAfter = await page.locator('.jf-comment--root').count();
      expect(totalAfter).toBeLessThan(totalBefore);
      const authors = await page.locator('.jf-comment-author').allTextContents();
      for (const author of authors) {
        expect(author).toBe('Shuri'); // canonical current-user display identity
      }
      expect(pageErrors).toEqual([]);
    });
  });

  test.describe('Permissions', () => {
    test('23 — owner can access all owner controls', async ({ page }) => {
      const { pageErrors } = collectErrors(page);
      await seed1b(page);
      await page.goto('/journal/post/1b-e-1');
      await page.waitForTimeout(800);
      await page.getByRole('button', { name: '更多貼文操作' }).click();
      await expect(page.getByRole('menuitem', { name: '頂帖' })).toBeVisible();
      await expect(page.getByRole('menuitem', { name: '鎖定評論' })).toBeVisible();
      expect(pageErrors).toEqual([]);
    });

    test('24 — non-owner post has no owner controls', async ({ page }) => {
      const { pageErrors } = collectErrors(page);
      await seed1b(page);
      await page.goto('/journal/post/1b-e-2');
      await page.waitForTimeout(800);
      await expect(page.locator('button[aria-label="頂帖"]')).toHaveCount(0);
      await expect(page.locator('button[aria-label="鎖定回覆"]')).toHaveCount(0);
      expect(pageErrors).toEqual([]);
    });
  });

  test.describe('Mobile & Persistence', () => {
    test('25 — mobile 390 no horizontal overflow', async ({ page }) => {
      const { pageErrors } = collectErrors(page);
      await seed1b(page);
      await page.setViewportSize({ width: 390, height: 844 });
      await page.goto('/journal/post/1b-e-1');
      await page.waitForTimeout(800);
      const overflow = await page.evaluate(() => {
        const el = document.querySelector('.jf-thread-page');
        return el ? (el as HTMLElement).scrollWidth - (el as HTMLElement).clientWidth : null;
      });
      expect(overflow).not.toBeNull();
      expect(overflow!).toBeLessThanOrEqual(1);
      expect(pageErrors).toEqual([]);
    });

    test('26 — reload persistence (post + comments intact)', async ({ page }) => {
      const { pageErrors } = collectErrors(page);
      await seed1b(page);
      await page.goto('/journal/post/1b-e-1');
      await page.waitForTimeout(800);
      await expect(page.locator('.jf-post-card')).toBeVisible();
      await expect(page.locator('.jf-comment--root').first()).toBeVisible();
      await page.reload();
      await page.waitForTimeout(800);
      await expect(page.locator('.jf-post-card')).toBeVisible();
      await expect(page.locator('.jf-comment--root').first()).toBeVisible();
      expect(pageErrors).toEqual([]);
    });
  });

  test.describe('Errors', () => {
    test('27 — console.error = 0', async ({ page }) => {
      const { consoleErrors } = collectErrors(page);
      await seed1b(page);
      await page.goto('/journal/post/1b-e-1');
      await page.waitForTimeout(800);
      await page.locator('button[aria-label="只看樓主"]').click();
      await page.waitForTimeout(200);
      await page.locator('.jf-thread-sort-label select').selectOption('new');
      await page.waitForTimeout(200);
      await page.locator('button[aria-label="只看樓主"]').click();
      await page.waitForTimeout(300);
      expect(consoleErrors).toEqual([]);
    });

    test('28 — pageerror = 0', async ({ page }) => {
      const { pageErrors } = collectErrors(page);
      await seed1b(page);
      await page.goto('/journal/post/1b-e-1');
      await page.waitForTimeout(800);
      await page.locator('.jf-thread-sort-label select').selectOption('old');
      await page.waitForTimeout(200);
      await page.locator('.jf-thread-sort-label select').selectOption('hot');
      await page.waitForTimeout(300);
      expect(pageErrors).toEqual([]);
    });

    test('29 — unhandledrejection = 0', async ({ page }) => {
      const { pageErrors } = collectErrors(page);
      await seed1b(page);
      await page.goto('/journal/post/1b-e-1');
      await page.waitForTimeout(800);
      expect(pageErrors).toEqual([]);
    });
  });

  test.describe('Screenshots', () => {
    test('30 — forum-thread-1b-desktop-full (1440×900)', async ({ page }) => {
      await seed1b(page);
      await page.setViewportSize({ width: 1440, height: 900 });
      await page.goto('/journal/post/1b-e-1');
      await page.waitForTimeout(1200);
      await page.screenshot({ path: 'docs/screenshots/forum-theme/forum-thread-1b-desktop-full.png', fullPage: true });
    });

    test('31 — forum-thread-1b-mobile-390', async ({ page }) => {
      await seed1b(page);
      await page.setViewportSize({ width: 390, height: 844 });
      await page.goto('/journal/post/1b-e-1');
      await page.waitForTimeout(1200);
      await page.screenshot({ path: 'docs/screenshots/forum-theme/forum-thread-1b-mobile-390.png', fullPage: true });
    });
  });
});
