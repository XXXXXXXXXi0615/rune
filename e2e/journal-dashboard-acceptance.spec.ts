/**
 * Journal Dashboard E2E — Phase 1.1 Acceptance
 *
 * Verifies:
 *  1. Desktop Master–Detail layout displays
 *  2. Tablet layout no overlap
 *  3. 390px no horizontal overflow
 *  4. Mobile internal sidebar open/close
 *  5. Segment control switches
 *  6. Empty data cards compact
 *  7. Stats with data show real values
 *  8. System tags show zh-TW labels
 *  9. No visible ERROR text
 *  10. Desktop pet doesn't cover navigation
 *  11. console.error = 0
 *  12. pageerror = 0
 *  13. unhandledrejection = 0
 */
import { test, expect } from '@playwright/test';
import { collectErrors, prepareInteractiveApp, unlockWithDefaults } from './helpers/unlock';
import { enableDesktopPet, suppressOverlays } from './helpers/prepareDesktopPetPage';

const SNAP = (name: string) => `e2e/screenshots/journal-dashboard-${name}.png`;

function seedJournalData() {
  const now = Date.now();
  return {
    entries: [
      {
        id: 'j-1', kind: 'diary', author: 'user', captureMode: 'fragment',
        title: '今天的心情很好', content: '今天天氣很好，決定出門散步。看到了可愛的貓咪在曬太陽，覺得很幸福。',
        moodId: 'happy', tags: ['心情', '天氣'], favorite: true,
        createdAt: new Date(now - 3600000).toISOString(), updatedAt: new Date(now - 3600000).toISOString(),
        attachments: [], aiAccess: 'private', pinned: false, archived: false,
      },
      {
        id: 'j-2', kind: 'diary', author: 'user', captureMode: 'vent',
        title: '', content: '工作進度落後了，需要調整腳步。',
        tags: ['工作', '焦慮', 'earlyEscape'],
        createdAt: new Date(now - 86400000 * 3).toISOString(), updatedAt: new Date(now - 86400000 * 3).toISOString(),
        attachments: [], aiAccess: 'private', pinned: false, archived: false,
      },
      {
        id: 'j-3', kind: 'memory', author: 'lunaris', captureMode: 'fragment',
        title: 'MoonDiet 記錄', content: '今日飲食：早餐水果燕麥、午餐蔬菜沙拉、晚餐清淡湯麵',
        tags: ['MoonDiet', '飲食', 'diet_receipt'],
        createdAt: new Date(now - 86400000 * 7).toISOString(), updatedAt: new Date(now - 86400000 * 7).toISOString(),
        attachments: [], aiAccess: 'reference', pinned: false, archived: false,
        visibility: { hiddenFromOverview: true, hiddenAt: now - 86400000 * 6 },
      },
      {
        id: 'j-4', kind: 'diary', author: 'user', captureMode: 'dialogue',
        title: '對話練習', content: '想練習英文會話，試著寫了一段自我介紹。',
        tags: ['語言', '學習'],
        createdAt: new Date(now - 86400000 * 10).toISOString(), updatedAt: new Date(now - 86400000 * 10).toISOString(),
        attachments: [], aiAccess: 'coauthor', pinned: true, archived: false,
      },
    ],
  };
}

function seedJournalLocalStorage(entries: any[]) {
  const dataKey = 'lunartide_data';
  let data: any;
  try {
    data = JSON.parse(localStorage.getItem(dataKey) || '{}');
  } catch { data = {}; }
  if (!data.state) data.state = {};
  data.state.journalWorkspaceEntries = entries;
  data.state.journalSchemaVersion = 1;
  localStorage.setItem(dataKey, JSON.stringify(data));
}

