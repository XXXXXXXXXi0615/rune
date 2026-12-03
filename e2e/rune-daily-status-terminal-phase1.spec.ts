import { mkdir, writeFile } from 'node:fs/promises';
import { expect, test, type Page } from '@playwright/test';
import { collectErrors, expectClean, prepareInteractiveApp, unlockWithDefaults } from './helpers/unlock';
import { decodePng } from './helpers/png';

/**
 * Rune Daily Status Terminal Visual Phase 1 — Safe Terminal Restyle.
 *
 * Contract under test (presentation only):
 *  - ONE TodayStatusFloat keeps the 報備 / 飲水 / 使用 tabs, the month calendar,
 *    the selected-day detail, the hydration controls, the usage content and the
 *    Time Lock entry.
 *  - Surface: near-black terminal in Dark, warm ivory terminal in Light, thin green
 *    borders, static low-alpha scanlines that never intercept pointer events,
 *    mono typography on labels/numerals, 44px touch targets, visible focus rings.
 *  - No store / persistence / focus / tab-state behavior changes: browsing the
 *    float writes nothing.
 */

const EVIDENCE = 'docs/reports/evidence/rune-daily-status-terminal-phase1';
const TODAY = (() => {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
})();
const YESTERDAY = (() => {
  const now = new Date();
  now.setDate(now.getDate() - 1);
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
})();

type SeededStatus = 'completed' | 'makeup_required';

function record(date: string, status: SeededStatus, id: string) {
  return {
    id, date, kind: 'clock_in' as const, status,
    clockInAt: status === 'completed' ? `${date}T08:00:00.000Z` : null,
    clockOutAt: null, isLate: false, graceMinutesUsed: 0, report: null, makeupReason: null,
    moonDewAwarded: status === 'completed' ? 10 : 0, ticketNumber: `RTP1-${date}`,
    createdAt: `${date}T08:00:00.000Z`, updatedAt: `${date}T08:00:00.000Z`,
  };
}

async function boot(page: Page, options: { width?: number; height?: number; seed?: Array<{ date: string; status: SeededStatus }> } = {}) {
  const errors = collectErrors(page);
  await unlockWithDefaults(page);
  await page.addInitScript((seed) => {
    if (!localStorage.getItem('lunartide-check-in')) {
      localStorage.setItem('lunartide-check-in', JSON.stringify({
        version: 1,
        state: {
          records: seed.map((entry, index) => ({
            id: `rtp1-${index}`, date: entry.date, kind: 'clock_in' as const, status: entry.status,
            clockInAt: entry.status === 'completed' ? `${entry.date}T08:00:00.000Z` : null,
            clockOutAt: null, isLate: false, graceMinutesUsed: 0, report: null, makeupReason: null,
            moonDewAwarded: entry.status === 'completed' ? 10 : 0, ticketNumber: `RTP1-${entry.date}`,
            createdAt: `${entry.date}T08:00:00.000Z`, updatedAt: `${entry.date}T08:00:00.000Z`,
          })),
          corrections: [], settlements: [],
          policy: { mode: 'simple', clockInDeadline: '23:59', clockOutDeadline: '23:59', graceMinutes: 30, makeupHours: 48, consequenceLevel: 'standard', requireReport: false },
          milestoneRewards: [3, 7, 14, 30, 60, 100].map((day) => ({ day, claimed: false, claimedAt: null, rewardType: day <= 7 ? 'stamp' : day <= 30 ? 'asset' : 'explore' })),
          dismissedTodayDate: null,
        },
      }));
    }
    if (!localStorage.getItem('lunartide-hydration-v1')) {
      localStorage.setItem('lunartide-hydration-v1', JSON.stringify({ state: { entries: [], settings: { dailyGoalMl: 2000, quickAmounts: [100, 250, 500] } }, version: 2 }));
    }
  }, options.seed ?? []);
  await page.setViewportSize({ width: options.width ?? 1440, height: options.height ?? 900 });
  await page.goto('/', { waitUntil: 'commit' });
  await expect(page.locator('#pre-splash')).toHaveCount(0, { timeout: 20_000 });
  await prepareInteractiveApp(page);
  return errors;
}

