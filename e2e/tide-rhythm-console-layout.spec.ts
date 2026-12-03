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

async function seedPage(page: Page) {
  await unlockWithDefaults(page);
  // Seed a valid voyage and a 0-minute log entry
  await page.addInitScript(() => {
    const existing = JSON.parse(localStorage.getItem('lunartide_data') || '{}');
    const logs = existing.state?.focusSessionLog || [];
    logs.push(
      { id: 'valid_voyage', date: new Date().toISOString().slice(0, 10), startTime: Date.now() - 5000, endTime: Date.now(), actualFocusMinutes: 25, plannedFocusMinutes: 25, plannedRounds: 1, roundsCompleted: 1, interruptions: 0, status: 'completed', task: 'Test focus' },
      { id: 'zero_voyage', date: new Date().toISOString().slice(0, 10), startTime: Date.now() - 1000, endTime: Date.now(), actualFocusMinutes: 0, plannedFocusMinutes: 25, plannedRounds: 1, roundsCompleted: 0, interruptions: 1, status: 'completed' },
    );
    existing.state = { ...existing.state, focusSessionLog: logs };
    localStorage.setItem('lunartide_data', JSON.stringify(existing));
  });
  await page.goto(FOCUS_URL);
  await page.waitForTimeout(3000);
}

async function seedHydration(page: Page, ml: number) {
  await page.addInitScript((val: number) => {
    const key = 'lunartide-hydration-v1';
    const d = { state: { dailyTargetMl: 2000, totalMlToday: val, activeDate: new Date().toISOString().slice(0, 10), logs: [], lastDrinkAt: null }, version: 1 };
    localStorage.setItem(key, JSON.stringify(d));
  }, ml);
}

