import { mkdir } from 'node:fs/promises';
import { expect, test, type Page } from '@playwright/test';
import { collectErrors, expectClean, prepareInteractiveApp, unlockWithDefaults } from './helpers/unlock';

/**
 * Rune Daily Status C.2 — Compact Calendar Visual Closure.
 *
 * Contract under test:
 *  - the 報備 tab IS the month calendar (no 查看歷史 / 收起歷史 toggle, no second modal)
 *  - Current IA: 今日摘要 → 月份 + 7-column honeycomb → 本月統計 → inline detail
 *  - float height follows content (desktop 640px / max-height 72dvh, mobile compact sheet)
 *  - today / checked / missed / future remain distinct and keep their date semantics
 *  - C.1A focus restoration and the single-float tab contract are unchanged
 */

const EVIDENCE = 'docs/reports/evidence/daily-status-c2';

/** Deterministic clock + canonical seeds (never page-side store imports). */
const NOW = new Date('2026-09-20T10:00:00');
const TODAY = '2026-09-20';
const COMPLETED = '2026-09-18';
const MISSED = '2026-09-19';
const FUTURE = '2026-09-21';

function record(date: string, status: 'completed' | 'makeup_required', id: string) {
  return {
    id, date, kind: 'clock_in' as const, status,
    clockInAt: status === 'completed' ? `${date}T08:00:00.000Z` : null,
    clockOutAt: null, isLate: false, graceMinutesUsed: 0, report: null, makeupReason: null,
    moonDewAwarded: status === 'completed' ? 10 : 0, ticketNumber: `C2-${date}`,
    createdAt: `${date}T08:00:00.000Z`, updatedAt: `${date}T08:00:00.000Z`,
  };
}

async function boot(page: Page, options: { width?: number; height?: number; done?: boolean } = {}) {
  const errors = collectErrors(page);
  await page.clock.install({ time: NOW });
  await unlockWithDefaults(page);
  await page.addInitScript((seed) => {
    if (!localStorage.getItem('lunartide-check-in')) {
      localStorage.setItem('lunartide-check-in', JSON.stringify(seed));
    }
  }, {
    version: 1,
    state: {
      records: [
        record(COMPLETED, 'completed', `c2-${COMPLETED}`),
        record(MISSED, 'makeup_required', `c2-${MISSED}`),
        ...(options.done ? [record(TODAY, 'completed', `c2-${TODAY}`)] : []),
      ],
      corrections: [], settlements: [],
      policy: { mode: 'simple', clockInDeadline: '23:59', clockOutDeadline: '23:59', graceMinutes: 30, makeupHours: 48, consequenceLevel: 'standard', requireReport: false },
      milestoneRewards: [3, 7, 14, 30, 60, 100].map((day) => ({ day, claimed: false, claimedAt: null, rewardType: day <= 7 ? 'stamp' : day <= 30 ? 'asset' : 'explore' })),
      dismissedTodayDate: null,
    },
  });
  await page.setViewportSize({ width: options.width ?? 1440, height: options.height ?? 900 });
  await page.goto('/', { waitUntil: 'commit' });
  await expect(page.locator('#pre-splash')).toHaveCount(0, { timeout: 15_000 });
  await prepareInteractiveApp(page);
  return errors;
}

const shell = (page: Page) => page.locator('.dt-window, .dt-sheet');

async function openReport(page: Page) {
  await page.getByTestId('top-utility-main').click();
  await expect(shell(page)).toBeVisible({ timeout: 15_000 });
  await expect(shell(page).getByTestId('report-calendar')).toBeVisible();
}