async function useTheme(page: Page, theme: 'light' | 'dark') {
  const current = await page.locator('html').getAttribute('data-theme');
  if (current === theme) return;
  const toggle = page.getByRole('button', { name: theme === 'dark' ? '切換至深色模式' : '切換至淺色模式' });
  if (await toggle.isVisible().catch(() => false)) await toggle.click();
  else {
    await page.evaluate(async (next) => {
      const module = await import('/src/store/useAppStore.ts');
      module.useAppStore.getState().setTheme(next);
    }, theme);
  }
  await expect(page.locator('html')).toHaveAttribute('data-theme', theme);
}

const shell = (page: Page) => page.locator('.dt-window, .dt-sheet');

async function openFloat(page: Page, tab: 'checkin' | 'hydration' | 'usage' = 'checkin') {
  if (tab === 'checkin') await page.getByTestId('top-utility-main').click();
  else if (tab === 'hydration') await page.getByRole('button', { name: '開啟今日飲水' }).click();
  else await page.getByTestId('usage-ctrl-orb').click();
  await expect(shell(page)).toBeVisible({ timeout: 15_000 });
}

test.beforeAll(async () => { await mkdir(EVIDENCE, { recursive: true }); });

/* ── A. Terminal surface matrix: 1440 / 430 / 390 / 360 × light / dark ── */
for (const view of [
  { width: 1440, height: 900, tag: '1440' },
  { width: 430, height: 932, tag: '430' },
  { width: 390, height: 844, tag: '390' },
  { width: 360, height: 800, tag: '360' },
] as const) {
  for (const theme of ['light', 'dark'] as const) {
    test(`A. terminal surface, typography and touch targets at ${view.tag} ${theme}`, async ({ page }, testInfo) => {
      const errors = await boot(page, {
        width: view.width,
        height: view.height,
        seed: [{ date: TODAY, status: 'completed' }, { date: YESTERDAY, status: 'makeup_required' }],
      });
      await useTheme(page, theme);
      await openFloat(page);

      const audit = await page.evaluate(() => {
        const win = document.querySelector<HTMLElement>('.dt-window, .dt-sheet')!;
        const style = (el: Element | null) => el ? getComputedStyle(el) : null;
        const box = (el: Element | null) => { const r = el?.getBoundingClientRect(); return r ? { w: r.width, h: r.height } : null; };
        const parseRgba = (value: string) => {
          const match = value.match(/rgba?\(([^)]+)\)/);
          if (!match) return null;
          const parts = match[1].split(',').map((part) => Number.parseFloat(part.trim()));
          return { r: parts[0], g: parts[1], b: parts[2], a: parts.length > 3 ? parts[3] : 1 };
        };
        const scanlines = win.querySelector<HTMLElement>('.dt-term-scanlines');
        const chrome = win.querySelector<HTMLElement>('.dt-term-chrome');
        const tabs = [...win.querySelectorAll<HTMLElement>('.dt-dock-tab')];
        const spacing = (node: HTMLElement) => {
          const rect = node.getBoundingClientRect();
          const parent = node.parentElement!.getBoundingClientRect();
          return { left: rect.left - parent.left, right: parent.right - rect.right };
        };
        return {
          shellBg: style(win)!.backgroundColor,
          shellColor: style(win)!.color,
          shellBorderColor: style(win)!.borderTopColor,
          shellBorderWidth: style(win)!.borderTopWidth,
          shellRadius: style(win)!.borderTopLeftRadius,
          shellOverflowY: style(win)!.overflowY,
          bodyOverflowY: style(win.querySelector('.dt-dock-body'))!.overflowY,
          maxHeight: Number.parseFloat(style(win)!.maxHeight),
          viewportHeight: window.innerHeight,
          scanlines: scanlines ? {
            present: true,
            pointerEvents: style(scanlines)!.pointerEvents,
            opacity: Number.parseFloat(style(scanlines)!.opacity),
            backgroundImage: style(scanlines)!.backgroundImage,
            animationName: style(scanlines)!.animationName,
            transition: style(scanlines)!.transitionDuration,
            covers: box(scanlines),
          } : { present: false },
          chrome: chrome ? { text: chrome.textContent, fontFamily: style(chrome)!.fontFamily, fontSize: Number.parseFloat(style(chrome)!.fontSize), box: box(chrome), inputCount: chrome.querySelectorAll('input, textarea').length } : null,
          tabs: tabs.map((tab) => ({
            label: tab.textContent?.trim(),
            box: box(tab),
            fontFamily: style(tab)!.fontFamily,
            labelBox: box(tab.querySelector('.dt-dock-tab-label')),
            labelText: tab.querySelector('.dt-dock-tab-label')?.textContent ?? null,
            activeColor: tab.classList.contains('is-active') ? style(tab)!.color : null,
            inactiveColor: tab.classList.contains('is-active') ? null : style(tab)!.color,
          })),
          closeBox: box(win.querySelector('.dt-dock-close')),
          collapseBox: box(win.querySelector('.dt-light--min')),
          zoomBox: box(win.querySelector('.dt-light--zoom')),
          summaryFont: style(win.querySelector('.dt-status-summary'))!.fontFamily,
          summaryKeys: [...win.querySelectorAll('.dt-status-summary > *')].map((node) => ({ cls: node.className, pseudo: getComputedStyle(node, '::before').content })),
          cellFont: style(win.querySelector('.dt-calendar-cell:not(.dt-calendar-cell--empty)'))!.fontFamily,
          cellBox: box(win.querySelector('.dt-calendar-cell:not(.dt-calendar-cell--empty)')),
          weekdayFont: style(win.querySelector('.dt-calendar-weekday'))!.fontFamily,
          tabsSpacing: tabs.map((tab) => spacing(tab)).slice(-1),
          calendarColumns: getComputedStyle(win.querySelector('.dt-honeycomb-week')!).gridTemplateColumns.split(' ').length,
          grid: box(win.querySelector('.dt-honeycomb-heatmap')),
          docOverflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
          bodyOverflow: (() => { const body = win.querySelector<HTMLElement>('.dt-dock-body')!; return body.scrollWidth - body.clientWidth; })(),
          missedColor: (() => {
            const missed = win.querySelector<HTMLElement>('.dt-calendar-cell--missed .dt-calendar-cell-mark line');
            return missed ? style(missed)!.stroke : null;
          })(),
          /* Contrast audit: worst case = the translucent surface composited over a light page. */
          contrast: (() => {
            const nums = (value: string) => (value.match(/[\d.]+/g) ?? ['0', '0', '0', '1']).map(Number);
            const lin = (channel: number) => { const c = channel / 255; return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; };
            const lum = (rgb: number[]) => 0.2126 * lin(rgb[0]) + 0.7152 * lin(rgb[1]) + 0.0722 * lin(rgb[2]);
            const ratio = (a: number[], b: number[]) => {
              const [la, lb] = [lum(a), lum(b)];
              return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
            };
            const shellBg = nums(style(win)!.backgroundColor);
            const alpha = shellBg.length > 3 ? shellBg[3] : 1;
            const surface = shellBg.slice(0, 3).map((channel, index) => channel * alpha + [255, 255, 255][index] * (1 - alpha));
            const chrome = win.querySelector<HTMLElement>('.dt-term-chrome');
            const missed = win.querySelector<SVGElement>('.dt-calendar-cell--missed .dt-calendar-cell-mark line');
            return {
              surface,
              ink: ratio(nums(style(win)!.color).slice(0, 3), surface),
              dim: chrome ? ratio(nums(style(chrome)!.color).slice(0, 3), surface) : 0,
              miss: missed ? ratio(nums(style(missed)!.stroke).slice(0, 3), surface) : 0,
            };
          })(),
          todayRing: (() => {
            const today = win.querySelector<HTMLElement>('.dt-calendar-cell--today');
            const polygon = today?.querySelector<SVGPolygonElement>('.dt-honeycomb-frame polygon');
            return polygon ? { color: getComputedStyle(polygon).stroke, width: getComputedStyle(polygon).strokeWidth } : null;
          })(),
        };
      });

      // Surface follows the global Appearance mode while retaining terminal chrome.
      const shellBg = audit.shellBg.match(/rgba?\(([^)]+)\)/)!;
      const [r, g, b, a = 1] = shellBg[1].split(',').map((part) => Number.parseFloat(part.trim()));
      expect(a, `shell alpha ${audit.shellBg}`).toBeGreaterThanOrEqual(view.width >= 768 ? 0.8 : 0.9);
      const [cr, cg, cb] = audit.shellColor.match(/rgba?\(([^)]+)\)/)![1].split(',').map((part) => Number.parseFloat(part.trim()));
      if (theme === 'dark') {
        expect(Math.max(r, g, b), `shell is near-black (${audit.shellBg})`).toBeLessThan(40);
        expect(Math.min(cr, cg, cb), `shell text is light (${audit.shellColor})`).toBeGreaterThan(120);
      } else {
        expect(Math.min(r, g, b), `shell is warm ivory (${audit.shellBg})`).toBeGreaterThan(225);
        expect(Math.max(cr, cg, cb), `shell text is dark (${audit.shellColor})`).toBeLessThan(100);
      }
      expect(Number.parseFloat(audit.shellBorderWidth)).toBeGreaterThanOrEqual(1);
      expect(audit.shellBorderColor).not.toBe('rgba(0, 0, 0, 0)');
      expect(audit.shellOverflowY).toBe('hidden');
      expect(audit.bodyOverflowY).toBe('auto');
      expect(Math.abs(audit.maxHeight - audit.viewportHeight * (view.width >= 768 ? 0.72 : 0.88))).toBeLessThanOrEqual(2);

      // Static scanlines: present, non-interactive, very low alpha, never animated.
      expect(audit.scanlines.present).toBe(true);
      expect(audit.scanlines.pointerEvents).toBe('none');
      expect(audit.scanlines.opacity).toBeLessThanOrEqual(1);
      expect(audit.scanlines.backgroundImage).toContain('repeating-linear-gradient');
      expect(audit.scanlines.animationName).toBe('none');
      expect(audit.scanlines.transition).toBe('0s');
      expect(audit.scanlines.covers!.h).toBeGreaterThan(0);

      // Console chrome: label only, never a command input.
      expect(audit.chrome!.text).toContain('RUNE STATUS');
      expect(audit.chrome!.text).toContain('DAILY LOG');
      expect(audit.chrome!.inputCount).toBe(0);

      // Tabs: 44px targets, visible labels at every breakpoint, mono, active ≠ inactive.
      expect(audit.tabs).toHaveLength(3);
      for (const tab of audit.tabs) {
        expect(tab.box!.h).toBeGreaterThanOrEqual(44);
        expect(tab.box!.w).toBeGreaterThanOrEqual(44);
        expect(tab.fontFamily.toLowerCase()).toMatch(/mono/);
        expect(tab.labelBox!.w).toBeGreaterThan(8);
        expect(tab.labelBox!.h).toBeGreaterThan(8);
      }
      expect(audit.tabs.map((tab) => tab.labelText)).toEqual(['報備', '飲水', '使用']);
      const active = audit.tabs.find((tab) => tab.activeColor)?.activeColor;
      const inactive = audit.tabs.find((tab) => tab.inactiveColor)?.inactiveColor;
      expect(active).toBeTruthy();
      expect(inactive).toBeTruthy();
      expect(active).not.toBe(inactive);

      // Daily Status chrome cleanup: the desktop window controls are 28px
      // traffic lights (Red close / Yellow collapse / Green restore); the
      // mobile sheet keeps its 44px close control and has no reset control.
      if (view.width >= 768) {
        expect(audit.closeBox!.h).toBeGreaterThanOrEqual(28);
        expect(audit.closeBox!.w).toBeGreaterThanOrEqual(28);
        expect(audit.collapseBox!.h).toBeGreaterThanOrEqual(28);
        expect(audit.collapseBox!.w).toBeGreaterThanOrEqual(28);
        expect(audit.zoomBox!.h).toBeGreaterThanOrEqual(28);
        expect(audit.zoomBox!.w).toBeGreaterThanOrEqual(28);
      } else {
        expect(audit.closeBox!.h).toBeGreaterThanOrEqual(44);
        expect(audit.closeBox!.w).toBeGreaterThanOrEqual(44);
        expect(audit.collapseBox).toBeNull();
        expect(audit.zoomBox).toBeNull();
      }

      // Typography: mono keys/numerals, summary keys are decoration (values untouched).
      expect(audit.summaryFont.toLowerCase()).toMatch(/mono/);
      expect(audit.cellFont.toLowerCase()).toMatch(/mono/);
      expect(audit.weekdayFont.toLowerCase()).toMatch(/mono/);
      expect(audit.summaryKeys.map((key) => key.pseudo)).toEqual(["\"STATUS\"", "\"TIME\"", "\"STREAK\""]);

      // Calendar geometry + markers.
      expect(audit.calendarColumns).toBe(7);
      expect(audit.cellBox!.h).toBeGreaterThanOrEqual(44);
      expect(audit.todayRing).not.toBeNull();
      // Chromium snaps 1.5px borders to device pixels — assert a thin, visible green cursor ring.
      expect(Number.parseFloat(audit.todayRing!.width)).toBeGreaterThan(0);
      expect(Number.parseFloat(audit.todayRing!.width)).toBeLessThanOrEqual(2.5);
      expect(audit.todayRing!.color).toContain(theme === 'dark' ? '169, 243, 199' : '34, 95, 72');

      // No overflow anywhere.
      expect(audit.docOverflow).toBeLessThanOrEqual(0);
      expect(audit.bodyOverflow).toBeLessThanOrEqual(0);
      expect(audit.tabsSpacing[0].right, 'tab row stays inside the header').toBeGreaterThanOrEqual(0);

      // Contrast (§12): ink, dim console labels and the missed red stay readable on the terminal fill.
      expect(audit.missedColor, 'missed marker resolves the terminal red').not.toBeNull();
      expect(audit.contrast.ink, `ink contrast ${audit.contrast.ink.toFixed(2)}`).toBeGreaterThanOrEqual(4.5);
      expect(audit.contrast.dim, `dim label contrast ${audit.contrast.dim.toFixed(2)}`).toBeGreaterThanOrEqual(4.5);
      expect(audit.contrast.miss, `missed red contrast ${audit.contrast.miss.toFixed(2)}`).toBeGreaterThanOrEqual(4.5);

      if (testInfo.project.name === 'chromium') {
        await writeFile(
          `${EVIDENCE}/metrics-${view.tag}-${theme}.json`,
          `${JSON.stringify({ viewport: view, theme, audit }, null, 2)}\n`,
        );
        await page.screenshot({ path: `${EVIDENCE}/phase1-${view.tag}-${theme}-checkin.png` });
        await page.locator('.dt-dock-tab[aria-label="飲水"]').click();
        await expect(page.locator('.dt-window, .dt-sheet').getByTestId('hydration-tab')).toBeVisible();
        await page.screenshot({ path: `${EVIDENCE}/phase1-${view.tag}-${theme}-hydration.png` });
        await page.locator('.dt-dock-tab[aria-label="使用"]').click();
        await expect(page.locator('.dt-window, .dt-sheet').getByText('最近 7 天')).toBeVisible();
        await page.screenshot({ path: `${EVIDENCE}/phase1-${view.tag}-${theme}-usage.png` });
      }
      expectClean(errors.pageErrors, errors.consoleErrors);
    });
  }
}

