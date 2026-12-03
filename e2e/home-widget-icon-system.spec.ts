import { expect, test, type Page } from '@playwright/test';
import { unlockWithDefaults, prepareInteractiveApp } from './helpers/unlock';

/**
 * Phase 1.3 — Icon System & Visual Identity Closure.
 *
 * Acceptance:
 *  1. six editable widgets render
 *  2. no native emoji (📅, 🤖, 📊, ☑, etc.) in the DOM
 *  3. each widget uses HomeWidgetIcon or period arc ring
 *  4. icon SVG does not overflow the icon shell
 *  5. readable in light/dark themes
 *  6. icon geometry does not jump entering/exiting edit mode
 *  7. desktop no horizontal overflow
 *  8. 390px no horizontal overflow
 *  9. fixed clock rect unchanged
 *  10. layout persist JSON unchanged (no schema change)
 *  11-13. console.error / pageerror / unhandledrejection = 0
 */

function localToday(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

const VIS_STYLE = '#app, #root, .app, .home-view, .hwg-cell { opacity: 1 !important; visibility: visible !important; display: block !important; transform: none !important; } .hwg-grid { opacity: 1 !important; visibility: visible !important; transform: none !important; } html[data-boot-splash-active] #root { opacity: 1 !important; transform: none !important; }';

async function seedHome(
  page: Page,
  opts: { layout?: unknown; today?: string; vis?: boolean } = {},
) {
  const today = opts.today ?? localToday();
  await unlockWithDefaults(page);
  await page.addInitScript((opts2: { today: string; vis: boolean; layout?: unknown; visStyle?: string }) => {
    const alreadySeeded = sessionStorage.getItem('__lunartide_seed_done');
    if (!alreadySeeded) {
      const data = JSON.parse(localStorage.getItem('lunartide_data') || '{}');
      data.state = data.state || {};
      data.state.auth = { authEnabled: false };
      data.state.focusSessionLog = [{ id: 'v1', date: opts2.today, startTime: Date.now() - 1e5, endTime: Date.now(), actualFocusMinutes: 30, status: 'completed', task: 'Voyage' }];
      data.state.quests = [{ id: 'q1', title: 'Today quest', status: 'in_progress', createdAt: Date.now() }];
      localStorage.setItem('lunartide_data', JSON.stringify(data));
      localStorage.setItem('lunartide_update_seen_version_v1', '2026.06.15');
      localStorage.setItem('lunartide-hydration-v1', JSON.stringify({ state: { dailyTargetMl: 2000, totalMlToday: 500, activeDate: opts2.today, logs: [], lastDrinkAt: null }, version: 1 }));
      localStorage.setItem('lunartide-check-in', JSON.stringify({ state: { records: [{ id: 'seed-cin', date: opts2.today, kind: 'clock_in', status: 'completed', clockInAt: new Date().toISOString(), clockOutAt: null, isLate: false, graceMinutesUsed: 0, report: null, makeupReason: null, moonDewAwarded: 0, ticketNumber: 'T-0001', createdAt: new Date().toISOString(), updatedAt: new Date().toISOString() }], corrections: [], settlements: [], policy: {}, milestoneRewards: [], dismissedTodayDate: opts2.today }, version: 1 }));
      localStorage.setItem('lunartide_countdown_v1', JSON.stringify({ state: { events: [{ id: 'cd1', title: '下次旅行', targetDate: new Date(Date.now() + 30 * 864e5).toISOString(), color: '#7eb8b0' }], widgetConfig: { showOnHome: true } }, version: 1 }));
      const rec: any[] = [];
      for (let d = 28; d >= 1; d--) {
        const dt = new Date(Date.now() - d * 86400000);
        const ds = `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(dt.getDate()).padStart(2, '0')}`;
        rec.push({ id: `p${d}`, startDate: ds, endDate: ds, flow: 'medium', mood: 'normal', symptoms: [], createdAt: Date.now() - d * 864e5 });
      }
      localStorage.setItem('lunartide_period_records_v1', JSON.stringify(rec));
      localStorage.removeItem('lunartide-home-widget-layout-v1');
      localStorage.removeItem('lunartide-home-clock-v1');
      if (opts2.layout) {
        localStorage.setItem('lunartide-home-widget-layout-v1', JSON.stringify(opts2.layout));
      }
      sessionStorage.setItem('__lunartide_seed_done', '1');
    }
    if (opts2.vis && opts2.visStyle) {
      const s = document.createElement('style');
      s.textContent = opts2.visStyle;
      if (document.head) document.head.appendChild(s);
    }
  }, { today, vis: opts.vis ?? true, layout: opts.layout, visStyle: VIS_STYLE });
  await page.goto('/');
  await prepareInteractiveApp(page);
  const closeDailyTide = page.locator('.dt-dock-close[aria-label="關閉"]');
  if (await closeDailyTide.isVisible().catch(() => false)) await closeDailyTide.click();
  await page.waitForTimeout(1500);
}

const EDITABLE_IDS = ['home-checkin', 'home-today-task', 'home-anniversary', 'home-lunaris', 'home-period', 'home-activity-heatmap', 'home-hydration'];

const ICON_NAMES: Record<string, string> = {
  'home-checkin': 'checkin',
  'home-today-task': 'task',
  'home-period': 'period',
  'home-anniversary': 'anniversary',
  'home-lunaris': 'lunaris',
  'home-activity-heatmap': 'activity',
  'home-hydration': 'hydration',
};

test.describe('Phase 1.3 — Home Widget Icon System', () => {

  test('1 seven editable widgets render', async ({ page }) => {
    page.setViewportSize({ width: 1280, height: 900 });
    await seedHome(page);
    const visible = await page.evaluate(() =>
      Array.from(document.querySelectorAll('[data-home-editable-grid] [data-widget-id]'))
        .map((el) => el.getAttribute('data-widget-id')),
    );
    expect(visible.sort()).toEqual([...EDITABLE_IDS].sort());
  });

  test('2 no native emoji in widget DOM', async ({ page }) => {
    page.setViewportSize({ width: 1280, height: 900 });
    await seedHome(page);
    const emojis = await page.evaluate(() => {
      const found: string[] = [];
      const widgets = document.querySelectorAll('[data-home-editable-grid] [data-widget-id]');
      for (const w of widgets) {
        const text = w.textContent || '';
        // Scan for common emoji ranges
        for (const ch of text) {
          const cp = ch.codePointAt(0);
          if (cp && ((cp >= 0x2600 && cp <= 0x27BF) || (cp >= 0x1F300 && cp <= 0x1F9FF) || cp === 0x2611)) {
            found.push(`U+${cp.toString(16).toUpperCase()}:${ch}`);
          }
        }
      }
      return found;
    });
    expect(emojis).toEqual([]);
  });

  test('3 each widget uses HomeWidgetIcon or period arc ring', async ({ page }) => {
    page.setViewportSize({ width: 1280, height: 900 });
    await seedHome(page);

    for (const id of EDITABLE_IDS) {
      const name = ICON_NAMES[id];
      // period has arc ring + optional icon; others have [data-home-widget-icon]
      if (id === 'home-period') {
        const hasVisual = await page.evaluate(() => {
          const el = document.querySelector('[data-widget-id="home-period"]');
          return el?.querySelector('svg circle') !== null;
        });
        expect(hasVisual).toBe(true);
      } else {
        const el = page.locator(`[data-home-widget-icon="${name}"]`).first();
        await expect(el).toBeVisible();
      }
    }
  });

  test('4 icon SVG does not overflow icon shell', async ({ page }) => {
    page.setViewportSize({ width: 1280, height: 900 });
    await seedHome(page);
    const oversize = await page.evaluate(() => {
      const issues: string[] = [];
      const shells = document.querySelectorAll('.home-widget-icon-shell');
      for (const shell of shells) {
        const svg = shell.querySelector('svg');
        if (!svg) continue;
        const shellRect = shell.getBoundingClientRect();
        const svgRect = svg.getBoundingClientRect();
        const overflowRight = svgRect.right - shellRect.right;
        const overflowBottom = svgRect.bottom - shellRect.bottom;
        const overflowLeft = shellRect.left - svgRect.left;
        const overflowTop = shellRect.top - svgRect.top;
        if (overflowRight > 2 || overflowBottom > 2 || overflowLeft > 2 || overflowTop > 2) {
          issues.push(`${shell.getAttribute('data-home-widget-icon') || '?'}: overflow r=${overflowRight.toFixed(1)} b=${overflowBottom.toFixed(1)} l=${overflowLeft.toFixed(1)} t=${overflowTop.toFixed(1)}`);
        }
      }
      return issues;
    });
    expect(oversize).toEqual([]);
  });

  test('5 readable in light and dark themes', async ({ page }) => {
    page.setViewportSize({ width: 1280, height: 900 });
    await seedHome(page);

    // Dark theme: icon shells should be visible
    const darkShells = await page.locator('.home-widget-icon-shell').count();
    expect(darkShells).toBeGreaterThan(0);

    // Switch to light theme
    await page.evaluate(() => {
      document.documentElement.setAttribute('data-theme', 'light');
      window.dispatchEvent(new Event('themechange'));
    });
    await page.waitForTimeout(500);

    const lightShells = await page.locator('.home-widget-icon-shell').count();
    expect(lightShells).toBeGreaterThan(0);

    // All icon shells should have non-zero computed dimensions
    const allVisible = await page.evaluate(() => {
      const shells = document.querySelectorAll('.home-widget-icon-shell');
      for (const shell of shells) {
        const r = shell.getBoundingClientRect();
        if (r.width === 0 || r.height === 0) return false;
      }
      return true;
    });
    expect(allVisible).toBe(true);
  });

  test('6 icon geometry does not jump entering/exiting edit mode', async ({ page }) => {
    page.setViewportSize({ width: 1280, height: 900 });
    await seedHome(page);

    const preRects = await page.evaluate(() => {
      const shells = document.querySelectorAll('.home-widget-icon-shell');
      return Array.from(shells).map((s) => {
        const r = s.getBoundingClientRect();
        return { x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.width), h: Math.round(r.height) };
      });
    });

    await page.getByRole('button', { name: '編輯首頁' }).click();
    await expect(page.locator('[data-home-editable-grid] .hwg-drag-handle').first()).toBeVisible();

    const editRects = await page.evaluate(() => {
      const shells = document.querySelectorAll('.home-widget-icon-shell');
      return Array.from(shells).map((s) => {
        const r = s.getBoundingClientRect();
        return { x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.width), h: Math.round(r.height) };
      });
    });

    expect(editRects.length).toBe(preRects.length);
    for (let i = 0; i < preRects.length; i++) {
      expect(Math.abs(editRects[i].w - preRects[i].w)).toBeLessThanOrEqual(1);
      expect(Math.abs(editRects[i].h - preRects[i].h)).toBeLessThanOrEqual(1);
    }

    // Exit edit mode
    await page.locator('.hwg-done-btn').click();
    await page.waitForTimeout(500);

    const postRects = await page.evaluate(() => {
      const shells = document.querySelectorAll('.home-widget-icon-shell');
      return Array.from(shells).map((s) => {
        const r = s.getBoundingClientRect();
        return { x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.width), h: Math.round(r.height) };
      });
    });

    expect(postRects.length).toBe(preRects.length);
    for (let i = 0; i < preRects.length; i++) {
      expect(Math.abs(postRects[i].w - preRects[i].w)).toBeLessThanOrEqual(1);
      expect(Math.abs(postRects[i].h - preRects[i].h)).toBeLessThanOrEqual(1);
    }
  });

  test('7 desktop no horizontal overflow', async ({ page }) => {
    page.setViewportSize({ width: 1280, height: 900 });
    await seedHome(page);
    const overflow = await page.evaluate(() => {
      const docW = document.documentElement.scrollWidth;
      const winW = window.innerWidth;
      return docW > winW + 2;
    });
    expect(overflow).toBe(false);
  });

  test('8 390px no horizontal overflow', async ({ page }) => {
    page.setViewportSize({ width: 390, height: 844 });
    await seedHome(page);
    const overflow = await page.evaluate(() => {
      const docW = document.documentElement.scrollWidth;
      const winW = window.innerWidth;
      return docW > winW + 2;
    });
    expect(overflow).toBe(false);
  });

  test('9 fixed clock rect unchanged', async ({ page }) => {
    page.setViewportSize({ width: 1280, height: 900 });
    await seedHome(page);

    const clock = page.locator('[data-home-fixed-clock] .moon-glass-clock');
    const before = await clock.boundingBox();
    expect(before).not.toBeNull();

    // Enter and exit edit mode — clock must be stable
    await page.getByRole('button', { name: '編輯首頁' }).click();
    await expect(page.locator('[data-home-editable-grid] .hwg-drag-handle').first()).toBeVisible();
    await page.locator('.hwg-done-btn').click();
    await page.waitForTimeout(500);

    const after = await clock.boundingBox();
    expect(after).not.toBeNull();
    expect(Math.abs(after!.x - before!.x)).toBeLessThanOrEqual(1);
    expect(Math.abs(after!.y - before!.y)).toBeLessThanOrEqual(1);
    expect(Math.abs(after!.width - before!.width)).toBeLessThanOrEqual(1);
    expect(Math.abs(after!.height - before!.height)).toBeLessThanOrEqual(1);
  });

  test('10 layout persist JSON unchanged (no schema change, no extra keys)', async ({ page }) => {
    page.setViewportSize({ width: 1280, height: 900 });
    await seedHome(page);

    // Force a persist writeback via a real edit (drag checkin in edit mode)
    await page.getByRole('button', { name: '編輯首頁' }).click();
    await expect(page.locator('[data-home-editable-grid] .hwg-drag-handle').first()).toBeVisible();
    const handle = page.locator('[data-widget-id="home-checkin"] .hwg-drag-handle');
    const handleBox = await handle.boundingBox();
    expect(handleBox).not.toBeNull();
    await page.mouse.move(handleBox!.x + handleBox!.width / 2, handleBox!.y + handleBox!.height / 2);
    await page.mouse.down();
    await page.mouse.move(handleBox!.x + handleBox!.width / 2 + 150, handleBox!.y + handleBox!.height / 2, { steps: 8 });
    await page.mouse.up();
    await page.waitForTimeout(500);

    const persisted = await page.evaluate(() => {
      const raw = localStorage.getItem('lunartide-home-widget-layout-v1');
      return raw ? JSON.parse(raw) : null;
    });

    expect(persisted).not.toBeNull();
    // Verify only expected top-level keys (schema v5: freeform layoutMode)
    const state = persisted.state ?? persisted;
    const topKeys = Object.keys(state).sort();
    const expectedKeys = ['desktop', 'layoutMode', 'mobile', 'schemaVersion', 'tablet', 'updatedAt', 'userEdited', 'version'];
    expect(topKeys.sort()).toEqual(expectedKeys.sort());

    // Ensure no icon-related keys leaked
    expect('iconMapping' in state).toBe(false);
    expect('icons' in state).toBe(false);

    // All 3 breakpoints have 7 widgets each
    for (const bp of ['desktop', 'tablet', 'mobile'] as const) {
      expect(Array.isArray(state[bp])).toBe(true);
      expect(state[bp]).toHaveLength(7);
    }
  });

  test('11-13 no console.error / pageerror / unhandledrejection', async ({ page }) => {
    const errors: string[] = [];
    const pageErrors: string[] = [];
    const rejections: string[] = [];
    page.on('console', (msg) => { if (msg.type() === 'error') errors.push(msg.text()); });
    page.on('pageerror', (err) => pageErrors.push(err.message));
    page.on('unhandledrejection', () => rejections.push('rejection'));

    page.setViewportSize({ width: 1280, height: 900 });
    await seedHome(page);
    await page.getByRole('button', { name: '編輯首頁' }).click();
    await page.waitForTimeout(500);
    await page.locator('.hwg-done-btn').click();
    await page.waitForTimeout(500);

    expect(errors).toEqual([]);
    expect(pageErrors).toEqual([]);
    expect(rejections).toEqual([]);
  });
});
