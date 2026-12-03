import { test, expect, type Page } from '@playwright/test';
import { collectErrors, expectClean, prepareInteractiveApp } from './helpers/unlock';

const SHOT = (name: string) => `e2e-screenshots/${name}`;
const pixel = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';

async function openForum(page: Page, width: number, height: number, theme: 'light' | 'dark' = 'light') {
  await page.setViewportSize({ width, height });
  await page.addInitScript(() => {
    (window as Window & { __forumUnhandled?: string[] }).__forumUnhandled = [];
    window.addEventListener('unhandledrejection', (event) => {
      (window as Window & { __forumUnhandled: string[] }).__forumUnhandled.push(String(event.reason));
    });
  });
  const now = Date.now();
  const entry = (id: string, author: 'user' | 'lunaris', title: string, pinned = false, image = false) => ({
    id, kind: 'diary', author, title,
    content: '這是一段足以驗證兩行摘要與閱讀密度的論壇內容。資訊應該自然橫向閱讀，不再被表格欄寬擠成直排。',
    createdAt: new Date(now - 3600000).toISOString(), updatedAt: new Date(now - 1800000).toISOString(),
    occurredOn: new Date().toISOString().slice(0, 10), origin: 'user', source: 'manual',
    tags: ['版面', '月潮'], favorite: false, pinned, pinnedAt: pinned ? now : undefined,
    viewCount: author === 'lunaris' ? 0 : 4, imageRefs: image ? [{ photoId: 'phase2-photo', order: 0 }] : [],
    comments: [{ id: `${id}-c1`, postId: id, authorId: 'lunaris', content: '第一層回覆內容。', createdAt: now - 1200000, votes: [] }, { id: `${id}-c2`, postId: id, parentId: `${id}-c1`, rootCommentId: `${id}-c1`, authorId: 'user', content: '樓中樓回覆。', createdAt: now - 600000, votes: [] }],
    archived: false, aiAccess: 'private', lifecycle: 'active', access: 'normal', visibility: {},
  });
  const seed = { state: {
    journalWorkspaceEntries: [entry('phase2-main', 'user', 'Forum Phase 2：讓主題標題重新成為閱讀焦點', true, true), entry('phase2-unread', 'lunaris', '尚未讀過的月潮回覆')],
    auth: { authEnabled: false }, settingsVersion: 2, theme, language: 'zh-TW', userName: 'QA',
    profile: { displayName: 'QA', avatarInitial: 'Q', avatarColor: 'char' }, partner: { displayName: 'LUNARIS', avatarInitial: 'L', avatarColor: 'char' },
    memoryEntries: [], diaryEntries: [], forumPosts: [], forumReplies: [], forumNotifications: [], chatContacts: [], conversations: [], messages: [], todos: [], countdowns: [], customEvents: [], locations: [], healthRecords: [], mealEntries: [], dietReceipts: [], sleepReceipts: [], activityLogs: [], hiddenWidgets: [], tideCheckIns: [], tidePointLedger: [],
  }, version: 0 };
  await page.addInitScript(({ seed, pixel }) => {
    localStorage.setItem('lunartide_data', JSON.stringify(seed));
    localStorage.setItem('lunartide-photo-wall', JSON.stringify({ state: { photoEntries: [{ id: 'phase2-photo', imageData: pixel, caption: '版面附件', aspectRatio: 'landscape', date: '2026-08-15', time: '12:00', rotation: 0, offsetX: 0, offsetY: 0, pinColor: '#fff', createdAt: Date.now() }] }, version: 0 }));
    localStorage.setItem('lunartide_update_seen_version_v1', '2026.06.15');
    sessionStorage.setItem('lunartide_session', 'true'); sessionStorage.setItem('lunartide_auth_unlocked', 'true');
  }, { seed, pixel });
  await page.goto('/journal'); await prepareInteractiveApp(page);
}

test('Forum Phase 2 layout, reading flow, responsive and runtime closure', async ({ page }) => {
  const errors = collectErrors(page);
  await openForum(page, 1440, 900);
  await expect(page.locator('.forum-board-panel')).toHaveCount(0);
  await expect(page.locator('.forum-topic-list-head')).toHaveCount(0);
  await expect(page.locator('.forum-layout')).toHaveCSS('grid-template-columns', /.+px .+px/);
  await expect(page.locator('.forum-topic-row.is-pinned')).toBeVisible();
  await expect(page.locator('.forum-topic-row.is-unread')).toBeVisible();
  await page.screenshot({ path: SHOT('forum-list-desktop-v2.png'), fullPage: true });
  await page.screenshot({ path: SHOT('forum-list-desktop-with-rail-v2.png'), fullPage: true });

  await page.setViewportSize({ width: 1024, height: 768 });
  await expect(page.locator('.forum-right-panel')).toBeHidden();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);

  await page.locator('[data-testid="forum-topic-phase2-main"] .forum-topic-row-main').click();
  await expect(page).toHaveURL(/phase2-main/);
  const composer = page.locator('#jf-reply-textarea');
  const firstReply = page.locator('.jf-comment').first();
  expect((await composer.boundingBox())!.y).toBeLessThan((await firstReply.boundingBox())!.y);
  const image = page.locator('.jf-image-cell img').first();
  await expect(image).toBeVisible();
  expect((await image.boundingBox())!.height).toBeLessThanOrEqual(560);
  await page.screenshot({ path: SHOT('forum-thread-desktop-v2.png'), fullPage: true });
  await page.getByLabel('回覆排序').selectOption('old');
  await page.getByRole('button', { name: '只看樓主' }).click();
  await page.screenshot({ path: SHOT('forum-thread-replies-v2.png'), fullPage: true });

  await page.goto('/journal'); await prepareInteractiveApp(page);
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(page.locator('.forum-right-panel')).toBeHidden();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await page.screenshot({ path: SHOT('forum-mobile-390-v2.png'), fullPage: true });
  expect(await page.evaluate(() => (window as Window & { __forumUnhandled?: string[] }).__forumUnhandled ?? [])).toEqual([]);
  expectClean(errors.pageErrors, errors.consoleErrors);
});

test('Forum Phase 2 dark theme compatibility at tablet width', async ({ page }) => {
  const errors = collectErrors(page);
  await openForum(page, 1024, 768, 'dark');
  await expect(page.locator('.forum-topic-row').first()).toBeVisible();
  await expect(page.locator('.forum-right-panel')).toBeHidden();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  expectClean(errors.pageErrors, errors.consoleErrors);
});