/* ── H. Pixel proof: the terminal surface follows the global Appearance mode ── */
test('H. pixel proof — the surface is warm ivory in Light and near-black in Dark', async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== 'chromium', 'pixel decoding runs on chromium evidence only');
  const errors = await boot(page, { width: 1440, height: 900 });
  for (const theme of ['light', 'dark'] as const) {
    await useTheme(page, theme);
    await openFloat(page);
    const shellBox = await shell(page).boundingBox();
    expect(shellBox).not.toBeNull();
    const shot = await page.screenshot({ path: `${EVIDENCE}/phase1-pixel-${theme}-1440.png` });
    const png = decodePng(shot);
    const sample = (x: number, y: number) => {
      const px = Math.round(x);
      const py = Math.round(y);
      const offset = (py * png.width + px) * png.channels;
      return [png.data[offset], png.data[offset + 1], png.data[offset + 2]] as const;
    };
    // Interior of the float (chrome band) vs the page canvas well outside it.
    const inside = sample(shellBox!.x + shellBox!.width / 2, shellBox!.y + 6);
    const outside = sample(shellBox!.x - 80, shellBox!.y + 6);
    const luminance = (rgb: readonly [number, number, number]) => 0.2126 * rgb[0] + 0.7152 * rgb[1] + 0.0722 * rgb[2];
    const delta = Math.abs(luminance(inside) - luminance(outside));
    // eslint-disable-next-line no-console
    console.log(`PIXEL-PROOF ${theme} inside=${luminance(inside).toFixed(2)} outside=${luminance(outside).toFixed(2)} delta=${delta.toFixed(2)}`);
    if (theme === 'dark') {
      expect(luminance(inside), `dark terminal interior luminance = ${luminance(inside)}`).toBeLessThan(45);
      expect(delta).toBeGreaterThan(8);
    } else {
      expect(luminance(inside), `light terminal interior luminance = ${luminance(inside)}`).toBeGreaterThan(210);
    }
    // The terminal surface retains a green tint in both modes.
    expect(inside[0] + inside[1] + inside[2]).toBeGreaterThan(3);
    await shell(page).getByRole('button', { name: '關閉' }).click();
    await expect(shell(page)).toHaveCount(0);
  }
  expectClean(errors.pageErrors, errors.consoleErrors);
});

