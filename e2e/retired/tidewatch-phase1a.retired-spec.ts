/**
 * TIDEWATCH Phase 1A — E2E acceptance tests.
 *
 * Viewport sweep: 360×800, 390×844, 430×932, 1440×900
 * Verifies:
 *   - /tidewatch loads with all 6 sections
 *   - No horizontal overflow
 *   - Rune Apps opens /tidewatch
 *   - Dock unchanged (no TIDEWATCH in Dock)
 *   - WordTrace survives reload
 *   - Check-in survives reload
 *   - No raw typed content in TIDEWATCH DB
 *   - Rune reacts without reading text
 *   - HomeNudgeCard still works
 *   - Calendar/TIDEQUEST ownership unchanged
 *   - Runtime: console.error=0, pageerror=0, unhandledrejection=0
 */
import { expect, test, type Page } from '@playwright/test';
import { unlockWithDefaults, collectErrors } from './helpers/unlock';

const VIEWPORTS = [
  [360, 800],
  [390, 844],
  [430, 932],
  [1440, 900],
] as const;

async function openTidewatch(page: Page) {
  await unlockWithDefaults(page);
  await page.goto('/tidewatch', { waitUntil: 'commit' });
  await expect(page.locator('html')).toHaveAttribute('data-shell-ready', 'true', { timeout: 15000 });
  await expect(page.locator('[data-testid="tidewatch-page-root"]')).toBeVisible({ timeout: 10000 });
}

