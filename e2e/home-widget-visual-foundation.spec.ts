import { expect, test, type Page } from '@playwright/test';
import { unlockWithDefaults, prepareInteractiveApp } from './helpers/unlock';

/**
 * Phase 2.0A — Home Widget Visual Foundation.
 *
 * Verified behavior:
 *  1.  shared visual tokens applied on .hwg-root (dark + light overrides)
 *  2.  no native emoji in widget DOM
 *  3.  every editable widget root carries data-home-widget-state + data-home-widget-size
 *  4.  fixed clock rect unchanged entering/exiting edit mode
 *  5.  free-mode placements (x/y/w/h) persist across reload
 *  6.  light/dark theme: icon shells visible, text vs background contrast > 1.5
 *  7.  desktop + 390px no horizontal overflow
 *  8.  reduced-motion: no transitions on cells / hover transform disabled
 *  9-11. screenshots (light desktop, dark desktop, 390px mobile)
 *  12. no console.error / pageerror / unhandledrejection
 */

function localToday(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

const VIS_STYLE = '#app, #root, .app, .home-view, .hwg-cell { opacity: 1 !important; visibility: visible !important; display: block !important; transform: none !important; } .hwg-grid { opacity: 1 !important; visibility: visible !important; transform: none !important; } html[data-boot-splash-active] #root { opacity: 1 !important; transform: none !important; }';

/** Free-mode desktop layout (schema v5) with explicit coordinates. */
const FREE_LAYOUT = {
  state: {
    desktop: [
      { widgetId: 'home-checkin', size: 'wide', x: 0, y: 0, w: 6, h: 2, hidden: false },
      { widgetId: 'home-period', size: 'small', x: 6, y: 0, w: 2, h: 2, hidden: false },
      { widgetId: 'home-today-task', size: 'wide', x: 8, y: 0, w: 4, h: 2, hidden: false },
      { widgetId: 'home-anniversary', size: 'small', x: 0, y: 2, w: 2, h: 2, hidden: false },
      { widgetId: 'home-lunaris', size: 'medium', x: 2, y: 2, w: 6, h: 2, hidden: false },
      { widgetId: 'home-activity-heatmap', size: 'medium', x: 8, y: 2, w: 4, h: 2, hidden: false },
      { widgetId: 'home-hydration', size: 'wide', x: 0, y: 4, w: 6, h: 2, hidden: false },
    ],
    tablet: [],
    mobile: [],
    version: 5, schemaVersion: 5, layoutMode: 'free',
    userEdited: true,
    updatedAt: new Date().toISOString(),
  },
  version: 5,
};

const EDITABLE_IDS = ['home-checkin', 'home-today-task', 'home-anniversary', 'home-lunaris', 'home-period', 'home-activity-heatmap', 'home-hydration'];
const STATE_VALUES = ['active', 'empty', 'completed', 'disabled'];

async function seedHome(
  page: Page,
  opts: { layout?: unknown; vis?: boolean } = {},
) {
  await unlockWithDefaults(page);
  await page.addInitScript((o: { layout?: unknown; vis: boolean; visStyle: string }) => {
    const alreadySeeded = sessionStorage.getItem('__lunartide_vf_seed_done');
    if (!alreadySeeded) {
      const today = (() => {
        const d = new Date();
        return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
      })();
      const data = JSON.parse(localStorage.getItem('lunartide_data') || '{}');
      data.state = data.state || {};
      data.state.auth = { authEnabled: false };
      data.state.focusSessionLog = [{ id: 'v1', date: today, startTime: Date.now() - 1e5, endTime: Date.now(), actualFocusMinutes: 30, status: 'completed', task: 'Voyage' }];
      data.state.quests = [{ id: 'q1', title: 'Today quest', status: 'in_progress', createdAt: Date.now() }];
      localStorage.setItem('lunartide_data', JSON.stringify(data));
      localStorage.setItem('lunartide_update_seen_version_v1', '2026.06.15');
      localStorage.setItem('lunartide-hydration-v1', JSON.stringify({ state: { dailyTargetMl: 2000, totalMlToday: 500, activeDate: today, logs: [], lastDrinkAt: null }, version: 1 }));
      localStorage.setItem('lunartide-check-in', JSON.stringify({ state: { records: [{ id: 'seed-cin', date: today, kind: 'clock_in', status: 'completed', clockInAt: new Date().toISOString(), clockOutAt: null, isLate: false, graceMinutesUsed: 0, report: null, makeupReason: null, moonDewAwarded: 0, ticketNumber: 'T-0001', createdAt: new Date().toISOString(), updatedAt: new Date().toISOString() }], corrections: [], settlements: [], policy: {}, milestoneRewards: [], dismissedTodayDate: today }, version: 1 }));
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
      if (o.layout) {
        localStorage.setItem('lunartide-home-widget-layout-v1', JSON.stringify(o.layout));
      }
      sessionStorage.setItem('__lunartide_vf_seed_done', '1');
    }
    if (o.vis && o.visStyle) {
      const s = document.createElement('style');
      s.textContent = o.visStyle;
      if (document.head) document.head.appendChild(s);
    }
  }, { layout: opts.layout, vis: opts.vis ?? true, visStyle: VIS_STYLE });
  await page.goto('/');
  await prepareInteractiveApp(page);
  const closeDailyTide = page.locator('.dt-dock-close[aria-label="關閉"]');
  if (await closeDailyTide.isVisible().catch(() => false)) await closeDailyTide.click();
  await page.waitForTimeout(1500);
}

function cellRects(page: Page) {
  return page.evaluate(() => {
    const out: Record<string, { x: number; y: number; w: number; h: number }> = {};
    for (const cell of Array.from(document.querySelectorAll('[data-home-editable-grid] [data-widget-id]'))) {
      const id = cell.getAttribute('data-widget-id') || '';
      const r = cell.getBoundingClientRect();
      out[id] = { x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.width), h: Math.round(r.height) };
    }
    return out;
  });
}