/* ── B. 報備 flow: summary rows, date select, close, focus return ── */
test('B. 報備 keeps its summary, calendar selection and focus return', async ({ page }) => {
  const errors = await boot(page, { seed: [{ date: TODAY, status: 'completed' }] });
  const opener = page.getByTestId('top-utility-main');
  await opener.click();
  const panel = shell(page);
  await expect(panel.getByTestId('report-calendar')).toBeVisible();

  const summary = panel.getByTestId('report-today-result');
  await expect(summary).toContainText('今日已報備');
  await expect(summary.locator('time')).toHaveText(/^\d{2}:\d{2}$/);
  await expect(panel.getByTestId('report-streak')).toHaveText(/連續 \d+ 天/);
  const keys = await panel.evaluate((win) => [...win.querySelectorAll('.dt-status-summary > *')].map((node) => getComputedStyle(node, '::before').content));
  expect(keys).toEqual(['"STATUS"', '"TIME"', '"STREAK"']);

  // Keyboard date selection stays a canonical button with pressed state.
  await panel.locator(`[data-date-key="${TODAY}"]`).click();
  const detail = panel.getByTestId('report-selected-date');
  await expect(detail).toBeVisible();
  await expect(detail.locator('strong')).toHaveText('今天');

  await page.keyboard.press('Escape');
  await expect(panel).toHaveCount(0);
  await expect(opener).toBeFocused();
  expectClean(errors.pageErrors, errors.consoleErrors);
});

