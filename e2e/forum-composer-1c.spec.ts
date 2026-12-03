import { test, expect, type Page } from '@playwright/test';
import { collectErrors } from './helpers/unlock';

/**
 * Phase Forum 1C — Post Composer & Draft Lifecycle
 *
 * Contract:
 * - /journal/new → real composer (was placeholder)
 * - Markdown textarea + toolbar; canonical data stays plain markdown
 * - Draft store `lunartide-forum-composer-draft-v1`, map-slots 'new' | 'post:<id>'
 * - Images → Photo Wall ownership; JournalEntry.imageRefs only (no base64 in entry)
 * - Publish → addJournalWorkspaceEntry → navigate /journal/post/:id
 * - Edit → /journal/post/:postId/edit, preserves id/createdAt/replies/views/votes/favorite/subscribed
 * - Failure keeps draft; double click publishes once
 */

const SNAP = (name: string) => `docs/screenshots/forum-theme/${name}`;

const TINY_PNG_BUF = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAACAAAAAgCAIAAAD8GO2jAAACv0lEQVR4nO3Uoc6rMABAYZ5zChRTTIHa1FCghgJFTVnSZNQcRAOpqWmWVFDT17n53+KKnUc44ssugkJwFdwEjeAhaAW9YBBMAiF4C1bBJjgETvAVnIJcUAoqQS24C56CTvASjIJZsAg+AgS7ILtICslVcpM0koeklfSSQTJJhOQtWSWb5JA4yVdySnJJKakkteQueUo6yUsySmbJIvlIkOyS7KIoFFfFTdEoHopW0SsGxaQQirdiVWyKQ+EUX8WpyBWlolLUirviqegUL8WomBWL4qNAsSuyi6bQXDU3TaN5aFpNrxk0k0Zo3ppVs2kOjdN8Nacm15SaSlNr7pqnptO8NKNm1iyajwbNrskuUMAVbtDAA1roYYDpbyNvWGGDAxx84YQcSqighjs8oYMXjDDDAh/+2iG7GArD1XAzNIaHoTX0hsEwGYThbVgNm+EwOMPXcBpyQ2moDLXhbngaOsPLMBpmw2L4GDDshuxiKSxXy83SWB6W1tJbBstkEZa3ZbVslsPiLF/LacktpaWy1Ja75WnpLC/LaJkti+VjwbJbsoujcFwdN0fjeDhaR+8YHJNDON6O1bE5DodzfB2nI3eUjspRO+6Op6NzvByjY3Ysjo/7G7o7soun8Fw9N0/jeXhaT+8ZPJNHeN6e1bN5Do/zfD2nJ/eUnspTe+6ep6fzvDyjZ/Ysno8Hz+7JLoEicA3cAk3gEWgDfWAITAEReAfWwBY4Ai7wDZyBPFAGqkAduAeegS7wCoyBObAEPgECeyC7RIrINXKLNJFHpI30kSEyRUTkHVkjW+SIuMg3ckbySBmpInXkHnlGusgrMkbmyBL5RIjskeySKBLXxC3RJB6JNtEnhsSUEIl3Yk1siSPhEt/EmcgTZaJK1Il74pnoEq/EmJgTS+KTILEnsp9FP4t+Fv0s+ln0s+hn0X9h0T8QHPxq51tMmAAAAABJRU5ErkJggg==',
  'base64',
);

function toIso(d: Date) { return d.toISOString(); }

