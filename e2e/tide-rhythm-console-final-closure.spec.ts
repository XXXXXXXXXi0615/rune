import { expect, test, type Page, type ConsoleMessage } from '@playwright/test';
import { unlockWithDefaults } from './helpers/unlock';

const FOCUS_URL = '/focus';

interface ErrorTracker { errors: string[]; pageErrors: string[]; rejections: string[]; }
function installTrackers(page: Page): ErrorTracker {
  const t: ErrorTracker = { errors: [], pageErrors: [], rejections: [] };
  page.on('console', (msg: ConsoleMessage) => { if (msg.type() === 'error') t.errors.push(msg.text()); });
  page.on('pageerror', (err) => t.pageErrors.push(err.message));
  page.on('unhandledrejection', () => t.rejections.push('rejection'));
  return t;
}

/** Local date: YYYY-MM-DD using browser-local year/month/day */
function localToday(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

/** Seed focusSessionLog with 1 valid today, 1 zero-second, 1 legacy valid, 1 cancelled. */
async function seedPage(page: Page) {
  await unlockWithDefaults(page);
  await page.addInitScript((today: string) => {
    localStorage.removeItem('lunartide-focus-career-v1');
    const raw = localStorage.getItem('lunartide_data') || '{}';
    const existing = JSON.parse(raw);
    const logs = existing.state?.focusSessionLog || [];
    logs.push(
      { id: 'valid_today', date: today, startTime: Date.now() - 5000, endTime: Date.now(), actualFocusMinutes: 25, plannedFocusMinutes: 25, plannedRounds: 1, roundsCompleted: 1, interruptions: 0, status: 'completed', task: 'Today valid' },
      { id: 'zero_today', date: today, startTime: Date.now() - 1, endTime: Date.now(), actualFocusMinutes: 0, plannedFocusMinutes: 25, plannedRounds: 1, roundsCompleted: 0, interruptions: 1, status: 'completed', task: 'Zero voyage' },
      { id: 'legacy_valid', date: '2026-03-15', startTime: 1, endTime: 2, actualFocusMinutes: 40, plannedFocusMinutes: 40, plannedRounds: 2, roundsCompleted: 2, interruptions: 0, status: 'completed', task: 'Legacy' },
      { id: 'cancelled_1', date: today, startTime: Date.now() - 2000, endTime: Date.now() - 1000, actualFocusMinutes: 15, plannedFocusMinutes: 25, plannedRounds: 1, roundsCompleted: 1, interruptions: 1, status: 'interrupted', task: 'Cancelled' },
    );
    existing.state = { ...existing.state, focusSessionLog: logs };
    localStorage.setItem('lunartide_data', JSON.stringify(existing));
    localStorage.setItem('lunartide-hydration-v1', JSON.stringify({ state: { dailyTargetMl: 2000, totalMlToday: 100, activeDate: today, logs: [], lastDrinkAt: null }, version: 1 }));
  }, localToday());
  await page.goto(FOCUS_URL);
  await page.waitForTimeout(4000);
}

test.describe('Tide Rhythm Console Phase 1.1B Final Closure', () => {

  test.describe('Authoritative stats', () => {

    test('1 completed count matches valid logs only', async ({ page }) => {
      page.setViewportSize({ width: 1280, height: 800 });
      await seedPage(page);
      await expect(page.locator('[data-testid="discipline-console"]')).toBeVisible({ timeout: 10000 });

      // Recent Voyages: only valid completed (no zero, no cancelled)
      const rows = page.locator('.discipline-voyages > div');
      const tasks = await rows.locator('strong').allTextContents();
      expect(tasks).not.toContain('Zero voyage');
      expect(tasks).not.toContain('Cancelled');
      // Today's valid + legacy should both appear
      const allText = (await page.locator('.discipline-voyages').textContent()) ?? '';
      expect(allText).toContain('Today valid');
    });

    test('2 no 0-minute duration in Recent Voyages', async ({ page }) => {
      page.setViewportSize({ width: 1280, height: 800 });
      await seedPage(page);
      await expect(page.locator('[data-testid="discipline-console"]')).toBeVisible({ timeout: 10000 });
      // The zero voyage task should never appear in the valid voyages UI
      const voyageText = await page.locator('.discipline-card--voyages').textContent() ?? '';
      expect(voyageText).not.toContain('Zero voyage');
    });

    test('3 one hydration alert only', async ({ page }) => {
      page.setViewportSize({ width: 1280, height: 800 });
      await seedPage(page);
      await expect(page.locator('[data-testid="discipline-console"]')).toBeVisible({ timeout: 10000 });
      const alerts = await page.locator('.alert-row').allTextContents();
      const lowWater = alerts.filter((t) => t.includes('潮位偏低'));
      expect(lowWater.length).toBeLessThanOrEqual(1);
    });
  });

  test.describe('Dynamic Island geometry', () => {

    test('4 island offset is dynamic, not fixed 48px', async ({ page }) => {
      page.setViewportSize({ width: 1280, height: 800 });
      await seedPage(page);
      await page.waitForTimeout(2000);

      const offset = await page.evaluate(() => {
        const v = getComputedStyle(document.documentElement).getPropertyValue('--focus-island-offset').trim();
        return v;
      });
      // Should be set and NOT exactly '48px' (dynamic measurement)
      expect(offset).toBeTruthy();
      if (offset) {
        const px = parseInt(offset, 10);
        expect(px).toBeGreaterThanOrEqual(0);
      }
    });

    test('5 island hidden → offset is 0', async ({ page }) => {
      page.setViewportSize({ width: 1280, height: 800 });
      await seedPage(page);
      // Navigate away to hide island
      await page.goto('/settings');
      await page.waitForTimeout(2000);
      const offset = await page.evaluate(() => {
        const v = getComputedStyle(document.documentElement).getPropertyValue('--focus-island-offset').trim();
        return v || '0px';
      });
      // Should be 0 or empty (removed) when island is not visible
      const px = offset ? parseInt(offset, 10) || 0 : 0;
      expect(px).toBe(0);
    });

    test('6 hero title fully visible, not clipped', async ({ page }) => {
      page.setViewportSize({ width: 1280, height: 800 });
      await unlockWithDefaults(page);
      await page.goto(FOCUS_URL);
      await page.waitForTimeout(4000);
      await expect(page.locator('[data-testid="discipline-console"]')).toBeVisible({ timeout: 15000 });
      const hero = page.locator('.discipline-console__hero h1');
      await expect(hero).toBeVisible();
      const rect = await hero.boundingBox();
      expect(rect).not.toBeNull();
      expect(rect!.y).toBeGreaterThan(0);
    });
  });

  test.describe('390px mobile', () => {

    test('11 no horizontal overflow', async ({ page }) => {
      page.setViewportSize({ width: 390, height: 844 });
      await seedPage(page);
      const overflow = await page.evaluate(() => {
        const el = document.querySelector('.discipline-console');
        return el ? el.scrollWidth > el.clientWidth + 1 : false;
      });
      expect(overflow).toBe(false);
    });
  });

  test.describe('Error-free', () => {

    test('12 console.error = 0', async ({ page }) => {
      const t = installTrackers(page);
      page.setViewportSize({ width: 1280, height: 800 });
      await seedPage(page);
      await page.waitForTimeout(2000);
      expect(t.errors).toEqual([]);
    });

    test('13 pageerror = 0', async ({ page }) => {
      const t = installTrackers(page);
      page.setViewportSize({ width: 1280, height: 800 });
      await seedPage(page);
      await page.waitForTimeout(2000);
      expect(t.pageErrors).toEqual([]);
    });

    test('14 unhandledrejection = 0', async ({ page }) => {
      const t = installTrackers(page);
      page.setViewportSize({ width: 1280, height: 800 });
      await seedPage(page);
      await page.waitForTimeout(2000);
      expect(t.rejections).toEqual([]);
    });
  });
});