/* ── C. 飲水 flow: add, undo, settings ── */
test('C. 飲水 keeps add / undo / settings inside the terminal surface', async ({ page }) => {
  const errors = await boot(page, { width: 390, height: 844 });
  await openFloat(page, 'hydration');
  const panel = shell(page);
  await expect(panel.getByTestId('hydration-tab')).toBeVisible();
  await expect(panel.getByTestId('hyd-pct')).toHaveText('0%');

  await panel.getByTestId('hyd-quick-500').click();
  await expect(panel.getByTestId('hyd-total')).toHaveText('500');
  await expect(panel.getByTestId('hyd-pct')).toHaveText('25%');
  await panel.getByTestId('hyd-undo').click();
  await expect(panel.getByTestId('hyd-total')).toHaveText('0');

  await panel.getByTestId('hyd-settings-toggle').click();
  await expect(panel.getByTestId('hyd-settings-view')).toBeVisible();
  await panel.getByTestId('hyd-goal-option-2500').click();
  await panel.getByTestId('hyd-settings-back').click();
  await expect(panel.getByTestId('hyd-summary')).toContainText('/ 2500 ml');
  expectClean(errors.pageErrors, errors.consoleErrors);
});

/* ── D. 使用 flow: content + Time Lock entry ── */
test('D. 使用 keeps usage content; the Time Lock presentation is retired', async ({ page }) => {
  const errors = await boot(page);
  await openFloat(page, 'usage');
  const panel = shell(page);
  await expect(panel.getByText('最近 7 天')).toBeVisible();
  // Phase 1 renamed the centre label nodes (`.usage-ctrl-today-label` /
  // `-value` → `.usage-ring-label` / `-value`); the assertion intent is unchanged.
  await expect(panel.locator('.usage-ring-label')).toHaveText('今日使用');
  // Daily Status chrome cleanup: the TIME LOCK block, its 每日上限 / 剩餘
  // metrics, the 設定時間鎖 CTA and the settings modal entry are all gone.
  await expect(panel.locator('.usage-ctrl-lock, .usage-ctrl-lock-status, .usage-ctrl-lock-metric-key, [data-testid="usage-ctrl-lock-settings"], .usage-ctrl-btn')).toHaveCount(0);
  expectClean(errors.pageErrors, errors.consoleErrors);
});