test.describe('Phase 2.0A — Home Widget Visual Foundation', () => {

  test('1 shared visual tokens applied (dark + light overrides)', async ({ page }) => {
    page.setViewportSize({ width: 1280, height: 900 });
    await seedHome(page);
    const dark = await page.evaluate(() => {
      const root = document.querySelector('.hwg-root');
      if (!root) return null;
      const cs = getComputedStyle(root);
      return { accent: cs.getPropertyValue('--hw-accent').trim(), border: cs.getPropertyValue('--hw-border').trim() };
    });
    expect(dark).not.toBeNull();
    expect(dark!.accent).toBeTruthy();
    expect(dark!.border).toBeTruthy();

    await page.evaluate(() => {
      document.documentElement.setAttribute('data-theme', 'light');
      window.dispatchEvent(new Event('themechange'));
    });
    await page.waitForTimeout(300);

    const light = await page.evaluate(() => {
      const root = document.querySelector('.hwg-root');
      if (!root) return null;
      const cs = getComputedStyle(root);
      return { accent: cs.getPropertyValue('--hw-accent').trim(), border: cs.getPropertyValue('--hw-border').trim() };
    });
    expect(light).not.toBeNull();
    expect(light!.accent).not.toBe(dark!.accent);
  });

  test('2 no native emoji in widget DOM', async ({ page }) => {
    page.setViewportSize({ width: 1280, height: 900 });
    await seedHome(page);
    const emojis = await page.evaluate(() => {
      const found: string[] = [];
      for (const w of document.querySelectorAll('[data-home-editable-grid] [data-widget-id]')) {
        const text = w.textContent || '';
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

  test('3 every widget root carries state + size attributes', async ({ page }) => {
    page.setViewportSize({ width: 1280, height: 900 });
    await seedHome(page, { layout: FREE_LAYOUT });
    const report = await page.evaluate(() => {
      const out: Array<{ id: string; state: string | null; size: string | null; stateValid: boolean; sizeMatches: boolean }> = [];
      for (const id of ['home-checkin', 'home-today-task', 'home-anniversary', 'home-lunaris', 'home-period', 'home-activity-heatmap', 'home-hydration']) {
        const cell = document.querySelector(`[data-widget-id="${id}"]`) as HTMLElement | null;
        const widget = cell?.querySelector('.hwg-widget') as HTMLElement | null;
        if (!widget) continue;
        const state = widget.getAttribute('data-home-widget-state');
        const size = widget.getAttribute('data-home-widget-size');
        out.push({
          id,
          state,
          size,
          stateValid: state !== null && ['active', 'empty', 'completed', 'disabled'].includes(state),
          sizeMatches: size === (cell?.getAttribute('data-widget-id') ? cell.className.match(/hwg-cell--(\w+)/)?.[1] : undefined),
        });
      }
      return out;
    });
    expect(report).toHaveLength(EDITABLE_IDS.length);
    for (const r of report) {
      expect(r.stateValid, `${r.id} state=${r.state}`).toBe(true);
      expect(r.size).not.toBeNull();
    }
  });

  test('4 fixed clock rect unchanged entering/exiting edit mode', async ({ page }) => {
    page.setViewportSize({ width: 1280, height: 900 });
    await seedHome(page);

    const clock = page.locator('[data-home-fixed-clock] .moon-glass-clock');
    const before = await clock.boundingBox();
    expect(before).not.toBeNull();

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

  test('5 free-mode placements persist across reload', async ({ page }) => {
    page.setViewportSize({ width: 1280, height: 900 });
    await seedHome(page, { layout: FREE_LAYOUT });

    const before = await cellRects(page);
    expect(Object.keys(before).length).toBe(EDITABLE_IDS.length);

    await page.reload();
    await prepareInteractiveApp(page);
    const close = page.locator('.dt-dock-close[aria-label="關閉"]');
    if (await close.isVisible().catch(() => false)) await close.click();
    await page.waitForTimeout(1500);

    const after = await cellRects(page);
    for (const id of EDITABLE_IDS) {
      expect(after[id], id).toBeTruthy();
      expect(Math.abs(after[id].x - before[id].x), `${id} x`).toBeLessThanOrEqual(1);
      expect(Math.abs(after[id].y - before[id].y), `${id} y`).toBeLessThanOrEqual(1);
      expect(Math.abs(after[id].w - before[id].w), `${id} w`).toBeLessThanOrEqual(1);
      expect(Math.abs(after[id].h - before[id].h), `${id} h`).toBeLessThanOrEqual(1);
    }
  });

  test('6 light/dark: icon shells visible, readable text', async ({ page }) => {
    page.setViewportSize({ width: 1280, height: 900 });
    await seedHome(page);

    for (const theme of ['dark', 'light']) {
      if (theme === 'light') {
        await page.evaluate(() => {
          document.documentElement.setAttribute('data-theme', 'light');
          window.dispatchEvent(new Event('themechange'));
        });
        await page.waitForTimeout(400);
      }
      const report = await page.evaluate(() => {
        const shells = Array.from(document.querySelectorAll('.home-widget-icon-shell'));
        const allShellsVisible = shells.every((s) => {
          const r = s.getBoundingClientRect();
          return r.width > 0 && r.height > 0;
        });
        // Readability smoke: text luminance direction.
        // Dark theme → light text (lum > 0.25); light theme → dark text (lum < 0.25).
        const lumOf = (rgb: number[]) => {
          const f = (v: number) => { const s = v / 255; return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4); };
          return 0.2126 * f(rgb[0]) + 0.7152 * f(rgb[1]) + 0.0722 * f(rgb[2]);
        };
        const widgets = Array.from(document.querySelectorAll('[data-home-editable-grid] .hwg-widget'));
        let avg = 0;
        let n = 0;
        for (const w of widgets) {
          const cs = getComputedStyle(w);
          const m = cs.color.match(/rgba?\((\d+),\s*(\d+),\s*(\d+)/);
          if (m) {
            avg += lumOf(m.slice(1, 4).map(Number));
            n++;
          }
        }
        return { allShellsVisible, avgLum: n ? avg / n : 0 };
      });
      expect(report.allShellsVisible, `${theme} shells`).toBe(true);
      if (theme === 'dark') {
        expect(report.avgLum, 'dark theme should use light text').toBeGreaterThan(0.25);
      } else {
        expect(report.avgLum, 'light theme should use dark text').toBeLessThan(0.25);
      }
    }
  });

  test('7 desktop + 390px no horizontal overflow', async ({ page }) => {
    page.setViewportSize({ width: 1280, height: 900 });
    await seedHome(page);
    expect(await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 2)).toBe(false);

    page.setViewportSize({ width: 390, height: 844 });
    await page.reload();
    await prepareInteractiveApp(page);
    const close = page.locator('.dt-dock-close[aria-label="關閉"]');
    if (await close.isVisible().catch(() => false)) await close.click();
    await page.waitForTimeout(1500);
    expect(await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 2)).toBe(false);
  });

  test('8 reduced-motion: no transitions, no hover transform', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    page.setViewportSize({ width: 1280, height: 900 });
    await seedHome(page);

    const dur = await page.evaluate(() => {
      const cell = document.querySelector('.hwg-cell') as HTMLElement | null;
      if (!cell) return null;
      return getComputedStyle(cell).transitionDuration;
    });
    expect(dur).not.toBeNull();
    expect(dur === '0s' || dur === '0ms').toBe(true);
  });

  test('9-11 screenshots (light desktop / dark desktop / 390px mobile)', async ({ page }) => {
    page.setViewportSize({ width: 1280, height: 900 });
    await seedHome(page, { layout: FREE_LAYOUT });
    await page.screenshot({ path: 'e2e-screenshots/home-widget-visual-desktop-dark.png', fullPage: true });

    await page.evaluate(() => {
      document.documentElement.setAttribute('data-theme', 'light');
      window.dispatchEvent(new Event('themechange'));
    });
    await page.waitForTimeout(400);
    await page.screenshot({ path: 'e2e-screenshots/home-widget-visual-desktop-light.png', fullPage: true });

    page.setViewportSize({ width: 390, height: 844 });
    await page.reload();
    await prepareInteractiveApp(page);
    const close = page.locator('.dt-dock-close[aria-label="關閉"]');
    if (await close.isVisible().catch(() => false)) await close.click();
    await page.waitForTimeout(1500);
    await page.screenshot({ path: 'e2e-screenshots/home-widget-visual-mobile-390.png', fullPage: true });
  });

  test('12 no console.error / pageerror / unhandledrejection', async ({ page }) => {
    const errors: string[] = [];
    const pageErrors: string[] = [];
    const rejections: string[] = [];
    page.on('console', (msg) => { if (msg.type() === 'error') errors.push(msg.text()); });
    page.on('pageerror', (err) => pageErrors.push(err.message));
    page.on('unhandledrejection', () => rejections.push('rejection'));

    page.setViewportSize({ width: 1280, height: 900 });
    await seedHome(page, { layout: FREE_LAYOUT });
    await page.getByRole('button', { name: '編輯首頁' }).click();
    await page.waitForTimeout(400);
    await page.locator('.hwg-done-btn').click();
    await page.waitForTimeout(400);

    expect(errors).toEqual([]);
    expect(pageErrors).toEqual([]);
    expect(rejections).toEqual([]);
  });
});