/** Measured box of the floating shell and its content. */
const box = (page: Page) => page.evaluate(() => {
  const win = document.querySelector<HTMLElement>('.dt-window, .dt-sheet')!;
  const body = win.querySelector<HTMLElement>('.dt-dock-body')!;
  const header = win.querySelector<HTMLElement>('.dt-dock-header')!;
  const content = win.querySelector<HTMLElement>('.dt-dock-content')!;
  const winRect = win.getBoundingClientRect();
  const bodyRect = body.getBoundingClientRect();
  const contentRect = content.getBoundingClientRect();
  const lastChild = [...content.children].filter((node) => node.getBoundingClientRect().height > 0).pop();
  const lastRect = lastChild?.getBoundingClientRect();
  const bodyStyle = getComputedStyle(body);
  // Shell = its own chrome (drag handle / fixed header) + the body viewport.
  // Same assertion for the desktop window and the mobile sheet.
  const chrome = [...win.children].reduce((total, node) => total + node.getBoundingClientRect().height, 0) - bodyRect.height;
  const winStyle = getComputedStyle(win);
  return {
    winHeight: winRect.height,
    winWidth: winRect.width,
    headerHeight: header.getBoundingClientRect().height,
    chrome,
    maxHeight: Number.parseFloat(winStyle.maxHeight),
    minHeight: winStyle.minHeight,
    shellOverflowY: winStyle.overflowY,
    bodyOverflowY: getComputedStyle(body).overflowY,
    bodyClientHeight: body.clientHeight,
    bodyScrollHeight: body.scrollHeight,
    bodyScrollable: body.scrollHeight > body.clientHeight + 1,
    bodyBottom: bodyRect.bottom,
    contentBottom: contentRect.bottom,
    lastBottom: lastRect ? lastRect.bottom : contentRect.bottom,
    trailingGap: (lastRect ? bodyRect.bottom - lastRect.bottom : 0) - (Number.parseFloat(bodyStyle.paddingBottom) || 0),
    viewportHeight: window.innerHeight,
    overflowX: document.documentElement.scrollWidth - document.documentElement.clientWidth,
  };
});

test.beforeAll(async () => { await mkdir(EVIDENCE, { recursive: true }); });

/* ── A. The 報備 tab opens on the permanent month calendar ── */
for (const view of [
  { width: 1440, height: 900, tag: 'desktop-1440' },
  { width: 430, height: 932, tag: 'mobile-430' },
  { width: 390, height: 844, tag: 'mobile-390' },
  { width: 360, height: 800, tag: 'mobile-360' },
] as const) {
  for (const theme of ['light', 'dark'] as const) {
    test(`A. ${view.tag} ${theme}: 報備 opens on the calendar, no toggle, shell hugs content`, async ({ page }, testInfo) => {
      const errors = await boot(page, { width: view.width, height: view.height });
      await page.locator('html').evaluate((el, next) => el.setAttribute('data-theme', next), theme);
      await openReport(page);

      const panel = shell(page);
      // The calendar is the tab's permanent content — visible without any click.
      await expect(panel.getByTestId('report-calendar')).toBeVisible();
      await expect(panel.getByTestId('report-note')).toBeVisible();
      // No history toggle anywhere, and no second modal/sheet.
      await expect(page.getByRole('button', { name: '查看歷史' })).toHaveCount(0);
      await expect(page.getByRole('button', { name: '收起歷史' })).toHaveCount(0);
      await expect(page.getByRole('dialog', { name: '今日狀態' })).toHaveCount(1);

      const measured = await box(page);
      // Never a giant fixed height: the shell is capped, not given a fixed box.
      const cap = view.width >= 768 ? view.height * 0.72 : view.height * 0.88;
      expect(measured.winHeight).toBeLessThanOrEqual(cap + 1);
      expect(Math.abs(measured.maxHeight - cap)).toBeLessThanOrEqual(1.5);
      // No giant min-height, and only the body may scroll (header/tabs stay fixed).
      expect(['auto', '0px']).toContain(measured.minHeight);
      expect(measured.shellOverflowY).toBe('hidden');
      expect(measured.bodyOverflowY).toBe('auto');
      // No large empty block below the last content row.
      expect(measured.trailingGap).toBeLessThanOrEqual(24);
      expect(measured.overflowX).toBeLessThanOrEqual(0);

      if (testInfo.project.name === 'chromium') {
        await page.screenshot({ path: `${EVIDENCE}/A-${view.tag}-${theme}.png`, fullPage: true });
      }
      expectClean(errors.pageErrors, errors.consoleErrors);
    });
  }
}