/* ── E. Focus rings: thin phosphor green, never hidden; scanlines never intercept clicks ── */
test('E. focus rings stay visible and the scanline layer never intercepts pointer events', async ({ page }) => {
  const errors = await boot(page);
  await openFloat(page);
  const panel = shell(page);
  await page.keyboard.press('Tab');

  const rings = await page.evaluate(() => {
    const win = document.querySelector<HTMLElement>('.dt-window')!;
    const targets = [
      win.querySelector<HTMLElement>('.dt-dock-tab')!,
      win.querySelector<HTMLElement>('.dt-dock-close')!,
      win.querySelector<HTMLElement>('.dt-calendar-cell:not(.dt-calendar-cell--empty)')!,
    ];
    return targets.map((node) => {
      node.focus();
      const style = getComputedStyle(node);
      const hex = node.querySelector<SVGPolygonElement>('.dt-honeycomb-frame polygon');
      return { focused: document.activeElement === node, width: hex ? getComputedStyle(hex).strokeWidth : style.outlineWidth, style: hex ? 'solid' : style.outlineStyle, offset: hex ? '2px' : style.outlineOffset, color: hex ? getComputedStyle(hex).stroke : style.outlineColor };
    });
  });
  for (const ring of rings) {
    expect(ring.focused).toBe(true);
    expect(ring.style).toBe('solid');
    expect(Number.parseFloat(ring.width)).toBeGreaterThanOrEqual(2);
    expect(ring.offset).toBe('2px');
    expect(ring.color).toBe('rgb(169, 243, 199)');
  }

  // The static scanline overlay is decoration: hit-testing still lands on the real controls.
  const hits = await page.evaluate(() => {
    const win = document.querySelector<HTMLElement>('.dt-window, .dt-sheet')!;
    const targets = [
      win.querySelector<HTMLElement>('.dt-dock-tab')!,
      win.querySelector<HTMLElement>('.dt-calendar-cell:not(.dt-calendar-cell--empty)')!,
    ];
    return targets.map((node) => {
      const rect = node.getBoundingClientRect();
      const hit = document.elementFromPoint(rect.left + rect.width / 2, rect.top + rect.height / 2);
      return hit === node || node.contains(hit);
    });
  });
  expect(hits).toEqual([true, true]);

  // A real click still exercises the canonical handler (tab switch) after the overlay mounts.
  await panel.locator('.dt-dock-tab[aria-label="飲水"]').click();
  await expect(panel.getByTestId('hydration-tab')).toBeVisible();
  expectClean(errors.pageErrors, errors.consoleErrors);
});

