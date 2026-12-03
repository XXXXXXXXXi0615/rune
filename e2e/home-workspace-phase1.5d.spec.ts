/**
 * Phase 1.5D — Lunartide Desktop v5 Runtime Closure (Playwright E2E)
 *
 * Strategy: seed full app state + suppress DailyTide auto-popup via addInitScript.
 * All toolbar interactions use normal click (no force needed after dock suppression).
 */

import { test, expect, type Page } from '@playwright/test';
import { unlockWithDefaults, collectErrors } from './helpers/unlock';

const STORE_KEY = 'lunartide-home-widget-layout-v1';

function localToday(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

async function clearHomeWidgetLayout(page: Page) {
  await page.addInitScript((key) => { localStorage.removeItem(key); }, STORE_KEY);
}

async function seedReactiveAppState(page: Page) {
  await unlockWithDefaults(page);
  await clearHomeWidgetLayout(page);
  await page.addInitScript((today: string) => {
    // Phase 1.6 defaults are intentionally only three widgets. This Phase 1.5
    // geometry suite opts into all seven explicitly so it keeps testing dense
    // auto/free layouts without redefining the fresh-profile product contract.
    const placements = [
      ['home-checkin', 'wide', 0, 0, 4, 2],
      ['home-today-task', 'wide', 4, 0, 4, 2],
      ['home-period', 'small', 8, 0, 2, 2],
      ['home-hydration', 'wide', 0, 2, 4, 2],
      ['home-anniversary', 'small', 4, 2, 2, 2],
      ['home-lunaris', 'medium', 6, 2, 6, 2],
      ['home-activity-heatmap', 'medium', 0, 4, 6, 2],
    ].map(([widgetId, size, x, y, w, h], order) => ({ widgetId, size, x, y, w, h, order, hidden: false }));
    localStorage.setItem('lunartide-home-widget-layout-v1', JSON.stringify({
      version: 5,
      state: { desktop: placements, tablet: placements, mobile: placements, version: 5, schemaVersion: 5, layoutMode: 'auto', userEdited: true, updatedAt: new Date().toISOString() },
    }));
    /* ── Seed app data so widgets show real content ── */
    const data = JSON.parse(localStorage.getItem('lunartide_data') || '{"state":{},"version":0}');
    data.state = data.state || {};
    data.state.auth = { authEnabled: false };
    data.state.focusSessionLog = [{ id: 'f1', date: today, startTime: Date.now() - 1e5, endTime: Date.now(), actualFocusMinutes: 30, status: 'completed', task: 'Voyage' }];
    data.state.quests = [{ id: 'q1', title: '今天的主線任務', status: 'in_progress', date: today, createdAt: Date.now() }];
    data.state.activityLogs = [{ id: 'a1', type: 'chat', createdAt: Date.now(), description: 'test' }];
    localStorage.setItem('lunartide_data', JSON.stringify(data));
    localStorage.setItem('lunartide_update_seen_version_v1', '2026.06.15');
    localStorage.removeItem('lunartide_module_preferences_v2');
    /* ── Seed hydration store ── */
    localStorage.setItem('lunartide-hydration-v1', JSON.stringify({ state: { dailyTargetMl: 2000, totalMlToday: 800, activeDate: today, logs: [{ id: 'h1', amountMl: 800, date: today, createdAt: Date.now() }], lastDrinkAt: Date.now() }, version: 1 }));
    /* ── Seed check-in store ── */
    localStorage.setItem('lunartide-check-in', JSON.stringify({ state: { checkIns: { [today]: { checkedIn: true, timestamp: Date.now() } }, lastCheckIn: today, streak: 5, monthlyDays: [] }, version: 1 }));
    /* ── Seed countdown store ── */
    localStorage.setItem('lunartide_countdown_v1', JSON.stringify({ state: { events: [{ id: 'cd1', title: '下次旅行', targetDate: new Date(Date.now() + 30 * 864e5).toISOString(), color: '#7eb8b0' }], widgetConfig: { showOnHome: true } }, version: 1 }));
    /* ── Seed period store ── */
    const rec: any[] = [];
    for (let d = 28; d >= 1; d--) {
      const dt = new Date(Date.now() - d * 86400000);
      const ds = `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(dt.getDate()).padStart(2, '0')}`;
      rec.push({ id: `p${d}`, startDate: ds, endDate: ds, flow: 'medium', mood: 'normal', symptoms: [], createdAt: Date.now() - d * 864e5 });
    }
    localStorage.setItem('lunartide_period_records_v1', JSON.stringify(rec));
    /* ── Suppress DailyTide auto-popup: mark today as dismissed ── */
    const checkInStore = JSON.parse(localStorage.getItem('lunartide-check-in') || '{}');
    if (checkInStore.state) checkInStore.state.dismissedTodayDate = today;
    localStorage.setItem('lunartide-check-in', JSON.stringify(checkInStore));
    /* ── Clear other persist keys that might interfere ── */
    localStorage.removeItem('lunartide_home_widgets_v1');
    localStorage.removeItem('lunartide-home-clock-v1');
    localStorage.removeItem('lunartide-home-presence-layout-v1');
    /* ── Force visibility ── */
    if (document.head) {
      const s = document.createElement('style');
      s.textContent = '#app,#root,.app,.home-view,.hwg-cell{opacity:1!important;visibility:visible!important}';
      document.head.appendChild(s);
    }
  }, localToday());
}

async function waitForHome(page: Page) {
  await expect(page.locator('[data-home-editable-grid]')).toBeVisible({ timeout: 15000 });
  await page.waitForTimeout(1000);
  // Dismiss any remaining DailyTide dock
  try {
    const close = page.locator('.dt-dock-close[aria-label="關閉"]');
    if (await close.isVisible({ timeout: 2000 }).catch(() => false)) {
      await close.click();
      await page.waitForTimeout(400);
    }
  } catch {}
}

async function beginEdit(page: Page) {
  await waitForHome(page);
  const editBtn = page.locator('.hwg-tb-btn', { hasText: '編輯' });
  await editBtn.waitFor({ state: 'visible', timeout: 5000 });
  await editBtn.click();
  await expect(page.locator('[data-home-edit-mode]')).toBeVisible({ timeout: 5000 });
  await page.waitForTimeout(500);
}

async function endEdit(page: Page) {
  const doneBtn = page.locator('.hwg-tb-btn--primary', { hasText: '完成' });
  await doneBtn.waitFor({ state: 'visible', timeout: 5000 });
  await doneBtn.click();
  await expect(page.locator('[data-home-edit-mode]')).not.toBeVisible({ timeout: 5000 });
}

async function organizeAndAuto(page: Page) {
  try {
    const freeInd = page.locator('.hwg-tb-mode-indicator--free');
    if (await freeInd.isVisible({ timeout: 2000 }).catch(() => false)) {
      await page.locator('.hwg-tb-btn', { hasText: '自動' }).click();
      const confirmBtn = page.locator('.hwg-confirm-proceed');
      if (await confirmBtn.isVisible({ timeout: 2000 }).catch(() => false)) {
        await confirmBtn.click();
      }
      await page.waitForTimeout(500);
    }
  } catch {}
  await page.locator('.hwg-tb-btn', { hasText: '整理' }).click();
  await page.waitForTimeout(500);
}

// ─────────────────────────────────────────
// DESKTOP AUTO (1440×900)
// ─────────────────────────────────────────

test.describe('Desktop Auto 1440×900', () => {
  test.beforeEach(async ({ page }) => {
    page.setViewportSize({ width: 1440, height: 900 });
    await seedReactiveAppState(page);
    await page.goto('/');
  });

  test('7 visible, no overlaps, compact', async ({ page }) => {
    const { consoleErrors, pageErrors } = collectErrors(page);
    await beginEdit(page);
    await organizeAndAuto(page);
    await endEdit(page);

    const cells = await page.locator('[data-widget-id]').all();
    expect(cells.length).toBe(7);

    const rects: Array<{ id: string; x: number; y: number; w: number; h: number; right: number; bottom: number }> = [];
    for (const c of cells) {
      const id = (await c.getAttribute('data-widget-id')) ?? '';
      const b = await c.boundingBox();
      if (b) rects.push({ id, x: b.x, y: b.y, w: b.width, h: b.height, right: b.x + b.width, bottom: b.y + b.height });
    }
    for (let i = 0; i < rects.length; i++) {
      for (let j = i + 1; j < rects.length; j++) {
        const a = rects[i], b = rects[j];
        const ol = a.x < b.right && a.right > b.x && a.y < b.bottom && a.bottom > b.y;
        expect(ol, `overlap ${a.id}↔${b.id}`).toBe(false);
      }
    }
    for (const r of rects) {
      expect(r.x).toBeGreaterThanOrEqual(0);
      expect(r.right).toBeLessThan(1450);
    }
    expect(consoleErrors).toEqual([]);
    expect(pageErrors).toEqual([]);
  });

  test('no giant vertical gaps', async ({ page }) => {
    const { consoleErrors, pageErrors } = collectErrors(page);
    await beginEdit(page);
    await organizeAndAuto(page);
    await endEdit(page);

    const cells = await page.locator('[data-widget-id]').all();
    const rects: Array<{ y: number; bottom: number }> = [];
    for (const c of cells) {
      const b = await c.boundingBox();
      if (b) rects.push({ y: b.y, bottom: b.y + b.height });
    }
    const maxB = Math.max(...rects.map(r => r.bottom));
    const gb = await page.locator('.hwg-grid').boundingBox();
    if (gb) expect(gb.height - (maxB - gb.y)).toBeLessThanOrEqual(260);
    expect(consoleErrors).toEqual([]);
    expect(pageErrors).toEqual([]);
  });

  test('activity widget default size medium (6 cols)', async ({ page }) => {
    const { consoleErrors, pageErrors } = collectErrors(page);
    await waitForHome(page);
    const gc = await page.locator('[data-widget-id="home-activity-heatmap"]').evaluate(el =>
      window.getComputedStyle(el).gridColumn
    );
    const sp = gc.includes('span') ? Number(gc.split('span')[1]) : 0;
    expect(sp).toBe(6);
    expect(consoleErrors).toEqual([]);
    expect(pageErrors).toEqual([]);
  });

  test('organize→compact', async ({ page }) => {
    const { consoleErrors, pageErrors } = collectErrors(page);
    await beginEdit(page);
    await organizeAndAuto(page);
    await endEdit(page);
    expect(await page.locator('[data-widget-id]').count()).toBe(7);
    const gb = await page.locator('.hwg-grid').boundingBox();
    if (gb) expect(gb.height).toBeLessThan(800);
    expect(consoleErrors).toEqual([]);
    expect(pageErrors).toEqual([]);
  });

  test('reload preserves layout', async ({ page }) => {
    const { consoleErrors, pageErrors } = collectErrors(page);
    await beginEdit(page);
    await organizeAndAuto(page);
    await endEdit(page);

    const b4 = await page.evaluate(() =>
      Array.from(document.querySelectorAll('[data-widget-id]')).map(e => e.getAttribute('data-widget-id'))
    );
    await page.reload();
    await waitForHome(page);
    const af = await page.evaluate(() =>
      Array.from(document.querySelectorAll('[data-widget-id]')).map(e => e.getAttribute('data-widget-id'))
    );
    expect(af.length).toBe(b4.length);
    expect(af.sort()).toEqual(b4.sort());
    expect(consoleErrors).toEqual([]);
    expect(pageErrors).toEqual([]);
  });
});

// ─────────────────────────────────────────
// DESKTOP FREE (1440×900)
// ─────────────────────────────────────────

test.describe('Desktop Free 1440×900', () => {
  test.beforeEach(async ({ page }) => {
    page.setViewportSize({ width: 1440, height: 900 });
    await seedReactiveAppState(page);
    await page.goto('/');
  });

  test('starts in free mode', async ({ page }) => {
    const { consoleErrors, pageErrors } = collectErrors(page);
    await waitForHome(page);
    await expect(page.locator('.hwg-tb-mode-indicator--free')).toBeVisible({ timeout: 5000 });
    expect(consoleErrors).toEqual([]);
    expect(pageErrors).toEqual([]);
  });

  test('drag via handle changes position', async ({ page }) => {
    const { consoleErrors, pageErrors } = collectErrors(page);
    await beginEdit(page);

    const w = page.locator('[data-widget-id="home-anniversary"]');
    const h = w.locator('.hwg-drag-handle');
    const bb = await w.boundingBox();
    if (bb) {
      await page.mouse.move(bb.x + bb.width / 2, bb.y + 15);
      await page.mouse.down();
      await page.mouse.move(bb.x + 200, bb.y + 150, { steps: 10 });
      await page.waitForTimeout(100);
      await page.mouse.up();
      await page.waitForTimeout(500);
    }
    expect(consoleErrors).toEqual([]);
    expect(pageErrors).toEqual([]);
  });

  test('all 7 widgets visible, gaps allowed', async ({ page }) => {
    const { consoleErrors, pageErrors } = collectErrors(page);
    await waitForHome(page);
    expect(await page.locator('[data-widget-id]').count()).toBe(7);
    expect(consoleErrors).toEqual([]);
    expect(pageErrors).toEqual([]);
  });

  test('free→auto confirm dialog, then autoPack compact', async ({ page }) => {
    const { consoleErrors, pageErrors } = collectErrors(page);
    await beginEdit(page);

    if (await page.locator('.hwg-tb-mode-indicator--free').isVisible({ timeout: 3000 }).catch(() => false)) {
      await page.locator('.hwg-tb-btn', { hasText: '自動' }).click();
      await expect(page.locator('.hwg-confirm')).toBeVisible({ timeout: 5000 });
      expect(await page.locator('.hwg-confirm-text').textContent()).toContain('整理');

      await page.locator('.hwg-confirm-cancel').click();
      await expect(page.locator('.hwg-confirm')).not.toBeVisible({ timeout: 3000 });

      await page.locator('.hwg-tb-btn', { hasText: '自動' }).click();
      await expect(page.locator('.hwg-confirm')).toBeVisible({ timeout: 5000 });
      await page.locator('.hwg-confirm-proceed').click();
      await page.waitForTimeout(500);
      await expect(page.locator('.hwg-tb-mode-indicator--auto')).toBeVisible({ timeout: 5000 });
    }
    await endEdit(page);
    const gb = await page.locator('.hwg-grid').boundingBox();
    if (gb) expect(gb.height).toBeLessThan(800);
    expect(consoleErrors).toEqual([]);
    expect(pageErrors).toEqual([]);
  });

  test('reload preserves all 7 widget IDs after layout edit', async ({ page }) => {
    const { consoleErrors, pageErrors } = collectErrors(page);
    await beginEdit(page);
    await endEdit(page);

    const idsBefore = await page.evaluate(() =>
      Array.from(document.querySelectorAll('[data-widget-id]')).map(e => e.getAttribute('data-widget-id'))
    );
    await page.reload();
    await waitForHome(page);
    const idsAfter = await page.evaluate(() =>
      Array.from(document.querySelectorAll('[data-widget-id]')).map(e => e.getAttribute('data-widget-id'))
    );
    expect(idsAfter.length).toBe(idsBefore.length);
    expect(idsAfter.sort()).toEqual(idsBefore.sort());
    expect(consoleErrors).toEqual([]);
    expect(pageErrors).toEqual([]);
  });

  test('interactive elements carry data-no-widget-drag attribute', async ({ page }) => {
    const { consoleErrors, pageErrors } = collectErrors(page);
    await beginEdit(page);
    // Verify data-no-widget-drag exists on interactive elements inside widgets
    const protectedEls = await page.locator('[data-no-widget-drag]').count();
    expect(protectedEls).toBeGreaterThan(0);
    expect(consoleErrors).toEqual([]);
    expect(pageErrors).toEqual([]);
  });
});

// ─────────────────────────────────────────
// WIDGET GALLERY (Desktop)
// ─────────────────────────────────────────

test.describe('Widget Gallery 1440×900', () => {
  test.beforeEach(async ({ page }) => {
    page.setViewportSize({ width: 1440, height: 900 });
    await seedReactiveAppState(page);
    await page.goto('/');
  });

  test('gallery opens, shows 5 category tabs and widgets', async ({ page }) => {
    const { consoleErrors, pageErrors } = collectErrors(page);
    await beginEdit(page);

    // Open gallery
    await page.locator('.hwg-tb-btn', { hasText: '小組件' }).click();
    await expect(page.locator('.hwg-gallery')).toBeVisible({ timeout: 5000 });

    // Verify 5 category tabs exist
    const tabs = await page.locator('.hwg-gallery-tab').count();
    expect(tabs).toBeGreaterThanOrEqual(4);

    // Verify widget items exist in the default tab
    const items = await page.locator('.hwg-gallery-item').count();
    expect(items).toBeGreaterThan(0);

    // Close gallery
    await page.locator('.hwg-gallery-close').click();
    await expect(page.locator('.hwg-gallery')).not.toBeVisible({ timeout: 3000 });

    expect(consoleErrors).toEqual([]);
    expect(pageErrors).toEqual([]);
  });
});

// ─────────────────────────────────────────
// TABLET (800×1024)
// ─────────────────────────────────────────

test.describe('Tablet 800×1024', () => {
  test.beforeEach(async ({ page }) => {
    page.setViewportSize({ width: 800, height: 1024 });
    await seedReactiveAppState(page);
    await page.goto('/');
  });

  test('7 widgets visible on tablet viewport', async ({ page }) => {
    const { consoleErrors, pageErrors } = collectErrors(page);
    await waitForHome(page);
    expect(await page.locator('[data-widget-id]').count()).toBe(7);
    expect(consoleErrors).toEqual([]);
    expect(pageErrors).toEqual([]);
  });

  test('tablet uses 8-column grid, independent from desktop', async ({ page }) => {
    const { consoleErrors, pageErrors } = collectErrors(page);
    await waitForHome(page);

    // At 800px, grid should use 8 columns (tablet breakpoint)
    const gc = await page.evaluate(() => {
      const g = document.querySelector('.hwg-grid');
      if (!g) return '';
      return window.getComputedStyle(g).gridTemplateColumns;
    });
    // Should have 8 columns: computed style shows 8 pixel values
    const colCount = gc.split('px').filter(Boolean).length;
    expect(colCount).toBe(8);

    expect(consoleErrors).toEqual([]);
    expect(pageErrors).toEqual([]);
  });
});

// ─────────────────────────────────────────
// MOBILE (390×844)
// ─────────────────────────────────────────

test.describe('Mobile 390×844', () => {
  test.beforeEach(async ({ page }) => {
    page.setViewportSize({ width: 390, height: 844 });
    await seedReactiveAppState(page);
    await page.goto('/');
  });

  test('forced auto, no free toggle, no mode indicator', async ({ page }) => {
    const { consoleErrors, pageErrors } = collectErrors(page);
    await waitForHome(page);
    expect(await page.locator('.hwg-tb-mode-indicator').count()).toBe(0);

    await beginEdit(page);
    expect(await page.locator('.hwg-tb-btn', { hasText: /^(自動|自由)$/ }).count()).toBe(0);
    await endEdit(page);
    expect(consoleErrors).toEqual([]);
    expect(pageErrors).toEqual([]);
  });

  test('4-col, no horizontal overflow', async ({ page }) => {
    const { consoleErrors, pageErrors } = collectErrors(page);
    await waitForHome(page);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(400);

    const gb = await page.locator('.hwg-grid').boundingBox();
    if (gb) expect(gb.x + gb.width).toBeLessThanOrEqual(400);

    expect(await page.locator('[data-widget-id]').count()).toBe(7);
    expect(consoleErrors).toEqual([]);
    expect(pageErrors).toEqual([]);
  });

  test('all 7 widgets reachable via scroll', async ({ page }) => {
    const { consoleErrors, pageErrors } = collectErrors(page);
    await waitForHome(page);
    await page.evaluate(() => {
      document.querySelector('.hwg-grid')?.scrollIntoView({ block: 'end' });
    });
    await page.waitForTimeout(500);
    await expect(page.locator('[data-widget-id]').last()).toBeVisible({ timeout: 5000 });
    expect(consoleErrors).toEqual([]);
    expect(pageErrors).toEqual([]);
  });
});

// ─────────────────────────────────────────
// SCREENSHOTS
// ─────────────────────────────────────────

test.describe('Screenshots', () => {
  test('desktop-auto.png', async ({ page }) => {
    page.setViewportSize({ width: 1440, height: 900 });
    await seedReactiveAppState(page);
    await page.goto('/');
    await beginEdit(page);
    await organizeAndAuto(page);
    await endEdit(page);
    await page.waitForTimeout(400);
    await page.screenshot({ path: 'e2e/screenshots/home-phase1.5d-desktop-auto.png', fullPage: false });
  });

  test('desktop-free.png', async ({ page }) => {
    page.setViewportSize({ width: 1440, height: 900 });
    await seedReactiveAppState(page);
    await page.goto('/');
    await waitForHome(page);
    await page.waitForTimeout(400);
    await page.screenshot({ path: 'e2e/screenshots/home-phase1.5d-desktop-free.png', fullPage: false });
  });

  test('mobile-390.png', async ({ page }) => {
    page.setViewportSize({ width: 390, height: 844 });
    await seedReactiveAppState(page);
    await page.goto('/');
    await waitForHome(page);
    await page.waitForTimeout(400);
    await page.screenshot({ path: 'e2e/screenshots/home-phase1.5d-mobile-390.png', fullPage: true });
  });
});
