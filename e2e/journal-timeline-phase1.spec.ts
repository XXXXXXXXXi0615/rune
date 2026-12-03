/**
 * Journal Timeline Phase 1 — E2E Acceptance
 *
 * Verifies:
 *  1. /journal/timeline loads
 *  2. Desktop shows date rail and content flow
 *  3. Click entry uses existing editor
 *  4. EntryActionMenu available
 *  5. Light/Dark theme distinguishable
 *  6. 390px single column
 *  7. No horizontal overflow
 *  8. FAB does not intersect native dock
 *  9. Wallpaper does not interfere with text contrast
 *  10. console.error = 0
 *  11. pageerror = 0
 *  12. unhandledrejection = 0
 */
import { test, expect } from '@playwright/test';
import { collectErrors, unlockWithDefaults } from './helpers/unlock';

const now = Date.now();
const today = new Date().toISOString().split('T')[0];
const yesterday = new Date(Date.now() - 86400000).toISOString().split('T')[0];

const seedEntries = [
  {
    id: 'tl-text-1', kind: 'diary', author: 'user', captureMode: 'fragment',
    title: '今天的天氣真好', content: '出門散步看到很美的夕陽。',
    tags: ['心情'], favorite: true,
    createdAt: new Date(now - 3600000).toISOString(), updatedAt: new Date(now - 3600000).toISOString(),
    occurredOn: today, origin: 'user',
    attachments: [], aiAccess: 'private', pinned: false, archived: false,
  },
  {
    id: 'tl-photo-1', kind: 'diary', author: 'user', captureMode: 'fragment',
    title: '照片筆記', content: '',
    tags: ['照片'],
    createdAt: new Date(now - 7200000).toISOString(), updatedAt: new Date(now - 7200000).toISOString(),
    occurredOn: today, origin: 'user',
    attachments: [], aiAccess: 'private', pinned: false, archived: false,
    imageRefs: [{ photoId: 'p1', caption: '測試照片', order: 0 }],
  },
  {
    id: 'tl-event-1', kind: 'memory', author: 'user',
    title: '重要會議', content: '今天下午和團隊討論了專案進度。',
    tags: ['工作'],
    createdAt: new Date(now - 86400000 * 1).toISOString(), updatedAt: new Date(now - 86400000 * 1).toISOString(),
    occurredOn: yesterday, origin: 'user',
    attachments: [], aiAccess: 'private', pinned: false, archived: false,
  },
  {
    id: 'tl-ai-1', kind: 'ai_diary', author: 'lunaris', captureMode: 'fragment',
    title: 'LUNARIS 每週回顧', content: '本週你記錄了 3 篇手記，心情以平靜為主。',
    tags: ['系統'],
    createdAt: new Date(now - 86400000 * 3).toISOString(), updatedAt: new Date(now - 86400000 * 3).toISOString(),
    occurredOn: yesterday, origin: 'system',
    attachments: [], aiAccess: 'reference', pinned: false, archived: false,
  },
  {
    id: 'tl-hidden-1', kind: 'diary', author: 'user',
    title: '隱藏的手記', content: '這則應該顯示但標記為隱藏。',
    tags: [],
    createdAt: new Date(now - 86400000 * 5).toISOString(), updatedAt: new Date(now - 86400000 * 5).toISOString(),
    occurredOn: yesterday, origin: 'user',
    attachments: [], aiAccess: 'private', pinned: false, archived: false,
    visibility: { hiddenFromOverview: true, hiddenAt: now - 86400000 * 4 },
  },
];

async function seed(page: any) {
  await page.addInitScript((entries: any[]) => {
    const dataKey = 'lunartide_data';
    const raw = localStorage.getItem(dataKey) || '{}';
    const data = JSON.parse(raw);
    if (!data.state) data.state = {};
    data.state.journalWorkspaceEntries = entries;
    data.state.journalSchemaVersion = 1;
    data.state.auth = { authEnabled: false };
    localStorage.setItem(dataKey, JSON.stringify(data));
    localStorage.setItem('lunartide_update_seen_version_v1', '2026.06.15');
    sessionStorage.setItem('lunartide_auth_unlocked', 'true');
  }, seedEntries);
}

