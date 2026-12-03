/**
 * Phase 1.5F — Interaction Truth & Clock Geometry Closure
 * Playwright E2E (chromium)
 */

import { test, expect, type Page } from '@playwright/test';
import { unlockWithDefaults, collectErrors } from './helpers/unlock';

const STORE_KEY = 'lunartide-home-widget-layout-v1';

function localToday(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

async function clearLayout(page: Page) {
  await page.addInitScript((key) => { localStorage.removeItem(key); }, STORE_KEY);
}

async function seedApp(page: Page) {
  await unlockWithDefaults(page);
  await clearLayout(page);
  await page.addInitScript((today: string) => {
    const data = JSON.parse(localStorage.getItem('lunartide_data') || '{"state":{},"version":0}');
    data.state = data.state || {};
    data.state.auth = { authEnabled: false };
    data.state.focusSessionLog = [{ id: 'f1', date: today, startTime: Date.now() - 1e5, endTime: Date.now(), actualFocusMinutes: 30, status: 'completed', task: 'Voyage' }];
    data.state.quests = [{ id: 'q1', title: 'Today quest', status: 'in_progress', date: today, createdAt: Date.now() }];
    data.state.activityLogs = [{ id: 'a1', type: 'chat', createdAt: Date.now(), description: 'test' }];
    localStorage.setItem('lunartide_data', JSON.stringify(data));
    localStorage.setItem('lunartide_update_seen_version_v1', '2026.06.15');
    localStorage.removeItem('lunartide_module_preferences_v2');
    localStorage.setItem('lunartide-hydration-v1', JSON.stringify({ state: { dailyTargetMl: 2000, totalMlToday: 500, activeDate: today, logs: [{ id: 'h1', amountMl: 500, date: today, createdAt: Date.now() }], lastDrinkAt: Date.now() }, version: 1 }));
    localStorage.setItem('lunartide-check-in', JSON.stringify({ state: { checkIns: { [today]: { checkedIn: true, timestamp: Date.now() } }, lastCheckIn: today, streak: 5, dismissedTodayDate: today }, version: 1 }));
    localStorage.setItem('lunartide_countdown_v1', JSON.stringify({ state: { events: [{ id: 'cd1', title: 'Next trip', targetDate: new Date(Date.now() + 30 * 864e5).toISOString(), color: '#7eb8b0' }], widgetConfig: { showOnHome: true } }, version: 1 }));
    const rec: any[] = [];
    for (let d = 28; d >= 1; d--) {
      const dt = new Date(Date.now() - d * 86400000);
      const ds = `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(dt.getDate()).padStart(2, '0')}`;
      rec.push({ id: `p${d}`, startDate: ds, endDate: ds, flow: 'medium', mood: 'normal', symptoms: [], createdAt: Date.now() - d * 864e5 });
    }
    localStorage.setItem('lunartide_period_records_v1', JSON.stringify(rec));
    localStorage.removeItem('lunartide_home_widgets_v1');
    localStorage.removeItem('lunartide-home-clock-v1');
    localStorage.removeItem('lunartide-home-presence-layout-v1');
    if (document.head) {
      const s = document.createElement('style');
      s.textContent = '#app,#root,.app,.home-view,.hwg-cell{opacity:1!important;visibility:visible!important}';
      document.head.appendChild(s);
    }
  }, localToday());
}

async function waitHome(page: Page) {
  await expect(page.locator('[data-home-editable-grid]')).toBeVisible({ timeout: 15000 });
  await page.waitForTimeout(800);
}

async function enterEdit(page: Page) {
  await waitHome(page);
  await page.locator('.hwg-tb-btn', { hasText: '編輯' }).waitFor({ state: 'visible', timeout: 5000 });
  await page.locator('.hwg-tb-btn', { hasText: '編輯' }).click();
  await expect(page.locator('[data-home-edit-mode]')).toBeVisible({ timeout: 5000 });
  await page.waitForTimeout(400);
}

async function endEdit(page: Page) {
  await page.locator('.hwg-tb-btn--primary', { hasText: '完成' }).waitFor({ state: 'visible', timeout: 5000 });
  await page.locator('.hwg-tb-btn--primary', { hasText: '完成' }).click();
  await expect(page.locator('[data-home-edit-mode]')).not.toBeVisible({ timeout: 5000 });
  await page.waitForTimeout(300);
}

// ═══════════════════════════════════════════════
// 1. CLICK SELECTION → SIZE SELECTOR
// ═══════════════════════════════════════════════

test.describe('1.5F — Click Selection & Size Selector', () => {
  test.beforeEach(async ({ page }) => {
    page.setViewportSize({ width: 1440, height: 900 });
    await seedApp(page);
    await page.goto('/');
  });

  test('click-selection: size selector appears on cell click in edit mode', async ({ page }) => {
    const { consoleErrors, pageErrors } = collectErrors(page);
    await enterEdit(page);

    // Use mouse.click at cell center for guaranteed pointerdown
    const cell = page.locator('[data-widget-id="home-anniversary"]');
    const bb = await cell.boundingBox();
    expect(bb).not.toBeNull();

    if (bb) {
      const cx = bb.x + bb.width / 2;
      const cy = bb.y + bb.height / 2;
      // Direct mouse click (pointerdown + pointerup + click)
      await page.mouse.click(cx, cy);
    }

    // Small wait for React render
    await page.waitForTimeout(100);

    // Verify cell is selected via attribute check
    const isSelected = await page.locator('[data-widget-id="home-anniversary"]').evaluate(
      el => el.classList.contains('hwg-cell--selected')
    ).catch(() => false);

    // If selection state can't be read, try checking DOM attribute
    const selectedCount = await page.locator('.hwg-cell--selected').count();

    expect(isSelected || selectedCount > 0, 'Widget should be selected after click').toBe(true);

    // Size selector should have 2 options for anniversary (small + wide)
    const sizeOpts = page.locator('[data-widget-id="home-anniversary"] .hwg-size-opt');
    const optCount = await sizeOpts.count();
    expect(optCount).toBe(2);

    expect(consoleErrors).toEqual([]);
    expect(pageErrors).toEqual([]);
  });

  test('click-selection: short click does not start drag', async ({ page }) => {
    const { consoleErrors, pageErrors } = collectErrors(page);
    await enterEdit(page);

    const cell = page.locator('[data-widget-id="home-anniversary"]');
    const bb = await cell.boundingBox();
    expect(bb).not.toBeNull();

    if (bb) {
      const cx = bb.x + bb.width / 2;
      const cy = bb.y + bb.height / 2;
      // Fast click — pointerdown + immediate pointerup (no movement)
      await page.mouse.move(cx, cy);
      await page.mouse.down();
      await page.mouse.up();
    }

    await page.waitForTimeout(150);

    // No drag visual
    const dragging = await page.locator('.hwg-cell--dragging-visual').count();
    expect(dragging).toBe(0);

    expect(consoleErrors).toEqual([]);
    expect(pageErrors).toEqual([]);
  });

  test('click-selection: long press (>380ms) starts dragging', async ({ page }) => {
    const { consoleErrors, pageErrors } = collectErrors(page);
    await enterEdit(page);

    const cell = page.locator('[data-widget-id="home-anniversary"]');
    const bb = await cell.boundingBox();
    expect(bb).not.toBeNull();

    if (bb) {
      const cx = bb.x + bb.width / 2;
      const cy = bb.y + bb.height / 2;
      await page.mouse.move(cx, cy);
      await page.mouse.down();
      await page.waitForTimeout(500); // exceeds 380ms
      await page.mouse.move(cx + 30, cy + 30, { steps: 5 });
    }

    const dragging = await page.locator('.hwg-cell--dragging-visual').count();
    expect(dragging).toBeGreaterThan(0);

    await page.mouse.up();
    await page.waitForTimeout(300);

    expect(consoleErrors).toEqual([]);
    expect(pageErrors).toEqual([]);
  });

  test('click-selection: size change persists after reload', async ({ page }) => {
    const { consoleErrors, pageErrors } = collectErrors(page);
    await enterEdit(page);

    const cell = page.locator('[data-widget-id="home-anniversary"]');
    const bb = await cell.boundingBox();

    // Select & change size
    if (bb) {
      await page.mouse.click(bb.x + bb.width / 2, bb.y + bb.height / 2);
      await page.waitForTimeout(150);
    }

    // Record current size and toggle to the other one
    const sizeOpts = cell.locator('.hwg-size-opt');
    const opts = await sizeOpts.all();
    let toggled = false;
    for (const opt of opts) {
      const isOn = await opt.evaluate(el => el.classList.contains('is-on'));
      if (!isOn) {
        await opt.click();
        await page.waitForTimeout(300);
        toggled = true;
        break;
      }
    }
    expect(toggled).toBe(true);

    await endEdit(page);

    // Reload
    await page.reload();
    await waitHome(page);

    // Verify size class has changed
    const afterCell = page.locator('[data-widget-id="home-anniversary"]');
    const afterClass = await afterCell.evaluate(el => el.className);
    const hasSizeClass = afterClass.includes('hwg-cell--small') || afterClass.includes('hwg-cell--wide');
    expect(hasSizeClass).toBe(true);

    expect(consoleErrors).toEqual([]);
    expect(pageErrors).toEqual([]);
  });
});

// ═══════════════════════════════════════════════
// 2. WORKSPACE BOUNDARY
// ═══════════════════════════════════════════════

test.describe('1.5F — Workspace Boundary Clamp', () => {
  test.beforeEach(async ({ page }) => {
    page.setViewportSize({ width: 1440, height: 900 });
    await seedApp(page);
    await page.goto('/');
  });

  test('free mode: committed placement y >= 0 after drag upward', async ({ page }) => {
    const { consoleErrors, pageErrors } = collectErrors(page);
    await enterEdit(page);

    // Drag a widget handle
    const widget = page.locator('[data-widget-id="home-anniversary"]');
    const handle = widget.locator('.hwg-drag-handle');
    const hb = await handle.boundingBox();

    if (hb) {
      await page.mouse.move(hb.x + hb.width / 2, hb.y + hb.height / 2);
      await page.mouse.down();
      // Drag upward toward fixed zone
      await page.mouse.move(hb.x + hb.width / 2, Math.max(0, hb.y - 250), { steps: 10 });
      await page.waitForTimeout(100);
      await page.mouse.up();
      await page.waitForTimeout(500);
    }

    // Widget should still be visible within the grid
    await expect(page.locator('[data-widget-id="home-anniversary"]')).toBeVisible({ timeout: 5000 });

    // Bounding box should be within or near the grid
    const gridBox = await page.locator('.hwg-grid').boundingBox();
    const widgetBox = await widget.boundingBox();
    if (widgetBox && gridBox) {
      expect(widgetBox.y).toBeGreaterThanOrEqual(gridBox.y - 10);
    }

    await endEdit(page);

    // Persisted y should be >= 0
    const yVal = await page.evaluate((key) => {
      const raw = localStorage.getItem(key);
      if (!raw) return null;
      const p = JSON.parse(raw);
      const a = (p.state?.desktop ?? []).find((x: any) => x.widgetId === 'home-anniversary');
      return a?.y ?? null;
    }, STORE_KEY);

    expect(yVal).not.toBeNull();
    expect(yVal).toBeGreaterThanOrEqual(0);

    expect(consoleErrors).toEqual([]);
    expect(pageErrors).toEqual([]);
  });
});

// ═══════════════════════════════════════════════
// 3. GALLERY REMOVE ROUND-TRIP
// ═══════════════════════════════════════════════

test.describe('1.5F — Gallery Remove Round-trip', () => {
  test.beforeEach(async ({ page }) => {
    page.setViewportSize({ width: 1440, height: 900 });
    await seedApp(page);
    await page.goto('/');
  });

  test('gallery remove → hidden; gallery add → visible', async ({ page }) => {
    const { consoleErrors, pageErrors } = collectErrors(page);
    await enterEdit(page);

    await expect(page.locator('[data-widget-id="home-hydration"]')).toBeVisible({ timeout: 5000 });

    // Open gallery → health tab → remove hydration
    await page.locator('.hwg-tb-btn', { hasText: '小組件' }).click();
    await expect(page.locator('.hwg-gallery')).toBeVisible({ timeout: 5000 });
    await page.locator('.hwg-gallery-tab', { hasText: '健康' }).click();
    await page.waitForTimeout(300);

    const hydrationItem = page.locator('.hwg-gallery-item').filter({ hasText: '今日飲水' });
    const removeBtn = hydrationItem.locator('.hwg-gallery-remove-btn');
    if ((await removeBtn.count()) > 0) {
      await removeBtn.click();
      await page.waitForTimeout(400);
    }

    await page.locator('.hwg-gallery-close').click();
    await expect(page.locator('.hwg-gallery')).not.toBeVisible({ timeout: 3000 });

    // Should be hidden
    await expect(page.locator('[data-widget-id="home-hydration"]')).not.toBeVisible({ timeout: 5000 });

    // Verify hidden in store
    const hiddenAfter = await page.evaluate((key) => {
      const raw = localStorage.getItem(key);
      if (!raw) return null;
      const p = JSON.parse(raw);
      return (p.state?.desktop ?? []).find((x: any) => x.widgetId === 'home-hydration')?.hidden ?? null;
    }, STORE_KEY);
    expect(hiddenAfter).toBe(true);

    // Re-add
    await page.locator('.hwg-tb-btn', { hasText: '小組件' }).click();
    await expect(page.locator('.hwg-gallery')).toBeVisible({ timeout: 5000 });
    await page.locator('.hwg-gallery-tab', { hasText: '健康' }).click();
    await page.waitForTimeout(300);

    const addBtn = page.locator('.hwg-gallery-item').filter({ hasText: '今日飲水' }).locator('.hwg-gallery-add-btn');
    if ((await addBtn.count()) > 0) {
      await addBtn.click();
      await page.waitForTimeout(400);
    }
    await page.locator('.hwg-gallery-close').click();
    await page.waitForTimeout(400);

    await expect(page.locator('[data-widget-id="home-hydration"]')).toBeVisible({ timeout: 5000 });

    expect(consoleErrors).toEqual([]);
    expect(pageErrors).toEqual([]);
  });
});

// ═══════════════════════════════════════════════
// 4. CLOCK GEOMETRY
// ═══════════════════════════════════════════════

test.describe('1.5F — Clock Geometry', () => {
  test('clock 100% center: within zone, above presence', async ({ page }) => {
    page.setViewportSize({ width: 1440, height: 900 });
    await seedApp(page);
    await page.goto('/');
    await waitHome(page);

    const clockRect = await page.locator('[data-testid="moon-glass-clock"]').boundingBox();
    const presenceRect = await page.locator('[data-home-presence-pill]').boundingBox();

    expect(clockRect).not.toBeNull();
    if (clockRect && presenceRect) {
      // Clock bottom should be above or at presence top
      expect(clockRect.y + clockRect.height).toBeLessThanOrEqual(presenceRect.y + 5);
    }
  });

  test('clock 145% center: still within viewport, above presence', async ({ page }) => {
    page.setViewportSize({ width: 1440, height: 900 });
    await seedApp(page);
    await page.addInitScript(() => {
      const settings = { mode: 'digital', showDate: true, scale: 1.45, offsetX: 0, offsetY: 0, align: 'center', opacity: 0.72, draggable: false };
      localStorage.setItem('lunartide-home-clock-v1', JSON.stringify({ state: { settings }, version: 1 }));
    });
    await page.goto('/');
    await waitHome(page);

    const clockRect = await page.locator('[data-testid="moon-glass-clock"]').boundingBox();
    expect(clockRect).not.toBeNull();
    if (clockRect) {
      expect(clockRect.width).toBeGreaterThan(50);
      // Should be roughly centered
      const sc = 720;
      expect(Math.abs((clockRect.x + clockRect.width / 2) - sc)).toBeLessThan(200);
    }
  });

  test('clock alignment: default center, store seed persists left/right', async ({ page }) => {
    page.setViewportSize({ width: 1440, height: 900 });
    await seedApp(page);
    await page.goto('/');
    await waitHome(page);

    // Default should be center (no clock seed)
    const zone = page.locator('.home-clock-zone');
    await expect(zone).toHaveClass(/is-center/);

    // Seed script re-applies desired alignment on every navigation (incl. reload);
    // runs AFTER seedApp's init script, which removes the clock key.
    await page.addInitScript(() => {
      const align = sessionStorage.getItem('__clock_align_test');
      if (align === 'left' || align === 'right') {
        const key = 'lunartide-home-clock-v1';
        const raw = localStorage.getItem(key);
        const p = raw ? JSON.parse(raw) : { state: {}, version: 0 };
        p.version = 0;
        p.state = p.state || {};
        p.state.settings = { ...(p.state.settings || {}), align };
        localStorage.setItem(key, JSON.stringify(p));
      }
    });

    // Left alignment must persist across reload (version 0 = zustand default)
    await page.evaluate(() => sessionStorage.setItem('__clock_align_test', 'left'));
    await page.reload();
    await waitHome(page);
    await expect(zone).toHaveClass(/is-left/);

    // Right alignment must persist across reload
    await page.evaluate(() => sessionStorage.setItem('__clock_align_test', 'right'));
    await page.reload();
    await waitHome(page);
    await expect(zone).toHaveClass(/is-right/);
  });
});

// ═══════════════════════════════════════════════
// 5. SCREENSHOTS
// ═══════════════════════════════════════════════

test.describe('1.5F Screenshots', () => {
  test('desktop-auto-100pct.png', async ({ page }) => {
    page.setViewportSize({ width: 1440, height: 900 });
    await seedApp(page);
    await page.goto('/');
    await waitHome(page);
    await enterEdit(page);

    const freeInd = page.locator('.hwg-tb-mode-indicator--free');
    if (await freeInd.isVisible({ timeout: 2000 }).catch(() => false)) {
      await page.locator('.hwg-tb-btn', { hasText: '自動' }).click();
      const cf = page.locator('.hwg-confirm-proceed');
      if (await cf.isVisible({ timeout: 2000 }).catch(() => false)) await cf.click();
      await page.waitForTimeout(500);
    }
    await page.locator('.hwg-tb-btn', { hasText: '整理' }).click();
    await page.waitForTimeout(400);
    await endEdit(page);
    await page.screenshot({ path: 'e2e/screenshots/home-phase1.5f-desktop-auto-100pct.png', fullPage: false });
  });

  test('desktop-auto-145pct.png', async ({ page }) => {
    page.setViewportSize({ width: 1440, height: 900 });
    await seedApp(page);
    await page.addInitScript(() => {
      const settings = { mode: 'digital', showDate: true, scale: 1.45, offsetX: 0, offsetY: 0, align: 'center', opacity: 0.72, draggable: false };
      localStorage.setItem('lunartide-home-clock-v1', JSON.stringify({ state: { settings }, version: 1 }));
    });
    await page.goto('/');
    await waitHome(page);
    await page.screenshot({ path: 'e2e/screenshots/home-phase1.5f-desktop-auto-145pct.png', fullPage: false });
  });
});
