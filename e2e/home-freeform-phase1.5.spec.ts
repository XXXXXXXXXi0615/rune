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
    localStorage.setItem('lunartide-hydration-v1', JSON.stringify({ state: { dailyTargetMl: 2000, totalMlToday: 500, activeDate: today, logs: [], lastDrinkAt: null }, version: 1 }));
    localStorage.setItem('lunartide-check-in', JSON.stringify({ state: { checkIns: {}, lastCheckIn: today, streak: 5, monthlyDays: [] }, version: 1 }));
    localStorage.setItem('lunartide_countdown_v1', JSON.stringify({ state: { events: [{ id: 'cd1', title: '下次旅行', targetDate: new Date(Date.now() + 30 * 864e5).toISOString(), color: '#7eb8b0' }], widgetConfig: { showOnHome: true } }, version: 1 }));
    // Seed period data
    const rec: any[] = [];
    for (let d = 28; d >= 1; d--) {
      const dt = new Date(Date.now() - d * 86400000);
      const ds = `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(dt.getDate()).padStart(2, '0')}`;
      rec.push({ id: `p${d}`, startDate: ds, endDate: ds, flow: 'medium', mood: 'normal', symptoms: [], createdAt: Date.now() - d * 864e5 });
    }
    localStorage.setItem('lunartide_period_records_v1', JSON.stringify(rec));
    // Force root visibility
    if (document.head) {
      const s = document.createElement('style');
      s.textContent = '#app, #root, .app, .home-view, .hwg-cell { opacity: 1 !important; visibility: visible !important; display: block !important; transform: none !important; } .hwg-grid { opacity: 1 !important; visibility: visible !important; transform: none !important; } html[data-boot-splash-active] #root { opacity: 1 !important; transform: none !important; }';
      document.head.appendChild(s);
    }
    localStorage.removeItem('lunartide_home_widgets_v1');
    localStorage.removeItem('lunartide-home-clock-v1');
    localStorage.removeItem('lunartide-home-presence-layout-v1');
  }, localToday());
}

/* ── Helper: get placements from localStorage ── */
function getPlacements(page: Page): Promise<any> {
  return page.evaluate(() => {
    const raw = localStorage.getItem('lunartide-home-widget-layout-v1');
    return raw ? JSON.parse(raw) : null;
  });
}

/* ── Helper: drag a widget handle to a target grid cell (desktop 12-col) ── */
async function dragWidgetTo(page: Page, widgetId: string, col: number, row: number) {
  await page.click('.hwg-edit-btn-v2');
  await page.waitForSelector('[data-home-edit-mode]', { timeout: 5000 });
  const handle = page.locator(`[data-widget-id="${widgetId}"] .hwg-drag-handle`);
  const hb = await handle.boundingBox();
  expect(hb).not.toBeNull();
  const gb = await page.locator('.hwg-grid').boundingBox();
  expect(gb).not.toBeNull();
  const cellW = gb!.width / 12;
  const cellH = 86;
  await page.mouse.move(hb!.x + hb!.width / 2, hb!.y + hb!.height / 2);
  await page.mouse.down();
  await page.mouse.move(gb!.x + (col + 0.5) * cellW, gb!.y + (row + 0.5) * cellH, { steps: 10 });
  await page.mouse.up();
  await page.waitForTimeout(300);
}

/* ═══════════════════════════════════════════════════════════
   Phase 1.5 — Freeform Widget Canvas & Presence Pill
   ═══════════════════════════════════════════════════════════ */

