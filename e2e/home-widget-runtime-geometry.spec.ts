import { test, expect, type Page } from '@playwright/test';
import { unlockWithDefaults } from './helpers/unlock';

/* ── Debug diagnostic reader (Phase 1.5 coordinate-based) ── */
interface CellDebug {
  id: string;
  size: string;
  x: number;
  y: number;
  w: number;
  h: number;
  hidden: boolean;
  inlineGridRow: string;
  inlineGridColumn: string;
  computedGridRowStart: string;
  computedGridColumnStart: string;
  rect: { x: number; y: number; width: number; height: number; right: number; top: number; left: number; bottom: number };
}

interface HomeDebug {
  origin: string;
  href: string;
  activeBreakpoint: string;
  persistKey: string;
  persistedRawValue: string | null;
  storeState: {
    schemaVersion: number;
    userEdited: boolean;
    placements: Array<{ widgetId: string; size: string; x: number; y: number; w: number; h: number; hidden: boolean }>;
  };
  registry: { editableWidgets: string[]; fixedModules: string[] };
  renderedCells: CellDebug[];
  gridComputedStyle: { gridTemplateColumns: string };
}

async function readDebug(page: Page): Promise<HomeDebug | null> {
  try {
    return await page.evaluate(() => (window as any).__LUNARTIDE_HOME_DEBUG__);
  } catch {
    return null;
  }
}

async function seedFreshProfile(page: Page, today: string) {
  await unlockWithDefaults(page);
  await page.addInitScript((opts: { today: string }) => {
    const data = JSON.parse(localStorage.getItem('lunartide_data') || '{}');
    data.state = data.state || {};
    data.state.auth = { authEnabled: false };
    data.state.quests = [{ id: 'q1', title: 'Today quest', status: 'in_progress', createdAt: Date.now() }];
    localStorage.setItem('lunartide_data', JSON.stringify(data));
    localStorage.setItem('lunartide-hydration-v1', JSON.stringify({ state: { entries: [{ id: 'm1', dateKey: opts.today, amountMl: 500, recordedAt: Date.now() - 60000, source: 'migration' }], settings: { dailyGoalMl: 2000, quickAmounts: [100, 250, 500] } }, version: 2 }));
    localStorage.setItem('lunartide-check-in', JSON.stringify({ state: { checkIns: {} }, version: 1 }));
    const recs: any[] = [];
    for (let d = 28; d >= 1; d--) {
      const dt = new Date(Date.now() - d * 86400000);
      const ds = `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(dt.getDate()).padStart(2, '0')}`;
      recs.push({ id: `p${d}`, startDate: ds, endDate: ds, flow: 'medium', mood: 'normal', symptoms: [], createdAt: Date.now() - d * 864e5 });
    }
    localStorage.setItem('lunartide_period_records_v1', JSON.stringify(recs));
    localStorage.setItem('lunartide_countdown_v1', JSON.stringify({ state: { events: [{ id: 'cd1', title: 'Trip', targetDate: new Date(Date.now() + 30 * 864e5).toISOString(), color: '#7eb8b0' }] }, version: 1 }));
  }, { today });
  await page.goto('/');
  await page.waitForTimeout(5000);
}

const localToday = () => new Date().toISOString().split('T')[0];

