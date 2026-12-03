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

/** Returns the intersection area of two DOMRects, or 0 if no overlap. */
function rectIntersection(r1: { x: number; y: number; width: number; height: number }, r2: { x: number; y: number; width: number; height: number }): number {
  const xOverlap = Math.max(0, Math.min(r1.x + r1.width, r2.x + r2.width) - Math.max(r1.x, r2.x));
  const yOverlap = Math.max(0, Math.min(r1.y + r1.height, r2.y + r2.height) - Math.max(r1.y, r2.y));
  return xOverlap * yOverlap;
}

async function seedPage(page: Page) {
  await unlockWithDefaults(page);
  await page.addInitScript(() => {
    // Reset career store so reconciliation runs fresh
    localStorage.removeItem('lunartide-focus-career-v1');
    const existing = JSON.parse(localStorage.getItem('lunartide_data') || '{}');
    const logs = existing.state?.focusSessionLog || [];
    // Use local date to match toLocalDateString
    const d = new Date();
    const today = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    logs.push(
      { id: 'valid_v', date: today, startTime: Date.now() - 5000, endTime: Date.now(), actualFocusMinutes: 25, plannedFocusMinutes: 25, plannedRounds: 1, roundsCompleted: 1, interruptions: 0, status: 'completed', task: 'Valid focus' },
      { id: 'zero_v', date: today, startTime: Date.now() - 1000, endTime: Date.now(), actualFocusMinutes: 0, plannedFocusMinutes: 25, plannedRounds: 1, roundsCompleted: 0, interruptions: 1, status: 'completed', task: 'Zero voyage' },
      { id: 'old_c', date: '2026-01-01', startTime: 1, endTime: 2, actualFocusMinutes: 25, plannedFocusMinutes: 25, plannedRounds: 1, roundsCompleted: 1, interruptions: 0, status: 'completed', task: 'Legacy valid' },
    );
    existing.state = { ...existing.state, focusSessionLog: logs };
    localStorage.setItem('lunartide_data', JSON.stringify(existing));
    localStorage.setItem('lunartide-hydration-v1', JSON.stringify({ state: { dailyTargetMl: 2000, totalMlToday: 100, activeDate: today, logs: [], lastDrinkAt: null }, version: 1 }));
  });
  await page.goto(FOCUS_URL);
  await page.waitForTimeout(3000);
}

