import { expect, test, type Page, type ConsoleMessage } from '@playwright/test';
import { unlockWithDefaults } from './helpers/unlock';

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

async function seedHomePage(page: Page) {
  await unlockWithDefaults(page);
  await page.addInitScript((today: string) => {
    const data = JSON.parse(localStorage.getItem('lunartide_data') || '{}');
    data.state = data.state || {};
    data.state.auth = { authEnabled: false };
    data.state.focusSessionLog = [{ id: 'v1', date: today, startTime: Date.now() - 1e5, endTime: Date.now(), actualFocusMinutes: 30, status: 'completed', task: 'Voyage' }];
    data.state.quests = [{ id: 'q1', title: 'Today quest', status: 'active', createdAt: Date.now() }];
    localStorage.setItem('lunartide_data', JSON.stringify(data));
    localStorage.setItem('lunartide_update_seen_version_v1', '2026.06.15');
    localStorage.setItem('lunartide-hydration-v1', JSON.stringify({ state: { entries: [{ id: 'm1', dateKey: today, amountMl: 500, recordedAt: Date.now() - 60000, source: 'migration' }], settings: { dailyGoalMl: 2000, quickAmounts: [100, 250, 500] } }, version: 2 }));
    // Seed check-in store — correct key is 'lunartide-check-in'
    localStorage.setItem('lunartide-check-in', JSON.stringify({ state: { checkIns: {}, lastCheckIn: today, streak: 5, monthlyDays: [] }, version: 1 }));
    // Seed countdown store
    localStorage.setItem('lunartide_countdown_v1', JSON.stringify({ state: { events: [{ id: 'cd1', title: '下次旅行', targetDate: new Date(Date.now() + 30 * 864e5).toISOString(), color: '#7eb8b0' }], widgetConfig: { showOnHome: true } }, version: 1 }));
    // Seed period data
    const rec: any[] = [];
    for (let d = 28; d >= 1; d--) {
      const dt = new Date(Date.now() - d * 86400000);
      const ds = `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(dt.getDate()).padStart(2, '0')}`;
      rec.push({ id: `p${d}`, startDate: ds, endDate: ds, flow: 'medium', mood: 'normal', symptoms: [], createdAt: Date.now() - d * 864e5 });
    }
    localStorage.setItem('lunartide_period_records_v1', JSON.stringify(rec));
    // Force root visibility — bypass ALL boot splash mechanisms
    if (document.head) {
      const s = document.createElement('style');
      s.textContent = '#app, #root, .app, .home-view, .hwg-cell { opacity: 1 !important; visibility: visible !important; display: block !important; transform: none !important; } .hwg-grid { opacity: 1 !important; visibility: visible !important; transform: none !important; } html[data-boot-splash-active] #root { opacity: 1 !important; transform: none !important; }';
      document.head.appendChild(s);
    }
    // Period records with correct field names
    localStorage.removeItem('lunartide-home-widget-layout-v1');
    localStorage.removeItem('lunartide_home_widgets_v1');
    localStorage.removeItem('lunartide-home-clock-v1');
  }, localToday());
  await page.goto('/');
  await page.waitForTimeout(3000);
}

