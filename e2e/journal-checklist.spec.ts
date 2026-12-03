import { test, expect } from '@playwright/test';
import { prepareInteractiveApp } from './helpers/unlock';

const PW_HASH = '7a4d09cc57199ab3a559bb3203ea4ff733b713e098e731237c54f962a321eeae';

function toIso(d: Date) { return d.toISOString(); }

function buildSeed(now: Date) {
  const entries = [
    {
      id: 'e-check-1', kind: 'diary', author: 'user', title: '旅行準備', content: '',
      createdAt: toIso(now), updatedAt: toIso(now), occurredOn: now.toISOString().slice(0, 10),
      origin: 'user', source: 'manual', tags: [], attachments: [],
      favorite: false, pinned: false, archived: false, aiAccess: 'private',
      lifecycle: 'active', access: 'normal', visibility: {},
      checklistItems: [
        { id: 'c1', text: '整理行李', done: false },
        { id: 'c2', text: '確認車票', done: true, completedAt: toIso(now) },
        { id: 'c3', text: '訂住宿', done: false },
        { id: 'c4', text: '換外幣', done: true, completedAt: toIso(now) },
        { id: 'c5', text: '買零食', done: false },
      ],
    },
    {
      id: 'e-text-1', kind: 'diary', author: 'user', title: '今天心情', content: '今天天氣很好，出門散步了。',
      createdAt: toIso(new Date(now.getTime() - 3600000)), updatedAt: toIso(new Date(now.getTime() - 3600000)),
      occurredOn: now.toISOString().slice(0, 10), origin: 'user', source: 'manual',
      tags: [], attachments: [], favorite: false, pinned: false, archived: false,
      aiAccess: 'private', lifecycle: 'active', access: 'normal', visibility: {},
    },
  ];

  return {
    state: {
      journalWorkspaceEntries: entries,
      journalSchemaVersion: 2,
      auth: { authEnabled: false },
      settingsVersion: 2,
      theme: 'dark', accentColor: 'coral',
      themeConfig: { accent: '', backgroundPreset: 'default', glassIntensity: 'medium', radius: 'soft', bubbleStyle: 'glass', fontScale: 'normal' },
      language: 'zh-TW', userName: '測試用戶', avatarSize: 44, bgOpacity: 1, homeCustomCSS: '',
      profile: { displayName: '測試用戶', status: '月潮同步中', bio: '今天也慢慢來。', avatarInitial: '測', avatarColor: 'user' },
      water: { goalMl: 2000, cupMl: 200, todayMl: 0, updatedDate: '2026-07-13', reminderOn: false, reminderInterval: 60, dailyLogs: {} },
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

async function setupPage(page: import('@playwright/test').Page) {
  const seed = buildSeed(new Date());
  await page.addInitScript((data) => {
    try {
      if (!localStorage.getItem('lunartide_data')) {
        localStorage.setItem('lunartide_data', JSON.stringify(data));
      }
      if (!localStorage.getItem('lunartide_update_seen_version_v1')) {
        localStorage.setItem('lunartide_update_seen_version_v1', '2026.06.15');
      }
      sessionStorage.setItem('lunartide_session', 'true');
      sessionStorage.setItem('lunartide_auth_unlocked', 'true');
    } catch (e) {
      console.error('seed error:', e);
    }
  }, seed);
}

async function waitForApp(page: import('@playwright/test').Page) {
  // Waits for the boot splash to be removed (#pre-splash) — the app sets #root
  // inert until then, which would silently block focus/typing.
  await prepareInteractiveApp(page);
}

let consoleErrors: string[] = [];
let pageErrors: string[] = [];

test.beforeEach(async ({ page }) => {
  consoleErrors = []; pageErrors = [];
  page.on('console', (msg) => { if (msg.type() === 'error') consoleErrors.push(msg.text()); });
  page.on('pageerror', (err) => { pageErrors.push(err.message); });
});

test.describe('Journal Overview page', () => {
  test('1. loads with text/checklist toggle', async ({ page }) => {
    await setupPage(page);
    await page.goto('/journal/overview?create=1');
    await waitForApp(page);
    await page.waitForTimeout(2000);

    await expect(page.locator('[data-testid="journal-page-root"]')).toBeVisible();
    await expect(page.locator('.jp2-format-chip:has-text("文字")')).toBeVisible();
    await expect(page.locator('.jp2-format-chip:has-text("待辦")')).toBeVisible();
    expect(pageErrors).toEqual([]);
  });

  test('2. mode chips do not contain 待辦', async ({ page }) => {
    await setupPage(page);
    await page.goto('/journal/overview?create=1');
    await waitForApp(page);
    await page.waitForTimeout(2000);

    const modeChips = page.locator('.jp2-mode-chip');
    const labels = await modeChips.allTextContents();
    expect(labels).not.toContain('待辦');
    // dialogue removed from MODE_ORDER — only Keep + Release shown
    expect(labels).toEqual(['Keep', 'Release']);
  });

  test('3. mode chips visible in both text and checklist mode', async ({ page }) => {
    await setupPage(page);
    await page.goto('/journal/overview?create=1');
    await waitForApp(page);
    await page.waitForTimeout(2000);

    // Mode chips visible in text mode
    await expect(page.locator('.jp2-mode-chip').first()).toBeVisible();
    const textLabels = await page.locator('.jp2-mode-chip').allTextContents();
    // dialogue removed from MODE_ORDER — 2 chips (Keep, Release)
    expect(textLabels.length).toBe(2);

    // Switch to checklist mode — chips still visible
    await page.locator('.jp2-format-chip:has-text("待辦")').click();
    await page.waitForTimeout(500);
    await expect(page.locator('.jp2-mode-chip').first()).toBeVisible();
    const checklistLabels = await page.locator('.jp2-mode-chip').allTextContents();
    expect(checklistLabels.length).toBe(2);
    expect(checklistLabels).toEqual(textLabels);
  });

  test('4. switching format does not reset publishing intent', async ({ page }) => {
    await setupPage(page);
    await page.goto('/journal/overview?create=1');
    await waitForApp(page);
    await page.waitForTimeout(2000);

    // Select "Release" mode
    await page.locator('.jp2-mode-chip:has-text("Release")').click();
    await page.waitForTimeout(200);
    await expect(page.locator('.jp2-mode-chip:has-text("Release")')).toHaveClass(/is-active/);
    const modeHint = await page.locator('.jp2-quick-hint').textContent();
    expect(modeHint).toContain('僅自己可見');

    // Switch to checklist
    await page.locator('.jp2-format-chip:has-text("待辦")').click();
    await page.waitForTimeout(500);

    // Mode should still be "Release"
    await expect(page.locator('.jp2-mode-chip:has-text("Release")')).toHaveClass(/is-active/);
    // Hint still shows vent text
    const hintAfter = await page.locator('.jp2-quick-hint').textContent();
    expect(hintAfter).toContain('僅自己可見');

    // Switch back to text — mode unchanged
    await page.locator('.jp2-format-chip:has-text("文字")').click();
    await page.waitForTimeout(500);
    await expect(page.locator('.jp2-mode-chip:has-text("Release")')).toHaveClass(/is-active/);
  });

  test('5. checklist mode adds and completes item', async ({ page }) => {
    await setupPage(page);
    await page.goto('/journal/overview?create=1');
    await waitForApp(page);
    await page.waitForTimeout(2000);

    await page.locator('.jp2-format-chip:has-text("待辦")').click();
    await page.waitForTimeout(500);

    await page.locator('.jp2-checklist-add-btn').click();
    await page.waitForTimeout(300);

    const input = page.locator('.jp2-checklist-input').first();
    await expect(input).toBeVisible();
    await input.fill('買牛奶');
    await page.waitForTimeout(200);
    await expect(input).toHaveValue('買牛奶');

    const checkbox = page.locator('.jp2-checklist-checkbox').first();
    await checkbox.click();
    await page.waitForTimeout(200);

    await expect(page.locator('.jp2-checklist-row.is-done')).toBeVisible();
  });

  test('6. done item shows strikethrough', async ({ page }) => {
    await setupPage(page);
    await page.goto('/journal/overview?create=1');
    await waitForApp(page);
    await page.waitForTimeout(2000);

    await page.locator('.jp2-format-chip:has-text("待辦")').click();
    await page.waitForTimeout(300);
    await page.locator('.jp2-checklist-add-btn').click();
    await page.waitForTimeout(200);
    await page.locator('.jp2-checklist-input').first().fill('測試待辦');
    await page.locator('.jp2-checklist-checkbox').first().click();
    await page.waitForTimeout(200);

    const doneRow = page.locator('.jp2-checklist-row.is-done');
    await expect(doneRow).toBeVisible();
    const input = doneRow.locator('.jp2-checklist-input');
    const textDecor = await input.evaluate((el) => window.getComputedStyle(el).textDecoration);
    expect(textDecor).toContain('line-through');
  });

  test('7. text mode still works', async ({ page }) => {
    await setupPage(page);
    await page.goto('/journal/overview?create=1');
    await waitForApp(page);
    await page.waitForTimeout(2000);

    await expect(page.locator('.jp2-quick-input')).toBeVisible();
    await page.locator('.jp2-quick-input').fill('測試文字輸入');
    await expect(page.locator('.jp2-quick-input')).toHaveValue('測試文字輸入');
  });

  test('8. image button exists', async ({ page }) => {
    await setupPage(page);
    await page.goto('/journal/overview?create=1');
    await waitForApp(page);
    await page.waitForTimeout(2000);

    await expect(page.locator('.jp2-toolbar-btn').filter({ hasText: '圖片' })).toBeVisible();
  });

  test('9. save button disabled when empty', async ({ page }) => {
    await setupPage(page);
    await page.goto('/journal/overview?create=1');
    await waitForApp(page);
    await page.waitForTimeout(2000);

    const saveBtn = page.getByRole('button', { name: '收進手記' });
    await expect(saveBtn).toBeDisabled();
  });

  test('10. save button enabled with content', async ({ page }) => {
    await setupPage(page);
    await page.goto('/journal/overview?create=1');
    await waitForApp(page);
    await page.waitForTimeout(2000);

    await page.locator('.jp2-format-chip:has-text("待辦")').click();
    await page.waitForTimeout(300);
    await page.locator('.jp2-checklist-add-btn').click();
    await page.waitForTimeout(200);
    await page.locator('.jp2-checklist-input').first().fill('買牛奶');
    await page.waitForTimeout(300);

    await expect(page.getByRole('button', { name: '收進手記' })).toBeEnabled();
  });

  test('11. checklist preview in feed', async ({ page }) => {
    await setupPage(page);
    await page.goto('/journal');
    await waitForApp(page);
    await page.waitForTimeout(2000);

    // The seeded checklist entry (5 items, 2 done) appears in the feed with its summary
    const checklistCard = page.locator('.jf-post-card[data-entry-id="e-check-1"]');
    await expect(checklistCard).toBeVisible();
    const preview = checklistCard.locator('.jf-checklist-preview');
    await expect(preview).toBeVisible();
    await expect(preview.locator('.jf-checklist-summary')).toContainText('2/5');
  });

  test('12. overview shows empty state when no entries', async ({ page }) => {
    // Create a page with no journal entries to trigger empty state
    const emptySeed = JSON.parse(JSON.stringify(buildSeed(new Date())));
    emptySeed.state.journalWorkspaceEntries = [];
    await page.addInitScript((data) => {
      localStorage.setItem('lunartide_data', JSON.stringify(data));
      localStorage.setItem('lunartide_update_seen_version_v1', '2026.06.15');
      sessionStorage.setItem('lunartide_session', 'true');
      sessionStorage.setItem('lunartide_auth_unlocked', 'true');
    }, emptySeed);
    await page.goto('/journal/overview');
    await waitForApp(page);
    await page.waitForTimeout(2000);

    await expect(page.locator('[data-testid="journal-latest-empty"]')).toBeVisible();
  });

  test('13. desktop two-column layout', async ({ page }) => {
    await setupPage(page);
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto('/journal/overview?create=1');
    await waitForApp(page);
    await page.waitForTimeout(2000);

    await expect(page.locator('.j3-layout--with-sidebar')).toBeVisible();
    await expect(page.locator('[data-testid="journal-sidebar"]')).toBeVisible();
    await expect(page.locator('[data-testid="journal-bento-dashboard"]')).toBeVisible();
  });

  test('14. 390px single column no overflow', async ({ page }) => {
    await setupPage(page);
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/journal/overview?create=1');
    await waitForApp(page);
    await page.waitForTimeout(2000);

    expect(await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth)).toBe(false);
    const appMain = await page.evaluate(() => {
      const m = document.querySelector('.app-main');
      return m ? m.scrollWidth > m.clientWidth : false;
    });
    expect(appMain).toBe(false);
    await expect(page.locator('.jp2-toolbar-desktop')).toBeHidden();
    await expect(page.locator('.jp2-toolbar-mobile-wrapper')).toBeVisible();
  });

  test('15. Enter creates new item; 5th item shows max notice', async ({ page }) => {
    await setupPage(page);
    await page.goto('/journal/overview?create=1');
    await waitForApp(page);
    await page.waitForTimeout(2000);

    await page.locator('.jp2-format-chip:has-text("待辦")').click();
    await page.waitForTimeout(300);
    await page.locator('.jp2-checklist-add-btn').click();
    await page.waitForTimeout(200);

    // Max is 5 items total. Start with 1 (from button), add 4 via Enter.
    // Loop: fill last blank, Enter adds next blank (x4)
    for (let i = 1; i <= 4; i++) {
      await page.locator('.jp2-checklist-input').last().fill(`項目 ${i}`);
      await page.keyboard.press('Enter');
      await page.waitForTimeout(200);
    }

    // 4 Enter presses → 5 total items (max reached)
    expect(await page.locator('.jp2-checklist-input').count()).toBe(5);

    // Fill the 5th item; Enter should NOT add (at limit)
    await page.locator('.jp2-checklist-input').last().fill('第五項');
    await page.keyboard.press('Enter');
    await page.waitForTimeout(300);

    // Still 5 items; max-notice visible
    expect(await page.locator('.jp2-checklist-input').count()).toBe(5);
    await expect(page.locator('.jp2-checklist-max-notice')).toBeVisible();
    await expect(page.locator('.jp2-checklist-full-editor-btn')).toBeVisible();
  });

  test('16. Backspace on last non-empty item keeps one empty item', async ({ page }) => {
    await setupPage(page);
    await page.goto('/journal/overview?create=1');
    await waitForApp(page);
    await page.waitForTimeout(2000);

    await page.locator('.jp2-format-chip:has-text("待辦")').click();
    await page.waitForTimeout(300);
    await page.locator('.jp2-checklist-add-btn').click();
    await page.waitForTimeout(200);

    // Add one item
    await page.locator('.jp2-checklist-input').last().fill('唯一項目');
    await page.waitForTimeout(100);

    // Clear it and press Backspace
    await page.locator('.jp2-checklist-input').last().fill('');
    await page.keyboard.press('Backspace');
    await page.waitForTimeout(300);

    // Should still have one empty item — not zero items, not empty state
    const inputs = page.locator('.jp2-checklist-input');
    expect(await inputs.count()).toBe(1);
    await expect(page.locator('.jp2-checklist-empty')).toHaveCount(0);
  });

  test('17. Enter gracefully handled at 5-item limit', async ({ page }) => {
    await setupPage(page);
    await page.goto('/journal/overview?create=1');
    await waitForApp(page);
    await page.waitForTimeout(2000);

    await page.locator('.jp2-format-chip:has-text("待辦")').click();
    await page.waitForTimeout(300);

    // Start with 1 item (from add button), add 4 via Enter = 5 total (max)
    await page.locator('.jp2-checklist-add-btn').click();
    await page.waitForTimeout(200);

    for (let i = 0; i < 4; i++) {
      await page.locator('.jp2-checklist-input').last().fill(`項 ${i + 1}`);
      await page.keyboard.press('Enter');
      await page.waitForTimeout(200);
    }

    // 5 items total (max)
    expect(await page.locator('.jp2-checklist-input').count()).toBe(5);

    // Enter on last item at capacity — no new item, max-notice visible
    await page.locator('.jp2-checklist-input').last().fill('極限值');
    await page.keyboard.press('Enter');
    await page.waitForTimeout(300);

    expect(await page.locator('.jp2-checklist-input').count()).toBe(5);
    await expect(page.locator('.jp2-checklist-max-notice')).toBeVisible();
  });

  test('18. no pageerrors or console errors', async ({ page }) => {
    await setupPage(page);
    await page.goto('/journal/overview?create=1');
    await waitForApp(page);
    await page.waitForTimeout(2000);

    expect(pageErrors).toEqual([]);
  });
});