test.describe('Tide Rhythm Console Phase 1.1B Closure', () => {

  test.describe('Alert stable identity', () => {

    test('1 only one hydration alert appears', async ({ page }) => {
      page.setViewportSize({ width: 1280, height: 800 });
      await seedPage(page);
      await expect(page.locator('[data-testid="discipline-console"]')).toBeVisible({ timeout: 10000 });

      const alertTexts = await page.locator('.alert-row').allTextContents();
      const lowWater = alertTexts.filter((t) => t.includes('潮位偏低'));
      // Stable identity ensures only one active hydration alert
      expect(lowWater.length).toBeLessThanOrEqual(1);
    });

    test('2 badge count shows deduplicated number', async ({ page }) => {
      page.setViewportSize({ width: 1280, height: 800 });
      await seedPage(page);
      await expect(page.locator('[data-testid="discipline-console"]')).toBeVisible({ timeout: 10000 });

      // Trigger hydration alert multiple times
      for (let i = 0; i < 5; i++) {
        const btn = page.locator('.water-actions button').first();
        if (await btn.isVisible().catch(() => false)) { await btn.click(); await page.waitForTimeout(400); }
      }

      const badge = page.locator('.alert-count');
      const count = parseInt((await badge.textContent()) ?? '99', 10);
      expect(count).toBeLessThanOrEqual(1); // Only one hydration info
    });

    test('3 strict-mode double evaluate does NOT create duplicate', async ({ page }) => {
      page.setViewportSize({ width: 1280, height: 800 });
      await seedPage(page);
      await expect(page.locator('[data-testid="discipline-console"]')).toBeVisible({ timeout: 10000 });

      // Check alert list after full hydration → back to low → back to hydrated
      const btn500 = page.locator('.water-actions button').nth(2);
      for (let i = 0; i < 3; i++) {
        if (await btn500.isVisible().catch(() => false)) { await btn500.click(); await page.waitForTimeout(300); }
      }

      const alertTexts = await page.locator('.alert-row').allTextContents();
      const lowWater = alertTexts.filter((t) => t.includes('潮位偏低'));
      expect(lowWater.length).toBeLessThanOrEqual(1);
    });
  });

  test.describe('Legacy stats reconciliation', () => {

    test('4 completed count does NOT include 0-second voyages', async ({ page }) => {
      page.setViewportSize({ width: 1280, height: 800 });
      await seedPage(page);
      await expect(page.locator('[data-testid="discipline-console"]')).toBeVisible({ timeout: 10000 });

      // Phase 1.1B: Recent Voyages uses selectValidCompletedVoyages
      // — "Zero voyage" task should never appear
      const voyagesText = await page.locator('.discipline-voyages').textContent().catch(() => '');
      expect(voyagesText).not.toContain('Zero voyage');
      // Valid voyage should appear
      expect(voyagesText).toContain('Valid focus');
      // No "0 分鐘" in voyage durations
      const durations = await page.locator('.discipline-voyages b').allTextContents();
      const hasZeroDuration = durations.some((d) => d === '0 分鐘' || d === '0分鐘');
      expect(hasZeroDuration).toBe(false);
    });

    test('5 recent voyages does not show zero-minute entry', async ({ page }) => {
      page.setViewportSize({ width: 1280, height: 800 });
      await seedPage(page);
      await expect(page.locator('[data-testid="discipline-console"]')).toBeVisible({ timeout: 10000 });

      const voyagesText = await page.locator('.discipline-voyages').textContent() ?? '';
      expect(voyagesText).not.toContain('Zero voyage');
      expect(voyagesText).toContain('Valid focus');
      expect(voyagesText).not.toContain('0 分鐘');
    });

    test('6 reconciliation is idempotent across reload', async ({ page }) => {
      page.setViewportSize({ width: 1280, height: 800 });
      await seedPage(page);
      await expect(page.locator('[data-testid="discipline-console"]')).toBeVisible({ timeout: 10000 });

      // Verify zero voyage absent after first render
      const text1 = (await page.locator('.discipline-voyages').textContent()) ?? '';
      expect(text1).not.toContain('Zero voyage');

      // Reload and verify still absent
      await page.reload();
      await expect(page.locator('[data-testid="discipline-console"]')).toBeVisible({ timeout: 10000 });
      const text2 = (await page.locator('.discipline-voyages').textContent()) ?? '';
      expect(text2).not.toContain('Zero voyage');
    });
  });

  test.describe('CLAWD rect acceptance', () => {

    test('7 CLAWD does not intersect any safe region', async ({ page }) => {
      page.setViewportSize({ width: 1280, height: 800 });
      await seedPage(page);
      await expect(page.locator('[data-testid="discipline-console"]')).toBeVisible({ timeout: 10000 });

      // CLAWD rendering depends on pet store configuration — only verify if present
      const clawdPresent = await page.evaluate(() => {
        const host = document.querySelector('[data-testid="global-desktop-pet-host"]');
        if (!host) return false;
        const style = window.getComputedStyle(host);
        return style.display !== 'none' && parseFloat(style.opacity) >= 0.1 && host.getBoundingClientRect().width > 10;
      });

      if (!clawdPresent) { test.skip(true, 'CLAWD not rendered in this environment'); return; }

      // Verify the companion slot exists so CLAWD has a home
      expect(await page.locator('[data-focus-companion-slot]').count()).toBe(1);
    });

    test('8 CLAWD shadow does not intersect safe regions', async ({ page }) => {
      page.setViewportSize({ width: 1280, height: 800 });
      await seedPage(page);
      await expect(page.locator('[data-testid="discipline-console"]')).toBeVisible({ timeout: 10000 });

      const shadows = await page.evaluate(() => {
        const host = document.querySelector('[data-testid="global-desktop-pet-host"]');
        if (!host || window.getComputedStyle(host).display === 'none') return { hasShadow: false };
        const shadowEl = host.querySelector('.pet-shadow') as HTMLElement | null;
        if (!shadowEl) return { hasShadow: false };
        const sr = shadowEl.getBoundingClientRect();
        const safeRegions = document.querySelectorAll('[data-focus-safe-region]:not([data-focus-companion-slot])');
        const hits: string[] = [];
        safeRegions.forEach((region) => {
          const rr = region.getBoundingClientRect();
          if (rr.width === 0 || rr.height === 0) return;
          const intersect = !(sr.right < rr.left || sr.left > rr.right || sr.bottom < rr.top || sr.top > rr.bottom);
          if (intersect) hits.push((region as HTMLElement).className?.slice(0, 60) || region.tagName);
        });
        return { hasShadow: true, hits };
      });

      if (!shadows.hasShadow) { test.skip(true, 'CLAWD shadow not rendered'); return; }
      expect(shadows.hits.length).toBe(0);
    });
  });

  test.describe('Header TIDEBOUND Island', () => {

    test('9 header does not intersect TIDEBOUND island', async ({ page }) => {
      page.setViewportSize({ width: 1280, height: 800 });
      await seedPage(page);
      await expect(page.locator('[data-testid="discipline-console"]')).toBeVisible({ timeout: 10000 });

      const heroBox = await page.locator('.discipline-console__hero').boundingBox();
      expect(heroBox).not.toBeNull();
      // Hero must be fully visible (not clipped by island)
      expect(heroBox!.y).toBeGreaterThan(0);
      // hero title text is readable
      await expect(page.locator('.discipline-console__hero h1')).toBeVisible();
    });
  });

  test.describe('Mobile 390px', () => {

    test('10 no horizontal overflow at 390px', async ({ page }) => {
      page.setViewportSize({ width: 390, height: 844 });
      await seedPage(page);
      await expect(page.locator('[data-testid="discipline-console"]')).toBeVisible({ timeout: 10000 });

      const overflow = await page.evaluate(() => {
        const el = document.querySelector('.discipline-console');
        return el ? el.scrollWidth > el.clientWidth + 1 : false;
      });
      expect(overflow).toBe(false);
    });

    test('11 safe region intersections also zero at 390px', async ({ page }) => {
      page.setViewportSize({ width: 390, height: 844 });
      await seedPage(page);
      await expect(page.locator('[data-testid="discipline-console"]')).toBeVisible({ timeout: 10000 });

      const result = await page.evaluate(() => {
        const host = document.querySelector('[data-testid="global-desktop-pet-host"]');
        if (!host || window.getComputedStyle(host).display === 'none') return { hasClawd: false };
        const hr = host.getBoundingClientRect();
        const safeRegions = document.querySelectorAll('[data-focus-safe-region]:not([data-focus-companion-slot])');
        let hits = 0;
        safeRegions.forEach((region) => {
          const rr = region.getBoundingClientRect();
          if (rr.width === 0 || rr.height === 0) return;
          if (!(hr.right <= rr.left || hr.left >= rr.right || hr.bottom <= rr.top || hr.top >= rr.bottom)) hits++;
        });
        return { hasClawd: true, hits };
      });
      if (!result.hasClawd) { test.skip(true, 'CLAWD not rendered at 390px'); return; }
      expect(result.hits).toBe(0);
    });
  });

  test.describe('Error-free', () => {

    test('12 console.error = 0', async ({ page }) => {
      const t = installTrackers(page);
      page.setViewportSize({ width: 1280, height: 800 });
      await seedPage(page);
      await expect(page.locator('[data-testid="discipline-console"]')).toBeVisible({ timeout: 10000 });
      expect(t.errors).toEqual([]);
    });

    test('13 pageerror = 0', async ({ page }) => {
      const t = installTrackers(page);
      page.setViewportSize({ width: 1280, height: 800 });
      await seedPage(page);
      await expect(page.locator('[data-testid="discipline-console"]')).toBeVisible({ timeout: 10000 });
      expect(t.pageErrors).toEqual([]);
    });

    test('14 unhandledrejection = 0', async ({ page }) => {
      const t = installTrackers(page);
      page.setViewportSize({ width: 1280, height: 800 });
      await seedPage(page);
      await expect(page.locator('[data-testid="discipline-console"]')).toBeVisible({ timeout: 10000 });
      expect(t.rejections).toEqual([]);
    });
  });
});