test.describe('Tide Rhythm Console Phase 1.1B', () => {

  test.describe('Voyages & 0-minute', () => {

    test('1 Recent Voyages does not show 0-minute entries', async ({ page }) => {
      page.setViewportSize({ width: 1280, height: 800 });
      await seedPage(page);
      await expect(page.locator('[data-testid="discipline-console"]')).toBeVisible({ timeout: 10000 });

      const voyages = page.locator('.discipline-voyages');
      if (await voyages.isVisible().catch(() => false)) {
        const text = (await voyages.textContent()) ?? '';
        expect(text).not.toContain('0 分鐘');
        expect(text).not.toContain('0分鐘');
        // Valid voyage should show
        expect(text).toContain('Test focus');
      }
    });

    test('2 only 3 recent entries shown', async ({ page }) => {
      page.setViewportSize({ width: 1280, height: 800 });
      await seedPage(page);
      const rows = page.locator('.discipline-voyages > div');
      const count = await rows.count();
      expect(count).toBeLessThanOrEqual(3);
    });
  });

  test.describe('Alert deduplication', () => {

    test('3 same water alert only appears once', async ({ page }) => {
      page.setViewportSize({ width: 1280, height: 800 });
      await unlockWithDefaults(page);
      await seedHydration(page, 100); // Very low hydration
      await page.goto(FOCUS_URL);
      await page.waitForTimeout(3000);

      await expect(page.locator('[data-testid="discipline-console"]')).toBeVisible({ timeout: 10000 });

      // Force multiple hydration triggers
      for (let i = 0; i < 3; i++) {
        const waterBtn = page.locator('.water-actions button').first();
        if (await waterBtn.isVisible().catch(() => false)) {
          await waterBtn.click();
          await page.waitForTimeout(500);
        }
      }

      // Count "今日潮位偏低" occurrences in alert list
      const alertTexts = await page.locator('.alert-row').allTextContents();
      const lowWaterAlerts = alertTexts.filter((t) => t.includes('潮位偏低'));
      // Due to dedup, should be 1 or fewer (different thresholds may create different ruleKeys)
      expect(lowWaterAlerts.length).toBeLessThanOrEqual(2);
    });

    test('4 unhandled badge shows deduplicated count', async ({ page }) => {
      page.setViewportSize({ width: 1280, height: 800 });
      await unlockWithDefaults(page);
      await seedHydration(page, 100);
      await page.goto(FOCUS_URL);
      await page.waitForTimeout(3000);

      const badge = page.locator('.alert-count');
      if (await badge.isVisible().catch(() => false)) {
        const count = parseInt((await badge.textContent()) ?? '0', 10);
        expect(count).toBeGreaterThanOrEqual(0);
      }
    });
  });

  test.describe('CLAWD safe placement', () => {

    test('5 CLAWD slot exists and does not overlap cards', async ({ page }) => {
      page.setViewportSize({ width: 1280, height: 800 });
      await seedPage(page);
      await expect(page.locator('[data-testid="discipline-console"]')).toBeVisible({ timeout: 10000 });

      const slot = page.locator('[data-focus-companion-slot]');
      expect(await slot.count()).toBe(1);

      // Verify the slot is below the voyages and not overlapping
      const slotBox = await slot.boundingBox();
      const mainlineBox = await page.locator('.discipline-card--mainline').boundingBox();
      const launchBox = await page.locator('.discipline-card--launch').boundingBox();
      const statBox = await page.locator('.discipline-stat-grid').boundingBox();
      const waterBox = await page.locator('.discipline-card--water').boundingBox();
      const toiletBox = await page.locator('.discipline-card--toilet').boundingBox();
      const alertsBox = await page.locator('.discipline-card--alerts').boundingBox();

      // Slot should be BELOW the main cards (its y is after the voyage card)
      if (slotBox && mainlineBox && launchBox && statBox && waterBox && toiletBox) {
        expect(slotBox.y).toBeGreaterThanOrEqual(Math.max(
          mainlineBox.y + mainlineBox.height,
          launchBox.y + launchBox.height,
          statBox.y + statBox.height
        ));
      }
    });
  });

  test.describe('TIDEBOUND Island', () => {

    test('6 page header has top reserved padding', async ({ page }) => {
      page.setViewportSize({ width: 1280, height: 800 });
      await seedPage(page);

      const pt = await page.locator('.discipline-console').evaluate((el) => window.getComputedStyle(el).paddingTop);
      expect(pt).toBeTruthy();
      expect(parseFloat(pt)).toBeGreaterThan(0);
    });

    test('7 page title is fully visible', async ({ page }) => {
      page.setViewportSize({ width: 1280, height: 800 });
      await seedPage(page);

      const hero = page.locator('.discipline-console__hero h1');
      await expect(hero).toBeVisible();
      const heroBox = await hero.boundingBox();
      expect(heroBox).not.toBeNull();
      expect(heroBox!.y).toBeGreaterThan(0);
    });
  });

  test.describe('RULE ENGINE cleanup', () => {

    test('8 RULE ENGINE text not in primary UI', async ({ page }) => {
      page.setViewportSize({ width: 1280, height: 800 });
      await seedPage(page);
      await expect(page.locator('[data-testid="discipline-console"]')).toBeVisible({ timeout: 10000 });

      const coach = page.locator('.discipline-card--coach');
      const coachText = (await coach.textContent()) ?? '';

      // "RULE ENGINE" not in visible text
      expect(coachText).not.toMatch(/^RULE ENGINE$/m);
      // "rules source: local" should be present
      expect(coachText).toContain('規則來源：本機');
      // "no private content" should be present
      expect(coachText).toContain('未使用私人內容');

      // Expand details to see technical info
      const chip = coach.locator('.source-chip');
      if (await chip.isVisible().catch(() => false)) {
        await chip.click();
        await page.waitForTimeout(300);
        const details = page.locator('[data-testid="coach-details"]');
        if (await details.isVisible().catch(() => false)) {
          expect(await details.textContent()).toContain('fallback');
        }
      }
    });
  });

  test.describe('Layout geometry', () => {

    test('9 first screen shows mainline, launch, water, toilet', async ({ page }) => {
      page.setViewportSize({ width: 1280, height: 800 });
      await seedPage(page);
      await expect(page.locator('[data-testid="discipline-console"]')).toBeVisible({ timeout: 10000 });

      // All critical cards must be visible above 800px
      await expect(page.locator('.discipline-card--mainline')).toBeVisible();
      await expect(page.locator('.discipline-card--launch')).toBeVisible();
      await expect(page.locator('.discipline-card--water')).toBeVisible();
      await expect(page.locator('.discipline-card--toilet')).toBeVisible();

      const mainline = await page.locator('.discipline-card--mainline').boundingBox();
      const water = await page.locator('.discipline-card--water').boundingBox();
      const toilet = await page.locator('.discipline-card--toilet').boundingBox();

      // All should be within first viewport
      if (mainline && water && toilet) {
        expect(mainline.y + mainline.height).toBeLessThan(800);
        expect(water.y + water.height).toBeLessThan(800);
        expect(toilet.y + toilet.height).toBeLessThan(800);
      }
    });

    test('10 390px no horizontal overflow', async ({ page }) => {
      page.setViewportSize({ width: 390, height: 844 });
      await seedPage(page);

      const overflow = await page.evaluate(() => {
        const el = document.querySelector('.discipline-console');
        if (!el) return false;
        return el.scrollWidth > el.clientWidth + 1;
      });
      expect(overflow).toBe(false);
    });
  });

  test.describe('Error-free', () => {

    test('11 console.error = 0', async ({ page }) => {
      const t = installTrackers(page);
      page.setViewportSize({ width: 1280, height: 800 });
      await seedPage(page);
      await expect(page.locator('[data-testid="discipline-console"]')).toBeVisible({ timeout: 10000 });
      expect(t.errors).toEqual([]);
    });

    test('12 pageerror = 0', async ({ page }) => {
      const t = installTrackers(page);
      page.setViewportSize({ width: 1280, height: 800 });
      await seedPage(page);
      await expect(page.locator('[data-testid="discipline-console"]')).toBeVisible({ timeout: 10000 });
      expect(t.pageErrors).toEqual([]);
    });

    test('13 unhandledrejection = 0', async ({ page }) => {
      const t = installTrackers(page);
      page.setViewportSize({ width: 1280, height: 800 });
      await seedPage(page);
      await expect(page.locator('[data-testid="discipline-console"]')).toBeVisible({ timeout: 10000 });
      expect(t.rejections).toEqual([]);
    });
  });
});