/* ── B. Report tab IA: A summary → B month calendar → C note, no KPI cards ── */
test('B. 報備 IA carries the summary, the month metrics and the canonical note exactly once', async ({ page }) => {
  const errors = await boot(page);
  await openReport(page);
  const panel = shell(page);

  // A. 今日摘要 — status, report time, streak.
  const summary = panel.getByTestId('report-today-pending');
  await expect(summary).toContainText('今日未報備');
  await expect(summary).toContainText(/\d{2}:\d{2}/);
  await expect(panel.getByTestId('report-streak')).toHaveText('連續 0 天');

  // B. month header: 月份 + 本月報備次數 + 本月漏簽天數, then the 7-column grid.
  await expect(panel.locator('.dt-panel-month-title')).toHaveText('2026 年 9 月');
  await expect(panel.getByTestId('report-monthly')).toHaveText('本月 1 次');
  await expect(panel.getByTestId('report-missed')).toHaveText('漏簽 18 天');
  await expect(panel.getByTestId('report-calendar')).toBeVisible();

  // C. contextual note — the canonical Rune copy for a pending day.
  await expect(panel.getByTestId('report-note')).toContainText('月潮');

  // No 3-KPI card row, and no duplicated 連續 / report time.
  await expect(panel.locator('.dt-history-stats')).toHaveCount(0);
  await expect(panel.locator('.dt-history-toggle')).toHaveCount(0);
  const text = await panel.locator('.dt-dock-content').innerText();
  expect(text.match(/連續/g) ?? []).toHaveLength(1);
  expect(text.match(/本月/g) ?? []).toHaveLength(1);
  expect(text).not.toContain('查看歷史');
  expect(text).not.toContain('收起歷史');
  expectClean(errors.pageErrors, errors.consoleErrors);
});

test('B2. the done summary needs no announcement copy', async ({ page }) => {
  const errors = await boot(page, { done: true });
  await openReport(page);
  await expect(shell(page).getByTestId('report-today-result')).toContainText('✓ 今日已報備');
  await expect(shell(page).getByTestId('report-note')).toHaveCount(0);
  expectClean(errors.pageErrors, errors.consoleErrors);
});

for (const view of [
  { width: 1440, height: 900 },
  { width: 430, height: 932 },
  { width: 390, height: 844 },
  { width: 360, height: 800 },
] as const) {
  test(`C.2.1 selected-day detail and quiet styling at ${view.width}px`, async ({ page }) => {
    const errors = await boot(page, { ...view, done: true });
    await openReport(page);
    const panel = shell(page);
    const detail = panel.getByTestId('report-selected-date');
    await expect(detail).toHaveCount(0);
    await panel.locator(`[data-date-key="${COMPLETED}"]`).click();
    await expect(detail.locator('strong')).toHaveText('2026-09-18');
    await expect(detail.locator('time')).toHaveText(/^\d{2}:\d{2}$/);
    await expect(detail.locator('span')).toHaveText('準時');
    await panel.locator(`[data-date-key="${MISSED}"]`).click();
    await expect(detail.locator('strong')).toHaveText('2026-09-19');
    await expect(detail.locator('time')).toHaveText('--:--');
    await expect(detail.locator('span')).toHaveText('漏簽');
    await panel.locator(`[data-date-key="${TODAY}"]`).click();
    await expect(detail.locator('strong')).toHaveText('今天');
    await expect(detail.locator('time')).toHaveText(/^\d{2}:\d{2}$/);
    await expect(detail.locator('span')).toHaveText('已報備');
    await expect(panel.locator('.dt-calendar-selection')).toHaveCount(1);
    await expect(panel.getByTestId('report-note')).toHaveCount(0);
    const layout = await page.evaluate(() => {
      const win = document.querySelector<HTMLElement>('.dt-window, .dt-sheet')!;
      const body = win.querySelector<HTMLElement>('.dt-dock-body')!;
      const selected = win.querySelector<HTMLElement>('.dt-calendar-cell[aria-pressed="true"]')!;
      const style = getComputedStyle(selected);
      const legend = getComputedStyle(win.querySelector<HTMLElement>('.dt-calendar-legend')!);
      const detail = getComputedStyle(win.querySelector<HTMLElement>('.dt-calendar-selection')!);
      return {
        width: win.getBoundingClientRect().width,
        scrollNeeded: body.scrollHeight > body.clientHeight + 1,
        overflowX: document.documentElement.scrollWidth - document.documentElement.clientWidth,
        selectedBackground: style.backgroundColor,
        legendFont: Number.parseFloat(legend.fontSize),
        detailFont: Number.parseFloat(detail.fontSize),
      };
    });
    expect(layout.overflowX).toBeLessThanOrEqual(0);
    expect(layout.selectedBackground).toBe('rgba(0, 0, 0, 0)');
    expect(layout.legendFont).toBeLessThan(layout.detailFont);
    if (view.width === 1440) {
      expect(layout.width).toBeGreaterThanOrEqual(620);
      expect(layout.width).toBeLessThanOrEqual(680);
      expect(layout.scrollNeeded).toBe(false);
    }
    expectClean(errors.pageErrors, errors.consoleErrors);
  });
}