test.describe('Runtime Geometry Truth (Phase 1.5)', () => {
  test('1 diagnostics: full runtime state (fresh defaults, no persisted layout)', async ({ page }) => {
    page.setViewportSize({ width: 1280, height: 900 });
    await seedFreshProfile(page, localToday());

    const debug = await readDebug(page);
    expect(debug).not.toBeNull();

    console.log('=== RUNTIME DIAGNOSTICS (Phase 1.5) ===');
    console.log('origin:', debug!.origin);
    console.log('activeBreakpoint:', debug!.activeBreakpoint);
    console.log('persistedRawValue:', debug!.persistedRawValue);
    console.log('schemaVersion:', debug!.storeState.schemaVersion);
    console.log('userEdited:', debug!.storeState.userEdited);
    console.log('placements:', JSON.stringify(debug!.storeState.placements, null, 2));
    console.log('registry editableWidgets:', debug!.registry.editableWidgets);
    console.log('registry fixedModules:', debug!.registry.fixedModules);
    for (const cell of debug!.renderedCells) {
      console.log(`CELL ${cell.id}:`, {
        size: cell.size,
        pos: `${cell.x},${cell.y} ${cell.w}×${cell.h}`,
        inline: `grid-row:${cell.inlineGridRow} grid-col:${cell.inlineGridColumn}`,
        computed: `row-start=${cell.computedGridRowStart} col-start=${cell.computedGridColumnStart}`,
        rect: `${cell.rect.x},${cell.rect.y} ${cell.rect.width}×${cell.rect.height} bottom=${cell.rect.bottom}`,
      });
    }
    console.log('gridTemplates:', debug!.gridComputedStyle);
  });

  test('2 geometry: clock fixed above the three clean-default widgets', async ({ page }) => {
    page.setViewportSize({ width: 1280, height: 900 });
    await seedFreshProfile(page, localToday());

    const debug = await readDebug(page);
    expect(debug).not.toBeNull();

    // clock is NOT a grid cell
    expect(debug!.renderedCells.find((c) => c.id === 'home-clock')).toBeUndefined();
    expect(debug!.registry.editableWidgets).not.toContain('home-clock');
    expect(debug!.registry.fixedModules).toContain('home-clock');

    const checkin = debug!.renderedCells.find((c) => c.id === 'home-checkin');
    const task = debug!.renderedCells.find((c) => c.id === 'home-today-task');
    const period = debug!.renderedCells.find((c) => c.id === 'home-period');

    expect(debug!.renderedCells).toHaveLength(3);
    expect(checkin).toBeDefined();
    expect(task).toBeDefined();
    expect(period).toBeDefined();

    // fixed clock section sits above the grid
    const clockRect = await page.locator('[data-home-fixed-clock]').boundingBox();
    expect(clockRect).not.toBeNull();
    expect(clockRect!.y).toBeLessThan(checkin!.rect.y);
    expect(clockRect!.y + clockRect!.height).toBeLessThanOrEqual(checkin!.rect.y + 4);

    // Phase 1.6 clean defaults preserve coordinate placement for the core three.
    expect(checkin!.x).toBe(0);
    expect(checkin!.y).toBe(0);
    expect(task!.x).toBe(4);
    expect(task!.y).toBe(0);
    expect(period!.x).toBe(8);
    expect(period!.y).toBe(0);

    // No overlaps
    const allRects = debug!.renderedCells.map(c => c.rect);
    for (let i = 0; i < allRects.length; i++) {
      for (let j = i + 1; j < allRects.length; j++) {
        const a = allRects[i], b = allRects[j];
        const overlap = !(a.right <= b.left || a.left >= b.right || a.bottom <= b.top || a.top >= b.bottom);
        expect(overlap).toBe(false);
      }
    }
  });

  test('3 no grid widget id "home-clock" in DOM; exactly one fixed clock section', async ({ page }) => {
    page.setViewportSize({ width: 1280, height: 900 });
    await seedFreshProfile(page, localToday());

    expect(await page.locator('[data-widget-id="home-clock"]').count()).toBe(0);
    expect(await page.locator('[data-home-fixed-clock]').count()).toBe(1);
    expect(await page.locator('[data-home-editable-grid] [data-widget-id]').count()).toBe(3);
  });

  test('4 no NaN or Invalid Date in DOM', async ({ page }) => {
    page.setViewportSize({ width: 1280, height: 900 });
    await seedFreshProfile(page, localToday());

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

    await seedFreshProfile(page, localToday());

    expect(consoleErrors.filter(e => !e.includes('favicon') && !e.includes('404') && !e.includes('net::'))).toHaveLength(0);
    expect(pageErrors).toHaveLength(0);
    expect(rejections.length).toBe(0);
  });
});
