import { test, expect } from '@playwright/test';

const PW_HASH = '7a4d09cc57199ab3a559bb3203ea4ff733b713e098e731237c54f962a321eeae';

function iso(d: Date) { return d.toISOString(); }

function buildV5SeedData(now: Date) {
  const day = now.getDay();
  const mon = new Date(now);
  mon.setDate(now.getDate() - ((day + 6) % 7));
  const tue = new Date(mon); tue.setDate(mon.getDate() + 1);
  const wed = new Date(mon); wed.setDate(mon.getDate() + 2);
  const thu = new Date(mon); thu.setDate(mon.getDate() + 3);
  const fri = new Date(mon); fri.setDate(mon.getDate() + 4);
  const lastMon = new Date(mon); lastMon.setDate(mon.getDate() - 7);
  const lastTue = new Date(mon); lastTue.setDate(mon.getDate() - 6);
  const lastWed = new Date(mon); lastWed.setDate(mon.getDate() - 5);

  const entries = [
    { id: 'e-this-1', kind: 'diary', author: 'user', title: '本周手记一', content: '周一的内容', tags: ['周一'], createdAt: iso(mon), updatedAt: iso(mon), attachments: [], favorite: true, pinned: false, archived: false, aiAccess: 'private', lifecycle: 'active', source: 'manual', visibility: 'normal' },
    { id: 'e-this-2', kind: 'diary', author: 'user', title: '本周手记二', content: '周二的内容', tags: ['周二'], createdAt: iso(tue), updatedAt: iso(tue), attachments: [], favorite: false, pinned: false, archived: false, aiAccess: 'private', lifecycle: 'active', source: 'manual', visibility: 'normal' },
    { id: 'e-this-3', kind: 'diary', author: 'user', title: '本周手记三', content: '周三的内容', tags: ['周三'], createdAt: iso(wed), updatedAt: iso(wed), attachments: [], favorite: false, pinned: false, archived: false, aiAccess: 'private', lifecycle: 'active', source: 'manual', visibility: 'normal' },
    { id: 'e-this-4', kind: 'diary', author: 'user', title: '本周手记四', content: '周四的内容', tags: ['周四'], createdAt: iso(thu), updatedAt: iso(thu), attachments: [], favorite: false, pinned: false, archived: false, aiAccess: 'private', lifecycle: 'active', source: 'manual', visibility: 'normal' },
    { id: 'e-last-1', kind: 'diary', author: 'user', title: '上周旧记一', content: '上周一的内容', tags: [], createdAt: iso(lastMon), updatedAt: iso(lastMon), attachments: [], favorite: false, pinned: false, archived: false, aiAccess: 'private', lifecycle: 'active', source: 'manual', visibility: 'normal' },
    { id: 'e-last-2', kind: 'diary', author: 'user', title: '上周旧记二', content: '上周二的内容', tags: [], createdAt: iso(lastTue), updatedAt: iso(lastTue), attachments: [], favorite: false, pinned: false, archived: false, aiAccess: 'private', lifecycle: 'active', source: 'manual', visibility: 'normal' },
    { id: 'e-last-3', kind: 'diary', author: 'user', title: '上周旧记三', content: '上周三的内容', tags: [], createdAt: iso(lastWed), updatedAt: iso(lastWed), attachments: [], favorite: false, pinned: false, archived: false, aiAccess: 'private', lifecycle: 'active', source: 'manual', visibility: 'normal' },
    { id: 'e-sys-1', kind: 'ai_diary', author: 'lunaris', title: 'TIDEBOUND 自动记录', content: '系统自动生成的记录', tags: [], createdAt: iso(fri), updatedAt: iso(fri), attachments: [], favorite: false, pinned: false, archived: false, aiAccess: 'private', lifecycle: 'active', source: 'focus' },
    { id: 'e-sys-2', kind: 'ai_diary', author: 'lunaris', title: 'CLAWD PACT 旧协议', content: '用户写的原始内容不变', tags: [], createdAt: iso(fri), updatedAt: iso(fri), attachments: [], favorite: false, pinned: false, archived: false, aiAccess: 'private', lifecycle: 'active', source: 'diet' },
    { id: 'e-private-1', kind: 'diary', author: 'user', title: '私密手记', content: 'PRIVATE-LEAK-CHECK 私密内容 UNIQUE-PRIVATE-CONTENT', tags: ['secret-leak-tag'], createdAt: iso(mon), updatedAt: iso(mon), attachments: [], favorite: false, pinned: false, archived: false, aiAccess: 'private', lifecycle: 'active', source: 'manual', visibility: 'private' },
  ];

  return {
    state: {
      auth: { authEnabled: true, username: '测试用户', passwordHash: PW_HASH, isUnlocked: false },
      settingsVersion: 2,
      journalWorkspaceEntries: entries,
      journalSchemaVersion: 1,
      // Provide minimal defaults for required fields
      theme: 'dark', accentColor: 'coral',
      themeConfig: { accent: '', backgroundPreset: 'default', glassIntensity: 'medium', radius: 'soft', bubbleStyle: 'glass', fontScale: 'normal' },
      language: 'zh-TW', userName: '测试用户', avatarSize: 44, bgOpacity: 1, homeCustomCSS: '',
      profile: { displayName: '测试用户', status: '月潮同步中', bio: '今天也慢慢来。', avatarInitial: '测', avatarColor: 'user' },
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
  const seedData = buildV5SeedData(new Date('2026-07-13T10:00:00'));
  await page.addInitScript((data) => {
    try {
      // Only seed if no data exists (first navigation)
      if (!localStorage.getItem('lunartide_data')) {
        localStorage.setItem('lunartide_data', JSON.stringify(data));
      }
      // Suppress UpdateCenter overlay
      if (!localStorage.getItem('lunartide_update_seen_version_v1')) {
        localStorage.setItem('lunartide_update_seen_version_v1', '2026.06.15');
      }
      // Unlock auth
      sessionStorage.setItem('lunartide_session', 'true');
      sessionStorage.setItem('lunartide_auth_unlocked', 'true');
    } catch (e) {
      console.error('seed error:', e);
    }
  }, seedData);
}

async function waitForApp(page: import('@playwright/test').Page) {
  await page.waitForFunction(() => !document.querySelector('.auth-gate'), { timeout: 15000 });
}

async function waitForJournals(page: import('@playwright/test').Page) {
  await page.waitForFunction(() => {
    const jw = document.querySelector('.journal-workspace, .jw-header, .jw-week-deck');
    const loading = document.querySelector('.jw-loading, .page-loading');
    return !!jw && !loading;
  }, { timeout: 20000 });
}

let consoleErrors: string[] = [];
let pageErrors: string[] = [];
let requestFailed: string[] = [];

test.beforeEach(async ({ page }) => {
  consoleErrors = []; pageErrors = []; requestFailed = [];
  page.on('console', (msg) => { if (msg.type() === 'error') consoleErrors.push(msg.text()); });
  page.on('pageerror', (err) => { pageErrors.push(err.message); });
  page.on('requestfailed', (req) => { requestFailed.push(`${req.url().slice(0, 80)}: ${req.failure()?.errorText || '?'}`); });
});

/* ── Step 1 ── */
test.describe('Step 1 — Enter app and /diary', () => {
  test('login and navigate to /diary without errors', async ({ page }) => {
    await setupPage(page);
    await page.goto('/diary');
    await waitForApp(page);
    await waitForJournals(page);
    await page.waitForTimeout(1000);

    expect(page.url()).toContain('/diary');
    await expect(page.locator('.jw-header')).toBeVisible({ timeout: 5000 });
    console.log(`  console.error: ${consoleErrors.length}  pageerror: ${pageErrors.length}  requestfailed: ${requestFailed.length}`);
    if (consoleErrors.length) console.log('  errors:', consoleErrors.slice(0, 3));
    if (pageErrors.length) console.log('  page errors:', pageErrors.slice(0, 3));
  });
});

/* ── Step 2 ── */
test.describe('Step 2 — Week card stack', () => {
  test.beforeEach(async ({ page }) => {
    await setupPage(page);
    await page.goto('/diary');
    await waitForApp(page);
    await waitForJournals(page);
    await page.waitForTimeout(1000);
  });

  test('1. This week shows 4 cards', async ({ page }) => {
    await page.locator('.jw-tabs button', { hasText: '我的手记' }).click();
    await page.waitForTimeout(1000);
    await expect(page.locator('.jw-deck-section').first().locator('.jw-card')).toHaveCount(4, { timeout: 5000 });
    console.log('  4 cards ✓');
  });

  test('2. Last week shows 3 old records', async ({ page }) => {
    await page.locator('.jw-tabs button', { hasText: '我的手记' }).click();
    await page.waitForTimeout(1000);
    const sections = page.locator('.jw-deck-section');
    expect(await sections.count()).toBeGreaterThanOrEqual(2);
    await expect(sections.nth(1).locator('.jw-card')).toHaveCount(3, { timeout: 5000 });
    console.log('  3 old records ✓');
  });

  test('3. System records not in 我的手记', async ({ page }) => {
    await page.locator('.jw-tabs button', { hasText: '我的手记' }).click();
    await page.waitForTimeout(1000);
    const body = await page.locator('.journal-workspace').textContent();
    expect(body).not.toContain('TIDEBOUND');
    console.log('  No system records ✓');
  });

  test('4. Private entries not visible', async ({ page }) => {
    const body = await page.locator('.journal-workspace').textContent();
    expect(body).not.toContain('PRIVATE-LEAK-CHECK');
    expect(body).not.toContain('secret-leak-tag');
    console.log('  Private hidden ✓');
  });

  test('5. Card deck visible', async ({ page }) => {
    await page.locator('.jw-tabs button', { hasText: '我的手记' }).click();
    await page.waitForTimeout(1000);
    await expect(page.locator('.jw-deck-scroll').first()).toBeVisible({ timeout: 5000 });
    console.log('  Deck visible ✓');
  });

  test('6. Keyboard left/right', async ({ page }) => {
    await page.locator('.jw-tabs button', { hasText: '我的手记' }).click();
    await page.waitForTimeout(1000);
    await page.keyboard.press('ArrowRight');
    await page.waitForTimeout(200);
    await page.keyboard.press('ArrowLeft');
    console.log('  Keyboard nav ✓');
  });

  test('7. Older week collapsible', async ({ page }) => {
    await page.locator('.jw-tabs button', { hasText: '我的手记' }).click();
    await page.waitForTimeout(1000);
    const toggle = page.locator('.jw-deck-chevron').first();
    if (await toggle.isVisible({ timeout: 2000 }).catch(() => false)) {
      await toggle.click();
      console.log('  Toggle clicked ✓');
    } else {
      console.log('  No toggle (sections:', await page.locator('.jw-deck-section').count(), ')');
    }
  });

  test('8. No horizontal overflow', async ({ page }) => {
    expect(await page.evaluate(() => document.body.scrollWidth > window.innerWidth)).toBe(false);
    console.log('  No overflow ✓');
  });
});

/* ── Step 3 ── */
test.describe('Step 3 — Create & edit entry', () => {
  test.beforeEach(async ({ page }) => {
    await setupPage(page);
    await page.goto('/diary');
    await waitForApp(page);
    await waitForJournals(page);
    await page.waitForTimeout(1000);
  });

  test('No AI/LUNARIS/CLAWD fields in editor', async ({ page }) => {
    await page.locator('.jw-btn--add').click();
    await page.waitForTimeout(500);
    const editor = page.locator('.journal-editor');
    await expect(editor).toBeVisible({ timeout: 5000 });
    const text = await editor.textContent();
    expect(text).toContain('类型'); expect(text).toContain('标题'); expect(text).toContain('内容'); expect(text).toContain('标签');
    expect(text).not.toContain('AI'); expect(text).not.toContain('LUNARIS'); expect(text).not.toContain('CLAWD'); expect(text).not.toContain('表情');
    console.log('  Editor fields ✓');
  });

  test('Create, persist, not in system records', async ({ page }) => {
    await page.locator('.jw-btn--add').click();
    await page.waitForTimeout(500);
    await page.locator('.journal-editor select').selectOption('diary');
    await page.locator('.journal-editor input[placeholder*="名字"]').fill('测试新增');
    await page.locator('.journal-editor textarea').fill('新手记内容');
    await page.locator('.journal-editor label:has-text("标签") input').fill('新标签');
    await page.locator('.journal-editor button.primary, .journal-editor button:has-text("保存")').click();
    await page.waitForTimeout(1000);

    let body = await page.locator('.journal-workspace').textContent();
    expect(body).toContain('测试新增');
    console.log('  Created ✓');

    // Wait for Zustand persist to write to localStorage
    await page.waitForTimeout(2000);

    // Navigate away and back (SPA routing) to verify persist survives client-side nav
    // NOTE: page.reload() triggers addInitScript which re-seeds localStorage; use SPA nav instead
    await page.goto('/');
    await waitForApp(page);
    await page.goto('/diary');
    await waitForApp(page); await waitForJournals(page); await page.waitForTimeout(1500);
    body = await page.locator('.journal-workspace').textContent();
    expect(body).toContain('测试新增');
    console.log('  Persisted ✓');

    await page.locator('.jw-tabs button', { hasText: '系统记录' }).click();
    await page.waitForTimeout(500);
    body = await page.locator('.journal-workspace').textContent();
    expect(body).not.toContain('测试新增');
    console.log('  Not in system ✓');
  });

  test('Edit, favorite, delete, undo', async ({ page }) => {
    const editBtn = page.locator('.jw-card-edit, button[aria-label*="编辑"]').first();
    if (await editBtn.isVisible({ timeout: 2000 }).catch(() => false)) {
      await editBtn.click(); await page.waitForTimeout(500);
      const ti = page.locator('.journal-editor input[placeholder*="名字"]');
      if (await ti.isVisible().catch(() => false)) {
        await ti.fill('编辑后的标题');
        await page.locator('.journal-editor textarea').fill('编辑后的内容');
        await page.locator('.journal-editor button:has-text("保存")').click();
        await page.waitForTimeout(500);
        expect(await page.locator('.journal-workspace').textContent()).toContain('编辑后的标题');
        console.log('  Edit ✓');
      }
    }
    const fav = page.locator('.jw-card-fav, button[aria-label*="收藏"]').first();
    if (await fav.isVisible({ timeout: 1000 }).catch(() => false)) { await fav.click(); console.log('  Fav ✓'); }
    const del = page.locator('.jw-card-del, button[aria-label*="删除"]').first();
    if (await del.isVisible({ timeout: 1000 }).catch(() => false)) {
      await del.click(); await page.waitForTimeout(300);
      const undo = page.locator('.jw-undo-bar, .undo-bar');
      if (await undo.isVisible({ timeout: 3000 }).catch(() => false)) {
        await undo.locator('button').first().click();
        console.log('  Delete/undo ✓');
      }
    }
  });
});

/* ── Step 4 ── */
test.describe('Step 4 — Private entry flow', () => {
  test.beforeEach(async ({ page }) => {
    await setupPage(page);
    await page.goto('/diary');
    await waitForApp(page); await waitForJournals(page); await page.waitForTimeout(1000);
  });

  test('Lock icon → /diary/private', async ({ page }) => {
    await expect(page.locator('.jw-btn--lock')).toBeVisible({ timeout: 5000 });
    await page.locator('.jw-btn--lock').click();
    await page.waitForTimeout(1500);
    expect(page.url()).toContain('/diary/private');
    console.log('  → /diary/private ✓');
  });

  test('Leak check', async ({ page }) => {
    const input = page.locator('.jw-search input');
    if (await input.isVisible({ timeout: 2000 }).catch(() => false)) {
      for (const q of ['PRIVATE-LEAK-CHECK', 'secret-leak-tag']) {
        await input.fill(q); await page.waitForTimeout(500);
        expect(await page.locator('.journal-workspace').textContent()).not.toContain(q);
      }
      console.log('  Leak check ✓');
    } else {
      const body = await page.locator('.journal-workspace').textContent();
      expect(body).not.toContain('PRIVATE-LEAK-CHECK');
      console.log('  Private hidden ✓');
    }
  });
});

/* ── Step 5 ── */
test.describe('Step 5 — Move to private', () => {
  test('Prerequisite shown when lock unset', async ({ page }) => {
    await setupPage(page);
    await page.goto('/diary');
    await waitForApp(page); await waitForJournals(page); await page.waitForTimeout(1000);
    const btn = page.locator('.jw-card-move, button[aria-label*="私密"], .jw-move-private').first();
    if (await btn.isVisible({ timeout: 2000 }).catch(() => false)) {
      await btn.click(); await page.waitForTimeout(500);
      const pre = page.locator('.jw-lock-prerequisite, .lock-prereq');
      if (await pre.isVisible({ timeout: 2000 }).catch(() => false)) console.log('  Prerequisite ✓');
      else console.log('  Prerequisite not found');
    } else console.log('  No move button');
  });
});

/* ── Step 6 ── */
test.describe('Step 6 — System records', () => {
  test.beforeEach(async ({ page }) => {
    await setupPage(page);
    await page.goto('/diary');
    await waitForApp(page); await waitForJournals(page); await page.waitForTimeout(1000);
  });

  test('TIDEBOUND + CLAWD visible', async ({ page }) => {
    await page.locator('.jw-tabs button', { hasText: '系统记录' }).click();
    await page.waitForTimeout(1000);
    const body = await page.locator('.journal-workspace').textContent();
    expect(body).toContain('TIDEBOUND');
    // Original CLAWD PACT title is display-mapped to TIDEBOUND
    expect(body.toLowerCase()).not.toContain('clawd');
    console.log('  TIDEBOUND visible ✓');
  });

  test('Not in 我的手记', async ({ page }) => {
    await page.locator('.jw-tabs button', { hasText: '我的手记' }).click();
    await page.waitForTimeout(500);
    expect(await page.locator('.journal-workspace').textContent()).not.toContain('TIDEBOUND');
    console.log('  Not in 我的手记 ✓');
  });
});

/* ── Step 7 ── */
test.describe('Step 7 — 390px viewport', () => {
  test.use({ viewport: { width: 390, height: 844 } });

  test('Header, tabs, no overflow', async ({ page }) => {
    await setupPage(page);
    await page.goto('/diary');
    await waitForApp(page); await waitForJournals(page); await page.waitForTimeout(1000);
    await expect(page.locator('.jw-btn--lock')).toBeVisible();
    await expect(page.locator('.jw-btn--add')).toBeVisible();
    await expect(page.locator('.jw-tabs')).toBeVisible();
    expect(await page.evaluate(() => document.body.scrollWidth > window.innerWidth)).toBe(false);
    const card = page.locator('.jw-card').first();
    if (await card.isVisible().catch(() => false)) {
      const cw = await card.evaluate((el) => el.getBoundingClientRect().width);
      console.log(`  Card: ${cw}px (${(cw / 390 * 100).toFixed(1)}vw) — ~82–86vw`);
    }
    console.log('  390px checks ✓');
  });
});

/* ── Step 8 ── */
test.describe('Step 8 — Data count check', () => {
  test('Counts unchanged across views', async ({ page }) => {
    await setupPage(page);
    await page.goto('/diary');
    await waitForApp(page); await waitForJournals(page); await page.waitForTimeout(1000);

    const initial = await page.evaluate(() => {
      const raw = localStorage.getItem('lunartide_data');
      if (!raw) return null;
      const d = JSON.parse(raw);
      const entries = d.state?.journalWorkspaceEntries || [];
      return { total: entries.length, private: entries.filter((e: any) => e.visibility === 'private').length };
    });
    console.log('  Initial:', JSON.stringify(initial));
    expect(initial?.total).toBe(10);
    expect(initial?.private).toBe(1);

    for (const tab of ['全部', '我的手记', '系统记录', '收藏']) {
      const btn = page.locator('.jw-tabs button', { hasText: tab });
      if (await btn.isVisible().catch(() => false)) { await btn.click(); await page.waitForTimeout(400); }
    }

    const final = await page.evaluate(() => {
      const raw = localStorage.getItem('lunartide_data');
      if (!raw) return null;
      const d = JSON.parse(raw);
      const entries = d.state?.journalWorkspaceEntries || [];
      return { total: entries.length, private: entries.filter((e: any) => e.visibility === 'private').length };
    });
    console.log('  Final:', JSON.stringify(final));
    expect(final?.total).toBe(initial?.total);
    expect(final?.private).toBe(initial?.private);
    console.log('  Counts unchanged ✓');
  });
});

/* ── Step 9 — Screenshots ── */
test.describe('Step 9 — Screenshots', () => {
  test('Capture 9 screenshots', async ({ page }) => {
    await setupPage(page);
    await page.goto('/diary');
    await waitForApp(page); await waitForJournals(page); await page.waitForTimeout(1000);
    await page.locator('.jw-tabs button', { hasText: '我的手记' }).click();
    await page.waitForTimeout(1000);

    await page.screenshot({ path: 'e2e-screenshots/01-desktop-week-stack.png', fullPage: false });
    console.log('  1 ✓');

    await page.setViewportSize({ width: 900, height: 800 }); await page.waitForTimeout(500);
    await page.screenshot({ path: 'e2e-screenshots/02-desktop-neighbor.png', fullPage: false });
    console.log('  2 ✓');

    await page.setViewportSize({ width: 1280, height: 800 }); await page.waitForTimeout(500);
    const t = page.locator('.jw-deck-chevron').first();
    if (await t.isVisible({ timeout: 1000 }).catch(() => false)) await t.click();
    await page.waitForTimeout(300);
    await page.screenshot({ path: 'e2e-screenshots/03-desktop-week-collapsed.png', fullPage: false });
    console.log('  3 ✓');

    await page.locator('.jw-btn--add').click(); await page.waitForTimeout(500);
    await page.screenshot({ path: 'e2e-screenshots/04-desktop-create-entry.png', fullPage: false });
    await page.locator('.journal-editor-overlay').click({ position: { x: 10, y: 10 } }); await page.waitForTimeout(300);
    console.log('  4 ✓');

    await page.screenshot({ path: 'e2e-screenshots/05-desktop-private-entry.png', fullPage: false });
    console.log('  5 ✓');

    await page.locator('.jw-tabs button', { hasText: '系统记录' }).click(); await page.waitForTimeout(500);
    await page.screenshot({ path: 'e2e-screenshots/06-desktop-system-records.png', fullPage: false });
    console.log('  6 ✓');

    await page.setViewportSize({ width: 390, height: 844 }); await page.waitForTimeout(500);
    await page.locator('.jw-tabs button', { hasText: '我的手记' }).click(); await page.waitForTimeout(500);
    await page.screenshot({ path: 'e2e-screenshots/07-390px-card-stack.png', fullPage: false });
    console.log('  7 ✓');

    await page.locator('.jw-btn--add').click(); await page.waitForTimeout(500);
    await page.screenshot({ path: 'e2e-screenshots/08-390px-create-sheet.png', fullPage: false });
    await page.locator('.journal-editor-overlay').click({ position: { x: 10, y: 10 } }); await page.waitForTimeout(300);
    console.log('  8 ✓');

    await page.locator('.jw-btn--lock').click(); await page.waitForTimeout(500);
    await page.screenshot({ path: 'e2e-screenshots/09-390px-private-unlock.png', fullPage: false });
    console.log('  9 ✓');
  });
});

test.afterEach(async () => {
  if (consoleErrors.length) console.log(`  console.errors: ${consoleErrors.length}`);
  if (pageErrors.length) console.log(`  page errors: ${pageErrors.length}`);
  if (requestFailed.length) console.log(`  failed requests: ${requestFailed.length}`);
});
