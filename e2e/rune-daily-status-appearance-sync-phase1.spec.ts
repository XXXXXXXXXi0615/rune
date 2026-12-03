import { expect, test, type Page } from '@playwright/test';
import { collectErrors, expectClean, prepareInteractiveApp, unlockWithDefaults } from './helpers/unlock';

const TODAY = '2026-09-20';
const LATE = '2026-09-17';
const DONE = '2026-09-18';
const MISSED = '2026-09-19';

async function boot(page: Page, width: number, desktop: boolean, theme: 'light' | 'dark' | 'system') {
  const errors = collectErrors(page);
  await page.clock.install({ time: new Date('2026-09-20T10:00:00') });
  await unlockWithDefaults(page);
  await page.addInitScript(({ width, desktop, theme }) => {
    const app = JSON.parse(localStorage.getItem('lunartide_data') ?? '{"state":{},"version":0}');
    app.state.theme = theme;
    localStorage.setItem('lunartide_data', JSON.stringify(app));
    const record = (date: string, status: string) => ({ id: date, date, kind: 'clock_in', status, clockInAt: status === 'makeup_required' ? null : `${date}T08:00:00.000Z`, clockOutAt: null, isLate: status === 'late', graceMinutesUsed: 0, report: null, makeupReason: null, moonDewAwarded: 0, ticketNumber: date, createdAt: `${date}T08:00:00.000Z`, updatedAt: `${date}T08:00:00.000Z` });
    localStorage.setItem('lunartide-check-in', JSON.stringify({ version: 1, state: { records: [record('2026-09-17', 'late'), record('2026-09-18', 'completed'), record('2026-09-19', 'makeup_required'), record('2026-09-20', 'completed')], corrections: [], settlements: [], policy: { mode: 'simple', clockInDeadline: '23:59', clockOutDeadline: '23:59', graceMinutes: 30, makeupHours: 48, consequenceLevel: 'standard', requireReport: false }, milestoneRewards: [], dismissedTodayDate: null } }));
    if (desktop) localStorage.setItem('lunartide-daily-tide-window-position', JSON.stringify({ x: 100, y: 80, width }));
  }, { width, desktop, theme });
  await page.setViewportSize({ width: desktop ? 1440 : width, height: desktop ? 900 : width === 430 ? 932 : width === 390 ? 844 : 800 });
  await page.goto('/', { waitUntil: 'commit' });
  await expect(page.locator('#pre-splash')).toHaveCount(0, { timeout: 15000 });
  await prepareInteractiveApp(page);
  await expect(page.locator('html')).toHaveAttribute('data-theme', theme === 'system' ? 'dark' : theme);
  await page.getByTestId('top-utility-main').click();
  await expect(page.getByTestId('report-calendar')).toBeVisible();
  return errors;
}

test('system Appearance tracks OS preference while the float is open', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'dark' });
  const errors = await boot(page, 640, true, 'system');
  const win = page.locator('.dt-window');
  await expect(win).toHaveCSS('background-color', 'rgba(5, 13, 10, 0.88)');
  await page.emulateMedia({ colorScheme: 'light' });
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
  await expect(win).toHaveCSS('background-color', 'rgba(250, 247, 234, 0.95)');
  expectClean(errors.pageErrors, errors.consoleErrors);
});