function build1cSeed(now: Date) {
  const today = now.toISOString().slice(0, 10);
  const commentBase = now.getTime() - 1000 * 60 * 10;
  const entries = [
    {
      id: '1c-e-1', kind: 'diary', author: 'user', title: '潮汐筆記',
      content: '**潮汐** 的夜晚，星星落在海面。\n\n---\n\n這是一段 **粗體** 與 *斜體* 的內容，`inline code` 也支援。',
      createdAt: toIso(new Date(now.getTime() - 3 * 3600000)),
      updatedAt: toIso(new Date(now.getTime() - 2 * 3600000)),
      occurredOn: today, origin: 'user', source: 'manual',
      tags: ['#潮汐', '#夜晚'],
      attachments: [], favorite: true, pinned: false,
      lastActivityAt: commentBase + 600000,
      commentsLockedAt: undefined,
      viewCount: 5,
      subscribed: true,
      comments: [
        { id: '1c-c-1', postId: '1c-e-1', authorId: 'user', content: '同感，海風很涼。', createdAt: commentBase, votes: [{ actorId: 'user', value: 1, updatedAt: commentBase }] },
      ],
      archived: false, aiAccess: 'private', lifecycle: 'active', access: 'normal', visibility: {},
    },
    {
      id: '1c-e-2', kind: 'diary', author: 'lunaris', title: '月亮的獨白',
      content: '今晚的月亮很亮，適合慢慢散步。',
      createdAt: toIso(new Date(now.getTime() - 6 * 3600000)),
      updatedAt: toIso(new Date(now.getTime() - 6 * 3600000)),
      occurredOn: today, origin: 'system', source: 'manual',
      tags: ['#日常'], attachments: [], favorite: false, pinned: false,
      commentsLockedAt: undefined, viewCount: 2,
      comments: [],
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

async function seed1c(page: import('@playwright/test').Page) {
  const seed = build1cSeed(new Date());
  await page.addInitScript((data) => {
    if (!localStorage.getItem('lunartide_data')) {
      localStorage.setItem('lunartide_data', JSON.stringify(data));
    }
    localStorage.setItem('lunartide_update_seen_version_v1', '2026.06.15');
    sessionStorage.setItem('lunartide_session', 'true');
    sessionStorage.setItem('lunartide_auth_unlocked', 'true');
  }, seed);
}

interface StoreSnapshot {
  entries: Array<Record<string, unknown>>;
  drafts: Record<string, unknown> | null;
  photos: Array<Record<string, unknown>>;
}

async function readStore(page: Page): Promise<StoreSnapshot> {
  return page.evaluate(() => {
    const raw = localStorage.getItem('lunartide_data');
    const data = raw ? JSON.parse(raw) : null;
    const draftRaw = localStorage.getItem('lunartide-forum-composer-draft-v1');
    const photoRaw = localStorage.getItem('lunartide-photo-wall');
    return {
      entries: data?.state?.journalWorkspaceEntries ?? [],
      drafts: draftRaw ? JSON.parse(draftRaw) : null,
      photos: photoRaw ? (JSON.parse(photoRaw)?.state?.photoEntries ?? []) : [],
    };
  });
}

async function waitBoot(page: Page) {
  await page.waitForSelector('#pre-splash', { state: 'detached', timeout: 15_000 });
}

async function gotoPage(page: Page, url: string) {
  await page.goto(url);
  await waitBoot(page);
}

async function selectAll(locator: import('@playwright/test').Locator) {
  await locator.evaluate((el) => {
    const node = el as HTMLTextAreaElement | HTMLInputElement;
    node.focus();
    node.setSelectionRange(0, node.value.length);
  });
}

async function gotoNew(page: Page) {
  await gotoPage(page, '/journal/new');
  await page.waitForSelector('textarea#forum-composer-content', { timeout: 8000 });
}

async function fillTitle(page: Page, title: string) {
  await page.locator('#forum-title-input').fill(title);
}

async function fillContent(page: Page, content: string) {
  await page.locator('#forum-composer-content').fill(content);
}

async function waitSaved(page: Page) {
  await expect(page.locator('.fc-save-status--ok')).toBeVisible({ timeout: 5000 });
}

test.describe('Phase Forum 1C — Post Composer & Draft Lifecycle', () => {

  test.describe('Composer surface & validation', () => {
    test('1 — open /journal/new renders the composer', async ({ page }) => {
      const { pageErrors, consoleErrors } = collectErrors(page);
      await seed1c(page);
      await gotoNew(page);
      const composer = page.locator('[data-testid="forum-composer-page"]');
      await expect(composer).toBeVisible();
      await expect(composer).toHaveAttribute('data-mode', 'new');
      await expect(page.locator('#forum-title-input')).toBeVisible();
      await expect(page.locator('#forum-tags-input')).toBeVisible();
      await expect(page.locator('.fc-editor-toolbar .fc-tool-btn')).toHaveCount(8);
      await expect(page.getByRole('button', { name: '加入圖片' })).toBeVisible();
      await expect(page.getByRole('checkbox', { name: '允許回覆' })).toBeVisible();
      await expect(page.getByRole('checkbox', { name: '發布後置頂' })).toBeVisible();
      await expect(page.getByRole('button', { name: '保存草稿' })).toBeVisible();
      await expect(page.getByRole('button', { name: '預覽' })).toBeVisible();
      await expect(page.getByRole('button', { name: '發布', exact: true })).toBeVisible();
      expect(pageErrors).toEqual([]);
      expect(consoleErrors).toEqual([]);
    });

    test('2 — title is required', async ({ page }) => {
      const { pageErrors, consoleErrors } = collectErrors(page);
      await seed1c(page);
      await gotoNew(page);
      await fillContent(page, '沒有標題的內容');
      await page.getByRole('button', { name: '發布', exact: true }).click();
      await expect(page.locator('#forum-title-error')).toBeVisible();
      await expect(page.locator('#forum-title-error')).toHaveText('請填寫標題');
      await expect(page.locator('#forum-title-input')).toHaveAttribute('aria-invalid', 'true');
      expect(new URL(page.url()).pathname).toBe('/journal/new');
      const store = await readStore(page);
      expect(store.entries.length).toBe(2);
      expect(pageErrors).toEqual([]);
      expect(consoleErrors).toEqual([]);
    });

    test('3 — content is required', async ({ page }) => {
      const { pageErrors } = collectErrors(page);
      await seed1c(page);
      await gotoNew(page);
      await fillTitle(page, '只有標題');
      await page.getByRole('button', { name: '發布', exact: true }).click();
      await expect(page.locator('#forum-content-error')).toBeVisible();
      await expect(page.locator('#forum-content-error')).toHaveText('請填寫內容');
      await expect(page.locator('#forum-composer-content')).toHaveAttribute('aria-invalid', 'true');
      const store = await readStore(page);
      expect(store.entries.length).toBe(2);
      expect(pageErrors).toEqual([]);
    });
  });

  test.describe('Tags', () => {
    test('4 — add and remove tags', async ({ page }) => {
      const { pageErrors, consoleErrors } = collectErrors(page);
      await seed1c(page);
      await gotoNew(page);
      const tagInput = page.locator('#forum-tags-input');
      await tagInput.fill('潮汐');
      await tagInput.press('Enter');
      await tagInput.fill('夜晚');
      await tagInput.press('Enter');
      await expect(page.locator('.fc-tag-chip')).toHaveCount(2);
      await expect(page.locator('.fc-tag-chip').first()).toContainText('#潮汐');
      await expect(page.locator('.fc-tag-chip').nth(1)).toContainText('#夜晚');
      await page.getByRole('button', { name: '移除標籤 夜晚' }).click();
      await expect(page.locator('.fc-tag-chip')).toHaveCount(1);
      await expect(page.locator('#forum-tags-input')).toHaveValue('');
      expect(pageErrors).toEqual([]);
      expect(consoleErrors).toEqual([]);
    });

    test('5 — duplicate tags are merged', async ({ page }) => {
      const { pageErrors } = collectErrors(page);
      await seed1c(page);
      await gotoNew(page);
      const tagInput = page.locator('#forum-tags-input');
      await tagInput.fill('潮汐');
      await tagInput.press('Enter');
      await tagInput.fill('潮汐');
      await tagInput.press('Enter');
      await expect(page.locator('.fc-tag-chip')).toHaveCount(1);
      expect(pageErrors).toEqual([]);
    });
  });

  test.describe('Markdown toolbar', () => {
    test('6 — toolbar wraps selection; shortcuts work', async ({ page }) => {
      const { pageErrors, consoleErrors } = collectErrors(page);
      await seed1c(page);
      await gotoNew(page);
      const textarea = page.locator('#forum-composer-content');
      const bold = page.getByRole('button', { name: '粗體' });
      const italic = page.getByRole('button', { name: '斜體' });

      await textarea.fill('測試');
      await selectAll(textarea);
      await bold.click();
      await expect(textarea).toHaveValue('**測試**');

      await textarea.fill('月亮');
      await selectAll(textarea);
      await italic.click();
      await expect(textarea).toHaveValue('*月亮*');

      await textarea.fill('星星');
      await selectAll(textarea);
      await textarea.press('Control+b');
      await expect(textarea).toHaveValue('**星星**');

      expect(pageErrors).toEqual([]);
      expect(consoleErrors).toEqual([]);
    });
  });

  test.describe('Images', () => {
    test('7 — upload image adds a row with thumbnail', async ({ page }) => {
      const { pageErrors, consoleErrors } = collectErrors(page);
      await seed1c(page);
      await gotoNew(page);
      await page.locator('#forum-image-input').setInputFiles({
        name: 'tiny.png',
        mimeType: 'image/png',
        buffer: TINY_PNG_BUF,
      });
      await expect(page.locator('.fc-image-row')).toHaveCount(1, { timeout: 8000 });
      await expect(page.locator('.fc-image-thumb')).toHaveAttribute('src', /^data:image\//);
      expect(pageErrors).toEqual([]);
      expect(consoleErrors).toEqual([]);
    });

    test('8 — remove image clears the list', async ({ page }) => {
      const { pageErrors } = collectErrors(page);
      await seed1c(page);
      await gotoNew(page);
      await page.locator('#forum-image-input').setInputFiles({
        name: 'tiny.png',
        mimeType: 'image/png',
        buffer: TINY_PNG_BUF,
      });
      await expect(page.locator('.fc-image-row')).toHaveCount(1, { timeout: 8000 });
      await page.getByRole('button', { name: '移除圖片 1' }).click();
      await expect(page.locator('.fc-image-row')).toHaveCount(0);
      await expect(page.locator('.fc-section-empty')).toBeVisible();
      expect(pageErrors).toEqual([]);
    });

    test('9 — image refs (not base64) travel from draft to published entry', async ({ page }) => {
      const { pageErrors, consoleErrors } = collectErrors(page);
      await seed1c(page);
      await gotoNew(page);
      await page.locator('#forum-image-input').setInputFiles({
        name: 'tiny.png',
        mimeType: 'image/png',
        buffer: TINY_PNG_BUF,
      });
      await expect(page.locator('.fc-image-row')).toHaveCount(1, { timeout: 8000 });
      await fillTitle(page, '圖片帖');
      await fillContent(page, '附上一張圖片。');
      await page.getByRole('button', { name: '保存草稿' }).click();
      await waitSaved(page);

      let store = await readStore(page);
      const draftSlot = store.drafts?.['new'] as Record<string, unknown> | undefined;
      expect(draftSlot).toBeTruthy();
      const photoId = (draftSlot?.imageRefs as Array<{ photoId: string }>)[0].photoId;
      expect(photoId).toBeTruthy();
      expect(JSON.stringify(store.drafts)).not.toContain('data:image');
      expect(store.photos.length).toBe(1);
      expect(String(store.photos[0].imageData)).toMatch(/^data:image\//);
      expect(store.photos[0].id).toBe(photoId);

      await page.getByRole('button', { name: '發布', exact: true }).click();
      await page.waitForURL(/\/journal\/post\//, { timeout: 8000 });
      store = await readStore(page);
      const published = store.entries.find((e) => e.title === '圖片帖');
      expect(published).toBeTruthy();
      expect((published?.imageRefs as Array<{ photoId: string }>)[0].photoId).toBe(photoId);
      expect(JSON.stringify(published?.content)).not.toContain('data:image');
      await expect(page.locator('.jf-image-cell')).toBeVisible();
      expect(pageErrors).toEqual([]);
      expect(consoleErrors).toEqual([]);
    });
  });

  test.describe('Draft lifecycle', () => {
    test('10 — save draft writes to the draft store', async ({ page }) => {
      const { pageErrors, consoleErrors } = collectErrors(page);
      await seed1c(page);
      await gotoNew(page);
      await fillTitle(page, '草稿一號');
      await fillContent(page, '這是一份草稿的內容。');
      await page.getByRole('button', { name: '保存草稿' }).click();
      await waitSaved(page);
      const store = await readStore(page);
      const draftSlot = store.drafts?.['new'] as Record<string, unknown> | undefined;
      expect(draftSlot).toBeTruthy();
      expect(draftSlot?.title).toBe('草稿一號');
      expect(draftSlot?.content).toBe('這是一份草稿的內容。');
      expect(draftSlot?.mode).toBe('new');
      expect(draftSlot?.draftId).toBeTruthy();
      expect(pageErrors).toEqual([]);
      expect(consoleErrors).toEqual([]);
    });

    test('11 — autosave fires without manual save', async ({ page }) => {
      const { pageErrors } = collectErrors(page);
      await seed1c(page);
      await gotoNew(page);
      await fillTitle(page, '自動保存標題');
      await waitSaved(page);
      const store = await readStore(page);
      const draftSlot = store.drafts?.['new'] as Record<string, unknown> | undefined;
      expect(draftSlot?.title).toBe('自動保存標題');
      expect(pageErrors).toEqual([]);
    });

    test('12 — reload restores the draft', async ({ page }) => {
      const { pageErrors, consoleErrors } = collectErrors(page);
      await seed1c(page);
      await gotoNew(page);
      await fillTitle(page, '刷新保留');
      await fillContent(page, '刷新後應該還在。');
      const tagInput = page.locator('#forum-tags-input');
      await tagInput.fill('潮汐');
      await tagInput.press('Enter');
      await waitSaved(page);
      await page.reload();
      await page.waitForSelector('textarea#forum-composer-content', { timeout: 8000 });
      await expect(page.locator('#forum-title-input')).toHaveValue('刷新保留');
      await expect(page.locator('#forum-composer-content')).toHaveValue('刷新後應該還在。');
      await expect(page.locator('.fc-tag-chip')).toHaveCount(1);
      expect(pageErrors).toEqual([]);
      expect(consoleErrors).toEqual([]);
    });

    test('13 — discard removes the draft and clears the form', async ({ page }) => {
      const { pageErrors, consoleErrors } = collectErrors(page);
      await seed1c(page);
      await gotoNew(page);
      await fillTitle(page, '不要的草稿');
      await fillContent(page, '這份要被刪掉。');
      await page.getByRole('button', { name: '保存草稿' }).click();
      await waitSaved(page);
      await page.getByRole('button', { name: '捨棄草稿' }).click();
      await expect(page.getByRole('alertdialog')).toBeVisible();
      await page.getByRole('button', { name: '確認捨棄' }).click();
      await expect(page.locator('#forum-title-input')).toHaveValue('');
      await expect(page.locator('#forum-composer-content')).toHaveValue('');
      const store = await readStore(page);
      expect(store.drafts).toBeNull();
      expect(pageErrors).toEqual([]);
      expect(consoleErrors).toEqual([]);
    });

    test('14 — leaving with unsaved changes shows the guard dialog', async ({ page }) => {
      const { pageErrors, consoleErrors } = collectErrors(page);
      await seed1c(page);
      await gotoNew(page);
      await page.locator('#forum-composer-content').click();
      await page.keyboard.type('尚未保存的內容', { delay: 15 });

      await page.getByRole('button', { name: '返回論壇' }).click();
      await expect(page.getByRole('alertdialog')).toBeVisible();
      await expect(page.getByText('還有未儲存的修改')).toBeVisible();
      await page.getByRole('button', { name: '保存草稿並離開' }).click();
      await page.waitForURL(/\/journal$/, { timeout: 8000 });
      let store = await readStore(page);
      expect((store.drafts?.['new'] as Record<string, unknown> | undefined)?.content).toBe('尚未保存的內容');

      await page.getByTestId('forum-create-btn').click();
      await page.waitForSelector('textarea#forum-composer-content', { timeout: 8000 });
      await expect(page.locator('#forum-composer-content')).toHaveValue('尚未保存的內容');
      await page.locator('#forum-composer-content').fill('尚未保存的內容，再加一句');
      await page.getByRole('button', { name: '返回論壇' }).click();
      await expect(page.getByRole('alertdialog')).toBeVisible();
      await page.getByRole('button', { name: '放棄修改' }).click();
      await page.waitForURL(/\/journal$/, { timeout: 8000 });
      store = await readStore(page);
      expect((store.drafts?.['new'] as Record<string, unknown> | undefined)?.content).toBe('尚未保存的內容');
      expect(pageErrors).toEqual([]);
      expect(consoleErrors).toEqual([]);
    });

    test('15 — preview does not publish', async ({ page }) => {
      const { pageErrors, consoleErrors } = collectErrors(page);
      await seed1c(page);
      await gotoNew(page);
      await fillTitle(page, '預覽不發布');
      await fillContent(page, '這篇只會預覽，不會發布。');
      await page.getByRole('button', { name: '預覽' }).click();
      await expect(page.getByRole('dialog', { name: '帖子預覽' })).toBeVisible();
      await expect(page.locator('.fc-preview-heading')).toHaveText('預覽不發布');
      await expect(page.locator('.fc-preview-badge')).toHaveText('尚未發布');
      await page.keyboard.press('Escape');
      await expect(page.locator('.fc-preview-sheet')).toHaveCount(0);
      await waitSaved(page);
      await page.getByRole('button', { name: '返回論壇' }).click();
      await page.waitForURL(/\/journal$/, { timeout: 8000 });
      const store = await readStore(page);
      expect(store.entries.length).toBe(2);
      await expect(page.locator('.forum-topic-title', { hasText: '預覽不發布' })).toHaveCount(0);
      expect(pageErrors).toEqual([]);
      expect(consoleErrors).toEqual([]);
    });

    test('16 — preview uses the same renderer as the published thread', async ({ page }) => {
      const { pageErrors, consoleErrors } = collectErrors(page);
      await seed1c(page);
      await gotoNew(page);
      await fillTitle(page, '渲染一致性');
      await fillContent(page, '**粗體** 與 *斜體* 與 `程式碼`');
      await page.getByRole('button', { name: '預覽' }).click();
      const previewBody = page.locator('.fc-preview-sheet .jf-post-body');
      await expect(previewBody.locator('strong')).toHaveText('粗體');
      await expect(previewBody.locator('em')).toHaveText('斜體');
      await expect(previewBody.locator('code')).toHaveText('程式碼');
      await page.keyboard.press('Escape');
      await page.getByRole('button', { name: '發布', exact: true }).click();
      await page.waitForURL(/\/journal\/post\//, { timeout: 8000 });
      const threadBody = page.locator('.jf-post-body');
      await expect(threadBody.locator('strong')).toHaveText('粗體');
      await expect(threadBody.locator('em')).toHaveText('斜體');
      await expect(threadBody.locator('code')).toHaveText('程式碼');
      expect(pageErrors).toEqual([]);
      expect(consoleErrors).toEqual([]);
    });
  });

  test.describe('Publish', () => {
    test('17 — publish creates exactly one entry', async ({ page }) => {
      const { pageErrors, consoleErrors } = collectErrors(page);
      await seed1c(page);
      await gotoNew(page);
      await fillTitle(page, '第一篇發帖');
      await fillContent(page, '這是我在論壇的第一篇發帖。');
      const tagInput = page.locator('#forum-tags-input');
      await tagInput.fill('潮汐');
      await tagInput.press('Enter');
      await page.getByRole('button', { name: '發布', exact: true }).click();
      await page.waitForURL(/\/journal\/post\//, { timeout: 8000 });
      const store = await readStore(page);
      const matches = store.entries.filter((e) => e.title === '第一篇發帖');
      expect(matches.length).toBe(1);
      expect(matches[0].author).toBe('user');
      expect(matches[0].access).toBe('normal');
      expect(matches[0].aiAccess).toBe('private');
      expect(JSON.stringify(matches[0].tags)).toContain('潮汐');
      expect(pageErrors).toEqual([]);
      expect(consoleErrors).toEqual([]);
    });

    test('18 — publish clears the draft', async ({ page }) => {
      const { pageErrors } = collectErrors(page);
      await seed1c(page);
      await gotoNew(page);
      await fillTitle(page, '發布後清除');
      await fillContent(page, '草稿要在發布後消失。');
      await waitSaved(page);
      await page.getByRole('button', { name: '發布', exact: true }).click();
      await page.waitForURL(/\/journal\/post\//, { timeout: 8000 });
      const store = await readStore(page);
      expect(store.drafts).toBeNull();
      expect(pageErrors).toEqual([]);
    });

    test('19 — publish navigates to the canonical thread', async ({ page }) => {
      const { pageErrors, consoleErrors } = collectErrors(page);
      await seed1c(page);
      await gotoNew(page);
      await fillTitle(page, '導航測試');
      await fillContent(page, '發布後應該到討論串。');
      await page.getByRole('button', { name: '發布', exact: true }).click();
      await page.waitForURL(/\/journal\/post\//, { timeout: 8000 });
      await expect(page.locator('.jf-thread-page')).toBeVisible();
      await expect(page.locator('.jf-post-body')).toContainText('發布後應該到討論串。');
      await expect(page.locator('.jf-thread-stats-bar')).toContainText('次瀏覽');
      expect(pageErrors).toEqual([]);
      expect(consoleErrors).toEqual([]);
    });

    test('20 — published thread survives reload', async ({ page }) => {
      const { pageErrors } = collectErrors(page);
      await seed1c(page);
      await gotoNew(page);
      await fillTitle(page, '重載測試');
      await fillContent(page, '刷新後討論串仍在。');
      await page.getByRole('button', { name: '發布', exact: true }).click();
      await page.waitForURL(/\/journal\/post\//, { timeout: 8000 });
      const url = page.url();
      await page.reload();
      await expect(page.locator('.jf-post-body')).toContainText('刷新後討論串仍在。');
      expect(new URL(page.url()).pathname).toBe(new URL(url).pathname);
      expect(pageErrors).toEqual([]);
    });
  });

  test.describe('Edit', () => {
    test('21 — edit hydrates the existing post', async ({ page }) => {
      const { pageErrors, consoleErrors } = collectErrors(page);
      await seed1c(page);
      await gotoPage(page, '/journal/post/1c-e-1');
      await expect(page.locator('.jf-more-btn')).toBeVisible({ timeout: 8000 });
      await page.locator('.jf-more-btn').click();
      await page.getByRole('menuitem', { name: '編輯' }).click();
      await page.waitForURL(/\/journal\/post\/1c-e-1\/edit/, { timeout: 8000 });
      const composer = page.locator('[data-testid="forum-composer-page"]');
      await expect(composer).toHaveAttribute('data-mode', 'edit');
      await expect(page.locator('.fc-heading')).toHaveText('編輯帖子');
      await expect(page.locator('#forum-title-input')).toHaveValue('潮汐筆記');
      await expect(page.locator('#forum-composer-content')).toHaveValue(
        '**潮汐** 的夜晚，星星落在海面。\n\n---\n\n這是一段 **粗體** 與 *斜體* 的內容，`inline code` 也支援。',
      );
      await expect(page.locator('.fc-tag-chip')).toHaveCount(2);
      await expect(page.getByRole('checkbox', { name: '允許回覆' })).toBeChecked();
      await expect(page.getByRole('button', { name: '儲存變更', exact: true })).toBeVisible();
      expect(pageErrors).toEqual([]);
      expect(consoleErrors).toEqual([]);
    });

    test('22 — edit keeps the same post id (no duplicate)', async ({ page }) => {
      const { pageErrors } = collectErrors(page);
      await seed1c(page);
      await gotoPage(page, '/journal/post/1c-e-1/edit');
      await page.waitForSelector('#forum-title-input', { timeout: 8000 });
      const before = await readStore(page);
      const originalId = (before.entries.find((e) => e.title === '潮汐筆記')?.id) as string;
      expect(originalId).toBeTruthy();

      await page.locator('#forum-title-input').fill('潮汐筆記·改');
      await page.getByRole('button', { name: '儲存變更', exact: true }).click();
      await page.waitForURL(/\/journal\/post\/1c-e-1$/, { timeout: 8000 });
      const after = await readStore(page);
      expect(after.entries.length).toBe(2);
      const edited = after.entries.find((e) => e.title === '潮汐筆記·改');
      expect(edited).toBeTruthy();
      expect(edited?.id).toBe(originalId);
      expect(after.entries.find((e) => e.id === originalId)?.content).toContain('粗體');
      expect(pageErrors).toEqual([]);
    });

    test('23 — edit preserves replies, views, reactions, favorite and subscribe', async ({ page }) => {
      const { pageErrors, consoleErrors } = collectErrors(page);
      await seed1c(page);
      await gotoPage(page, '/journal/post/1c-e-1');
      await expect(page.locator('.jf-thread-stats-bar')).toContainText(/次瀏覽/, { timeout: 8000 });
      const viewBefore = await page.locator('.jf-thread-stats-bar').textContent().then((t) => Number(t?.match(/(\d+)\s*次瀏覽/)?.[1] ?? 0));
      expect(viewBefore).toBeGreaterThanOrEqual(5);
      await expect(page.locator('.jf-thread-stats-bar')).toContainText('1 則回覆');
      await expect(page.locator('[aria-label="票數 1"]')).toBeVisible();
      await expect(page.locator('.jf-comment-content').first()).toContainText('同感，海風很涼。');
      await expect(page.getByRole('button', { name: '取消訂閱' })).toBeVisible();

      await page.locator('.jf-more-btn').click();
      await page.getByRole('menuitem', { name: '編輯' }).click();
      await page.waitForURL(/\/journal\/post\/1c-e-1\/edit/, { timeout: 8000 });
      await fillContent(page, '**潮汐** 的夜晚，星星落在海面。\n\n---\n\n這是一段 **粗體** 與 *斜體* 的內容，`inline code` 也支援。\n\n（補充一行）');
      await page.getByRole('button', { name: '儲存變更', exact: true }).click();
      await page.waitForURL(/\/journal\/post\/1c-e-1$/, { timeout: 8000 });

      await expect(page.locator('.jf-thread-stats-bar')).toContainText('1 則回覆');
      await expect(page.locator('[aria-label="票數 1"]')).toBeVisible();
      await expect(page.locator('.jf-comment-content').first()).toContainText('同感，海風很涼。');
      await expect(page.getByRole('button', { name: '取消訂閱' })).toBeVisible();
      const viewAfter = await page.locator('.jf-thread-stats-bar').textContent().then((t) => Number(t?.match(/(\d+)\s*次瀏覽/)?.[1] ?? 0));
      expect(viewAfter).toBe(viewBefore);
      const store = await readStore(page);
      const edited = store.entries.find((e) => e.id === '1c-e-1');
      expect(edited?.favorite).toBe(true);
      expect(edited?.subscribed).toBe(true);
      expect(edited?.viewCount).toBe(viewBefore);
      expect(pageErrors).toEqual([]);
      expect(consoleErrors).toEqual([]);
    });

    test('24 — edit updates updatedAt but keeps createdAt', async ({ page }) => {
      const { pageErrors } = collectErrors(page);
      await seed1c(page);
      await gotoPage(page, '/journal/post/1c-e-1/edit');
      await page.waitForSelector('#forum-title-input', { timeout: 8000 });
      const before = await readStore(page);
      const seeded = before.entries.find((e) => e.id === '1c-e-1') as Record<string, unknown>;
      const createdBefore = seeded.createdAt as string;
      const updatedBefore = seeded.updatedAt as string;

      await page.locator('#forum-composer-content').fill('新的內容，時間應該更新。');
      await page.getByRole('button', { name: '儲存變更', exact: true }).click();
      await page.waitForURL(/\/journal\/post\/1c-e-1$/, { timeout: 8000 });
      const after = await readStore(page);
      const edited = after.entries.find((e) => e.id === '1c-e-1') as Record<string, unknown>;
      expect(edited.createdAt).toBe(createdBefore);
      expect(edited.updatedAt).not.toBe(updatedBefore);
      expect(edited.content).toBe('新的內容，時間應該更新。');
      expect(pageErrors).toEqual([]);
    });

    test('25 — owner-only edit; pin option only for the author', async ({ page }) => {
      const { pageErrors } = collectErrors(page);
      await seed1c(page);
      await gotoNew(page);
      await expect(page.getByRole('checkbox', { name: '發布後置頂' })).toBeVisible();
      await gotoPage(page, '/journal/post/1c-e-2/edit');
      await expect(page.getByText('只有樓主可以編輯這篇帖子。')).toBeVisible({ timeout: 8000 });
      expect(pageErrors).toEqual([]);
    });

    test('26 — allow-replies maps to lock semantics', async ({ page }) => {
      const { pageErrors } = collectErrors(page);
      await seed1c(page);
      await gotoNew(page);
      await fillTitle(page, '鎖定測試帖');
      await fillContent(page, '這篇發布後鎖定回覆。');
      await page.getByRole('checkbox', { name: '允許回覆' }).uncheck();
      await page.getByRole('button', { name: '發布', exact: true }).click();
      await page.waitForURL(/\/journal\/post\//, { timeout: 8000 });
      await expect(page.locator('.jf-thread-stat--amber')).toContainText('已鎖定');
      let store = await readStore(page);
      const locked = store.entries.find((e) => e.title === '鎖定測試帖') as Record<string, unknown>;
      expect(typeof locked.commentsLockedAt).toBe('number');

      await page.locator('.jf-more-btn').click();
      await page.getByRole('menuitem', { name: '編輯' }).click();
      await page.waitForURL(/\/journal\/post\/[^/]+\/edit/, { timeout: 8000 });
      await expect(page.getByRole('checkbox', { name: '允許回覆' })).not.toBeChecked();
      await page.getByRole('checkbox', { name: '允許回覆' }).check();
      await page.getByRole('button', { name: '儲存變更', exact: true }).click();
      await page.waitForFunction(() => {
        const path = location.pathname;
        return /\/journal\/post\//.test(path) && !path.endsWith('/edit');
      }, undefined, { timeout: 8000 });
      await expect(page.locator('.jf-thread-stat--amber')).toHaveCount(0);
      store = await readStore(page);
      const unlocked = store.entries.find((e) => e.title === '鎖定測試帖') as Record<string, unknown>;
      expect(unlocked.commentsLockedAt).toBeNull();
      expect(pageErrors).toEqual([]);
    });
  });

  test.describe('Failure & robustness', () => {
    test('27 — publish failure preserves the draft', async ({ page }) => {
      const { pageErrors, consoleErrors } = collectErrors(page);
      await seed1c(page);
      await page.addInitScript(() => {
        const original = Storage.prototype.setItem;
        Storage.prototype.setItem = function setItem(key: string, value: string) {
          if (String(key) === 'lunartide_data' && String(value).includes('失敗保留測試')) {
            throw new Error('simulated quota exceeded');
          }
          return original.call(this, key, value);
        };
      });
      await gotoNew(page);
      await fillTitle(page, '失敗保留測試');
      await fillContent(page, '發布會失敗，但草稿要留住。');
      await page.getByRole('button', { name: '發布', exact: true }).click();
      await expect(page.locator('.fc-publish-error')).toBeVisible({ timeout: 8000 });
      await expect(page.locator('.fc-publish-error')).toContainText('發布失敗，你的草稿已保留。');
      expect(new URL(page.url()).pathname).toBe('/journal/new');

      await page.getByRole('button', { name: '保存草稿' }).click();
      await waitSaved(page);
      const store = await readStore(page);
      const draftSlot = store.drafts?.['new'] as Record<string, unknown> | undefined;
      expect(draftSlot?.title).toBe('失敗保留測試');
      expect(draftSlot?.content).toBe('發布會失敗，但草稿要留住。');
      expect(pageErrors).toEqual([]);
      expect(consoleErrors.length).toBe(1);
      expect(consoleErrors[0]).toContain('Forum publish failed:');
    });

    test('28 — double click publishes only once', async ({ page }) => {
      const { pageErrors } = collectErrors(page);
      await seed1c(page);
      await gotoNew(page);
      await fillTitle(page, '防重複發布');
      await fillContent(page, '連點也不該重複。');
      const publish = page.getByRole('button', { name: '發布', exact: true });
      await publish.click();
      await publish.click({ timeout: 2000 }).catch(() => undefined);
      await page.waitForURL(/\/journal\/post\//, { timeout: 8000 });
      const store = await readStore(page);
      expect(store.entries.filter((e) => e.title === '防重複發布').length).toBe(1);
      expect(pageErrors).toEqual([]);
    });
  });

  test.describe('Responsive & accessibility', () => {
    test('29 — mobile 390 layout has no horizontal overflow', async ({ page }) => {
      const { pageErrors } = collectErrors(page);
      await page.setViewportSize({ width: 390, height: 844 });
      await seed1c(page);
      await gotoNew(page);
      await expect(page.locator('.fc-editor-toolbar')).toBeVisible();
      await expect(page.getByRole('button', { name: '發布', exact: true })).toBeVisible();
      await expect(page.getByRole('button', { name: '預覽' })).toBeVisible();
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
      expect(overflow).toBeLessThanOrEqual(0);
      expect(pageErrors).toEqual([]);
    });

    test('30 — keyboard navigation reaches the toolbar; preview restores focus', async ({ page }) => {
      const { pageErrors, consoleErrors } = collectErrors(page);
      await seed1c(page);
      await gotoNew(page);
      await fillContent(page, '鍵盤測試');
      await page.locator('#forum-title-input').click();
      await page.keyboard.press('Tab');
      await expect(page.locator('#forum-tags-input')).toBeFocused();
      await page.keyboard.press('Tab');
      await expect(page.getByRole('button', { name: '粗體' })).toBeFocused();
      await page.keyboard.press('Enter');
      await expect(page.locator('#forum-composer-content')).toHaveValue('鍵盤測試**粗體文字**');

      await page.getByRole('button', { name: '預覽' }).click();
      await expect(page.locator('.fc-preview-close')).toBeFocused();
      await page.keyboard.press('Escape');
      await expect(page.locator('.fc-preview-sheet')).toHaveCount(0);
      await expect(page.getByRole('button', { name: '預覽' })).toBeFocused();
      expect(pageErrors).toEqual([]);
      expect(consoleErrors).toEqual([]);
    });

    test('31 — CommentMoreMenu Escape closes and restores focus (1B regression)', async ({ page }) => {
      const { pageErrors, consoleErrors } = collectErrors(page);
      await seed1c(page);
      await gotoPage(page, '/journal/post/1c-e-1');
      const menuBtn = page.locator('.jf-comment-menu-btn').first();
      await expect(menuBtn).toBeVisible({ timeout: 8000 });
      await menuBtn.click();
      await expect(page.locator('.jf-comment-menu')).toBeVisible();
      await page.keyboard.press('Escape');
      await expect(page.locator('.jf-comment-menu')).toHaveCount(0);
      await expect(menuBtn).toBeFocused();
      await expect(menuBtn).toHaveAttribute('aria-expanded', 'false');
      expect(pageErrors).toEqual([]);
      expect(consoleErrors).toEqual([]);
    });
  });

  test.describe('Clean session', () => {
    test('32 — full create flow produces no console errors', async ({ page }) => {
      const { pageErrors, consoleErrors } = collectErrors(page);
      await seed1c(page);
      await gotoNew(page);
      await fillTitle(page, '無錯誤流程');
      await fillContent(page, '**粗體** 內容 *斜體* 內容。');
      const tagInput = page.locator('#forum-tags-input');
      await tagInput.fill('潮汐');
      await tagInput.press('Enter');
      await page.locator('#forum-image-input').setInputFiles({
        name: 'tiny.png',
        mimeType: 'image/png',
        buffer: TINY_PNG_BUF,
      });
      await expect(page.locator('.fc-image-row')).toHaveCount(1, { timeout: 8000 });
      await page.getByRole('button', { name: '預覽' }).click();
      await expect(page.locator('.fc-preview-sheet')).toBeVisible();
      await page.keyboard.press('Escape');
      await page.getByRole('button', { name: '發布', exact: true }).click();
      await page.waitForURL(/\/journal\/post\//, { timeout: 8000 });
      await expect(page.locator('.jf-post-body')).toContainText('粗體');
      expect(pageErrors).toEqual([]);
      expect(consoleErrors).toEqual([]);
    });

    test('33 — no unhandled page errors across create + edit', async ({ page }) => {
      const { pageErrors } = collectErrors(page);
      await seed1c(page);
      await gotoPage(page, '/journal/post/1c-e-1/edit');
      await page.waitForSelector('#forum-title-input', { timeout: 8000 });
      await fillContent(page, '編輯後的新內容。');
      await page.getByRole('button', { name: '儲存變更', exact: true }).click();
      await page.waitForURL(/\/journal\/post\/1c-e-1$/, { timeout: 8000 });
      await expect(page.locator('.jf-post-body')).toContainText('編輯後的新內容。');
      expect(pageErrors).toEqual([]);
    });

    test('34 — no unhandled rejections across draft + discard + republish', async ({ page }) => {
      const { pageErrors } = collectErrors(page);
      await seed1c(page);
      await gotoNew(page);
      await fillTitle(page, '重來一輪');
      await fillContent(page, '草稿 → 捨棄 → 再發一篇。');
      await page.getByRole('button', { name: '保存草稿' }).click();
      await waitSaved(page);
      await page.getByRole('button', { name: '捨棄草稿' }).click();
      await page.getByRole('button', { name: '確認捨棄' }).click();
      await fillTitle(page, '第二篇');
      await fillContent(page, '重新寫一篇發布。');
      await page.getByRole('button', { name: '發布', exact: true }).click();
      await page.waitForURL(/\/journal\/post\//, { timeout: 8000 });
      const store = await readStore(page);
      expect(store.entries.filter((e) => e.title === '第二篇').length).toBe(1);
      expect(pageErrors).toEqual([]);
    });
  });

  test.describe('Screenshots', () => {
    test('35 screenshot — desktop composer filled', async ({ page }) => {
      await page.setViewportSize({ width: 1440, height: 900 });
      await seed1c(page);
      await gotoNew(page);
      await fillTitle(page, '月潮手記：第一次發帖');
      await fillContent(page, '今天的海很安靜，**月光**落在沙灘上。\n\n> 慢慢來，比較快。\n\n- 帶了相機\n- 帶了熱茶\n- 帶了一顆星星');
      const tagInput = page.locator('#forum-tags-input');
      await tagInput.fill('潮汐');
      await tagInput.press('Enter');
      await tagInput.fill('夜晚');
      await tagInput.press('Enter');
      await page.locator('#forum-image-input').setInputFiles({
        name: 'tiny.png',
        mimeType: 'image/png',
        buffer: TINY_PNG_BUF,
      });
      await expect(page.locator('.fc-image-row')).toHaveCount(1, { timeout: 8000 });
      await page.screenshot({ path: SNAP('forum-composer-1c-desktop.png'), fullPage: true });
    });

    test('36 screenshot — preview sheet', async ({ page }) => {
      await page.setViewportSize({ width: 1440, height: 900 });
      await seed1c(page);
      await gotoNew(page);
      await fillTitle(page, '月潮手記：第一次發帖');
      await fillContent(page, '今天的海很安靜，**月光**落在沙灘上。\n\n> 慢慢來，比較快。');
      await page.getByRole('button', { name: '預覽' }).click();
      await expect(page.locator('.fc-preview-sheet')).toBeVisible();
      await page.screenshot({ path: SNAP('forum-composer-1c-preview.png'), fullPage: false });
    });

    test('37 screenshot — edit page', async ({ page }) => {
      await page.setViewportSize({ width: 1440, height: 900 });
      await seed1c(page);
      await gotoPage(page, '/journal/post/1c-e-1/edit');
      await page.waitForSelector('#forum-title-input', { timeout: 8000 });
      await page.screenshot({ path: SNAP('forum-composer-1c-edit.png'), fullPage: true });
    });

    test('38 screenshot — mobile 390', async ({ page }) => {
      await page.setViewportSize({ width: 390, height: 844 });
      await seed1c(page);
      await gotoNew(page);
      await fillTitle(page, '行動版發帖');
      await fillContent(page, '手機上也要好寫。');
      await page.locator('#forum-image-input').setInputFiles({
        name: 'tiny.png',
        mimeType: 'image/png',
        buffer: TINY_PNG_BUF,
      });
      await expect(page.locator('.fc-image-row')).toHaveCount(1, { timeout: 8000 });
      await page.screenshot({ path: SNAP('forum-composer-1c-mobile-390.png'), fullPage: true });
    });
  });
});