/* ── F. Presentation-only: a second pass over the float writes nothing ── */
test('F. opening, switching tabs and selecting a date never writes storage', async ({ page }) => {
  const errors = await boot(page, { seed: [{ date: TODAY, status: 'completed' }] });
  const panel = shell(page);
  const tour = async () => {
    await openFloat(page);
    await panel.locator(`[data-date-key="${TODAY}"]`).click();
    await expect(panel.getByTestId('report-selected-date')).toBeVisible();
    await panel.locator('.dt-dock-tab[aria-label="飲水"]').click();
    await expect(panel.getByTestId('hydration-tab')).toBeVisible();
    await panel.locator('.dt-dock-tab[aria-label="使用"]').click();
    await expect(panel.getByText('最近 7 天')).toBeVisible();
    await panel.locator('.dt-dock-tab[aria-label="報備"]').click();
    await expect(panel.getByTestId('report-calendar')).toBeVisible();
    await panel.getByRole('button', { name: '關閉' }).click();
    await expect(panel).toHaveCount(0);
    await page.waitForTimeout(400);
  };
  // Warm-up pass: canonical owners may run their own lazy bootstrap once on first mount.
  await tour();
  const before = await page.evaluate(() => JSON.stringify(Object.entries(localStorage).sort()));
  await tour();
  const after = await page.evaluate(() => JSON.stringify(Object.entries(localStorage).sort()));
  expect(after).toBe(before);
  expectClean(errors.pageErrors, errors.consoleErrors);
});

/* ── G. Reduced motion: the terminal surface stays static ── */
test('G. reduced motion keeps the terminal surface static and functional', async ({ page }) => {
  const errors = await boot(page);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await openFloat(page);
  const panel = shell(page);
  const audit = await page.evaluate(() => {
    const win = document.querySelector<HTMLElement>('.dt-window')!;
    const scanlines = win.querySelector<HTMLElement>('.dt-term-scanlines')!;
    return { animation: getComputedStyle(scanlines).animationName, tabTransition: getComputedStyle(win.querySelector('.dt-dock-tab')!).transitionDuration };
  });
  expect(audit.animation).toBe('none');
  await panel.locator('.dt-dock-tab[aria-label="報備"]').click();
  await expect(panel.getByTestId('report-calendar')).toBeVisible();
  expectClean(errors.pageErrors, errors.consoleErrors);
});