for (const mode of [
  ...[1440, 720, 640, 480, 360].map((width) => ({ width, desktop: true })),
  ...[360, 390, 430].map((width) => ({ width, desktop: false })),
]) for (const theme of ['light', 'dark'] as const) {
  test(`${mode.desktop ? 'float' : 'mobile'} ${mode.width} ${theme}: terminal palette and geometry`, async ({ page }, testInfo) => {
    const errors = await boot(page, mode.width, mode.desktop, theme);
    const win = page.locator('.dt-window, .dt-sheet');
    const audit = await win.evaluate((root) => {
      const style = getComputedStyle(root);
      const cells = [...root.querySelectorAll<HTMLElement>('.dt-honeycomb-heatmap button.dt-calendar-cell')];
      const frames = cells.map((cell) => cell.querySelector<SVGElement>('.dt-honeycomb-frame')!.getBoundingClientRect());
      const rgb = (value: string) => [...value.matchAll(/[\d.]+/g)].slice(0, 3).map((match) => Number(match[0]));
      const missed = root.querySelector<HTMLElement>('.dt-calendar-cell--missed')!;
      const late = root.querySelector<HTMLElement>('.dt-calendar-cell--late')!;
      const today = root.querySelector<HTMLElement>('.dt-calendar-cell--today')!;
      return {
        surface: style.backgroundColor, text: style.color, panel: getComputedStyle(root.querySelector('.dt-status-summary')!).backgroundColor,
        scanline: getComputedStyle(root.querySelector('.dt-term-scanlines')!).backgroundImage,
        scanlineOpacity: getComputedStyle(root.querySelector('.dt-term-scanlines')!).opacity,
        dateRatios: frames.map((frame) => frame.width / frame.height),
        statusColors: [missed, late, today].map((cell) => getComputedStyle(cell.querySelector('polygon')!).stroke),
        trafficLights: root.querySelectorAll('.dt-term-lights .dt-light').length,
        resize: root.querySelector('[data-dt-resize]')?.getBoundingClientRect().width ?? 0,
        overflowX: document.documentElement.scrollWidth - document.documentElement.clientWidth,
        bodyOverflowX: root.querySelector<HTMLElement>('.dt-dock-body')!.scrollWidth - root.querySelector<HTMLElement>('.dt-dock-body')!.clientWidth,
        surfaceRgb: rgb(style.backgroundColor), textRgb: rgb(style.color),
      };
    });
    if (theme === 'light') {
      expect(Math.min(...audit.surfaceRgb)).toBeGreaterThan(225);
      expect(Math.max(...audit.textRgb)).toBeLessThan(100);
      expect(Number(audit.scanlineOpacity)).toBe(.55);
    } else {
      expect(Math.max(...audit.surfaceRgb)).toBeLessThan(40);
      expect(Math.min(...audit.textRgb)).toBeGreaterThan(120);
      expect(Number(audit.scanlineOpacity)).toBe(.9);
    }
    for (const ratio of audit.dateRatios) expect(Math.abs(ratio - 48 / 44)).toBeLessThan(.015);
    expect(new Set(audit.statusColors).size).toBe(3);
    expect(audit.overflowX).toBeLessThanOrEqual(0);
    expect(audit.bodyOverflowX).toBeLessThanOrEqual(0);
    if (mode.desktop) { expect(audit.trafficLights).toBe(3); expect(audit.resize).toBeGreaterThan(0); }
    else { expect(audit.trafficLights).toBe(0); expect(audit.resize).toBe(0); }
    await win.locator(`[data-date-key="${LATE}"]`).click();
    await expect(win.getByTestId('report-selected-date')).toContainText('遲到');
    await expect(page.getByRole('dialog', { name: '今日狀態' })).toHaveCount(1);
    if (mode.width === 1440 || (!mode.desktop && mode.width === 390)) await page.screenshot({ path: testInfo.outputPath(`appearance-${mode.desktop ? 'float' : 'mobile'}-${mode.width}-${theme}.png`) });
    expectClean(errors.pageErrors, errors.consoleErrors);
  });
}