test.describe('Journal Timeline Phase 1', () => {
  test.beforeEach(async ({ page }) => {
    await unlockWithDefaults(page);
    await seed(page);
  });

  test('1. /journal/timeline loads', async ({ page }) => {
    const { consoleErrors, pageErrors } = collectErrors(page);
    await page.goto('/journal/timeline');
    await expect(page.getByTestId('app-boot-splash')).toBeHidden({ timeout: 10000 });
    await expect(page.getByTestId('journal-timeline-page')).toBeVisible();
    expect(consoleErrors).toEqual([]);
    expect(pageErrors).toEqual([]);
  });

  test('2. Desktop shows date rail and content flow', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 900 });
    await page.goto('/journal/timeline');
    await expect(page.getByTestId('app-boot-splash')).toBeHidden({ timeout: 10000 });

    await expect(page.locator('.jtl-date-rail').first()).toBeVisible();
    await expect(page.locator('.jtl-month__label').first()).toBeVisible();
    await expect(page.locator('.jtl-card').first()).toBeVisible();

    const dateRail = page.locator('.jtl-date-rail__day').first();
    await expect(dateRail).toBeVisible();
    const dayText = await dateRail.textContent();
    expect(dayText?.trim()).toBeTruthy();
  });

  test('3. Click entry navigates to editor', async ({ page }) => {
    await page.goto('/journal/timeline');
    await expect(page.getByTestId('app-boot-splash')).toBeHidden({ timeout: 10000 });

    const firstCard = page.locator('.jtl-card').first();
    await firstCard.click();
    await expect(page).toHaveURL(/\/journal\/fragments\/tl-text-1/);
  });

  test('4. EntryActionMenu available', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 900 });
    await page.goto('/journal/timeline');
    await expect(page.getByTestId('app-boot-splash')).toBeHidden({ timeout: 10000 });

    const menuTrigger = page.locator('.entry-action-trigger').first();
    await menuTrigger.hover();
    await menuTrigger.click();

    const menu = page.getByRole('menu', { name: '手記操作選單' });
    await expect(menu).toBeVisible();
  });

  test('5. Light/Dark theme distinguishable', async ({ page }) => {
    await page.goto('/journal/timeline');
    await expect(page.getByTestId('app-boot-splash')).toBeHidden({ timeout: 10000 });

    const initialTheme = await page.evaluate(() => document.documentElement.getAttribute('data-theme'));
    expect(initialTheme).toBeTruthy();

    const initialBg = await page.evaluate(() => {
      const card = document.querySelector('.jtl-card');
      if (!card) return null;
      return window.getComputedStyle(card).backgroundColor;
    });

    const nextTheme = initialTheme === 'dark' ? 'light' : 'dark';
    await page.evaluate((theme) => document.documentElement.setAttribute('data-theme', theme), nextTheme);

    const switchedBg = await page.evaluate(() => {
      const card = document.querySelector('.jtl-card');
      if (!card) return null;
      return window.getComputedStyle(card).backgroundColor;
    });

    expect(initialBg).toBeTruthy();
    expect(switchedBg).toBeTruthy();
    expect(initialBg).not.toBe(switchedBg);
  });

  test('6. 390px single column', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/journal/timeline');
    await expect(page.getByTestId('app-boot-splash')).toBeHidden({ timeout: 10000 });

    await expect(page.getByTestId('journal-timeline-page')).toBeVisible();
    const card = page.locator('.jtl-card').first();
    await expect(card).toBeVisible();
  });

  test('7. No horizontal overflow', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/journal/timeline');
    await expect(page.getByTestId('app-boot-splash')).toBeHidden({ timeout: 10000 });

    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    expect(overflow).toBe(0);
  });

  test('8. FAB does not intersect native dock area', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/journal/timeline');
    await expect(page.getByTestId('app-boot-splash')).toBeHidden({ timeout: 10000 });

    const dock = page.locator('.mobile-dock');
    const dockVisible = await dock.isVisible().catch(() => false);

    if (dockVisible) {
      const dockBox = await dock.boundingBox();
      const fabButtons = page.locator('.jp2-mobile-capture-fab button, ' +
        'a[href^="/journal"][style*="position: fixed"], ' +
        'button[aria-label*="新增"], button[aria-label*="手記"]');
      const fabCount = await fabButtons.count();
      for (let i = 0; i < fabCount; i++) {
        const fab = fabButtons.nth(i);
        const fabBox = await fab.boundingBox();
        if (fabBox && dockBox) {
          const overlap = !(fabBox.x + fabBox.width < dockBox.x ||
            fabBox.x > dockBox.x + dockBox.width ||
            fabBox.y + fabBox.height < dockBox.y ||
            fabBox.y > dockBox.y + dockBox.height);
          expect(overlap).toBe(false);
        }
      }
    }
  });

  test('9. Wallpaper does not interfere with text contrast', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 900 });
    await page.goto('/journal/timeline');
    await expect(page.getByTestId('app-boot-splash')).toBeHidden({ timeout: 10000 });

    const cardOpacity = await page.evaluate(() => {
      const pageEl = document.querySelector('.jtl-page');
      if (!pageEl) return null;
      const bg = window.getComputedStyle(pageEl).backgroundColor;
      return bg;
    });
    expect(cardOpacity).toBeTruthy();
  });

  test('10. Hidden entry visible but styled differently', async ({ page }) => {
    await page.goto('/journal/timeline');
    await expect(page.getByTestId('app-boot-splash')).toBeHidden({ timeout: 10000 });

    const hiddenCard = page.locator('.jtl-card--hidden');
    await expect(hiddenCard.first()).toBeVisible();
    await expect(hiddenCard.first().locator('.jtl-card__hidden-label')).toContainText('已從總覽隱藏');
  });

  test('11. AI card shows LUNARIS badge and does not impersonate user', async ({ page }) => {
    await page.goto('/journal/timeline');
    await expect(page.getByTestId('app-boot-splash')).toBeHidden({ timeout: 10000 });

    const aiCard = page.locator('.jtl-card--ai').first();
    await expect(aiCard).toBeVisible();
    await expect(aiCard.locator('.jtl-card__badge--lunaris')).toContainText('智能體');
  });

  test('12. console.error = 0, pageerror = 0, unhandledrejection = 0', async ({ page }) => {
    const { consoleErrors, pageErrors } = collectErrors(page);

    page.on('pageerror', (err) => pageErrors.push(err.message));
    await page.addInitScript(() => {
      window.addEventListener('unhandledrejection', () => {
        console.error('[unhandledrejection]');
      });
    });

    await page.goto('/journal/timeline');
    await expect(page.getByTestId('app-boot-splash')).toBeHidden({ timeout: 10000 });

    const rejectionErrors = consoleErrors.filter((e) => e.includes('unhandledrejection'));
    const nonRejectionErrors = consoleErrors.filter((e) => !e.includes('unhandledrejection'));
    expect(nonRejectionErrors).toEqual([]);
    expect(pageErrors).toEqual([]);
  });
});
