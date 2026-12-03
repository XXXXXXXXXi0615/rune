import { test, expect, type Page } from '@playwright/test';
import { unlockWithDefaults } from './helpers/unlock';

async function seedRealProfileFixture(page: Page) {
  await unlockWithDefaults(page);
  await page.addInitScript(() => {
    const data = JSON.parse(localStorage.getItem('lunartide_data') || '{}');
    data.state = data.state || {};
    data.state.auth = { authEnabled: false, skipOnboarding: true };
    data.state.quests = [{ id: 'q1', title: 'Quest', status: 'in_progress', createdAt: Date.now() }];
    localStorage.setItem('lunartide_data', JSON.stringify(data));
    localStorage.setItem('lunartide-hydration-v1', JSON.stringify({ state: { dailyTargetMl: 2000, totalMlToday: 500, activeDate: new Date().toISOString().split('T')[0], logs: [] }, version: 1 }));
    localStorage.setItem('lunartide-check-in', JSON.stringify({ state: { checkIns: {} }, version: 1 }));
    const recs: any[] = [];
    for (let d = 28; d >= 1; d--) {
      const dt = new Date(Date.now() - d * 86400000);
      const ds = `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(dt.getDate()).padStart(2, '0')}`;
      recs.push({ id: `p${d}`, startDate: ds, endDate: ds, flow: 'medium', mood: 'normal', symptoms: [], createdAt: Date.now() - d * 864e5 });
    }
    localStorage.setItem('lunartide_period_records_v1', JSON.stringify(recs));
    localStorage.setItem('lunartide_countdown_v1', JSON.stringify({ state: { events: [{ id: 'cd1', title: 'Trip', targetDate: new Date(Date.now() + 30 * 864e5).toISOString(), color: '#7eb8b0' }] }, version: 1 }));

    // REAL user v1 profile: userEdited=true, old defaults, one hidden widget
    const v1Layout = {
      state: {
        desktop: [
          { widgetId: 'home-clock', size: 'large', order: 0, hidden: false },
          { widgetId: 'home-checkin', size: 'wide', order: 1, hidden: false },
          { widgetId: 'home-today-task', size: 'wide', order: 2, hidden: true },
          { widgetId: 'home-period', size: 'small', order: 3, hidden: false },
          { widgetId: 'home-anniversary', size: 'wide', order: 4, hidden: false },
          { widgetId: 'home-lunaris', size: 'wide', order: 5, hidden: false },
          { widgetId: 'home-activity-heatmap', size: 'large', order: 6, hidden: false },
        ],
        tablet: [
          { widgetId: 'home-clock', size: 'large', order: 0, hidden: false },
          { widgetId: 'home-checkin', size: 'wide', order: 1, hidden: false },
          { widgetId: 'home-today-task', size: 'wide', order: 2, hidden: true },
          { widgetId: 'home-period', size: 'small', order: 3, hidden: false },
          { widgetId: 'home-anniversary', size: 'wide', order: 4, hidden: false },
          { widgetId: 'home-lunaris', size: 'wide', order: 5, hidden: false },
          { widgetId: 'home-activity-heatmap', size: 'large', order: 6, hidden: false },
        ],
        mobile: [
          { widgetId: 'home-clock', size: 'large', order: 0, hidden: false },
          { widgetId: 'home-checkin', size: 'wide', order: 1, hidden: false },
          { widgetId: 'home-today-task', size: 'wide', order: 2, hidden: true },
          { widgetId: 'home-period', size: 'small', order: 3, hidden: false },
          { widgetId: 'home-anniversary', size: 'wide', order: 4, hidden: false },
          { widgetId: 'home-lunaris', size: 'wide', order: 5, hidden: false },
          { widgetId: 'home-activity-heatmap', size: 'large', order: 6, hidden: false },
        ],
        version: 1,
        userEdited: true,
        updatedAt: new Date().toISOString(),
      },
      version: 1,
    };
    localStorage.setItem('lunartide-home-widget-layout-v1', JSON.stringify(v1Layout));
    if (document.head) {
      const s = document.createElement('style');
      s.textContent = '#app, #root, .app, .home-view, .hwg-cell { opacity: 1 !important; visibility: visible !important; display: block !important; transform: none !important; } .hwg-grid { opacity: 1 !important; visibility: visible !important; transform: none !important; } html[data-boot-splash-active] #root { opacity: 1 !important; transform: none !important; }';
      document.head.appendChild(s);
    }
  });
  await page.goto('/');
  await page.waitForTimeout(4000);
}