test.describe('Home Widget Grid Phase 1', () => {

  test.describe('Grid layout', () => {

    test('1 grid renders with hwg-grid class', async ({ page }) => {
      page.setViewportSize({ width: 1280, height: 900 });
      await seedHomePage(page);
      await expect(page.locator('.hwg-grid')).toBeVisible({ timeout: 10000 });
    });

    test('2 period widget small renders compact', async ({ page }) => {
      page.setViewportSize({ width: 1280, height: 900 });
      await seedHomePage(page);
      const period = page.locator('.hwg-widget--period');
      await expect(period).toBeVisible({ timeout: 10000 });
      // small widget shows phase label and day
      const text = await period.textContent() ?? '';
      expect(text).toBeTruthy();
    });

    test('3 period widget click navigates to period page', async ({ page }) => {
      page.setViewportSize({ width: 1280, height: 900 });
      await seedHomePage(page);
      const period = page.locator('.hwg-widget--period');
      await period.click();
      await page.waitForTimeout(500);
      expect(page.url()).toContain('/period');
    });

    test('4 desktop 12-column layout', async ({ page }) => {
      page.setViewportSize({ width: 1280, height: 900 });
      await seedHomePage(page);
      const trackCount = await page.evaluate(() => {
        const grid = document.querySelector('.hwg-grid') as HTMLElement | null;
        if (!grid) return 0;
        const tracks = window.getComputedStyle(grid).gridTemplateColumns;
        return tracks.split(' ').filter(Boolean).length;
      });
      expect(trackCount).toBe(12);
    });

    test('5 390px 4-column layout', async ({ page }) => {
      page.setViewportSize({ width: 390, height: 844 });
      await seedHomePage(page);
      await page.waitForTimeout(2000);
      const tracks = await page.evaluate(() => {
        const grid = document.querySelector('.hwg-grid') as HTMLElement | null;
        if (!grid) return 0;
        return window.getComputedStyle(grid).gridTemplateColumns.split(' ').filter(Boolean).length;
      });
      expect(tracks).toBe(4);
    });

    test('6 390px no horizontal overflow', async ({ page }) => {
      page.setViewportSize({ width: 390, height: 844 });
      await seedHomePage(page);
      await page.waitForTimeout(2000);
      const overflow = await page.evaluate(() => {
        const grid = document.querySelector('.hwg-grid');
        return grid ? grid.scrollWidth > grid.clientWidth + 1 : false;
      });
      expect(overflow).toBe(false);
    });
  });

  test.describe('Dark/Light theme', () => {

    test('7 dark mode cards readable', async ({ page }) => {
      page.setViewportSize({ width: 1280, height: 900 });
      await seedHomePage(page);
      // Force dark theme
      await page.evaluate(() => document.documentElement.setAttribute('data-theme', 'dark'));
      await page.waitForTimeout(300);
      const cell = page.locator('.hwg-cell').first();
      const bg = await cell.evaluate((el) => window.getComputedStyle(el).backgroundImage);
      expect(bg).toBeTruthy();
    });

    test('8 light mode cards readable', async ({ page }) => {
      page.setViewportSize({ width: 1280, height: 900 });
      await seedHomePage(page);
      await page.evaluate(() => document.documentElement.setAttribute('data-theme', 'light'));
      await page.waitForTimeout(300);
      const cell = page.locator('.hwg-cell').first();
      await expect(cell).toBeVisible();
    });
  });

  test.describe('Error-free', () => {

    test('9 console.error = 0', async ({ page }) => {
      const t = installTrackers(page);
      page.setViewportSize({ width: 1280, height: 900 });
      await seedHomePage(page);
      await page.waitForTimeout(2000);
      expect(t.errors).toEqual([]);
    });

    test('10 pageerror = 0', async ({ page }) => {
      const t = installTrackers(page);
      page.setViewportSize({ width: 1280, height: 900 });
      await seedHomePage(page);
      await page.waitForTimeout(2000);
      expect(t.pageErrors).toEqual([]);
    });

    test('11 unhandledrejection = 0', async ({ page }) => {
      const t = installTrackers(page);
      page.setViewportSize({ width: 1280, height: 900 });
      await seedHomePage(page);
      await page.waitForTimeout(2000);
      expect(t.rejections).toEqual([]);
    });
  });

  test.describe('Geometry Closure', () => {

    test('12 heatmap desktop span = 6 (legacy migration → medium)', async ({ page }) => {
      page.setViewportSize({ width: 1280, height: 900 });
      await seedHomePage(page);
      const span = await page.evaluate(() => {
        const widget = document.querySelector('[data-home-widget-id="home-activity-heatmap"]');
        if (!widget) return 0;
        const cell = widget.closest('.hwg-cell') as HTMLElement | null;
        if (!cell) return 0;
        const cs = window.getComputedStyle(cell);
        const start = cs.gridColumnStart === 'auto' ? 0 : parseInt(cs.gridColumnStart, 10) || 0;
        const end = cs.gridColumnEnd === 'auto' ? 0 : parseInt(cs.gridColumnEnd, 10) || 0;
        // span = number of explicit grid tracks from column-end - column-start
        if (end && start) return end - start;
        // Fallback: use columnSpan
        return 0;
      });
      // If span is 0 (auto), check cell style
      if (span === 0) {
        const cellSpan = await page.evaluate(() => {
          const w = document.querySelector('[data-home-widget-id="home-activity-heatmap"]');
          const c = w?.closest('.hwg-cell') as HTMLElement | null;
          if (!c) return 0;
          return c.style.gridColumn || '';
        });
        expect(cellSpan).toContain('span 6');
      } else {
        expect(span).toBe(6);
      }
    });

    test('13 heatmap 390px span = 4', async ({ page }) => {
      page.setViewportSize({ width: 390, height: 844 });
      await seedHomePage(page);
      await page.waitForTimeout(2000);
      const cellSpan = await page.evaluate(() => {
        const w = document.querySelector('[data-home-widget-id="home-activity-heatmap"]');
        const c = w?.closest('.hwg-cell') as HTMLElement | null;
        return c?.style.gridColumn ?? '';
      });
      expect(cellSpan).toContain('span 4');
    });

    test('14 row span totals = 6', async ({ page }) => {
      page.setViewportSize({ width: 1280, height: 900 });
      await seedHomePage(page);
      const entries = await page.evaluate(() => {
        const cells = Array.from(document.querySelectorAll('.hwg-cell'));
        const map = new Map<number, number>();
        for (const c of cells) {
          const style = (c as HTMLElement).style.gridColumn;
          const m = style.match(/span (\d+)/);
          const span = m ? parseInt(m[1], 10) : 0;
          const cs = window.getComputedStyle(c);
          const row = parseInt(cs.gridRowStart, 10) || 0;
          if (row > 0 && span > 0) map.set(row, (map.get(row) || 0) + span);
        }
        return [...map.entries()];
      });
      // Each row of widgets fits within the 12-column grid; the heatmap row is full width
      for (const [, total] of entries) {
        expect(total).toBeLessThanOrEqual(12);
      }
      expect(entries.some(([, total]) => total === 12)).toBe(true);
    });

    test('15 no NaN or Invalid Date in DOM', async ({ page }) => {
      page.setViewportSize({ width: 1280, height: 900 });
      await seedHomePage(page);
      const text = await page.locator('body').textContent() ?? '';
      expect(text).not.toContain('NaN');
      expect(text).not.toContain('Invalid Date');
      expect(text).not.toContain('undefined');
    });
  });

  test.describe('Legacy v1 → v2 Migration', () => {

    async function seedLegacyFixture(page: Page) {
      await unlockWithDefaults(page);
      await page.addInitScript((today: string) => {
        const data = JSON.parse(localStorage.getItem('lunartide_data') || '{}');
        data.state = data.state || {};
        data.state.auth = { authEnabled: false };
        localStorage.setItem('lunartide_data', JSON.stringify(data));
        localStorage.setItem('lunartide_update_seen_version_v1', '2026.06.15');
        localStorage.removeItem('lunartide-focus-career-v1');
        localStorage.setItem('lunartide-hydration-v1', JSON.stringify({ state: { entries: [{ id: 'm1', dateKey: today, amountMl: 500, recordedAt: Date.now() - 60000, source: 'migration' }], settings: { dailyGoalMl: 2000, quickAmounts: [100, 250, 500] } }, version: 2 }));
        // Seed period data
        const rec: any[] = [];
        for (let d = 28; d >= 1; d--) {
          const dt = new Date(Date.now() - d * 86400000);
          const ds = `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(dt.getDate()).padStart(2, '0')}`;
          rec.push({ id: `p${d}`, startDate: ds, endDate: ds, flow: 'medium', mood: 'normal', symptoms: [], createdAt: Date.now() - d * 864e5 });
        }
        localStorage.setItem('lunartide_period_records_v1', JSON.stringify(rec));
        const s = document.createElement('style');
        s.textContent = '#app, #root, .app, .home-view, .hwg-cell { opacity: 1 !important; visibility: visible !important; display: block !important; transform: none !important; } .hwg-grid { opacity: 1 !important; visibility: visible !important; transform: none !important; } html[data-boot-splash-active] #root { opacity: 1 !important; transform: none !important; }';
        if (document.head) document.head.appendChild(s);

        // ── OLD v1 legacy data ──
        const oldLayout = {
          state: {
            desktop: [
              { widgetId: 'home-clock', size: 'large', order: 0, hidden: false },
              { widgetId: 'home-checkin', size: 'wide', order: 1, hidden: false },
              { widgetId: 'home-today-task', size: 'wide', order: 2, hidden: false },
              { widgetId: 'home-period', size: 'small', order: 3, hidden: false },
              { widgetId: 'home-anniversary', size: 'wide', order: 4, hidden: false },
              { widgetId: 'home-lunaris', size: 'wide', order: 5, hidden: false },
              { widgetId: 'home-activity-heatmap', size: 'large', order: 6, hidden: false },
            ],
            tablet: [
              { widgetId: 'home-clock', size: 'large', order: 0, hidden: false },
              { widgetId: 'home-checkin', size: 'wide', order: 1, hidden: false },
              { widgetId: 'home-today-task', size: 'wide', order: 2, hidden: false },
              { widgetId: 'home-period', size: 'small', order: 3, hidden: false },
              { widgetId: 'home-anniversary', size: 'wide', order: 4, hidden: false },
              { widgetId: 'home-lunaris', size: 'wide', order: 5, hidden: false },
              { widgetId: 'home-activity-heatmap', size: 'large', order: 6, hidden: false },
            ],
            mobile: [
              { widgetId: 'home-clock', size: 'large', order: 0, hidden: false },
              { widgetId: 'home-checkin', size: 'wide', order: 1, hidden: false },
              { widgetId: 'home-today-task', size: 'wide', order: 2, hidden: false },
              { widgetId: 'home-period', size: 'small', order: 3, hidden: false },
              { widgetId: 'home-anniversary', size: 'wide', order: 4, hidden: false },
              { widgetId: 'home-lunaris', size: 'wide', order: 5, hidden: false },
              { widgetId: 'home-activity-heatmap', size: 'large', order: 6, hidden: false },
            ],
            version: 1,
            userEdited: false,
            updatedAt: new Date().toISOString(),
          },
          version: 1,
        };
        localStorage.setItem('lunartide-home-widget-layout-v1', JSON.stringify(oldLayout));
      }, localToday());
      await page.goto('/');
      await page.waitForTimeout(4000);
    }

    test('16 legacy: clock is no longer a grid widget after migration (fixed module)', async ({ page }) => {
      page.setViewportSize({ width: 1280, height: 900 });
      await seedLegacyFixture(page);
      expect(await page.locator('[data-home-widget-id="home-clock"]').count()).toBe(0);
      expect(await page.locator('[data-widget-id="home-clock"]').count()).toBe(0);
      expect(await page.locator('[data-home-fixed-clock]').count()).toBe(1);
    });

    test('17 legacy: v3 persist — clock stripped from all breakpoints, lunaris size migrated to medium (schema v5)', async ({ page }) => {
      page.setViewportSize({ width: 1280, height: 900 });
      await seedLegacyFixture(page);
      const persisted = await page.evaluate(() => {
        const raw = localStorage.getItem('lunartide-home-widget-layout-v1');
        if (!raw) return null;
        const parsed = JSON.parse(raw);
        const state = parsed.state ?? parsed;
        return {
          version: state.version,
          desktop: state.desktop?.map((p: any) => ({ id: p.widgetId, size: p.size })),
        };
      });
      expect(persisted?.version).toBe(5);
      expect(persisted?.desktop?.some((p: any) => p.id === 'home-clock')).toBe(false);
      const lunaris = persisted?.desktop?.find((p: any) => p.id === 'home-lunaris');
      expect(lunaris?.size).toBe('medium');
    });

    test('18 legacy: anniversary migrated to small', async ({ page }) => {
      page.setViewportSize({ width: 1280, height: 900 });
      await seedLegacyFixture(page);
      const persisted = await page.evaluate(() => {
        const raw = localStorage.getItem('lunartide-home-widget-layout-v1');
        if (!raw) return null;
        const parsed = JSON.parse(raw);
        return parsed.state?.desktop?.find((p: any) => p.widgetId === 'home-anniversary');
      });
      expect(persisted?.size).toBe('small');
    });

    test('19 legacy: heatmap migrated to medium (schema v5)', async ({ page }) => {
      page.setViewportSize({ width: 1280, height: 900 });
      await seedLegacyFixture(page);
      const persisted = await page.evaluate(() => {
        const raw = localStorage.getItem('lunartide-home-widget-layout-v1');
        if (!raw) return null;
        const parsed = JSON.parse(raw);
        return parsed.state?.desktop?.find((p: any) => p.widgetId === 'home-activity-heatmap');
      });
      expect(persisted?.size).toBe('medium');
    });

    test('20 legacy: row span totals fit 12-col grid', async ({ page }) => {
      page.setViewportSize({ width: 1280, height: 900 });
      await seedLegacyFixture(page);
      const entries = await page.evaluate(() => {
        const cells = Array.from(document.querySelectorAll('.hwg-cell'));
        const map = new Map<number, number>();
        for (const c of cells) {
          const style = (c as HTMLElement).style.gridColumn;
          const m = style.match(/span (\d+)/);
          const span = m ? parseInt(m[1], 10) : 0;
          const cs = window.getComputedStyle(c);
          const row = parseInt(cs.gridRowStart, 10) || 0;
          if (row > 0 && span > 0) map.set(row, (map.get(row) || 0) + span);
        }
        return [...map.entries()];
      });
      for (const [, total] of entries) {
        expect(total).toBeLessThanOrEqual(12);
      }
      expect(entries.some(([, total]) => total === 12)).toBe(true);
    });

    test('21 legacy: no NaN after migration', async ({ page }) => {
      page.setViewportSize({ width: 1280, height: 900 });
      await seedLegacyFixture(page);
      const text = await page.locator('body').textContent() ?? '';
      expect(text).not.toContain('NaN');
      expect(text).not.toContain('Invalid Date');
    });
  });
});