test('global Appearance changes the open float without local theme state; tabs and focus stay intact', async ({ page }) => {
  const errors = await boot(page, 640, true, 'dark');
  const win = page.locator('.dt-window');
  const opener = page.getByTestId('top-utility-main');
  await page.getByRole('button', { name: '切換至淺色模式' }).click();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
  await expect.poll(async () => win.evaluate((node) => getComputedStyle(node).backgroundColor)).toContain('250, 247, 234');
  await win.getByRole('button', { name: '飲水' }).click();
  await expect(win.getByTestId('hydration-tab')).toBeVisible();
  await win.getByRole('button', { name: '使用' }).click();
  await expect(win.getByText('最近 7 天')).toBeVisible();
  await expect(win.getByTestId('usage-ctrl-lock-settings')).toHaveCount(0);
  await win.getByRole('button', { name: '報備' }).first().click();
  await expect(win.getByTestId('report-calendar')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(win).toHaveCount(0);
  await expect(opener).toBeFocused();
  expectClean(errors.pageErrors, errors.consoleErrors);
});

for (const desktop of [true, false]) {
  test(`${desktop ? 'desktop' : 'mobile'} theme switch preserves geometry, storage and date semantics`, async ({ page }) => {
    if (!desktop) await page.emulateMedia({ colorScheme: 'dark' });
    const errors = await boot(page, desktop ? 480 : 390, desktop, desktop ? 'dark' : 'system');
    const win = page.locator('.dt-window, .dt-sheet');
    await win.locator(`[data-date-key="${LATE}"]`).click();
    const snapshot = () => win.evaluate((root) => {
      const rect = root.getBoundingClientRect();
      const cells = [...root.querySelectorAll<HTMLElement>('.dt-calendar-cell')];
      const cell = (className: string) => cells.find((item) => item.classList.contains(className))!;
      return {
        rect: { x: rect.x, y: rect.y, width: rect.width, height: rect.height },
        positionStorage: localStorage.getItem('lunartide-daily-tide-window-position'),
        storageKeys: Object.keys(localStorage).sort(),
        dateNames: cells.map((item) => item.getAttribute('aria-label')),
        statusClasses: ['today', 'checked', 'missed', 'late'].map((name) => cell(`dt-calendar-cell--${name}`).className),
        selectedDate: root.querySelector('.dt-calendar-cell[aria-pressed="true"]')?.getAttribute('data-date-key'),
        selectedDetail: root.querySelector('[data-testid="report-selected-date"]')?.textContent,
        overflowX: document.documentElement.scrollWidth - document.documentElement.clientWidth,
        bodyOverflowX: root.querySelector<HTMLElement>('.dt-dock-body')!.scrollWidth - root.querySelector<HTMLElement>('.dt-dock-body')!.clientWidth,
      };
    });
    const before = await snapshot();
    if (desktop) await page.getByRole('button', { name: '切換至淺色模式' }).click();
    else await page.emulateMedia({ colorScheme: 'light' });
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
    await expect(win).toHaveCSS('background-color', desktop ? 'rgba(250, 247, 234, 0.95)' : 'rgba(250, 247, 234, 0.97)');
    const light = await snapshot();
    if (desktop) await page.getByRole('button', { name: '切換至深色模式' }).click();
    else await page.emulateMedia({ colorScheme: 'dark' });
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
    await expect(win).toHaveCSS('background-color', desktop ? 'rgba(5, 13, 10, 0.88)' : 'rgba(4, 11, 9, 0.96)');
    const restored = await snapshot();
    for (const current of [light, restored]) {
      for (const key of ['x', 'y', 'width', 'height'] as const) expect(Math.abs(current.rect[key] - before.rect[key])).toBeLessThanOrEqual(1);
      expect(current.positionStorage).toBe(before.positionStorage);
      expect(current.storageKeys).toEqual(before.storageKeys);
      expect(current.dateNames).toEqual(before.dateNames);
      expect(current.statusClasses).toEqual(before.statusClasses);
      expect(current.selectedDate).toBe(LATE);
      expect(current.selectedDetail).toBe(before.selectedDetail);
      expect(current.overflowX).toBeLessThanOrEqual(0);
      expect(current.bodyOverflowX).toBeLessThanOrEqual(0);
    }
    expectClean(errors.pageErrors, errors.consoleErrors);
  });
}

for (const theme of ['light', 'dark'] as const) for (const desktop of [true, false]) {
  test(`${desktop ? 'desktop' : 'mobile'} ${theme}: three tabs, close and window controls`, async ({ page }) => {
    const errors = await boot(page, desktop ? 480 : 390, desktop, theme);
    const win = page.locator('.dt-window, .dt-sheet');
    const opener = page.getByTestId('top-utility-main');
    await win.locator(`[data-date-key="${DONE}"]`).click();
    await expect(win.getByTestId('report-selected-date')).toContainText('準時');
    await win.getByRole('button', { name: '飲水' }).click();
    await expect(win.getByTestId('hydration-tab')).toBeVisible();
    await win.getByTestId('hyd-quick-500').click();
    await expect(win.getByTestId('hyd-total')).toHaveText('500');
    await win.getByRole('button', { name: '使用' }).click();
    await expect(win.getByText('最近 7 天')).toBeVisible();
    // Daily Status chrome cleanup: the Time Lock entry was retired.
    await expect(win.getByTestId('usage-ctrl-lock-settings')).toHaveCount(0);
    await win.getByRole('button', { name: '報備' }).first().click();
    await page.keyboard.press('Tab');
    await win.getByRole('button', { name: '報備' }).first().focus();
    const focus = await win.getByRole('button', { name: '報備' }).first().evaluate((node) => ({ width: getComputedStyle(node).outlineWidth, color: getComputedStyle(node).outlineColor }));
    expect(focus.width).toBe('2px');
    expect(focus.color).not.toBe('rgba(0, 0, 0, 0)');
    expect(await win.locator('.dt-dock-body').evaluate((node) => getComputedStyle(node).overflowY)).toBe('auto');
    if (desktop) {
      const handle = win.locator('[data-resize-corner="bottom-right"]');
      await handle.focus();
      expect(await handle.evaluate((node) => getComputedStyle(node).outlineWidth)).toBe('2px');
      const widthBeforeKeyboardResize = await win.evaluate((node) => Math.round(node.getBoundingClientRect().width));
      await page.keyboard.press('ArrowRight');
      const resizedWidth = widthBeforeKeyboardResize + 8;
      await expect.poll(async () => win.evaluate((node) => Math.round(node.getBoundingClientRect().width))).toBe(resizedWidth);
      const zoom = win.locator('.dt-light--zoom');
      await zoom.click();
      await expect.poll(async () => win.evaluate((node) => Math.round(node.getBoundingClientRect().width))).toBe(820);
      await zoom.click();
      await expect.poll(async () => win.evaluate((node) => Math.round(node.getBoundingClientRect().width))).toBe(resizedWidth);
      const collapse = win.locator('.dt-light--min');
      await collapse.click();
      await expect(win).toHaveAttribute('data-collapsed', 'true');
      await collapse.click();
      await expect(win).not.toHaveAttribute('data-collapsed', 'true');
    } else {
      await expect(win.locator('[data-dt-resize], .dt-dock-reset')).toHaveCount(0);
    }
    await win.getByRole('button', { name: '關閉' }).click();
    await expect(win).toHaveCount(0);
    await expect(opener).toBeFocused();
    expectClean(errors.pageErrors, errors.consoleErrors);
  });
}