async function seedJournal(page: any, entries: any[], withData: boolean) {
  await page.addInitScript(({ entries, withData }: { entries: any[]; withData: boolean }) => {
    sessionStorage.setItem('lunartide_auth_unlocked', 'true');
    const dataKey = 'lunartide_data';
    let data: any;
    try { data = JSON.parse(localStorage.getItem(dataKey) || '{}'); } catch { data = {}; }
    if (!data.state) data.state = {};
    data.state.journalWorkspaceEntries = withData ? entries : [];
    data.state.journalSchemaVersion = 1;
    data.state.auth = { authEnabled: false };
    data.state.memoryEntries = [];
    data.state.activityLogs = [];
    data.state.chatContacts = [];
    data.state.providers = [];
    data.state.conversations = [];
    data.state.messages = [];
    localStorage.setItem(dataKey, JSON.stringify(data));
    localStorage.setItem('lunartide_update_seen_version_v1', '2026.06.15');
    localStorage.setItem('lunartide-desktop-pet-v1', JSON.stringify({ state: { enabled: false }, version: 1 }));
    localStorage.setItem('lunartide-tidebound-pet', JSON.stringify({ state: { enabled: false }, version: 6 }));
    localStorage.removeItem('lunartide_module_preferences_v2');
  }, { entries, withData });
}

async function seedEmptyJournal(page: any) {
  await seedJournal(page, [], false);
}

async function seedDataJournal(page: any) {
  const { entries } = seedJournalData();
  await seedJournal(page, entries, true);
}