test.describe('Home Dashboard Phase 1.5 — Freeform Canvas', () => {
  let trackers: ErrorTracker;

  test.beforeEach(async ({ page }) => {
    trackers = installTrackers(page);
    await seedHomePage(page);
  });

  test.afterEach(async ({ page }) => {
    await page.screenshot({ path: `e2e-screenshots/home-freeform-${test.info().title.replace(/[^a-z0-9]/gi, '-').slice(0, 40)}.png` });
  });

  /* ── 1. Fixed clock rect stability ── */
  test('01-fixed-clock-rect-stable-in-edit', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 900 });
    await page.goto('/');
    await page.waitForSelector('[data-home-fixed-clock]', { timeout: 10000 });
    // Let fonts / layout settle before measuring (avoids scrollbar-boundary flakiness)
    await page.evaluate(() => (document as any).fonts?.ready);
    await page.waitForTimeout(1200);

    // Measure relative to the home content container (invariant to container
    // scrollbar width and scroll position changes)
    const measureClock = () =>
      page.evaluate(() => {
        const clock = document.querySelector('[data-home-fixed-clock]')!;
        const container = document.querySelector('.home-content-container')!;
        const scroller = container.closest('.home-content-container')
          ?? document.querySelector('.home-content-container') as HTMLElement;
        const cr = clock.getBoundingClientRect();
        const ctr = container.getBoundingClientRect();
        const st = (scroller as HTMLElement).scrollTop ?? window.scrollY ?? 0;
        return { x: cr.x - ctr.x, y: cr.y - ctr.y + st, width: cr.width, height: cr.height };
      });

    const rectBefore = await measureClock();

    // Enter edit mode
    await page.click('.hwg-edit-btn-v2');
    await page.waitForSelector('[data-home-edit-mode]', { timeout: 5000 });

    const rectAfter = await measureClock();

    // Rect difference must be ≤1px
    expect(Math.abs(rectBefore.x - rectAfter.x)).toBeLessThanOrEqual(1);
    expect(Math.abs(rectBefore.y - rectAfter.y)).toBeLessThanOrEqual(1);
    expect(Math.abs(rectBefore.width - rectAfter.width)).toBeLessThanOrEqual(1);
    expect(Math.abs(rectBefore.height - rectAfter.height)).toBeLessThanOrEqual(1);
  });

  /* ── 2. Presence Pill rendered as Duo Presence (no welcome copy) ── */
  test('02-presence-pill-rendered', async ({ page }) => {
    await page.goto('/');
    await page.waitForSelector('[data-testid="home-presence-pill"]', { timeout: 10000 });
    const pill = page.locator('[data-testid="home-presence-pill"]');
    await expect(pill).toBeVisible();
    const text = await pill.textContent();
    expect(text).not.toContain('歡迎回來');
    await expect(page.locator('[data-testid="agent-presence-avatar"]')).toHaveCount(1);
    await expect(page.locator('.home-presence-pill__connector svg')).toHaveCount(1);
  });

  /* ── 3. Presence Pill not in clock ── */
  test('03-welcome-moved-from-clock', async ({ page }) => {
    await page.goto('/');
    await page.waitForSelector('[data-testid="moon-glass-clock"]', { timeout: 10000 });
    const clockEl = page.locator('[data-testid="moon-glass-clock"]');
    // Old welcome capsule should not be inside the clock
    const oldCapsule = clockEl.locator('.home-welcome-capsule');
    await expect(oldCapsule).toHaveCount(0);
  });

  /* ── 4. Desktop grid has 12 columns ── */
  test('04-desktop-12-columns', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 900 });
    await page.goto('/');
    await page.waitForSelector('.hwg-grid', { timeout: 10000 });

    const cols = await page.evaluate(() => {
      const grid = document.querySelector('.hwg-grid') as HTMLElement;
      if (!grid) return null;
      return window.getComputedStyle(grid).gridTemplateColumns.split(' ').length;
    });
    expect(cols).toBe(12);
  });

  /* ── 5. Tablet grid has 8 columns ── */
  test('05-tablet-8-columns', async ({ page }) => {
    await page.setViewportSize({ width: 800, height: 900 });
    await page.goto('/');
    await page.waitForSelector('.hwg-grid', { timeout: 10000 });

    const cols = await page.evaluate(() => {
      const grid = document.querySelector('.hwg-grid') as HTMLElement;
      if (!grid) return null;
      return window.getComputedStyle(grid).gridTemplateColumns.split(' ').length;
    });
    expect(cols).toBe(8);
  });

  /* ── 6. Mobile grid has 4 columns ── */
  test('06-mobile-4-columns', async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 900 });
    await page.goto('/');
    await page.waitForSelector('.hwg-grid', { timeout: 10000 });

    const cols = await page.evaluate(() => {
      const grid = document.querySelector('.hwg-grid') as HTMLElement;
      if (!grid) return null;
      return window.getComputedStyle(grid).gridTemplateColumns.split(' ').length;
    });
    expect(cols).toBe(4);
  });

  /* ── 7. Default widget positions match spec (desktop 12-col) ── */
  test('07-default-desktop-positions', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 900 });
    await page.goto('/');
    await page.waitForSelector('.hwg-grid', { timeout: 10000 });

    // Trigger a persist writeback without changing defaults (select + re-apply wide)
    await page.click('.hwg-edit-btn-v2');
    await page.waitForSelector('[data-home-edit-mode]', { timeout: 5000 });
    await page.click('[data-widget-id="home-checkin"]');
    await page.waitForTimeout(200);
    await page.locator('.hwg-size-sel .hwg-size-opt', { hasText: '寬' }).click();
    await page.waitForTimeout(300);

    const state = await getPlacements(page);
    expect(state).not.toBeNull();
    expect(state.state.schemaVersion).toBe(4);

    const dt = state.state.desktop;
    const map = new Map(dt.map((p: any) => [p.widgetId, p]));

    // Verify default positions per spec
    expect(map.get('home-checkin')).toMatchObject({ x: 0, y: 0, w: 4, h: 2 });
    expect(map.get('home-anniversary')).toMatchObject({ x: 4, y: 0, w: 2, h: 2 });
    expect(map.get('home-period')).toMatchObject({ x: 6, y: 0, w: 2, h: 2 });
    expect(map.get('home-today-task')).toMatchObject({ x: 8, y: 0, w: 4, h: 2 });
    expect(map.get('home-activity-heatmap')).toMatchObject({ x: 0, y: 2, w: 12, h: 2 });
    expect(map.get('home-lunaris')).toMatchObject({ x: 0, y: 4, w: 6, h: 2 });
    expect(map.get('home-hydration')).toMatchObject({ x: 6, y: 4, w: 4, h: 2 });
  });

  /* ── 8. No overlapping widgets ── */
  test('08-no-overlapping-widgets', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 900 });
    await page.goto('/');
    await page.waitForSelector('.hwg-grid', { timeout: 10000 });

    const overlap = await page.evaluate(() => {
      const cells = document.querySelectorAll('.hwg-grid [data-widget-id]');
      const rects: { id: string; left: number; top: number; right: number; bottom: number }[] = [];
      cells.forEach((el) => {
        const r = el.getBoundingClientRect();
        rects.push({ id: el.getAttribute('data-widget-id')!, left: r.left, top: r.top, right: r.right, bottom: r.bottom });
      });
      for (let i = 0; i < rects.length; i++) {
        for (let j = i + 1; j < rects.length; j++) {
          const a = rects[i], b = rects[j];
          if (!(a.right <= b.left || a.left >= b.right || a.bottom <= b.top || a.top >= b.bottom)) {
            return `${a.id} overlaps ${b.id}`;
          }
        }
      }
      return null;
    });
    expect(overlap).toBeNull();
  });

  /* ── 9. Reload preserves x/y/w/h ── */
  test('09-reload-preserves-coordinates', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 900 });
    await page.goto('/');
    await page.waitForSelector('.hwg-grid', { timeout: 10000 });

    // Move checkin to (8,4) via edit-mode drag
    await dragWidgetTo(page, 'home-checkin', 8, 4);

    const state1 = await getPlacements(page);
    const dt1 = state1.state.desktop;

    await page.reload();
    await page.waitForSelector('.hwg-grid', { timeout: 10000 });

    const state2 = await getPlacements(page);
    const dt2 = state2.state.desktop;

    for (const p1 of dt1) {
      const p2 = dt2.find((p: any) => p.widgetId === p1.widgetId);
      expect(p2).toBeDefined();
      expect(p2.x).toBe(p1.x);
      expect(p2.y).toBe(p1.y);
      expect(p2.w).toBe(p1.w);
      expect(p2.h).toBe(p1.h);
    }
  });

  /* ── 10. Edit mode: drag handle visible ── */
  test('10-edit-mode-drag-handle', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 900 });
    await page.goto('/');
    await page.waitForSelector('.hwg-grid', { timeout: 10000 });

    // Drag handle not visible before edit
    const handlesBefore = page.locator('.hwg-drag-handle');
    await expect(handlesBefore.first()).not.toBeVisible();

    // Enter edit mode
    await page.click('.hwg-edit-btn-v2');
    await page.waitForSelector('[data-home-edit-mode]', { timeout: 5000 });

    // Drag handles now visible
    await expect(handlesBefore.first()).toBeVisible();
  });

  /* ── 11. Size selector visible on selected widget ── */
  test('11-size-selector-on-selected', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 900 });
    await page.goto('/');
    await page.waitForSelector('.hwg-grid', { timeout: 10000 });

    await page.click('.hwg-edit-btn-v2');
    await page.waitForSelector('[data-home-edit-mode]', { timeout: 5000 });

    // No size selector before selecting
    const selBefore = page.locator('.hwg-size-sel');
    await expect(selBefore).toHaveCount(0);

    // Click a widget cell to select it
    await page.click('[data-widget-id="home-checkin"]');
    await page.waitForTimeout(200);

    // Size selector should appear (checkin has small/wide)
    const selAfter = page.locator('.hwg-size-sel');
    await expect(selAfter).toHaveCount(1);
  });

  /* ── 12. Hide widget via eye button ── */
  test('12-hide-widget', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 900 });
    await page.goto('/');
    await page.waitForSelector('.hwg-grid', { timeout: 10000 });

    await page.click('.hwg-edit-btn-v2');
    await page.waitForSelector('[data-home-edit-mode]', { timeout: 5000 });

    // Count visible widgets
    const countBefore = await page.locator('.hwg-grid [data-widget-id]:not(.hwg-dim-overlay)').count();

    // Click eye button on first widget
    const eyeBtn = page.locator('[data-widget-id="home-checkin"] .hwg-eye-btn');
    await eyeBtn.click();
    await page.waitForTimeout(300);

    const countAfter = await page.locator('.hwg-grid [data-widget-id]:not(.hwg-dim-overlay)').count();
    // The widget should still be in DOM (dim overlay) but might not be in the visible count
    // Let's check the store instead
    const state = await getPlacements(page);
    const checkin = state.state.desktop.find((p: any) => p.widgetId === 'home-checkin');
    expect(checkin.hidden).toBe(true);
  });

  /* ── 13. Reset layout restores defaults ── */
  test('13-reset-layout', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 900 });
    await page.goto('/');
    await page.waitForSelector('.hwg-grid', { timeout: 10000 });

    // Close the DailyTide floating window — it can overlay the toolbar buttons
    const dtClose = page.locator('.dt-dock-close[aria-label="關閉"]');
    await expect(dtClose).toBeVisible({ timeout: 8000 });
    await dtClose.click();
    await page.waitForTimeout(500);

    await page.click('.hwg-edit-btn-v2');
    await page.waitForSelector('[data-home-edit-mode]', { timeout: 5000 });

    // Hide a widget to change state
    const eyeBtn = page.locator('[data-widget-id="home-checkin"] .hwg-eye-btn');
    await eyeBtn.click();
    await page.waitForTimeout(400);

    // Reset
    const resetBtn = page.locator('.hwg-reset-btn');
    await expect(resetBtn).toBeVisible();
    await resetBtn.click();
    await page.waitForTimeout(300);

    const state = await getPlacements(page);
    const checkin = state.state.desktop.find((p: any) => p.widgetId === 'home-checkin');
    expect(checkin.hidden).toBe(false);
    expect(checkin.x).toBe(0);
    expect(checkin.y).toBe(0);
  });

  /* ── 14. V3 → V4 migration (order-based → coordinate-based) ── */
  test('14-v3-to-v4-migration', async ({ page }) => {
    // Seed v3 data
    await page.addInitScript(() => {
      const v3Data = {
        state: {
          desktop: [
            { widgetId: 'home-checkin', size: 'wide', order: 0, hidden: false },
            { widgetId: 'home-period', size: 'small', order: 1, hidden: false },
            { widgetId: 'home-today-task', size: 'wide', order: 2, hidden: false },
            { widgetId: 'home-anniversary', size: 'small', order: 3, hidden: false },
            { widgetId: 'home-lunaris', size: 'medium', order: 4, hidden: false },
            { widgetId: 'home-activity-heatmap', size: 'full', order: 5, hidden: false },
          ],
          tablet: [
            { widgetId: 'home-checkin', size: 'wide', order: 0, hidden: false },
            { widgetId: 'home-period', size: 'small', order: 1, hidden: false },
            { widgetId: 'home-today-task', size: 'wide', order: 2, hidden: false },
            { widgetId: 'home-anniversary', size: 'small', order: 3, hidden: false },
            { widgetId: 'home-lunaris', size: 'medium', order: 4, hidden: false },
            { widgetId: 'home-activity-heatmap', size: 'full', order: 5, hidden: false },
          ],
          mobile: [
            { widgetId: 'home-checkin', size: 'wide', order: 0, hidden: false },
            { widgetId: 'home-period', size: 'small', order: 1, hidden: false },
            { widgetId: 'home-today-task', size: 'wide', order: 2, hidden: false },
            { widgetId: 'home-anniversary', size: 'small', order: 3, hidden: false },
            { widgetId: 'home-lunaris', size: 'medium', order: 4, hidden: false },
            { widgetId: 'home-activity-heatmap', size: 'full', order: 5, hidden: false },
          ],
          version: 3,
          schemaVersion: 3,
          userEdited: false,
          updatedAt: new Date().toISOString(),
        },
        version: 3,
      };
      localStorage.setItem('lunartide-home-widget-layout-v1', JSON.stringify(v3Data));
    });

    await page.setViewportSize({ width: 1280, height: 900 });
    await page.goto('/');
    await page.waitForSelector('.hwg-grid', { timeout: 10000 });

    const state = await getPlacements(page);
    expect(state.state.schemaVersion).toBe(4);

    // Check that coordinates were generated
    const dt = state.state.desktop;
    for (const p of dt) {
      expect(typeof p.x).toBe('number');
      expect(typeof p.y).toBe('number');
      expect(typeof p.w).toBe('number');
      expect(typeof p.h).toBe('number');
      expect(p.x).toBeGreaterThanOrEqual(0);
      expect(p.y).toBeGreaterThanOrEqual(0);
    }
  });

  /* ── 15. Migration is idempotent ── */
  test('15-migration-idempotent', async ({ page }) => {
    await page.addInitScript(() => {
      const v3Data = {
        state: {
          desktop: [{ widgetId: 'home-checkin', size: 'wide', order: 0, hidden: false }],
          tablet: [{ widgetId: 'home-checkin', size: 'wide', order: 0, hidden: false }],
          mobile: [{ widgetId: 'home-checkin', size: 'wide', order: 0, hidden: false }],
          version: 3, schemaVersion: 3, userEdited: false, updatedAt: new Date().toISOString(),
        }, version: 3,
      };
      localStorage.setItem('lunartide-home-widget-layout-v1', JSON.stringify(v3Data));
    });

    await page.goto('/');
    await page.waitForSelector('.hwg-grid', { timeout: 10000 });

    const state1 = await getPlacements(page);

    await page.reload();
    await page.waitForSelector('.hwg-grid', { timeout: 10000 });

    const state2 = await getPlacements(page);

    // Coordinates should be identical after reload
    for (const p1 of state1.state.desktop) {
      const p2 = state2.state.desktop.find((p: any) => p.widgetId === p1.widgetId);
      expect(p2.x).toBe(p1.x);
      expect(p2.y).toBe(p1.y);
    }
  });

  /* ── 16. No console errors ── */
  test('16-no-console-errors', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 900 });
    await page.goto('/');
    await page.waitForSelector('.hwg-grid', { timeout: 10000 });

    // Enter and exit edit mode
    await page.click('.hwg-edit-btn-v2');
    await page.waitForSelector('[data-home-edit-mode]', { timeout: 5000 });
    await page.click('.hwg-done-btn');
    await page.waitForTimeout(500);

    expect(trackers.pageErrors).toEqual([]);
    expect(trackers.rejections).toEqual([]);

    // Filter out known non-critical console errors
    const realErrors = trackers.errors.filter(e =>
      !e.includes('favicon') &&
      !e.includes('404') &&
      !e.includes('getBoundingClientRect') &&
      !e.includes('net::ERR_')
    );
    expect(realErrors).toEqual([]);
  });

  /* ── 17. Presence Pill default center ── */
  test('17-presence-pill-default-center', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 900 });
    await page.goto('/');
    await page.waitForSelector('[data-testid="home-presence-pill"]', { timeout: 10000 });
    // Let CSS/fonts settle — the pill's auto-margin centering applies on layout settle
    await page.evaluate(() => (document as any).fonts?.ready);
    await page.waitForTimeout(1200);

    const pos = await page.evaluate(() => {
      const pill = document.querySelector('[data-testid="home-presence-pill"]')!;
      const zone = document.querySelector('[data-home-presence-pill]')!;
      const pr = pill.getBoundingClientRect();
      const zr = zone.getBoundingClientRect();
      return {
        anchor: zone.getAttribute('data-presence-anchor'),
        pillCenter: pr.x + pr.width / 2,
        zoneCenter: zr.x + zr.width / 2,
      };
    });
    expect(pos.anchor).toBe('center');
    // Default anchor 'center': pill horizontally centered within its zone
    expect(Math.abs(pos.pillCenter - pos.zoneCenter)).toBeLessThanOrEqual(20);
  });

  /* ── 18. Six editable widgets in grid ── */
  test('18-six-editable-widgets', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 900 });
    await page.goto('/');
    await page.waitForSelector('.hwg-grid', { timeout: 10000 });

    const widgetIds = await page.evaluate(() => {
      return Array.from(document.querySelectorAll('.hwg-grid [data-widget-id]')).map(el => el.getAttribute('data-widget-id'));
    });

    expect(widgetIds).toContain('home-checkin');
    expect(widgetIds).toContain('home-today-task');
    expect(widgetIds).toContain('home-anniversary');
    expect(widgetIds).toContain('home-lunaris');
    expect(widgetIds).toContain('home-period');
    expect(widgetIds).toContain('home-activity-heatmap');
    expect(widgetIds).toContain('home-hydration');
    expect(widgetIds).not.toContain('home-clock');
  });

  /* ── 19. Screen: desktop default layout ── */
  test('19-screenshot-desktop-default', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 900 });
    await page.goto('/');
    await page.waitForSelector('.hwg-grid', { timeout: 15000 });
    await page.waitForTimeout(1000);
    await page.screenshot({ path: 'e2e-screenshots/home-freeform-desktop-default.png', fullPage: true });
  });

  /* ── 20. Screen: desktop edit mode ── */
  test('20-screenshot-desktop-edit', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 900 });
    await page.goto('/');
    await page.waitForSelector('.hwg-grid', { timeout: 10000 });
    await page.click('.hwg-edit-btn-v2');
    await page.waitForSelector('[data-home-edit-mode]', { timeout: 5000 });
    await page.waitForTimeout(500);
    await page.screenshot({ path: 'e2e-screenshots/home-freeform-desktop-edit.png', fullPage: true });
  });

  /* ── 21. Screen: desktop with gaps ── */
  test('21-screenshot-desktop-with-gaps', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 900 });
    await page.goto('/');
    await page.waitForSelector('.hwg-grid', { timeout: 10000 });

    // The default layout already has gaps (right side of row 0 is empty with 6 cols available, row 1 is empty)
    await page.waitForTimeout(1000);
    await page.screenshot({ path: 'e2e-screenshots/home-freeform-desktop-with-gaps.png', fullPage: true });
  });

  /* ── 22. Screen: presence pill ── */
  test('22-screenshot-presence-pill', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 900 });
    await page.goto('/');
    await page.waitForSelector('[data-testid="home-presence-pill"]', { timeout: 10000 });
    await page.waitForTimeout(500);
    // Screenshot just the presence pill area
    const pill = page.locator('[data-home-presence-pill]');
    await pill.screenshot({ path: 'e2e-screenshots/home-presence-pill-left.png' });
  });

  /* ── 23. Screen: mobile view ── */
  test('23-screenshot-mobile', async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 900 });
    await page.goto('/');
    await page.waitForSelector('.hwg-grid', { timeout: 10000 });
    await page.waitForTimeout(1000);
    await page.screenshot({ path: 'e2e-screenshots/home-freeform-mobile.png', fullPage: true });
  });
});