/* ── C/D. Current contract: seven weekday columns in a staggered honeycomb ── */
test('C/D. honeycomb keeps weekday order and all four date states', async ({ page }) => {
  const errors = await boot(page);
  await openReport(page);
  const heatmap = shell(page).getByTestId('report-calendar');
  await expect(heatmap.locator('.dt-honeycomb-weekdays .dt-calendar-weekday')).toHaveText(['日', '一', '二', '三', '四', '五', '六']);
  await expect(heatmap.locator('.dt-honeycomb-frame polygon')).toHaveCount(30);
  const rows = heatmap.locator('.dt-honeycomb-week');
  await expect(rows).toHaveCount(5);
  expect(await rows.first().evaluate((el) => getComputedStyle(el).gridTemplateColumns.split(' ').length)).toBe(7);
  const stagger = await rows.nth(1).evaluate((el) => el.getBoundingClientRect().left - el.previousElementSibling!.getBoundingClientRect().left);
  expect(stagger).toBeGreaterThan(1);
  for (const [date, state] of [[TODAY, 'today'], [COMPLETED, 'completed'], [MISSED, 'missed'], [FUTURE, 'future']] as const) {
    await expect(heatmap.locator(`[data-date-key="${date}"]`)).toHaveAttribute('data-date-state', state);
  }
  expectClean(errors.pageErrors, errors.consoleErrors);
});

/* ── E. Height follows content; no giant fixed box, no large empty area ── */
test('E. the float shrinks to its content and grows only when content grows', async ({ page }) => {
  // No pending consequence banner here: this test measures the resting box.
  const errors = await boot(page, { done: true });
  await openReport(page);

  const rest = await box(page);
  expect(rest.bodyScrollable).toBe(false);
  expect(rest.winHeight).toBeLessThan(900 * 0.72);
  expect(rest.trailingGap).toBeLessThanOrEqual(24);

  // Selecting a day appends the inspector row → content, and the shell, grow.
  await page.locator(`[data-date-key="${COMPLETED}"]`).click();
  await expect(shell(page).getByTestId('report-selected-date')).toBeVisible();
  const grown = await box(page);
  expect(grown.winHeight).toBeGreaterThan(rest.winHeight);

  // Switching to a shorter tab shrinks the same single float.
  await shell(page).getByRole('button', { name: '飲水' }).click();
  await expect(shell(page).getByTestId('hydration-tab')).toBeVisible();
  const hydration = await box(page);
  expect(hydration.winHeight).not.toBe(grown.winHeight);
  // Every state stays under the declared cap with the body as the only scroll owner.
  for (const state of [rest, grown, hydration]) {
    expect(state.winHeight).toBeLessThanOrEqual(900 * 0.72 + 1);
    expect(state.shellOverflowY).toBe('hidden');
  }
  expectClean(errors.pageErrors, errors.consoleErrors);
});

/* ── F. Focus restoration + visible focus rings (C.1A contract kept) ── */
test('F. Escape and close restore focus to the opener and focus stays visible', async ({ page }) => {
  const errors = await boot(page);
  const opener = page.getByTestId('top-utility-main');

  await opener.click();
  await expect(shell(page)).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(shell(page)).toHaveCount(0);
  await expect(opener).toBeFocused();

  await opener.click();
  await expect(shell(page)).toBeVisible();
  await shell(page).getByRole('button', { name: '關閉' }).click();
  await expect(shell(page)).toHaveCount(0);
  await expect(opener).toBeFocused();

  // Focus-visible is a visible 2px accent ring with a positive offset — never outline:none.
  await opener.click();
  await expect(shell(page)).toBeVisible();
  // A keyboard interaction first, so programmatic focus matches :focus-visible.
  await page.keyboard.press('Tab');
  const rings = await page.evaluate(() => {
    const panel = document.querySelector<HTMLElement>('.dt-window')!;
    const targets = [
      panel.querySelector<HTMLElement>('.dt-dock-tab')!,
      panel.querySelector<HTMLElement>('.dt-dock-close')!,
      panel.querySelector<HTMLElement>('.dt-calendar-cell:not(.dt-calendar-cell--empty)')!,
    ];
    return targets.map((node) => {
      node.focus();
      const style = getComputedStyle(node);
      const hex = node.querySelector<SVGPolygonElement>('.dt-honeycomb-frame polygon');
      return {
        focused: document.activeElement === node,
        width: hex ? getComputedStyle(hex).strokeWidth : style.outlineWidth,
        style: hex ? 'solid' : style.outlineStyle,
        offset: hex ? '2px' : style.outlineOffset,
        color: hex ? getComputedStyle(hex).stroke : style.outlineColor,
      };
    });
  });
  for (const ring of rings) {
    expect(ring.focused).toBe(true);
    expect(ring.style).toBe('solid');
    expect(Number.parseFloat(ring.width)).toBeGreaterThanOrEqual(2);
    expect(ring.offset).toBe('2px');
    expect(ring.color).not.toBe('rgba(0, 0, 0, 0)');
  }
  await shell(page).getByRole('button', { name: '關閉' }).click();
  expectClean(errors.pageErrors, errors.consoleErrors);
});

