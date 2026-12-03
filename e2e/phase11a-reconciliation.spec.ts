import { expect, test, type Page } from '@playwright/test';
import { unlockWithDefaults } from './helpers/unlock';

function localToday(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

test.describe('Phase 1.1A — userEdited reconciliation (Phase 1.2: v2→v3 clock strip)', () => {

  const VIS_STYLE = '#app, #root, .app, .home-view, .hwg-cell { opacity: 1 !important; visibility: visible !important; display: block !important; transform: none !important; } .hwg-grid { opacity: 1 !important; visibility: visible !important; transform: none !important; } html[data-boot-splash-active] #root { opacity: 1 !important; transform: none !important; }';

  const V1_7WIDGET_DESKTOP = [
    { widgetId: 'home-clock', size: 'large', order: 0, hidden: false },
    { widgetId: 'home-checkin', size: 'wide', order: 1, hidden: false },
    { widgetId: 'home-today-task', size: 'wide', order: 2, hidden: false },
    { widgetId: 'home-period', size: 'small', order: 3, hidden: false },
    { widgetId: 'home-anniversary', size: 'wide', order: 4, hidden: false },
    { widgetId: 'home-lunaris', size: 'wide', order: 5, hidden: false },
    { widgetId: 'home-activity-heatmap', size: 'large', order: 6, hidden: false },
  ];

  async function seedLegacy(page: Page, layout: unknown) {
    await unlockWithDefaults(page);
    await page.addInitScript((opts: { today: string; vis: string; layout: unknown }) => {
      const data = JSON.parse(localStorage.getItem('lunartide_data') || '{}');
      data.state = data.state || {};
      data.state.auth = { authEnabled: false };
      localStorage.setItem('lunartide_data', JSON.stringify(data));
      localStorage.setItem('lunartide_update_seen_version_v1', '2026.06.15');
      localStorage.setItem('lunartide-hydration-v1', JSON.stringify({ state: { dailyTargetMl: 2000, totalMlToday: 500, activeDate: opts.today, logs: [], lastDrinkAt: null }, version: 1 }));
      localStorage.setItem('lunartide_period_records_v1', JSON.stringify([]));
      localStorage.setItem('lunartide-countdown-v1', JSON.stringify({ state: { events: [{ id: 'cd1', title: 'Test', targetDate: new Date(Date.now() + 30 * 864e5).toISOString(), color: '#7eb8b0' }], widgetConfig: {} }, version: 1 }));

      const s = document.createElement('style');
      s.textContent = opts.vis;
      if (document.head) document.head.appendChild(s);

      localStorage.setItem('lunartide-home-widget-layout-v1', JSON.stringify(opts.layout));
    }, { today: localToday(), vis: VIS_STYLE, layout });
    await page.goto('/');
    await page.waitForTimeout(4000);
  }

  async function readPersisted(page: Page) {
    return page.evaluate(() => {
      const raw = localStorage.getItem('lunartide-home-widget-layout-v1');
      if (!raw) return null;
      const parsed = JSON.parse(raw);
      const state = parsed.state ?? parsed;
      return {
        version: state.version,
        schemaVersion: state.schemaVersion,
        userEdited: state.userEdited,
        desktop: state.desktop?.map((p: any) => ({ widgetId: p.widgetId, size: p.size, order: p.order, hidden: p.hidden })),
      };
    });
  }

  test('userEdited=true with old-default large → clock stripped, other old defaults still migrate', async ({ page }) => {
    page.setViewportSize({ width: 1280, height: 900 });
    await seedLegacy(page, {
      state: {
        desktop: V1_7WIDGET_DESKTOP,
        tablet: V1_7WIDGET_DESKTOP,
        mobile: V1_7WIDGET_DESKTOP,
        version: 1,
        userEdited: true,
        updatedAt: new Date().toISOString(),
      },
      version: 1,
    });

    // clock no longer renders as a grid widget; fixed clock section present
    expect(await page.locator('[data-widget-id="home-clock"]').count()).toBe(0);
    expect(await page.locator('[data-home-fixed-clock]').count()).toBe(1);

    const persisted = await readPersisted(page);
    expect(persisted?.version).toBe(4);
    expect(persisted?.desktop?.some((p: any) => p.widgetId === 'home-clock')).toBe(false);
    expect(persisted?.desktop?.find((p: any) => p.widgetId === 'home-lunaris')?.size).toBe('medium');
    expect(persisted?.desktop?.find((p: any) => p.widgetId === 'home-anniversary')?.size).toBe('small');
    expect(persisted?.desktop?.find((p: any) => p.widgetId === 'home-activity-heatmap')?.size).toBe('full');
  });

  test('user explicitly chose non-default clock size → clock still stripped, other custom sizes preserved', async ({ page }) => {
    page.setViewportSize({ width: 1280, height: 900 });
    await seedLegacy(page, {
      state: {
        desktop: [
          { widgetId: 'home-clock', size: 'wide', order: 0, hidden: false },
          { widgetId: 'home-checkin', size: 'wide', order: 1, hidden: false },
          { widgetId: 'home-today-task', size: 'wide', order: 2, hidden: false },
          { widgetId: 'home-period', size: 'small', order: 3, hidden: false },
          { widgetId: 'home-anniversary', size: 'wide', order: 4, hidden: false },
          { widgetId: 'home-lunaris', size: 'medium', order: 5, hidden: false },
          { widgetId: 'home-activity-heatmap', size: 'large', order: 6, hidden: false },
        ],
        version: 1,
        userEdited: true,
        updatedAt: new Date().toISOString(),
      },
      version: 1,
    });

    const persisted = await readPersisted(page);
    expect(persisted?.version).toBe(4);
    expect(persisted?.desktop?.some((p: any) => p.widgetId === 'home-clock')).toBe(false);
    // custom (non-default) size preserved — lunaris was already medium, not migrated back
    expect(persisted?.desktop?.find((p: any) => p.widgetId === 'home-lunaris')?.size).toBe('medium');
  });

  test('userEdited missing — clock-only legacy layout strips clock, defaults appended', async ({ page }) => {
    page.setViewportSize({ width: 1280, height: 900 });
    await seedLegacy(page, {
      state: {
        desktop: [
          { widgetId: 'home-clock', size: 'large', order: 0, hidden: false },
        ],
        version: 1,
        updatedAt: new Date().toISOString(),
      },
      version: 1,
    });

    const persisted = await readPersisted(page);
    expect(persisted?.version).toBe(4);
    expect(persisted?.desktop?.some((p: any) => p.widgetId === 'home-clock')).toBe(false);
    // missing widgets are appended from current defaults
    expect(persisted?.desktop).toHaveLength(7);
    expect(persisted?.desktop?.find((p: any) => p.widgetId === 'home-checkin')).toBeDefined();
    expect(persisted?.desktop?.find((p: any) => p.widgetId === 'home-activity-heatmap')).toBeDefined();
    expect(persisted?.desktop?.find((p: any) => p.widgetId === 'home-hydration')).toBeDefined();
  });

  test('schema v3 reload is idempotent (no ghost clock resurrection)', async ({ page }) => {
    page.setViewportSize({ width: 1280, height: 900 });
    await seedLegacy(page, {
      state: {
        desktop: [
          { widgetId: 'home-clock', size: 'medium', order: 0, hidden: false },
          { widgetId: 'home-checkin', size: 'wide', order: 1, hidden: false },
          { widgetId: 'home-period', size: 'small', order: 2, hidden: false },
          { widgetId: 'home-today-task', size: 'wide', order: 3, hidden: false },
          { widgetId: 'home-anniversary', size: 'small', order: 4, hidden: false },
          { widgetId: 'home-lunaris', size: 'medium', order: 5, hidden: false },
          { widgetId: 'home-activity-heatmap', size: 'full', order: 6, hidden: false },
        ],
        version: 2,
        schemaVersion: 2,
        userEdited: false,
        updatedAt: new Date().toISOString(),
      },
      version: 2,
    });

    const before = await readPersisted(page);
    expect(before?.version).toBe(4);
    expect(before?.desktop?.some((p: any) => p.widgetId === 'home-clock')).toBe(false);

    await page.reload();
    await page.waitForTimeout(4000);

    const after = await readPersisted(page);
    expect(after).toEqual(before);
  });

  test('legacy hidden+order preserved after migration (checkin stays hidden, clock gone)', async ({ page }) => {
    page.setViewportSize({ width: 1280, height: 900 });
    await seedLegacy(page, {
      state: {
        desktop: [
          { widgetId: 'home-clock', size: 'large', order: 0, hidden: false },
          { widgetId: 'home-checkin', size: 'wide', order: 1, hidden: true },
          { widgetId: 'home-today-task', size: 'wide', order: 2, hidden: false },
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
    });

    const persisted = await readPersisted(page);
    expect(persisted?.version).toBe(4);
    const checkin = persisted?.desktop?.find((p: any) => p.widgetId === 'home-checkin');
    expect(checkin?.hidden).toBe(true);
    expect(persisted?.desktop?.some((p: any) => p.widgetId === 'home-clock')).toBe(false);
    // legacy orders preserved (1–6); hydration appended last with merged.length
    const orders = persisted?.desktop?.map((p: any) => p.order);
    expect(orders).toEqual([1, 2, 3, 4, 5, 6, 6]);
  });

  test('runtime geometry: fixed clock above grid; 7 editable cells pack rows 12 / 12 / 10', async ({ page }) => {
    page.setViewportSize({ width: 1280, height: 900 });
    await unlockWithDefaults(page);
    await page.addInitScript((opts: { today: string; vis: string }) => {
      const data = JSON.parse(localStorage.getItem('lunartide_data') || '{}');
      data.state = data.state || {};
      data.state.auth = { authEnabled: false };
      data.state.focusSessionLog = [{ id: 'v1', date: opts.today, startTime: Date.now() - 1e5, endTime: Date.now(), actualFocusMinutes: 30, status: 'completed', task: 'Voyage' }];
      data.state.quests = [{ id: 'q1', title: 'Today quest', status: 'active', createdAt: Date.now() }];
      localStorage.setItem('lunartide_data', JSON.stringify(data));
      localStorage.setItem('lunartide_update_seen_version_v1', '2026.06.15');
      localStorage.setItem('lunartide-hydration-v1', JSON.stringify({ state: { entries: [{ id: 'm1', dateKey: opts.today, amountMl: 500, recordedAt: Date.now() - 60000, source: 'migration' }], settings: { dailyGoalMl: 2000, quickAmounts: [100, 250, 500] } }, version: 2 }));
      localStorage.setItem('lunartide-check-in', JSON.stringify({ state: { checkIns: {}, lastCheckIn: opts.today, streak: 5, monthlyDays: [] }, version: 1 }));
      localStorage.setItem('lunartide_countdown_v1', JSON.stringify({ state: { events: [{ id: 'cd1', title: '下次旅行', targetDate: new Date(Date.now() + 30 * 864e5).toISOString(), color: '#7eb8b0' }], widgetConfig: { showOnHome: true } }, version: 1 }));
      const rec: any[] = [];
      for (let d = 28; d >= 1; d--) {
        const dt = new Date(Date.now() - d * 86400000);
        const ds = `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(dt.getDate()).padStart(2, '0')}`;
        rec.push({ id: `p${d}`, startDate: ds, endDate: ds, flow: 'medium', mood: 'normal', symptoms: [], createdAt: Date.now() - d * 864e5 });
      }
      localStorage.setItem('lunartide_period_records_v1', JSON.stringify(rec));

      const s = document.createElement('style');
      s.textContent = opts.vis;
      if (document.head) document.head.appendChild(s);

      localStorage.removeItem('lunartide-home-widget-layout-v1');
      localStorage.removeItem('lunartide_home_widgets_v1');
      localStorage.removeItem('lunartide-home-clock-v1');
    }, { today: localToday(), vis: VIS_STYLE });
    await page.goto('/');
    await page.waitForTimeout(4000);

    const geo = await page.evaluate(() => {
      const parseSpan = (v: string) => {
        const m = v.match(/span (\d+)/);
        return m ? parseInt(m[1], 10) : (parseInt(v, 10) || 0);
      };
      const getGeo = (wid: string) => {
        const el = document.querySelector(`[data-widget-id="${wid}"]`) as HTMLElement | null;
        if (!el) return null;
        const cs = window.getComputedStyle(el);
        const rect = el.getBoundingClientRect();
        const rowStart = parseInt(cs.gridRowStart, 10) || 0;
        const colStart = parseInt(cs.gridColumnStart, 10) || 0;
        return {
          rowStart,
          rowSpan: parseSpan(cs.gridRowEnd),
          colStart,
          colSpan: parseSpan(cs.gridColumnEnd),
          height: Math.round(rect.height),
          width: Math.round(rect.width),
        };
      };
      const fixed = document.querySelector('[data-home-fixed-clock]')?.getBoundingClientRect();
      const grid = document.querySelector('[data-home-editable-grid]')?.getBoundingClientRect();
      return {
        clock: getGeo('home-clock'),
        checkin: getGeo('home-checkin'),
        period: getGeo('home-period'),
        task: getGeo('home-today-task'),
        anniversary: getGeo('home-anniversary'),
        lunaris: getGeo('home-lunaris'),
        heatmap: getGeo('home-activity-heatmap'),
        fixedBottom: fixed ? Math.round(fixed.y + fixed.height) : null,
        gridTop: grid ? Math.round(grid.y) : null,
      };
    });

    // clock is a fixed module, NOT a grid cell
    expect(geo.clock).toBeNull();
    expect(geo.fixedBottom).not.toBeNull();
    expect(geo.checkin).not.toBeNull();
    // fixed clock section ends above the grid start (document flow)
    expect(geo.gridTop).not.toBeNull();
    expect(geo.fixedBottom!).toBeLessThanOrEqual(geo.gridTop! + 2);

    // Row 1: checkin(4) + anniversary(2) + period(2) + task(4) = 12
    expect(geo.checkin!.rowStart).toBe(1);
    expect(geo.period!.rowStart).toBe(1);
    expect(geo.task!.rowStart).toBe(1);
    expect(geo.anniversary!.rowStart).toBe(1);
    const row1Span = geo.checkin!.colSpan + geo.period!.colSpan + geo.task!.colSpan + geo.anniversary!.colSpan;
    expect(row1Span).toBe(12);
    // Row 2: heatmap full width
    expect(geo.heatmap!.rowStart).toBe(3);
    expect(geo.heatmap!.colSpan).toBe(12);
    // Row 3: lunaris(6) + hydration(4)
    expect(geo.lunaris!.rowStart).toBe(5);
    expect(geo.lunaris!.colSpan).toBe(6);
    const hydration = await page.evaluate(() => {
      const el = document.querySelector('[data-widget-id="home-hydration"]') as HTMLElement | null;
      if (!el) return null;
      const cs = window.getComputedStyle(el);
      return {
        rowStart: parseInt(cs.gridRowStart, 10) || 0,
        colSpan: (() => { const m = cs.gridColumnEnd.match(/span (\d+)/); return m ? parseInt(m[1], 10) : 0; })(),
      };
    });
    expect(hydration).not.toBeNull();
    expect(hydration!.rowStart).toBe(5);
    expect(hydration!.colSpan).toBe(4);
  });
});