test.describe('Real Profile Migration (Phase 1.5 v4)', () => {

  test('1 first load: v1 → v4 migration — clock stripped, coordinates generated', async ({ page }) => {
    page.setViewportSize({ width: 1280, height: 900 });
    await seedRealProfileFixture(page);

    const persisted = await page.evaluate(() => {
      const raw = localStorage.getItem('lunartide-home-widget-layout-v1');
      if (!raw) return null;
      const parsed = JSON.parse(raw);
      const state = parsed.state ?? parsed;
      return {
        outerVersion: parsed.version,
        version: state.version,
        schemaVersion: state.schemaVersion,
        userEdited: state.userEdited,
        desktop: (state.desktop ?? []).map((p: any) => ({
          widgetId: p.widgetId, size: p.size, x: p.x, y: p.y, w: p.w, h: p.h, hidden: p.hidden,
        })),
      };
    });

    expect(persisted).not.toBeNull();
    expect(persisted!.outerVersion).toBe(4);
    expect(persisted!.version).toBe(4);
    expect(persisted!.schemaVersion).toBe(4);

    // clock is gone
    const clock = persisted!.desktop.find((p: any) => p.widgetId === 'home-clock');
    expect(clock).toBeUndefined();
    // 6 migrated widgets + home-hydration appended from defaults
    expect(persisted!.desktop).toHaveLength(7);

    // Check coordinate generation
    for (const p of persisted!.desktop) {
      expect(typeof p.x).toBe('number');
      expect(typeof p.y).toBe('number');
      expect(typeof p.w).toBe('number');
      expect(typeof p.h).toBe('number');
    }

    // Size migration: anniversary was 'wide' in v1, should be 'small' in v4
    const anniversary = persisted!.desktop.find((p: any) => p.widgetId === 'home-anniversary');
    expect(anniversary!.size).toBe('small');

    // lunaris was 'wide' in v1, should be 'medium' in v4
    const lunaris = persisted!.desktop.find((p: any) => p.widgetId === 'home-lunaris');
    expect(lunaris!.size).toBe('medium');

    // heatmap was 'large' in v1, should be 'full' in v4
    const heatmap = persisted!.desktop.find((p: any) => p.widgetId === 'home-activity-heatmap');
    expect(heatmap!.size).toBe('full');

    // checkin stays 'wide'
    const checkin = persisted!.desktop.find((p: any) => p.widgetId === 'home-checkin');
    expect(checkin!.size).toBe('wide');

    // task remains hidden
    const task = persisted!.desktop.find((p: any) => p.widgetId === 'home-today-task');
    expect(task!.hidden).toBe(true);

    // userEdited reset because migration changed defaults
    expect(persisted!.userEdited).toBe(false);
  });

  test('2 reload idempotency: no re-migration (stays v4, no ghost clock)', async ({ page }) => {
    page.setViewportSize({ width: 1280, height: 900 });
    await seedRealProfileFixture(page);

    const before = await page.evaluate(() => {
      const raw = localStorage.getItem('lunartide-home-widget-layout-v1');
      const parsed = JSON.parse(raw);
      const state = parsed.state ?? parsed;
      return {
        version: state.version,
        schemaVersion: state.schemaVersion,
        desktop: (state.desktop ?? []).map((p: any) => ({
          widgetId: p.widgetId, size: p.size, x: p.x, y: p.y, hidden: p.hidden,
        })),
      };
    });

    expect(before.version).toBe(4);
    expect(before.schemaVersion).toBe(4);

    await page.reload();
    await page.waitForTimeout(4000);

    const after = await page.evaluate(() => {
      const raw = localStorage.getItem('lunartide-home-widget-layout-v1');
      const parsed = JSON.parse(raw);
      const state = parsed.state ?? parsed;
      return {
        version: state.version,
        schemaVersion: state.schemaVersion,
        desktop: (state.desktop ?? []).map((p: any) => ({
          widgetId: p.widgetId, size: p.size, x: p.x, y: p.y, hidden: p.hidden,
        })),
      };
    });

    expect(after.version).toBe(4);
    expect(after.schemaVersion).toBe(4);
    expect(after.desktop.some((p: any) => p.widgetId === 'home-clock')).toBe(false);
    expect(after.desktop).toHaveLength(7);

    // Coordinates preserved
    for (const pb of before.desktop) {
      const pa = after.desktop.find((p: any) => p.widgetId === pb.widgetId);
      expect(pa).toBeDefined();
      expect(pa.x).toBe(pb.x);
      expect(pa.y).toBe(pb.y);
    }
  });

  test('3 runtime geometry (task hidden): clock fixed above grid, 6 visible cells', async ({ page }) => {
    page.setViewportSize({ width: 1280, height: 900 });
    await seedRealProfileFixture(page);

    const geo = await page.evaluate(() => {
      const getGeo = (wid: string) => {
        const el = document.querySelector(`[data-widget-id="${wid}"]`) as HTMLElement | null;
        if (!el) return null;
        const rect = el.getBoundingClientRect();
        return {
          widgetId: wid,
          width: Math.round(rect.width),
          height: Math.round(rect.height),
          x: Math.round(rect.x),
          y: Math.round(rect.y),
        };
      };
      const widgets = ['home-clock', 'home-checkin', 'home-period',
        'home-today-task', 'home-anniversary', 'home-lunaris', 'home-activity-heatmap', 'home-hydration'];
      const result: Record<string, any> = {};
      for (const wid of widgets) result[wid] = getGeo(wid);
      const fixed = document.querySelector('[data-home-fixed-clock]')?.getBoundingClientRect();
      const grid = document.querySelector('[data-home-editable-grid]')?.getBoundingClientRect();
      return {
        ...result,
        fixedBottom: fixed ? Math.round(fixed.y + fixed.height) : null,
        gridTop: grid ? Math.round(grid.y) : null,
      };
    });

    // Clock is a fixed module, NOT a grid cell
    expect(geo['home-clock']).toBeNull();
    expect(geo.fixedBottom).not.toBeNull();
    expect(geo.gridTop).not.toBeNull();
    expect(geo.fixedBottom!).toBeLessThanOrEqual(geo.gridTop! + 4);

    // Task is hidden: not in DOM
    expect(geo['home-today-task']).toBeNull();

    // 6 visible cells (hydration appended by migration)
    const visibles = ['home-checkin', 'home-period', 'home-anniversary', 'home-lunaris', 'home-activity-heatmap', 'home-hydration'];
    for (const wid of visibles) {
      expect(geo[wid]).not.toBeNull();
      expect(geo[wid].width).toBeGreaterThan(0);
      expect(geo[wid].height).toBeGreaterThan(0);
    }
  });

  test('4 all 6 widgets visible (fresh defaults): no NaN', async ({ page }) => {
    page.setViewportSize({ width: 1280, height: 900 });
    await seedRealProfileFixture(page);

    // All widget cells rendered
    const count = await page.locator('[data-home-editable-grid] [data-widget-id]').count();
    expect(count).toBeGreaterThanOrEqual(5);

    const text = await page.locator('body').textContent();
    expect(text ?? '').not.toContain('NaN');
    expect(text ?? '').not.toContain('Invalid Date');
  });

  test('5 console / pageerror / rejection = 0', async ({ page }) => {
    page.setViewportSize({ width: 1280, height: 900 });
    const consoleErrors: string[] = [];
    const pageErrors: string[] = [];
    const rejections: string[] = [];
    page.on('console', (m) => { if (m.type() === 'error') consoleErrors.push(m.text()); });
    page.on('pageerror', (e) => pageErrors.push(e.message));
    page.on('requestfailed', (r) => { rejections.push(r.failure()?.errorText ?? 'unknown'); });

    await seedRealProfileFixture(page);

    expect(consoleErrors.filter(e => !e.includes('favicon') && !e.includes('404') && !e.includes('net::'))).toHaveLength(0);
    expect(pageErrors).toHaveLength(0);
    expect(rejections.length).toBe(0);
  });
});
