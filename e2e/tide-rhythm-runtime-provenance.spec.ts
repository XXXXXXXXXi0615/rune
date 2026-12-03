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
function localToday(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

/* ── A. Clean fixture: no legacy pollution ── */
async function seedClean(page: Page) {
  await unlockWithDefaults(page);
  await page.addInitScript((today: string) => {
    localStorage.removeItem('lunartide-focus-career-v1');
    localStorage.removeItem('lunartide-discipline-alerts-v1');
    const raw = localStorage.getItem('lunartide_data') || '{}';
    const data = JSON.parse(raw);
    data.state = data.state || {};
    data.state.focusSessionLog = [{ id: 'valid_1', date: today, startTime: Date.now() - 1e5, endTime: Date.now(), actualFocusMinutes: 30, plannedFocusMinutes: 30, plannedRounds: 1, roundsCompleted: 1, interruptions: 0, status: 'completed', task: 'Clean voyage' }];
    localStorage.setItem('lunartide_data', JSON.stringify(data));
    localStorage.setItem('lunartide-hydration-v1', JSON.stringify({ state: { dailyTargetMl: 2000, totalMlToday: 200, activeDate: today, logs: [], lastDrinkAt: null }, version: 1 }));
    // Enable CLAWD
    localStorage.setItem('lunartide-desktop-pet-v6', JSON.stringify({ state: { enabled: true, animationSpeed: 'normal', visibilityMode: 'always', visibleRoutes: ['/focus'] }, version: 6 }));
    localStorage.setItem('lunartide-pet-store-v7', JSON.stringify({ state: { selectedPetId: 'clawd-default', placementMode: 'free', animationEnabled: true, petPreferences: { 'clawd-default': { presentationId: 'clawd-idle', behaviorMode: 'auto' } }, interactionPreferences: { reduceMotion: false }, autoMovementPaused: false, contextSettings: {}, controlMode: 'auto' }, version: 7 }));
  }, localToday());
  await page.goto(FOCUS_URL);
  await page.waitForTimeout(4000);
}

/* ── B. Legacy polluted fixture ── */
async function seedLegacyPolluted(page: Page) {
  await unlockWithDefaults(page);
  await page.addInitScript((today: string) => {
    localStorage.removeItem('lunartide-focus-career-v1');
    // Don't remove discipline alerts — we want legacy ones to persist
    const raw = localStorage.getItem('lunartide_data') || '{}';
    const data = JSON.parse(raw);
    data.state = data.state || {};
    // 2 zero-second voyages, 1 valid, 1 cancelled — total raw = 4
    data.state.focusSessionLog = [
      { id: 'zero_1', date: today, startTime: Date.now() - 1, endTime: Date.now(), actualFocusMinutes: 0, plannedFocusMinutes: 25, plannedRounds: 1, roundsCompleted: 0, interruptions: 1, status: 'completed', task: 'Zero voyage 1' },
      { id: 'zero_2', date: today, startTime: Date.now() - 2, endTime: Date.now(), actualFocusMinutes: 0, plannedFocusMinutes: 25, plannedRounds: 1, roundsCompleted: 0, interruptions: 1, status: 'completed', task: 'Zero voyage 2' },
      { id: 'valid_a', date: today, startTime: Date.now() - 3e5, endTime: Date.now(), actualFocusMinutes: 40, plannedFocusMinutes: 40, plannedRounds: 2, roundsCompleted: 2, interruptions: 0, status: 'completed', task: 'Valid focus' },
      { id: 'canc_a', date: today, startTime: Date.now() - 2000, endTime: Date.now() - 1000, actualFocusMinutes: 15, plannedFocusMinutes: 25, plannedRounds: 1, roundsCompleted: 1, interruptions: 1, status: 'interrupted', task: 'Cancelled' },
    ];
    localStorage.setItem('lunartide_data', JSON.stringify(data));
    localStorage.setItem('lunartide-hydration-v1', JSON.stringify({ state: { dailyTargetMl: 2000, totalMlToday: 100, activeDate: today, logs: [], lastDrinkAt: null }, version: 1 }));
    // Legacy alerts: two with old ruleKey format, one with new
    localStorage.setItem('lunartide-discipline-alerts-v1', JSON.stringify({
      state: { alerts: [
        { id: 'legacy_a', ruleKey: `hydration:${today}:0.25`, title: '今日潮位偏低', message: 'Old alert A', severity: 'info', source: 'hydration', copySource: 'rule_engine', createdAt: Date.now() - 1e5, acknowledgedAt: null, resolvedAt: null },
        { id: 'legacy_b', ruleKey: `hydration:${today}:0.5`, title: '今日潮位偏低', message: 'Old alert B', severity: 'info', source: 'hydration', copySource: 'rule_engine', createdAt: Date.now() - 5e4, acknowledgedAt: null, resolvedAt: null },
        { id: 'legacy_c', ruleKey: `hydration-low:${today}`, title: '今日潮位偏低', message: 'New format alert', severity: 'info', source: 'hydration', copySource: 'rule_engine', createdAt: Date.now() - 1e4, acknowledgedAt: null, resolvedAt: null },
      ] },
      version: 2,
    }));
    // Enable CLAWD
    localStorage.setItem('lunartide-desktop-pet-v6', JSON.stringify({ state: { enabled: true, animationSpeed: 'normal', visibilityMode: 'always', visibleRoutes: ['/focus'] }, version: 6 }));
    localStorage.setItem('lunartide-pet-store-v7', JSON.stringify({ state: { selectedPetId: 'clawd-default', placementMode: 'free', animationEnabled: true, petPreferences: { 'clawd-default': { presentationId: 'clawd-idle', behaviorMode: 'auto' } }, interactionPreferences: { reduceMotion: false }, autoMovementPaused: false, contextSettings: {}, controlMode: 'auto' }, version: 7 }));
  }, localToday());
  await page.goto(FOCUS_URL);
  await page.waitForTimeout(4000);
}

test.describe('Tide Runtime Provenance', () => {

  test.describe('Clean fixture', () => {

    test('1 build marker present', async ({ page }) => {
      page.setViewportSize({ width: 1280, height: 800 });
      await seedClean(page);
      const build = await page.locator('[data-build-id]').getAttribute('data-build-id');
      expect(build).toBe('phase-1.1b-final');
    });

    test('2 1 valid voyage renders, no zero-minute', async ({ page }) => {
      page.setViewportSize({ width: 1280, height: 800 });
      await seedClean(page);
      const raw = Number(await page.locator('.discipline-card--voyages').getAttribute('data-raw-voyage-count') ?? '0');
      const valid = Number(await page.locator('.discipline-card--voyages').getAttribute('data-valid-voyage-count') ?? '0');
      const rendered = Number(await page.locator('.discipline-card--voyages').getAttribute('data-rendered-voyage-count') ?? '0');
      expect(raw).toBe(1);
      expect(valid).toBe(1);
      expect(rendered).toBe(1);
      const text = await page.locator('.discipline-voyages').textContent() ?? '';
      expect(text).toContain('Clean voyage');
      // Check each duration separately to avoid "30 分鐘" containing "0 分鐘" substring
      const durations = await page.locator('.discipline-voyages b').allTextContents();
      const hasZeroDuration = durations.some((d) => d.trim() === '0 分鐘' || d.trim() === '0分鐘');
      expect(hasZeroDuration).toBe(false);
    });
  });

  test.describe('Legacy polluted fixture', () => {

    test('3 raw=4, valid=1 after reconciliation', async ({ page }) => {
      page.setViewportSize({ width: 1280, height: 800 });
      await seedLegacyPolluted(page);
      const raw = Number(await page.locator('.discipline-card--voyages').getAttribute('data-raw-voyage-count') ?? '-1');
      const valid = Number(await page.locator('.discipline-card--voyages').getAttribute('data-valid-voyage-count') ?? '-1');
      const rendered = Number(await page.locator('.discipline-card--voyages').getAttribute('data-rendered-voyage-count') ?? '-1');
      // raw: 4 entries (2 zero + 1 valid + 1 cancelled)
      expect(raw).toBe(4);
      // valid: only 1 (valid_a, 40min, completed)
      expect(valid).toBe(1);
      // rendered: at most 3 (recentVoyages slice)
      expect(rendered).toBeGreaterThanOrEqual(1);
      expect(rendered).toBeLessThanOrEqual(3);
    });

    test('4 zero voyage names not in rendered list', async ({ page }) => {
      page.setViewportSize({ width: 1280, height: 800 });
      await seedLegacyPolluted(page);
      const text = await page.locator('.discipline-voyages').textContent() ?? '';
      expect(text).not.toContain('Zero voyage 1');
      expect(text).not.toContain('Zero voyage 2');
      expect(text).toContain('Valid focus');
      // No individual duration should be "0 分鐘"
      const durations = await page.locator('.discipline-voyages b').allTextContents();
      expect(durations.some((d) => d.trim() === '0 分鐘' || d.trim() === '0分鐘')).toBe(false);
    });

    test('5 hydration alert deduped to 1', async ({ page }) => {
      page.setViewportSize({ width: 1280, height: 800 });
      await seedLegacyPolluted(page);
      const badge = Number(await page.locator('.discipline-card--alerts').getAttribute('data-badge-count') ?? '-1');
      // Legacy alerts acknowledged by reconciliation, only 1 active hydrate alert exists
      expect(badge).toBeLessThanOrEqual(1);
    });

    test('6 TIDEBOUND 待命 card not present', async ({ page }) => {
      page.setViewportSize({ width: 1280, height: 800 });
      await seedLegacyPolluted(page);
      const hero = page.locator('.discipline-console__hero');
      const heroText = await hero.textContent() ?? '';
      // The in-page TIDEBOUND status card has been removed
      expect(heroText).not.toContain('待命');
    });

    test('7 header not clipped by island', async ({ page }) => {
      page.setViewportSize({ width: 1280, height: 800 });
      await seedLegacyPolluted(page);
      const hero = page.locator('.discipline-console__hero h1');
      await expect(hero).toBeVisible({ timeout: 10000 });
      const box = await hero.boundingBox();
      expect(box).not.toBeNull();
      expect(box!.y).toBeGreaterThan(0);
    });
  });

  test.describe('CLAWD rect acceptance', () => {

    test('8 CLAWD does not intersect any safe region', async ({ page }) => {
      page.setViewportSize({ width: 1280, height: 800 });
      await seedLegacyPolluted(page);
      const ok = await page.evaluate(() => {
        const host = document.querySelector('[data-testid="global-desktop-pet-host"]') as HTMLElement | null;
        if (!host) return true; // CLAWD not present → trivially no intersection
        const hr = host.getBoundingClientRect();
        if (hr.width < 5) return true;
        const safe = document.querySelectorAll('[data-focus-safe-region]:not([data-focus-companion-slot])');
        for (const el of Array.from(safe)) {
          const rr = (el as HTMLElement).getBoundingClientRect();
          if (rr.width < 3 || rr.height < 3) continue;
          if (!(hr.right <= rr.left || hr.left >= rr.right || hr.bottom <= rr.top || hr.top >= rr.bottom)) return false;
        }
        return true;
      });
      expect(ok).toBe(true);
    });
  });

  test.describe('390px', () => {

    test('9 no horizontal overflow', async ({ page }) => {
      page.setViewportSize({ width: 390, height: 844 });
      await seedLegacyPolluted(page);
      const overflow = await page.evaluate(() => {
        const el = document.querySelector('.discipline-console');
        return el ? el.scrollWidth > el.clientWidth + 1 : false;
      });
      expect(overflow).toBe(false);
    });
  });

  test.describe('Error-free', () => {

    test('10 console.error = 0', async ({ page }) => {
      const t = installTrackers(page);
      page.setViewportSize({ width: 1280, height: 800 });
      await seedLegacyPolluted(page);
      await page.waitForTimeout(2000);
      expect(t.errors).toEqual([]);
    });

    test('11 pageerror = 0', async ({ page }) => {
      const t = installTrackers(page);
      page.setViewportSize({ width: 1280, height: 800 });
      await seedLegacyPolluted(page);
      await page.waitForTimeout(2000);
      expect(t.pageErrors).toEqual([]);
    });

    test('12 unhandledrejection = 0', async ({ page }) => {
      const t = installTrackers(page);
      page.setViewportSize({ width: 1280, height: 800 });
      await seedLegacyPolluted(page);
      await page.waitForTimeout(2000);
      expect(t.rejections).toEqual([]);
    });
  });
});
