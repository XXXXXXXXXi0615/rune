import { test, expect } from '@playwright/test';
import { collectErrors, prepareInteractiveApp } from './helpers/unlock';

const SNAP = (name: string) => `e2e/screenshots/${name}.png`;

function toIso(d: Date) { return d.toISOString(); }

function buildSeed(now: Date) {
  const entries = [
    {
      id: 'hf-user-1', kind: 'diary', author: 'user', title: '',
      content: '今天出門散步了。',
      createdAt: toIso(new Date(now.getTime() - 3600000)), updatedAt: toIso(new Date(now.getTime() - 3600000)),
      occurredOn: now.toISOString().slice(0, 10), origin: 'user', source: 'manual',
      tags: [], attachments: [], favorite: false, pinned: false, archived: false,
      aiAccess: 'private', lifecycle: 'active', access: 'normal', visibility: {},
    },
    {
      id: 'hf-luna-1', kind: 'diary', author: 'lunaris', title: '',
      content: 'LUNARIS 的貼文',
      createdAt: toIso(new Date(now.getTime() - 7200000)), updatedAt: toIso(new Date(now.getTime() - 7200000)),
      occurredOn: now.toISOString().slice(0, 10), origin: 'user', source: 'manual',
      tags: [], attachments: [], favorite: false, pinned: false, archived: false,
      aiAccess: 'private', lifecycle: 'active', access: 'normal', visibility: {},
    },
    {
      id: 'hf-shared-1', kind: 'diary', author: 'shared', title: '',
      content: '共筆的對話片段',
      createdAt: toIso(new Date(now.getTime() - 10800000)), updatedAt: toIso(new Date(now.getTime() - 10800000)),
      occurredOn: now.toISOString().slice(0, 10), origin: 'user', source: 'manual',
      tags: [], attachments: [], favorite: false, pinned: false, archived: false,
      aiAccess: 'coauthor', lifecycle: 'active', access: 'normal', visibility: {},
    },
    {
      id: 'hf-user-img', kind: 'diary', author: 'user', title: '',
      content: '多圖貼文',
      createdAt: toIso(new Date(now.getTime() - 14400000)), updatedAt: toIso(new Date(now.getTime() - 14400000)),
      occurredOn: now.toISOString().slice(0, 10), origin: 'user', source: 'manual',
      tags: [], attachments: [], favorite: false, pinned: false, archived: false,
      aiAccess: 'private', lifecycle: 'active', access: 'normal', visibility: {},
      imageRefs: [
        { photoId: 'hfp-1', caption: '', order: 0 },
        { photoId: 'hfp-2', caption: '', order: 1 },
        { photoId: 'hfp-3', caption: '', order: 2 },
      ],
    },
  ];
  return {
    state: {
      journalWorkspaceEntries: entries, journalSchemaVersion: 2,
      auth: { authEnabled: false }, settingsVersion: 2,
      theme: 'dark', accentColor: 'coral',
      themeConfig: { accent: '', backgroundPreset: 'default', glassIntensity: 'medium', radius: 'soft', bubbleStyle: 'glass', fontScale: 'normal' },
      language: 'zh-TW', userName: 'shuri', avatarSize: 44, bgOpacity: 1, homeCustomCSS: '',
      profile: { displayName: 'shuri', status: '月潮同步中', bio: '今天也慢慢來。', avatarInitial: 'S', avatarColor: 'user' },
      partner: { name: 'LUNARIS', displayName: 'LUNARIS', status: '月潮連線中', bio: '潮聲伴侶', personalityNote: '', avatarInitial: 'L', avatarColor: 'char' },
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

async function seedApp(page: import('@playwright/test').Page) {
  const seed = buildSeed(new Date());
  await page.addInitScript((data) => {
    if (!localStorage.getItem('lunartide_data')) {
      localStorage.setItem('lunartide_data', JSON.stringify(data));
    }
    if (!localStorage.getItem('lunartide-photo-wall')) {
      const photoSeed = (data.state.journalWorkspaceEntries as any[])
        .flatMap((e: any) => e.imageRefs ?? [])
        .map((ref: any) => ref.photoId)
        .map((id: string, i: number) => ({
          id,
          imageData: 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
          caption: '',
          date: '2026-08-09',
          time: '10:00',
          rotation: 0,
          offsetX: 0,
          offsetY: 0,
          pinColor: '#d87c4c',
          aspectRatio: 'square',
          createdAt: Date.now() - 14400000 + i,
        }));
      localStorage.setItem('lunartide-photo-wall', JSON.stringify({ state: { photoEntries: photoSeed }, version: 0 }));
    }
    localStorage.setItem('lunartide_update_seen_version_v1', '2026.06.15');
    sessionStorage.setItem('lunartide_session', 'true');
    sessionStorage.setItem('lunartide_auth_unlocked', 'true');
  }, seed);
}

test.describe('Journal J1.2 Hotfix — Author Identity Semantics & Feed Density', () => {

  test('1 current user publishes → post author = current user name', async ({ page }) => {
    const { consoleErrors, pageErrors } = collectErrors(page);
    await page.setViewportSize({ width: 1280, height: 900 });
    await seedApp(page);
    await page.goto('/journal');
    await prepareInteractiveApp(page);
    await page.waitForTimeout(800);

    await page.locator('.jf-composer-trigger').click();
    await page.waitForTimeout(400);
    await page.locator('.jf-composer-input').fill('新增的動態貼文');
    await page.locator('.jf-composer-publish-btn').click();
    await page.waitForTimeout(1000);

    const firstCard = page.locator('.jf-post-card').first();
    await expect(firstCard.locator('.jf-post-author')).toContainText('shuri');
    await expect(firstCard).toHaveAttribute('data-author', 'user');
    await expect(firstCard.locator('.jf-post-body')).toContainText('新增的動態貼文');

    await page.screenshot({ path: SNAP('journal-j1.2-hotfix-user-post'), fullPage: true });
    expect(consoleErrors).toEqual([]);
    expect(pageErrors).toEqual([]);
  });

  test('2 composer shows current user name/avatar, never LUNARIS', async ({ page }) => {
    const { consoleErrors, pageErrors } = collectErrors(page);
    await seedApp(page);
    await page.goto('/journal');
    await prepareInteractiveApp(page);
    await page.waitForTimeout(800);

    const collapsedAvatar = page.locator('.jf-composer--collapsed .capsule-avatar');
    await expect(collapsedAvatar).toHaveAttribute('aria-label', 'shuri');
    expect(await collapsedAvatar.getAttribute('class')).toContain('user');

    await page.locator('.jf-composer-trigger').click();
    await page.waitForTimeout(400);

    await expect(page.locator('.jf-composer-name')).toHaveText('shuri');
    await expect(page.locator('.jf-composer-expand-header .capsule-avatar')).toHaveAttribute('aria-label', 'shuri');
    expect(pageErrors).toEqual([]);
    expect(consoleErrors).toEqual([]);
  });

  test('3 seeded author=lunaris → shows LUNARIS', async ({ page }) => {
    const { consoleErrors, pageErrors } = collectErrors(page);
    await page.setViewportSize({ width: 1280, height: 900 });
    await seedApp(page);
    await page.goto('/journal');
    await prepareInteractiveApp(page);
    await page.waitForTimeout(800);

    const lunaCard = page.locator('.jf-post-card[data-author="lunaris"]');
    await expect(lunaCard).toHaveCount(1);
    await expect(lunaCard.locator('.jf-post-author')).toHaveText('智能體');

    await page.screenshot({ path: SNAP('journal-j1.2-hotfix-lunaris-post'), fullPage: true });
    expect(pageErrors).toEqual([]);
    expect(consoleErrors).toEqual([]);
  });

  test('4 user & lunaris avatars never swap', async ({ page }) => {
    const { consoleErrors, pageErrors } = collectErrors(page);
    await page.setViewportSize({ width: 1280, height: 900 });
    await seedApp(page);
    await page.goto('/journal');
    await prepareInteractiveApp(page);
    await page.waitForTimeout(800);

    const userCard = page.locator('.jf-post-card[data-author="user"]').first();
    const lunaCard = page.locator('.jf-post-card[data-author="lunaris"]');

    await expect(userCard.locator('.jf-post-author')).toHaveText('shuri');
    await expect(userCard.locator('.jf-post-header .capsule-avatar')).toHaveAttribute('aria-label', 'shuri');
    expect(await userCard.locator('.jf-post-header .capsule-avatar').getAttribute('class')).toContain('user');
    expect(await userCard.locator('.jf-post-header .capsule-avatar').getAttribute('class')).not.toContain('char');

    await expect(lunaCard.locator('.jf-post-author')).toHaveText('智能體');
    await expect(lunaCard.locator('.jf-post-header .capsule-avatar')).toHaveAttribute('aria-label', '智能體');
    expect(await lunaCard.locator('.jf-post-header .capsule-avatar').getAttribute('class')).toContain('char');
    expect(await lunaCard.locator('.jf-post-header .capsule-avatar').getAttribute('class')).not.toContain('user');

    const sharedCard = page.locator('.jf-post-card[data-author="shared"]');
    await expect(sharedCard).toHaveCount(1);
    await expect(sharedCard.locator('.jf-post-author')).toHaveText('shuri × 智能體');
    await expect(sharedCard.locator('.jf-post-header .capsule-avatar')).toHaveAttribute('aria-label', 'shuri × 智能體');

    expect(pageErrors).toEqual([]);
    expect(consoleErrors).toEqual([]);
  });

  test('5 reload keeps author semantics unchanged', async ({ page }) => {
    const { consoleErrors, pageErrors } = collectErrors(page);
    await page.setViewportSize({ width: 1280, height: 900 });
    await seedApp(page);
    await page.goto('/journal');
    await prepareInteractiveApp(page);
    await page.waitForTimeout(800);

    await page.reload();
    await prepareInteractiveApp(page);
    await page.waitForTimeout(800);

    await expect(page.locator('.jf-post-card[data-author="user"]').first().locator('.jf-post-author')).toHaveText('shuri');
    await expect(page.locator('.jf-post-card[data-author="lunaris"]').locator('.jf-post-author')).toHaveText('智能體');
    await expect(page.locator('.jf-composer-trigger .capsule-avatar')).toHaveAttribute('aria-label', 'shuri');

    expect(pageErrors).toEqual([]);
    expect(consoleErrors).toEqual([]);
  });

  test('6 single-line text post height within 180-220px desktop', async ({ page }) => {
    const { consoleErrors, pageErrors } = collectErrors(page);
    await page.setViewportSize({ width: 1280, height: 900 });
    await seedApp(page);
    await page.goto('/journal');
    await prepareInteractiveApp(page);
    await page.waitForTimeout(800);

    const card = page.locator('.jf-post-card[data-entry-id="hf-user-1"]');
    await expect(card).toHaveCount(1);
    const box = await card.boundingBox();
    expect(box).toBeTruthy();
    expect(box!.height).toBeGreaterThanOrEqual(180);
    expect(box!.height).toBeLessThanOrEqual(220);

    expect(pageErrors).toEqual([]);
    expect(consoleErrors).toEqual([]);
  });

  test('7 multi-image post height grows naturally beyond text posts', async ({ page }) => {
    const { consoleErrors, pageErrors } = collectErrors(page);
    await page.setViewportSize({ width: 1280, height: 900 });
    await seedApp(page);
    await page.goto('/journal');
    await prepareInteractiveApp(page);
    await page.waitForTimeout(800);

    const imgCard = page.locator('.jf-post-card[data-entry-id="hf-user-img"]');
    const textCard = page.locator('.jf-post-card[data-entry-id="hf-user-1"]');
    await expect(imgCard).toHaveCount(1);
    await expect(imgCard.locator('.jf-image-cell img').first()).toBeVisible();

    const imgBox = await imgCard.boundingBox();
    const textBox = await textCard.boundingBox();
    expect(imgBox).toBeTruthy();
    expect(textBox).toBeTruthy();
    expect(imgBox!.height).toBeGreaterThan(textBox!.height + 100);

    expect(pageErrors).toEqual([]);
    expect(consoleErrors).toEqual([]);
  });

  test('8 inactive 牆 tab is readable, not disabled', async ({ page }) => {
    const { consoleErrors, pageErrors } = collectErrors(page);
    await seedApp(page);
    await page.goto('/journal');
    await prepareInteractiveApp(page);
    await page.waitForTimeout(800);

    const wallTab = page.locator('.jf-tab', { hasText: '牆' });
    const feedTab = page.locator('.jf-tab', { hasText: '動態' });

    await expect(wallTab).toBeVisible();
    await expect(wallTab).not.toBeDisabled();
    await expect(wallTab).toHaveAttribute('aria-selected', 'false');
    expect(await wallTab.getAttribute('disabled')).toBeNull();

    const parseColor = (color: string): { r: number; g: number; b: number; a: number } => {
      const m = color.match(/[\d.]+/g);
      if (!m || m.length < 3) return { r: 0, g: 0, b: 0, a: 1 };
      return { r: +m[0], g: +m[1], b: +m[2], a: m[3] !== undefined ? +m[3] : 1 };
    };
    const luminance = (c: { r: number; g: number; b: number }) => {
      const f = (v: number) => {
        v /= 255;
        return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4);
      };
      return 0.2126 * f(c.r) + 0.7152 * f(c.g) + 0.0722 * f(c.b);
    };
    const inactive = parseColor(await wallTab.evaluate((el) => getComputedStyle(el).color));
    const active = parseColor(await feedTab.evaluate((el) => getComputedStyle(el).color));
    expect(inactive.a).toBeGreaterThanOrEqual(0.5);
    expect(luminance(inactive)).toBeLessThan(luminance(active));

    expect(pageErrors).toEqual([]);
    expect(consoleErrors).toEqual([]);
  });

  test('9 390px no horizontal overflow', async ({ page }) => {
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

    expect(pageErrors).toEqual([]);
    expect(consoleErrors).toEqual([]);
  });

  test('10 zero console/pageerror/unhandledrejection', async ({ page }) => {
    const { consoleErrors, pageErrors } = collectErrors(page);
    await page.addInitScript(() => {
      window.addEventListener('unhandledrejection', (e) => {
        (window as any).__unhandledRejections = ((window as any).__unhandledRejections || 0) + 1;
      });
    });
    await seedApp(page);
    await page.goto('/journal');
    await prepareInteractiveApp(page);
    await page.waitForTimeout(1000);

    await page.locator('.jf-tab', { hasText: '牆' }).click();
    await page.waitForTimeout(500);
    await page.locator('.jf-tab', { hasText: '動態' }).click();
    await page.waitForTimeout(500);

    await page.locator('.jf-composer-trigger').click();
    await page.waitForTimeout(400);
    await page.locator('.jf-composer-input').fill('錯誤檢查');
    await page.locator('.jf-composer-publish-btn').click();
    await page.waitForTimeout(1000);

    const rejections = await page.evaluate(() => (window as any).__unhandledRejections || 0);
    expect(rejections).toBe(0);
    expect(pageErrors).toEqual([]);
    expect(consoleErrors).toEqual([]);
  });
});