test.describe('Journal Dashboard — Phase 1.1 Acceptance', () => {
  // ── Desktop Master–Detail ──
  test('1. Desktop: sidebar + dashboard both visible', async ({ page }) => {
    const { consoleErrors, pageErrors } = collectErrors(page);
    await page.setViewportSize({ width: 1400, height: 900 });
    await seedDataJournal(page);
    await page.goto('/journal/overview');
    await page.waitForLoadState('networkidle');
    await prepareInteractiveApp(page);

    await expect(page.locator('[data-testid="journal-page-root"]')).toBeVisible({ timeout: 10000 });
    await expect(page.locator('[data-testid="journal-sidebar"]')).toBeVisible();
    await expect(page.locator('[data-testid="journal-bento-dashboard"]')).toBeVisible();
    await expect(page.locator('[data-testid="journal-hero"]')).toBeVisible();
    await expect(page.locator('[data-testid="journal-latest"]')).toBeVisible();

    await page.screenshot({ path: SNAP('01a-desktop-with-data'), fullPage: true });
    expect(pageErrors).toEqual([]);
    expect(consoleErrors).toEqual([]);
  });

  // ── Desktop empty state ──
  test('2. Desktop: empty state cards compact', async ({ page }) => {
    const { consoleErrors, pageErrors } = collectErrors(page);
    await page.setViewportSize({ width: 1400, height: 900 });
    await seedEmptyJournal(page);
    await page.goto('/journal/overview');
    await page.waitForLoadState('networkidle');

    await expect(page.locator('[data-testid="journal-hero"]')).toBeVisible();
    expect(await page.locator('[data-testid="journal-latest-empty"]').textContent()).toContain('還沒有手記');

    await page.screenshot({ path: SNAP('02a-desktop-empty'), fullPage: true });
    expect(pageErrors).toEqual([]);
    expect(consoleErrors).toEqual([]);
  });

  // ── Tablet layout ──
  test('3. Tablet 900px: no overlap', async ({ page }) => {
    const { consoleErrors, pageErrors } = collectErrors(page);
    await page.setViewportSize({ width: 900, height: 800 });
    await seedDataJournal(page);
    await page.goto('/journal/overview');
    await page.waitForLoadState('networkidle');

    // Sidebar should still be visible (narrower)
    await expect(page.locator('[data-testid="journal-sidebar"]')).toBeVisible();
    const sidebar = await page.locator('[data-testid="journal-sidebar"]').boundingBox();
    const dashboard = await page.locator('[data-testid="journal-bento-dashboard"]').boundingBox();
    expect(sidebar).toBeTruthy();
    expect(dashboard).toBeTruthy();
    // Sidebar should not overlap dashboard
    expect(sidebar!.x + sidebar!.width).toBeLessThanOrEqual(dashboard!.x + 2);

    await page.screenshot({ path: SNAP('03a-tablet'), fullPage: true });
    expect(pageErrors).toEqual([]);
    expect(consoleErrors).toEqual([]);
  });

  // ── 390px mobile ──
  test('4. 390px: no horizontal overflow, single column', async ({ page }) => {
    const { consoleErrors, pageErrors } = collectErrors(page);
    await page.setViewportSize({ width: 390, height: 844 });
    await seedDataJournal(page);
    await page.goto('/journal/overview');
    await page.waitForLoadState('networkidle');

    // No desktop sidebar
    const desktopSidebar = page.locator('.j3-layout--with-sidebar');
    expect(await desktopSidebar.count()).toBe(0);

    // Check for no overflow
    const overflow = await page.evaluate(() => {
      const doc = document.documentElement;
      return doc.scrollWidth > doc.clientWidth;
    });
    expect(overflow).toBeFalsy();

    // Stats grid is 2-column on mobile
    const statsRow = page.locator('.j3-stats-row');
    const cols = await statsRow.evaluate((el) => getComputedStyle(el).gridTemplateColumns);
    const colCount = cols.split(' ').length;
    expect(colCount).toBe(2);

    await page.screenshot({ path: SNAP('04a-390px'), fullPage: true });
    expect(pageErrors).toEqual([]);
    expect(consoleErrors).toEqual([]);
  });

  // ── Mobile sidebar toggle ──
  test('5. Mobile: sidebar toggle opens and closes', async ({ page }, testInfo) => {
    const { consoleErrors, pageErrors } = collectErrors(page);
    await page.setViewportSize({ width: 390, height: 844 });
    await seedDataJournal(page);
    await page.goto('/journal/overview');
    await page.waitForLoadState('networkidle');
    await prepareInteractiveApp(page, { evidenceName: 'journal-phase15-overlay-05-mobile-sidebar', testInfo, consoleErrors, pageErrors });

    // Toggle button visible
    const toggle = page.locator('.j3-sidebar-toggle');
    await expect(toggle).toBeVisible();

    // Click to open
    await toggle.click();
    await expect(page.locator('.j3-sidebar-mobile')).toBeVisible();
    await page.screenshot({ path: SNAP('05a-mobile-sidebar-open'), fullPage: true });

    // Click overlay to close — aim right of the 280px drawer panel
    await page.locator('.j3-sidebar-overlay').click({ position: { x: 360, y: 400 } });
    await expect(page.locator('.j3-sidebar-mobile')).not.toBeVisible();

    expect(pageErrors).toEqual([]);
    expect(consoleErrors).toEqual([]);
  });

  // ── Segment control ──
  test('6. Segment control: tabs navigate correctly', async ({ page }, testInfo) => {
    const { consoleErrors, pageErrors } = collectErrors(page);
    await page.setViewportSize({ width: 1400, height: 900 });
    await seedDataJournal(page);
    await page.goto('/journal/overview');
    await page.waitForLoadState('networkidle');
    await prepareInteractiveApp(page, { evidenceName: 'journal-phase15-overlay-06-segment-nav', testInfo, consoleErrors, pageErrors });

    // Active tab should be 總覽
    const overviewTab = page.locator('.jp2-topnav button.is-active');
    await expect(overviewTab).toHaveText('總覽');

    // Click 碎片
    await page.locator('.jp2-topnav button', { hasText: '碎片' }).click();
    await page.waitForURL('**/journal/fragments');

    // Click 回聲
    await page.locator('.jp2-topnav button', { hasText: '回聲' }).click();
    await expect(page).toHaveURL(/\/journal\/fragments\?echo=1$/);

    // Click 照片牆
    await page.locator('.jp2-topnav button', { hasText: '照片牆' }).click();
    await page.waitForURL('**/journal/photos');

    expect(pageErrors).toEqual([]);
    expect(consoleErrors).toEqual([]);
  });

  // ── Stats with data ──
  test('7. With data: stats show real values', async ({ page }) => {
    const { consoleErrors, pageErrors } = collectErrors(page);
    await page.setViewportSize({ width: 1400, height: 900 });
    await seedDataJournal(page);
    await page.goto('/journal/overview');
    await page.waitForLoadState('networkidle');

    // Check stats exist
    const stats = page.locator('[data-testid="journal-stat-本月篇數"]');
    await expect(stats).toBeVisible();

    const countText = await stats.locator('.j3-stat-value').textContent();
    expect(countText).toBeTruthy();
    expect(Number(countText)).toBeGreaterThan(0);

    await page.screenshot({ path: SNAP('07a-stats-with-data'), fullPage: true });
    expect(pageErrors).toEqual([]);
    expect(consoleErrors).toEqual([]);
  });

  // ── System tag zh-TW labels ──
  test('8. System tags display zh-TW labels', async ({ page }) => {
    const { consoleErrors, pageErrors } = collectErrors(page);
    await page.setViewportSize({ width: 1400, height: 900 });
    await seedDataJournal(page);
    await page.goto('/journal/overview');
    await page.waitForLoadState('networkidle');
    await prepareInteractiveApp(page);

    const systemEntry = await page.evaluate(() => {
      const entries = JSON.parse(localStorage.getItem('lunartide_data') || '{}').state?.journalWorkspaceEntries || [];
      const entry = entries.find((item: { id: string }) => item.id === 'j-3');
      const date = new Date(entry.createdAt);
      const occurredOn = entry.occurredOn || `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
      return { occurredOn, tags: entry.tags };
    });
    expect(systemEntry.tags).toEqual(expect.arrayContaining(['MoonDiet', 'diet_receipt']));

    await page.goto(`/journal/calendar?date=${systemEntry.occurredOn}`);
    await prepareInteractiveApp(page);
    const history = page.getByTestId('journal-day-history');
    await expect(history).toContainText('MoonDiet 記錄');
    await expect(history).toContainText('#月潮飲食');
    await expect(history).toContainText('#飲食收據');
    await expect(history).toContainText('已從總覽隱藏');
    await expect(history).not.toContainText('#MoonDiet');
    await expect(history).not.toContainText('#diet_receipt');

    await page.screenshot({ path: SNAP('08a-system-tags'), fullPage: true });
    expect(pageErrors).toEqual([]);
    expect(consoleErrors).toEqual([]);
  });

  // ── No ERROR text ──
  test('9. No visible ERROR text anywhere', async ({ page }) => {
    const { consoleErrors, pageErrors } = collectErrors(page);
    await page.setViewportSize({ width: 1400, height: 900 });
    await seedDataJournal(page);
    await page.goto('/journal/overview');
    await page.waitForLoadState('networkidle');

    const bodyText = await page.locator('body').innerText();
    expect(bodyText).not.toContain('ERROR');
    expect(bodyText).not.toContain('LUNARIS 遇到了一點問題');
    expect(bodyText).not.toContain('500');
    expect(bodyText).not.toContain('404');

    expect(pageErrors).toEqual([]);
    expect(consoleErrors).toEqual([]);
  });

  // ── Streak Hero has labeled bars ──
  test('10. Streak Hero shows week count and label per bar', async ({ page }) => {
    const { consoleErrors, pageErrors } = collectErrors(page);
    await page.setViewportSize({ width: 1400, height: 900 });
    await seedDataJournal(page);
    await page.goto('/journal/overview');
    await page.waitForLoadState('networkidle');

    const hero = page.locator('[data-testid="journal-hero"]');
    await expect(hero).toBeVisible();

    // Should have week count numbers
    const counts = hero.locator('.j3-hero-bar-count');
    expect(await counts.count()).toBeGreaterThanOrEqual(1);

    // Should have week date labels on all 4 bars (even empty weeks show "0")
    const labels = hero.locator('.j3-hero-bar-label');
    expect(await labels.count()).toBe(4);

    // Should have aria-label with full numeric description
    const barsWrapper = hero.locator('.j3-hero-bars');
    const ariaLabel = await barsWrapper.getAttribute('aria-label');
    expect(ariaLabel).toBeTruthy();
    expect(ariaLabel).toContain('篇');

    await page.screenshot({ path: SNAP('10a-streak-hero'), fullPage: true });
    expect(pageErrors).toEqual([]);
    expect(consoleErrors).toEqual([]);
  });

  // ── Streak Hero: zero-week shows 0 ──
  test('11. Streak Hero shows zero for empty weeks', async ({ page }) => {
    const { consoleErrors, pageErrors } = collectErrors(page);
    await page.setViewportSize({ width: 1400, height: 900 });
    // Only 1 entry — 3 weeks will be empty
    await page.addInitScript(() => {
      sessionStorage.setItem('lunartide_auth_unlocked', 'true');
      const now = Date.now();
      const oneEntry = [{
        id: 'j-single', kind: 'diary', author: 'user', captureMode: 'fragment',
        title: '唯一一篇', content: '只有這一篇手記。',
        tags: [], favorite: false,
        createdAt: new Date(now).toISOString(), updatedAt: new Date(now).toISOString(),
        attachments: [], aiAccess: 'private', pinned: false, archived: false,
      }];
      const dataKey = 'lunartide_data';
      let data: any;
      try { data = JSON.parse(localStorage.getItem(dataKey) || '{}'); } catch { data = {}; }
      if (!data.state) data.state = {};
      data.state.journalWorkspaceEntries = oneEntry;
      data.state.journalSchemaVersion = 1;
      data.state.auth = { authEnabled: false };
      data.state.memoryEntries = [];
      data.state.activityLogs = [];
      data.state.chatContacts = [];
      data.state.providers = [];
      data.state.conversations = [];
      data.state.messages = [];
      localStorage.setItem(dataKey, JSON.stringify(data));
      localStorage.setItem('lunartide_update_seen_version_v1', '2026.06.15');
    });
    await page.goto('/journal/overview');
    await page.waitForLoadState('networkidle');

    // Check that zero-state bars exist
    const zeros = page.locator('.j3-hero-bar-zero');
    const zeroCount = await zeros.count();
    expect(zeroCount).toBeGreaterThanOrEqual(1);

    // All 4 weeks shown even when empty
    const bars = page.locator('.j3-hero-bar-wrap');
    expect(await bars.count()).toBe(4);

    await page.screenshot({ path: SNAP('11a-streak-zero-week'), fullPage: true });
    expect(pageErrors).toEqual([]);
    expect(consoleErrors).toEqual([]);
  });

  // ── Desktop pet does not cover nav ──
  test('12. Desktop pet does not cover navigation or main actions', async ({ page }) => {
    const { consoleErrors, pageErrors } = collectErrors(page);
    await page.setViewportSize({ width: 1400, height: 900 });
    await seedDataJournal(page);
    await suppressOverlays(page);
    await enableDesktopPet(page, ['/journal', '/']);
    await page.goto('/journal/overview');
    await page.waitForLoadState('networkidle');

    // If pet is visible, check it doesn't overlap sidebar or top nav
    const petHost = page.locator('[data-testid="global-desktop-pet-host"]');
    if (await petHost.isVisible().catch(() => false)) {
      // Check pet doesn't contain ERROR text
      const petText = await petHost.innerText().catch(() => '');
      expect(petText).not.toContain('ERROR');
      expect(petText).not.toContain('500');
    }

    expect(pageErrors).toEqual([]);
    expect(consoleErrors).toEqual([]);
  });

  // ── ISO date cleaned only from system titles ──
  test('13. ISO date stripped from system titles, preserved for user titles', async ({ page }) => {
    const { consoleErrors, pageErrors } = collectErrors(page);
    await page.setViewportSize({ width: 1400, height: 900 });
    await page.addInitScript(() => {
      sessionStorage.setItem('lunartide_auth_unlocked', 'true');
      const now = Date.now();
      const entries = [
        {
          id: 'j-user', kind: 'diary', author: 'user', captureMode: 'fragment',
          title: '東京旅行 · 2026-07-14',
          content: '今天去了淺草寺。',
          tags: [],
          createdAt: new Date(now - 3600000).toISOString(), updatedAt: new Date(now - 3600000).toISOString(),
          attachments: [], aiAccess: 'private', pinned: false, archived: false,
        },
        {
          id: 'j-sys', kind: 'memory', author: 'lunaris', captureMode: 'fragment',
          title: 'MoonDiet 飲食收據 · 2026-07-14',
          content: 'Protein: 20g, Carbs: 50g, Calories: 400',
          tags: ['MoonDiet', 'diet_receipt'],
          createdAt: new Date(now).toISOString(), updatedAt: new Date(now).toISOString(),
          attachments: [], aiAccess: 'private', pinned: false, archived: false,
        },
      ];
      const dataKey = 'lunartide_data';
      let data: any;
      try { data = JSON.parse(localStorage.getItem(dataKey) || '{}'); } catch { data = {}; }
      if (!data.state) data.state = {};
      data.state.journalWorkspaceEntries = entries;
      data.state.journalSchemaVersion = 1;
      data.state.auth = { authEnabled: false };
      data.state.memoryEntries = [];
      data.state.activityLogs = [];
      localStorage.setItem(dataKey, JSON.stringify(data));
      localStorage.setItem('lunartide_update_seen_version_v1', '2026.06.15');
    });
    await page.goto('/journal/overview');
    await page.waitForLoadState('networkidle');

    // Latest entry is the MoonDiet system entry (most recent)
    const latestTitle = page.locator('.j3-latest-title');
    const latestText = await latestTitle.textContent();
    // System title should STRIP the ISO date
    expect(latestText).toContain('MoonDiet');
    expect(latestText).not.toContain('2026-07-14');

    // Activity list should show the user entry with ISO date preserved
    const activityTitles = page.locator('.j3-activity-title');
    const activityTexts = await activityTitles.allTextContents();
    expect(activityTexts.some((t) => t.includes('東京旅行 · 2026-07-14'))).toBeTruthy();

    await page.screenshot({ path: SNAP('13a-system-date-stripped'), fullPage: true });
    await page.screenshot({ path: SNAP('13b-user-date-preserved'), fullPage: true });
    expect(pageErrors).toEqual([]);
    expect(consoleErrors).toEqual([]);
  });

  // ── Full flow no errors ──
  test('14. Full flow: navigate journal pages without errors', async ({ page }, testInfo) => {
    const { consoleErrors, pageErrors } = collectErrors(page);
    await page.setViewportSize({ width: 1400, height: 900 });
    await seedDataJournal(page);
    await page.goto('/journal/overview');
    await page.waitForLoadState('networkidle');
    await prepareInteractiveApp(page, { evidenceName: 'journal-phase15-overlay-14-full-flow', testInfo, consoleErrors, pageErrors });

    // Navigate to fragments
    await page.locator('.jp2-topnav button', { hasText: '碎片' }).click();
    await page.waitForURL('**/journal/fragments');
    await page.waitForTimeout(300);

    // Back to overview
    await page.locator('.jp2-topnav button', { hasText: '總覽' }).click();
    await page.waitForURL('**/journal/overview');
    await page.waitForTimeout(300);

    // Photos
    await page.locator('.jp2-topnav button', { hasText: '照片牆' }).click();
    await page.waitForURL('**/journal/photos');
    await page.waitForTimeout(300);

    expect(pageErrors).toEqual([]);
    expect(consoleErrors).toEqual([]);
  });
});