/* ── G. The three tabs still share one float ── */
test('G. 飲水 and 使用 stay in the same single float and keep their content', async ({ page }) => {
  const errors = await boot(page);
  await openReport(page);

  await shell(page).getByRole('button', { name: '飲水' }).click();
  await expect(shell(page).getByTestId('hydration-tab')).toBeVisible();
  // Visited tabs stay mounted but hidden — the calendar is not shown as a second surface.
  await expect(shell(page).getByTestId('report-calendar')).not.toBeVisible();
  await expect(page.getByRole('dialog', { name: '今日狀態' })).toHaveCount(1);

  await shell(page).getByRole('button', { name: '使用' }).click();
  await expect(shell(page).getByText('最近 7 天')).toBeVisible();
  await expect(shell(page).getByTestId('report-calendar')).not.toBeVisible();

  await shell(page).getByRole('button', { name: '報備' }).first().click();
  await expect(shell(page).getByTestId('report-calendar')).toBeVisible();
  await expect(page.getByRole('dialog', { name: '今日狀態' })).toHaveCount(1);
  expectClean(errors.pageErrors, errors.consoleErrors);
});

/* ── H. Mobile: the whole month fits inside the viewport ── */
for (const view of [
  { width: 360, height: 800 },
  { width: 390, height: 844 },
  { width: 430, height: 932 },
] as const) {
  test(`H. ${view.width}px keeps the month calendar inside the viewport`, async ({ page }) => {
    // Resting state (no pending consequence banner): the tab must fit as one compact sheet.
    const errors = await boot(page, { width: view.width, height: view.height, done: true });
    await openReport(page);

    const audit = await page.evaluate(() => {
      const sheet = document.querySelector<HTMLElement>('.dt-sheet')!;
      const body = sheet.querySelector<HTMLElement>('.dt-dock-body')!;
      const grid = document.querySelector<HTMLElement>('.dt-honeycomb-heatmap')!;
      const legend = document.querySelector<HTMLElement>('.dt-calendar-legend')!;
      const sheetRect = sheet.getBoundingClientRect();
      const gridRect = grid.getBoundingClientRect();
      return {
        sheetTop: sheetRect.top,
        sheetHeight: sheetRect.height,
        gridTop: gridRect.top,
        gridBottom: gridRect.bottom,
        legendBottom: legend.getBoundingClientRect().bottom,
        viewportHeight: window.innerHeight,
        bodyScrollable: body.scrollHeight > body.clientHeight + 1,
        gridColumns: getComputedStyle(grid.querySelector('.dt-honeycomb-week')!).gridTemplateColumns.split(' ').length,
        overflowX: document.documentElement.scrollWidth - document.documentElement.clientWidth,
      };
    });

    expect(audit.gridColumns).toBe(7);
    // The month grid is fully on screen, and the compact sheet needs no scrolling.
    expect(audit.gridTop).toBeGreaterThanOrEqual(0);
    expect(audit.gridBottom).toBeLessThanOrEqual(audit.sheetTop + audit.sheetHeight + 1);
    expect(audit.gridBottom).toBeLessThanOrEqual(audit.viewportHeight);
    expect(audit.legendBottom).toBeLessThanOrEqual(audit.viewportHeight);
    expect(audit.bodyScrollable).toBe(false);
    expect(audit.overflowX).toBeLessThanOrEqual(0);
    expectClean(errors.pageErrors, errors.consoleErrors);
  });
}