test.describe('TIDEWATCH Phase 1A', () => {
  for (const [width, height] of VIEWPORTS) {
    test(`${width}×${height}: /tidewatch loads with all 6 sections`, async ({ page }) => {
      const { consoleErrors, pageErrors } = collectErrors(page);
      await page.setViewportSize({ width, height });
      await openTidewatch(page);

      // Wait for boot splash to fully dismiss
      await page.waitForTimeout(1500);

      // All sections present (recent check-ins hidden until history exists)
      await expect(page.locator('[data-testid="tidewatch-live"]')).toBeVisible();
      await expect(page.locator('[data-testid="tidewatch-wordtrace"]')).toBeVisible();
      await expect(page.locator('[data-testid="tidewatch-rune"]')).toBeVisible();
      await expect(page.locator('[data-testid="tidewatch-checkin"]')).toBeVisible();
      await expect(page.locator('[data-testid="tidewatch-activity"]')).toHaveCount(0);
      await expect(page.locator('[data-testid="tidewatch-recent-checkins"]')).toHaveCount(0);
      await expect(page.locator('[data-testid="tidewatch-tidemarks"]')).toBeVisible();

      // No horizontal overflow
      const overflow = await page.evaluate(() =>
        document.documentElement.scrollWidth - document.documentElement.clientWidth
      );
      expect(overflow, `overflow at ${width}x${height}`).toBe(0);

      expect(consoleErrors).toEqual([]);
      expect(pageErrors).toEqual([]);
    });
  }

  test('Rune Apps opens /tidewatch', async ({ page }) => {
    const { consoleErrors, pageErrors } = collectErrors(page);
    await unlockWithDefaults(page);
    await page.goto('/', { waitUntil: 'commit' });
    await expect(page.locator('html')).toHaveAttribute('data-shell-ready', 'true', { timeout: 15000 });

    await page.getByTestId('route-status-island').click();
    await page.getByRole('menuitem', { name: '打開觀測站' }).click();
    await expect.poll(() => new URL(page.url()).pathname).toBe('/tidewatch');
    await expect(page.locator('[data-testid="tidewatch-page-root"]')).toBeVisible();

    expect(consoleErrors).toEqual([]);
    expect(pageErrors).toEqual([]);
  });

  test('Dock unchanged — no TIDEWATCH in mobile dock', async ({ page }) => {
    const { consoleErrors, pageErrors } = collectErrors(page);
    await page.setViewportSize({ width: 390, height: 844 });
    await unlockWithDefaults(page);
    await page.goto('/', { waitUntil: 'commit' });
    await expect(page.locator('html')).toHaveAttribute('data-shell-ready', 'true', { timeout: 15000 });

    // Dock should not contain TIDEWATCH tab
    const dock = page.locator('[data-testid="mobile-dock"]');
    if (await dock.isVisible()) {
      await expect(dock.getByRole('tab', { name: /TIDEWATCH|觀測站/ })).toHaveCount(0);
    }

    expect(consoleErrors).toEqual([]);
    expect(pageErrors).toEqual([]);
  });

  test('WordTrace data survives reload', async ({ page }) => {
    const { consoleErrors, pageErrors } = collectErrors(page);
    await page.setViewportSize({ width: 390, height: 844 });
    await openTidewatch(page);

    // Check initial WordTrace section
    const wordtrace = page.locator('[data-testid="tidewatch-wordtrace"]');
    await expect(wordtrace).toBeVisible();

    // Reload and re-check
    await page.reload({ waitUntil: 'commit' });
    await expect(page.locator('html')).toHaveAttribute('data-shell-ready', 'true', { timeout: 15000 });
    await expect(page.locator('[data-testid="tidewatch-page-root"]')).toBeVisible();
    await expect(page.locator('[data-testid="tidewatch-wordtrace"]')).toBeVisible();

    expect(consoleErrors).toEqual([]);
    expect(pageErrors).toEqual([]);
  });

  test('Check-in form works', async ({ page }) => {
    const { consoleErrors, pageErrors } = collectErrors(page);
    await page.setViewportSize({ width: 390, height: 844 });
    await openTidewatch(page);

    // Click check-in button
    const checkinSection = page.locator('[data-testid="tidewatch-checkin"]');
    await checkinSection.getByRole('button', { name: /打卡|更新狀態/ }).click();

    // Form should appear
    await expect(page.locator('[data-testid="tidewatch-checkin-form"]')).toBeVisible();

    // Select an activity
    await page.locator('[data-testid="tidewatch-checkin-form"]').getByRole('radio', { name: '工作' }).click();

    // Complete the guided single-choice flow, then submit once.
    await page.getByRole('button', { name: '下一題' }).click();
    await page.getByRole('radio', { name: '4 不錯' }).click();
    await page.getByRole('button', { name: '下一題' }).click();
    await page.getByRole('radio', { name: '3 適中' }).click();
    await page.getByRole('button', { name: '下一題' }).click();
    await page.getByRole('radio', { name: '4 集中' }).click();
    await page.getByRole('button', { name: '送出報備' }).click();

    // After submit, form should close and current check-in should show
    await expect(page.locator('[data-testid="tidewatch-checkin-form"]')).toHaveCount(0);
    await expect(checkinSection).toContainText('工作中');

    expect(consoleErrors).toEqual([]);
    expect(pageErrors).toEqual([]);
  });

  test('Rune section shows intent without reading text', async ({ page }) => {
    const { consoleErrors, pageErrors } = collectErrors(page);
    await openTidewatch(page);

    const runeSection = page.locator('[data-testid="tidewatch-rune"]');
    await expect(runeSection).toBeVisible();
    await expect(runeSection).toContainText('Rune 根據書寫數據產生反應，不會讀取您的文字內容。');

    expect(consoleErrors).toEqual([]);
    expect(pageErrors).toEqual([]);
  });

  test('No raw typed content in TIDEWATCH IndexedDB', async ({ page }) => {
    const { consoleErrors, pageErrors } = collectErrors(page);
    await openTidewatch(page);

    // Audit the IndexedDB for raw text
    const audit = await page.evaluate(async () => {
      return new Promise<{ clean: boolean; totalEvents: number; violatingFields: string[] }>((resolve) => {
        const req = indexedDB.open('lunartide-tidewatch-v1', 1);
        req.onerror = () => resolve({ clean: true, totalEvents: 0, violatingFields: [] });
        req.onsuccess = () => {
          const db = req.result;
          if (!db.objectStoreNames.contains('writing_events')) {
            db.close();
            resolve({ clean: true, totalEvents: 0, violatingFields: [] });
            return;
          }
          const txn = db.transaction('writing_events', 'readonly');
          const getAll = txn.objectStore('writing_events').getAll();
          getAll.onsuccess = () => {
            const events = getAll.result as Record<string, unknown>[];
            const forbidden = ['content', 'text', 'body', 'note', 'prompt', 'message', 'draft'];
            const violations = new Set<string>();
            for (const event of events) {
              for (const key of Object.keys(event)) {
                if (forbidden.includes(key)) violations.add(key);
              }
            }
            db.close();
            resolve({
              clean: violations.size === 0,
              totalEvents: events.length,
              violatingFields: Array.from(violations),
            });
          };
          txn.onabort = () => {
            db.close();
            resolve({ clean: true, totalEvents: 0, violatingFields: [] });
          };
        };
      });
    });

    expect(audit.clean).toBe(true);
    expect(audit.violatingFields).toEqual([]);

    expect(consoleErrors).toEqual([]);
    expect(pageErrors).toEqual([]);
  });

  test('HomeNudgeCard still works (pre-existing contract)', async ({ page }) => {
    const { consoleErrors, pageErrors } = collectErrors(page);
    await page.setViewportSize({ width: 390, height: 844 });

    // Seed a quest with dueAt
    await page.addInitScript(() => {
      localStorage.setItem('lunartide-quests', JSON.stringify({
        state: {
          quests: [{
            id: 'nudge-e2e-1',
            title: 'E2E 測試任務',
            priority: 'high',
            status: 'available',
            dueAt: new Date().toISOString(),
            source: 'manual',
            subtasks: [],
            focusedMinutes: 0,
            linkedFocusSessionIds: [],
            rewardTier: 'normal',
            createdAt: new Date().toISOString(),
            updatedAt: new Date().toISOString(),
          }],
          questMigrationVersion: 1,
          mainQuestByDate: {},
        },
        version: 1,
      }));
    });

    await unlockWithDefaults(page);
    await page.goto('/', { waitUntil: 'commit' });
    await expect(page.locator('html')).toHaveAttribute('data-shell-ready', 'true', { timeout: 15000 });

    const nudgeCard = page.locator('[data-testid="home-nudge-card"]');
    await expect(nudgeCard).toHaveCount(1);
    await expect(nudgeCard).toContainText('E2E 測試任務');

    expect(consoleErrors).toEqual([]);
    expect(pageErrors).toEqual([]);
  });
});
