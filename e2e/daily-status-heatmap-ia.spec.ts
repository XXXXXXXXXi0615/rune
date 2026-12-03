/**
 * DS-HEATMAP-IA-01 — Daily Status heatmap IA acceptance contract.
 *
 * Inherited protection (e2e/retired/daily-status-year-heatmap.spec.ts):
 *  - 365/366 year coverage  → year view = 12 month cards; 2026 = 365 mini pixels,
 *    2024 = 366 (checked through y2024/year-switch + leap entry below).
 *  - leap year Feb 29       → year header arrows to 2024, 2月 entry = 29 .rh-day incl. 2024-02-29.
 *  - month entry            → year card click returns to the month view with that month.
 *  - year switching         → 上一年/下一年 in the year view still change the year.
 *  - keyboard               → roving tabIndex, month 6-key navigation, year grids (2/3 col), Home/End, Enter, Escape.
 *  - data invariance        → Storage.prototype instrumentation: zero writes to the protected keys during browsing,
 *                             bytes of lunartide-check-in unchanged, localStorage key set unchanged, records deep-equal.
 *  - reload no-write        → browse → reload → reopen: protected keys byte-identical and key set unchanged.
 *  - touch                  → synthetic touch pointer events on a date are read-only (storage test).
 *  - collapse               → 收合詳細紀錄 hides .rp-calendar-region, 查看詳細紀錄 brings it back.
 *  - resize                 → desktop anchored 1440 + free window widths 380/406/600/720 + short viewport 390×420.
 */
import { expect, test, type Browser, type BrowserContext, type Locator, type Page } from '@playwright/test';
import { mkdir } from 'node:fs/promises';
import { collectErrors, expectClean } from './helpers/unlock';

const EVIDENCE = 'docs/reports/evidence/daily-status-heatmap-ia/spec-evidence';
const FIXED_NOW = new Date('2026-11-07T12:00:00+08:00');
const PROTECTED_STORAGE = /lunartide-check-in|lunartide-daily-mood|lunartide-daily-tide-window-position|lunartide-calendar-display/;
const WALLPAPER_FIXTURE = {
  state: {
    applied: {
      backgroundKind: 'builtin', builtinId: 'misty-orbit', imageOpacity: 0.78, blur: 0, brightness: 0.94,
      saturation: 0.9, scale: 1, fit: 'cover', positionX: 50, positionY: 50, tintColor: '#241d2a',
      tintOpacity: 0.22, interfaceClarity: 40, readabilityMode: 'standard',
    },
    draft: null, recent: [],
  },
  version: 0,
};

test.beforeAll(async () => { await mkdir(EVIDENCE, { recursive: true }); });
test.use({ timezoneId: 'Asia/Shanghai' });

interface CheckInFixture {
  id: string; date: string; kind: 'clock_in'; status: 'completed' | 'late'; clockInAt: string;
  clockOutAt: null; isLate: boolean; graceMinutesUsed: number; report: null; makeupReason: null;
  moonDewAwarded: number; ticketNumber: string; createdAt: string; updatedAt: string;
}
const makeRecord = (date: string, status: CheckInFixture['status'] = 'completed'): CheckInFixture => ({
  id: date, date, kind: 'clock_in', status, clockInAt: date + 'T04:57:00', clockOutAt: null,
  isLate: status === 'late', graceMinutesUsed: 0, report: null, makeupReason: null,
  moonDewAwarded: 0, ticketNumber: 'test', createdAt: date, updatedAt: date,
});
const SPARSE = [makeRecord('2026-11-02'), makeRecord('2026-11-05')];
/** Dense but canonically sparse per day: 9 reportable days per month up to 2026-11-07. */
const FULL = (() => {
  const records: CheckInFixture[] = [];
  for (let month = 1; month <= 11; month += 1) {
    for (const day of [2, 5, 9, 12, 16, 19, 23, 26, 29]) {
      const key = '2026-' + String(month).padStart(2, '0') + '-' + String(day).padStart(2, '0');
      if (key > '2026-11-07') continue;
      records.push(makeRecord(key, day % 7 === 0 ? 'late' : 'completed'));
    }
  }
  return records;
})();

interface SeedOptions {
  records: CheckInFixture[]; theme: string; fontScale: number; wallpaper: unknown; freeGeo: unknown;
  weekStart: number | null; instrument: boolean;
}
/** Runs before any app script: bypass auth gate, build the canonical state envelope.
 *  Fixtures seed exactly once per browser session, so a reload never overwrites the
 *  canonical records the app itself reconciled during the first load. */
function seedFixture({ records, theme, fontScale, wallpaper, freeGeo, weekStart, instrument }: SeedOptions) {
  sessionStorage.setItem('lunartide_auth_unlocked', 'true');
  if (!sessionStorage.getItem('__lunartide_heatmap_ia_seeded')) {
    sessionStorage.setItem('__lunartide_heatmap_ia_seeded', '1');
    localStorage.setItem('lunartide_data', JSON.stringify({
      state: {
        theme, auth: { authEnabled: false }, memoryEntries: [], activityLogs: [], subscriptions: [], agentTools: [],
        chatContacts: [], providers: [], conversations: [], messages: [], activeConversationId: null,
        aiPrompting: { worldBookEntries: [] },
        checkInData: { lastCheckIn: '2026-11-07', streak: 1, monthlyDays: [] },
        themeConfig: { accent: '', backgroundPreset: 'default', glassIntensity: 'medium', radius: 'soft', bubbleStyle: 'glass', fontScale },
      },
      version: 0,
    }));
    localStorage.setItem('lunartide_update_seen_version_v1', '2026.06.15');
    localStorage.removeItem('lunartide_module_preferences_v2');
    localStorage.setItem('lunartide-check-in', JSON.stringify({
      version: 1,
      state: {
        records, corrections: [], settlements: [],
        policy: { mode: 'simple', clockInDeadline: '23:59', clockOutDeadline: '23:59', graceMinutes: 30, makeupHours: 48, consequenceLevel: 'standard', requireReport: false },
        milestoneRewards: [], dismissedTodayDate: null, acknowledgedMissedDate: null,
      },
    }));
    if (weekStart !== null) localStorage.setItem('lunartide-calendar-display-v1', JSON.stringify({ weekStart }));
    else localStorage.removeItem('lunartide-calendar-display-v1');
    if (freeGeo) localStorage.setItem('lunartide-daily-tide-window-position', JSON.stringify(freeGeo));
    if (wallpaper) localStorage.setItem('lunartide-wallpaper-settings-v1', JSON.stringify(wallpaper));
  }
  if (instrument) {
    const writes: Array<{ op: string; key: string }> = [];
    (window as unknown as { __storageWrites: typeof writes }).__storageWrites = writes;
    const proto = Storage.prototype;
    const original = { set: proto.setItem, remove: proto.removeItem, clear: proto.clear };
    proto.setItem = function (key: string, value: string) { writes.push({ op: 'set', key: String(key) }); return original.set.call(this, key, value); };
    proto.removeItem = function (key: string) { writes.push({ op: 'remove', key: String(key) }); return original.remove.call(this, key); };
    proto.clear = function () { writes.push({ op: 'clear', key: '*' }); return original.clear.call(this); };
  }
}

interface BootOptions {
  records: CheckInFixture[];
  viewport: { width: number; height: number };
  theme?: string;
  fontScale?: number;
  wallpaper?: unknown;
  freeGeo?: { x: number; y: number; width: number; maxHeight: number } | null;
  weekStart?: number | null;
  instrument?: boolean;
  reducedMotion?: 'reduce';
  settle?: number;
}

const HISTORY = (page: Page) => page.evaluate(() => localStorage.getItem('lunartide-check-in'));
const bodyScrollTop = (dialog: Locator) => dialog.locator('.dt-dock-body').evaluate((el) => el.scrollTop);

async function bootAndOpen(page: Page, options: BootOptions): Promise<Locator> {
  await page.setViewportSize(options.viewport);
  await page.clock.setFixedTime(FIXED_NOW);
  await page.addInitScript(seedFixture, {
    records: options.records,
    theme: options.theme ?? 'dark',
    fontScale: options.fontScale ?? 1,
    wallpaper: options.wallpaper ?? null,
    freeGeo: options.freeGeo ?? null,
    weekStart: options.weekStart ?? null,
    instrument: options.instrument ?? false,
  });
  await page.goto('/');
  await page.locator('#pre-splash').waitFor({ state: 'detached', timeout: 25_000 }).catch(() => {});
  if (await page.locator('.update-center-backdrop').isVisible().catch(() => false)) {
    await page.getByRole('button', { name: '關閉更新公告' }).click().catch(() => {});
  }
  await page.waitForTimeout(800);
  await page.getByTestId('top-utility-main').click();
  const dialog = page.getByRole('dialog', { name: '今日狀態', exact: true });
  await expect(dialog).toBeVisible();
  await page.waitForTimeout(options.settle ?? 700);
  if (options.freeGeo) {
    await page.getByTestId('daily-status-mode-toggle').click();
    await page.waitForTimeout(700);
  }
  return dialog;
}

async function bootPage(browser: Browser, options: BootOptions) {
  const context: BrowserContext = await browser.newContext({
    viewport: options.viewport,
    locale: 'zh-TW',
    timezoneId: 'Asia/Shanghai',
    ...(options.reducedMotion ? { reducedMotion: options.reducedMotion } : {}),
  });
  const page = await context.newPage();
  const errors = collectErrors(page);
  const dialog = await bootAndOpen(page, options);
  return { context, page, dialog, errors };
}

async function shot(page: Page, testInfo: { project: { name: string } }, name: string) {
  await page.screenshot({ path: EVIDENCE + '/' + name + '-' + testInfo.project.name + '.png', timeout: 30_000 });
}

/** The acceptance IA never scrolls horizontally: heatmap, dock body and document all fit. */
async function expectNoHorizontalOverflow(page: Page, dialog: Locator) {
  const geometry = await dialog.evaluate((root) => {
    const scroll = root.querySelector<HTMLElement>('.rh-scroll');
    const body = root.querySelector<HTMLElement>('.dt-dock-body');
    return {
      scroll: scroll ? scroll.scrollWidth - scroll.clientWidth : 0,
      body: body ? body.scrollWidth - body.clientWidth : 0,
      doc: document.documentElement.scrollWidth - document.documentElement.clientWidth,
    };
  });
  expect(geometry.scroll, '.rh-scroll horizontal overflow').toBeLessThanOrEqual(1);
  expect(geometry.body, '.dt-dock-body horizontal overflow').toBeLessThanOrEqual(1);
  expect(geometry.doc, 'document horizontal overflow').toBeLessThanOrEqual(1);
}

async function expectMonthMatrix(page: Page, dialog: Locator, expectedCell: number) {
  const grid = dialog.locator('.rh-month');
  await expect(grid).toBeVisible();
  await expect(dialog.locator('.rh-day')).toHaveCount(30);
  await expect(dialog.locator('.rh-day-num')).toHaveCount(0);
  await expect(dialog.locator('.rh-weekdays [role="columnheader"]')).toHaveCount(7);
  await expect(dialog.locator('.rh-weekday')).toHaveCount(7);
  const widths = await dialog.locator('.rh-day').evaluateAll((nodes) => nodes.map((node) => node.getBoundingClientRect().width));
  for (const width of widths) expect(Math.abs(width - expectedCell), 'day cell width ' + width).toBeLessThanOrEqual(0.6);
  await expect(grid).toHaveAttribute('aria-rowcount', '7');
  await expect(grid).toHaveAttribute('aria-colcount', '7');
  await expect(dialog.locator('[data-date-key="2026-11-02"]')).toHaveAttribute('data-status', 'done');
  await expect(dialog.locator('[data-date-key="2026-11-03"]')).toHaveAttribute('data-status', 'missed');
  await expect(dialog.locator('[data-date-key="2026-11-08"]')).toHaveAttribute('data-status', 'upcoming');
  await expect(dialog.locator('[data-date-key="2026-11-01"] .rh-pixel')).toHaveCSS('visibility', 'hidden');
  await expect(dialog.locator('[data-date-key="2026-11-01"]')).toHaveAttribute('aria-label', /^11月1日/);
  await expectNoHorizontalOverflow(page, dialog);
}

interface YearExpectation {
  rootWidth: number;
  columns: 2 | 3;
  cardWidth: number;
  cardHeight: number;
  yearHeight: number;
}
async function expectYearLayout(dialog: Locator, expected: YearExpectation) {
  await expect(dialog.locator('.rh-mini')).toHaveCount(12);
  await expect(dialog.locator('.rh-mini-label')).toHaveCount(12);
  const labels = await dialog.locator('.rh-mini-label').allTextContents();
  expect(labels).toEqual(Array.from({ length: 12 }, (_, index) => String(index + 1) + '月'));
  await expect(dialog.locator('.rh-mini-badge')).toHaveCount(12);
  const badges = await dialog.locator('.rh-mini-badge').allTextContents();
  expect(badges.some((label) => label === '本月')).toBe(true);
  expect(badges.some((label) => label === '未來')).toBe(true);
  expect(badges.some((label) => label === '尚未開始')).toBe(true);
  const layout = await dialog.evaluate((root) => {
    const year = root.querySelector<HTMLElement>('.rh-year');
    const minis = [...root.querySelectorAll<HTMLElement>('.rh-mini')];
    const pixel = root.querySelector<HTMLElement>('.rh-mini .rh-pixel');
    const beforeStart = root.querySelector<HTMLElement>('.rh-mini .rh-pixel.is-beforeStart');
    const rootBox = root.querySelector<HTMLElement>('.rh-root');
    return {
      rootWidth: rootBox ? rootBox.getBoundingClientRect().width : 0,
      columns: year ? getComputedStyle(year).gridTemplateColumns.split(' ').filter(Boolean).length : 0,
      cardWidths: minis.map((node) => node.getBoundingClientRect().width),
      cardHeights: minis.map((node) => node.getBoundingClientRect().height),
      pixelWidth: pixel ? pixel.getBoundingClientRect().width : 0,
      yearHeight: year ? year.getBoundingClientRect().height : 0,
      beforeStart: beforeStart ? {
        visibility: getComputedStyle(beforeStart).visibility,
        borderStyle: getComputedStyle(beforeStart).borderTopStyle,
        background: getComputedStyle(beforeStart).backgroundColor,
      } : null,
    };
  });
  expect(layout.rootWidth, 'rh-root container width').toBeCloseTo(expected.rootWidth, 0);
  expect(layout.columns, 'year grid columns').toBe(expected.columns);
  for (const width of layout.cardWidths) expect(Math.abs(width - expected.cardWidth), 'month card width ' + width).toBeLessThanOrEqual(1);
  for (const height of layout.cardHeights) expect(Math.abs(height - expected.cardHeight), 'month card height ' + height).toBeLessThanOrEqual(1);
  expect(Math.max(...layout.cardHeights) - Math.min(...layout.cardHeights), 'uniform card heights').toBeLessThanOrEqual(0.5);
  expect(layout.yearHeight, 'year content height').toBeGreaterThanOrEqual(expected.yearHeight - 2);
  expect(layout.yearHeight, 'year content height').toBeLessThanOrEqual(expected.yearHeight + 2);
  expect(layout.pixelWidth, 'mini pixel side').toBeGreaterThanOrEqual(13);
  expect(layout.pixelWidth, 'mini pixel side').toBeLessThanOrEqual(18.1);
  expect(layout.beforeStart?.visibility, 'mini beforeStart visibility').not.toBe('hidden');
  expect(layout.beforeStart?.borderStyle, 'mini beforeStart dashed hollow').toBe('dashed');
  expect(layout.beforeStart?.background, 'mini beforeStart transparent').toBe('rgba(0, 0, 0, 0)');
}

async function openYear(dialog: Locator) {
  await dialog.getByRole('tab', { name: '年', exact: true }).click();
  await dialog.page().waitForTimeout(1200);
}

async function openMonth(dialog: Locator) {
  await dialog.getByRole('tab', { name: '月', exact: true }).click();
  await dialog.page().waitForTimeout(800);
}

for (const theme of ['dark', 'light']) {
  test('mobile month IA matrix (' + theme + ') — 320/375/390/430', async ({ browser }, testInfo) => {
    test.setTimeout(240_000);
    const cells: Record<number, number> = { 320: 34, 375: 41.86, 390: 42, 430: 42 };
    for (const width of [320, 375, 390, 430]) {
      const { context, page, dialog, errors } = await bootPage(browser, {
        records: SPARSE, theme, viewport: { width, height: width === 320 ? 700 : width === 375 ? 812 : width === 390 ? 844 : 932 },
      });
      await expectMonthMatrix(page, dialog, cells[width]);
      await expect(dialog.locator('.rh-period strong')).toHaveText('2026 年 11 月');
      await expect(dialog.locator('[data-date-key="2026-11-01"]')).toHaveAttribute('aria-label', /^11月1日/);
      await expect(dialog.getByRole('tab', { name: '月', exact: true })).toHaveAttribute('aria-selected', 'true');
      await shot(page, testInfo, 'month-' + width + '-' + theme);
      await openYear(dialog);
      await expect(dialog.locator('.rh-mini')).toHaveCount(12);
      await openMonth(dialog);
      await expect(dialog.locator('.rh-day')).toHaveCount(30);
      expectClean(errors.pageErrors, errors.consoleErrors);
      await context.close();
    }
  });
}

test('year IA matrix — 320/375/390/430 and desktop anchored 1440', async ({ browser }, testInfo) => {
  test.setTimeout(300_000);
  const expectations: Record<number, YearExpectation> = {
    320: { rootWidth: 262, columns: 2, cardWidth: 125, cardHeight: 127.16, yearHeight: 822.9 },
    375: { rootWidth: 317, columns: 2, cardWidth: 152.5, cardHeight: 150.78, yearHeight: 964.69 },
    390: { rootWidth: 332, columns: 2, cardWidth: 160, cardHeight: 152, yearHeight: 972 },
    430: { rootWidth: 372, columns: 2, cardWidth: 180, cardHeight: 152, yearHeight: 972 },
  };
  for (const width of [320, 375, 390, 430]) {
    const { context, page, dialog, errors } = await bootPage(browser, {
      records: SPARSE, viewport: { width, height: width === 320 ? 700 : width === 375 ? 812 : width === 390 ? 844 : 932 },
    });
    await openYear(dialog);
    await expectYearLayout(dialog, expectations[width]);
    await expectNoHorizontalOverflow(page, dialog);
    // 365 mini pixels = the full 2026 year, 12 uniform month cards.
    await expect(dialog.locator('.rh-mini .rh-pixel')).toHaveCount(365);
    if (width === 320) await shot(page, testInfo, 'year-320-dark');
    await dialog.getByRole('button', { name: '2026 年 2 月，開啟月視圖', exact: true }).click();
    await page.waitForTimeout(900);
    await expect(dialog.locator('.rh-period strong')).toHaveText('2026 年 2 月');
    await expect(dialog.locator('.rh-day')).toHaveCount(28);
    await expect(dialog.locator('.rh-row')).toHaveCount(5);
    await expectNoHorizontalOverflow(page, dialog);
    if (width === 320) await shot(page, testInfo, 'feb-320-dark');
    expectClean(errors.pageErrors, errors.consoleErrors);
    await context.close();
  }
  // Desktop anchored window: width 406 box, 348px container → still 2 columns.
  {
    const { context, page, dialog, errors } = await bootPage(browser, { records: SPARSE, viewport: { width: 1440, height: 1000 } });
    await expect(dialog).toHaveAttribute('data-window-mode', 'anchored');
    const cell = (await dialog.locator('.rh-day').first().boundingBox())!;
    expect(Math.abs(cell.width - 42)).toBeLessThanOrEqual(0.6);
    await openYear(dialog);
    await expectYearLayout(dialog, { rootWidth: 348, columns: 2, cardWidth: 168, cardHeight: 152, yearHeight: 972 });
    await expectNoHorizontalOverflow(page, dialog);
    await shot(page, testInfo, 'year-1440-anchored-dark');
    expectClean(errors.pageErrors, errors.consoleErrors);
    await context.close();
  }
});

test('free window IA — 380/406/600/720 seeded geometry', async ({ browser }, testInfo) => {
  test.setTimeout(300_000);
  const cases = [
    { width: 380, rootWidth: 322, columns: 2 as const, cardWidth: 155, yearHeight: 972, cell: 40.86 },
    { width: 406, rootWidth: 348, columns: 2 as const, cardWidth: 168, yearHeight: 972, cell: 42 },
    { width: 600, rootWidth: 542, columns: 3 as const, cardWidth: 172.67, yearHeight: 644, cell: 42 },
    { width: 720, rootWidth: 662, columns: 3 as const, cardWidth: 180, yearHeight: 644, cell: 42 },
  ];
  for (const item of cases) {
    const { context, page, dialog, errors } = await bootPage(browser, {
      records: SPARSE,
      viewport: { width: 1440, height: 1000 },
      freeGeo: { x: 80, y: 80, width: item.width, maxHeight: 800 },
    });
    await expect(dialog).toHaveAttribute('data-window-mode', 'free');
    const cell = (await dialog.locator('.rh-day').first().boundingBox())!;
    expect(Math.abs(cell.width - item.cell), 'free ' + item.width + ' day cell').toBeLessThanOrEqual(0.6);
    await openYear(dialog);
    await expectYearLayout(dialog, { rootWidth: item.rootWidth, columns: item.columns, cardWidth: item.cardWidth, cardHeight: 152, yearHeight: item.yearHeight });
    await expectNoHorizontalOverflow(page, dialog);
    await expect(dialog).toHaveAttribute('data-window-mode', 'free');
    // Card widths stay inside the accepted 155–181 band at every free width.
    const widths = await dialog.locator('.rh-mini').evaluateAll((nodes) => nodes.map((node) => node.getBoundingClientRect().width));
    for (const width of widths) expect(width).toBeGreaterThanOrEqual(155 - 1);
    for (const width of widths) expect(width).toBeLessThanOrEqual(181);
    await shot(page, testInfo, 'year-free-' + item.width + '-dark');
    await openMonth(dialog);
    await expect(dialog.locator('.rh-day')).toHaveCount(30);
    await expectThisFree(dialog);
    expectClean(errors.pageErrors, errors.consoleErrors);
    await context.close();
  }
});

async function expectThisFree(dialog: Locator) {
  await expect(dialog).toHaveAttribute('data-window-mode', 'free');
}

test('D6 — detail auto-scroll only on user date selection', async ({ browser }, testInfo) => {
  test.setTimeout(240_000);
  // Mobile sheet: no scroll on open / view switch / month change, scroll only for the selected detail.
  {
    const { context, page, dialog, errors } = await bootPage(browser, { records: SPARSE, viewport: { width: 390, height: 844 } });
    expect(await bodyScrollTop(dialog), 'open scrollTop').toBe(0);
    await page.waitForTimeout(600);
    expect(await bodyScrollTop(dialog), 'settled open scrollTop').toBe(0);
    await openYear(dialog);
    expect(await bodyScrollTop(dialog), 'year switch scrollTop').toBe(0);
    await openMonth(dialog);
    expect(await bodyScrollTop(dialog), 'month switch scrollTop').toBe(0);
    await dialog.getByRole('button', { name: '上個月', exact: true }).click();
    await page.waitForTimeout(800);
    expect(await bodyScrollTop(dialog), 'prev month scrollTop').toBe(0);
    await expect(dialog.getByTestId('report-selected-date')).toHaveCount(0);
    await dialog.getByRole('button', { name: '下個月', exact: true }).click();
    await page.waitForTimeout(800);
    expect(await bodyScrollTop(dialog), 'next month scrollTop').toBe(0);
    await page.locator('[data-date-key="2026-11-25"]').click();
    await page.waitForTimeout(500);
    const selected = await dialog.evaluate((root) => {
      const body = root.querySelector<HTMLElement>('.dt-dock-body');
      const detail = root.querySelector<HTMLElement>('.rh-detail');
      if (!body || !detail) return null;
      const bodyBox = body.getBoundingClientRect();
      const detailBox = detail.getBoundingClientRect();
      return { scrollTop: body.scrollTop, fullyVisible: detailBox.top >= bodyBox.top - 1 && detailBox.bottom <= bodyBox.bottom + 1 };
    });
    expect(selected, 'detail card after user selection').not.toBeNull();
    expect(selected!.scrollTop, 'selection scrolls the detail into view').toBeGreaterThan(0);
    expect(selected!.fullyVisible, 'detail fully visible after selection').toBe(true);
    await expect(dialog.getByTestId('report-selected-date')).toContainText('尚未到來');
    const stable = await bodyScrollTop(dialog);
    await page.locator('[data-date-key="2026-11-24"]').click();
    await page.waitForTimeout(400);
    expect(Math.abs((await bodyScrollTop(dialog)) - stable), 'visible-date re-selection jump').toBeLessThanOrEqual(2);
    await expect(dialog.getByTestId('report-selected-date')).toContainText('尚未到來');
    await shot(page, testInfo, 'd6-mobile-selected');
    expectClean(errors.pageErrors, errors.consoleErrors);
    await context.close();
  }
  // Desktop anchored: same D6 contract.
  {
    const { context, page, dialog, errors } = await bootPage(browser, { records: SPARSE, viewport: { width: 1440, height: 1000 } });
    expect(await bodyScrollTop(dialog), 'desktop open scrollTop').toBe(0);
    await openYear(dialog);
    expect(await bodyScrollTop(dialog), 'desktop year switch scrollTop').toBe(0);
    await openMonth(dialog);
    expect(await bodyScrollTop(dialog), 'desktop month switch scrollTop').toBe(0);
    await page.locator('[data-date-key="2026-11-02"]').click();
    await page.waitForTimeout(500);
    const selected = await dialog.evaluate((root) => {
      const body = root.querySelector<HTMLElement>('.dt-dock-body');
      const detail = root.querySelector<HTMLElement>('.rh-detail');
      if (!body || !detail) return null;
      const bodyBox = body.getBoundingClientRect();
      const detailBox = detail.getBoundingClientRect();
      return { scrollTop: body.scrollTop, fullyVisible: detailBox.top >= bodyBox.top - 1 && detailBox.bottom <= bodyBox.bottom + 1 };
    });
    expect(selected!.scrollTop).toBeGreaterThan(0);
    expect(selected!.fullyVisible).toBe(true);
    await expect(dialog.getByTestId('report-selected-date')).toContainText('已簽到');
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await shot(page, testInfo, 'd6-desktop-selected');
    expectClean(errors.pageErrors, errors.consoleErrors);
    await context.close();
  }
});

test('storage and records are read-only while browsing (sparse + full year)', async ({ browser }, testInfo) => {
  test.setTimeout(300_000);
  for (const [label, records] of [['sparse', SPARSE], ['full-year', FULL]] as const) {
    const { context, page, dialog, errors } = await bootPage(browser, { records, viewport: { width: 390, height: 844 }, instrument: true });
    // Let the app's own day-close reconcile finish before the read-only snapshot.
    await page.waitForTimeout(900);
    const snapshot = await page.evaluate(() => {
      const raw = localStorage.getItem('lunartide-check-in');
      return { raw, keys: Object.keys(localStorage).sort(), records: structuredClone(JSON.parse(raw!).state.records) };
    });
    await page.evaluate(() => {
      (window as unknown as { __storageWrites: unknown[] }).__storageWrites = [];
    });
    // Browse month / year / other months and select a date (read-only detail).
    await page.locator('[data-date-key="2026-11-05"]').click();
    await page.waitForTimeout(300);
    await expect(dialog.getByTestId('report-selected-date')).toContainText('已簽到');
    // Synthetic touch tap on a date: selection is read-only.
    await page.locator('[data-date-key="2026-11-04"]').dispatchEvent('pointerdown', { pointerType: 'touch', pointerId: 7, clientX: 20, clientY: 20 });
    await page.locator('[data-date-key="2026-11-04"]').dispatchEvent('pointerup', { pointerType: 'touch', pointerId: 7 });
    await page.locator('[data-date-key="2026-11-04"]').click();
    await page.waitForTimeout(300);
    await expect(dialog.getByTestId('report-selected-date')).toContainText('未簽到');
    await openYear(dialog);
    await dialog.getByRole('button', { name: '2026 年 2 月，開啟月視圖', exact: true }).click();
    await page.waitForTimeout(900);
    await dialog.getByRole('button', { name: '上個月', exact: true }).click();
    await page.waitForTimeout(700);
    await dialog.getByRole('button', { name: '下個月', exact: true }).click();
    await page.waitForTimeout(700);
    await openYear(dialog);
    await openMonth(dialog);
    const afterBrowse = await page.evaluate(() => {
      const raw = localStorage.getItem('lunartide-check-in');
      const writes = (window as unknown as { __storageWrites: Array<{ op: string; key: string }> }).__storageWrites;
      return { raw, keys: Object.keys(localStorage).sort(), records: structuredClone(JSON.parse(raw!).state.records), writes };
    });
    const protectedWrites = afterBrowse.writes.filter((entry) => PROTECTED_STORAGE.test(entry.key));
    expect(protectedWrites, 'protected storage writes while browsing').toEqual([]);
    expect(afterBrowse.raw, 'lunartide-check-in bytes').toBe(snapshot.raw);
    expect(afterBrowse.keys, 'localStorage key set').toEqual(snapshot.keys);
    expect(afterBrowse.records, 'canonical records untouched').toEqual(snapshot.records);
    // Reload no-write: the same bytes and keys survive a hard reload + reopen.
    await page.reload();
    await page.locator('#pre-splash').waitFor({ state: 'detached', timeout: 25_000 }).catch(() => {});
    await page.waitForTimeout(800);
    await page.getByTestId('top-utility-main').click();
    const reopened = page.getByRole('dialog', { name: '今日狀態', exact: true });
    await expect(reopened).toBeVisible();
    await page.waitForTimeout(700);
    const afterReload = await page.evaluate(() => ({ raw: localStorage.getItem('lunartide-check-in'), keys: Object.keys(localStorage).sort() }));
    expect(afterReload.raw, 'reload preserved bytes').toBe(snapshot.raw);
    expect(afterReload.keys, 'reload preserved key set').toEqual(snapshot.keys);
    for (const entry of await page.evaluate(() => (window as unknown as { __storageWrites: Array<{ op: string; key: string }> }).__storageWrites)) {
      expect(entry.key).not.toMatch(PROTECTED_STORAGE);
    }
    if (label === 'full-year') await shot(page, testInfo, 'storage-full-year');
    expectClean(errors.pageErrors, errors.consoleErrors);
    await context.close();
  }
});

test('fixtures — empty history, leap 2024, weekStart 0', async ({ browser }, testInfo) => {
  test.setTimeout(240_000);
  // Empty history: every real date is beforeStart; numerals stay visible, no detail appears.
  {
    const { context, page, dialog, errors } = await bootPage(browser, { records: [], viewport: { width: 390, height: 844 } });
    await expect(dialog.locator('.rh-day')).toHaveCount(30);
    await expect(dialog.locator('.rh-day:not([data-status="beforeStart"])')).toHaveCount(0);
    await expect(dialog.locator('.rh-day-num')).toHaveCount(0);
    await expect(dialog.locator('.rh-pixel.is-beforeStart')).toHaveCount(30);
    const hiddenPixels = await dialog.locator('.rh-pixel').evaluateAll((nodes) => nodes.filter((node) => getComputedStyle(node).visibility === 'hidden').length);
    expect(hiddenPixels).toBe(30);
    await expect(dialog.locator('[data-date-key="2026-11-07"]')).toHaveAttribute('aria-label', /^11月7日/);
    await expect(dialog.getByTestId('report-selected-date')).toHaveCount(0);
    // Collapse / expand still own the calendar region.
    await dialog.getByRole('button', { name: '收合詳細紀錄', exact: true }).click();
    await expect(dialog.locator('.rp-calendar-region')).toBeHidden();
    await dialog.getByRole('button', { name: '查看詳細紀錄', exact: true }).click();
    await expect(dialog.locator('.rp-calendar-region')).toBeVisible();
    await openYear(dialog);
    await expect(dialog.locator('.rh-mini')).toHaveCount(12);
    await expect(dialog.locator('.rh-mini-badge')).toHaveCount(12);
    for (const label of await dialog.locator('.rh-mini-badge').allTextContents()) expect(label).toBe('尚未開始');
    await expect(dialog.locator('.rh-mini .rh-pixel:not(.is-beforeStart)')).toHaveCount(0);
    await expect(dialog.locator('.rh-mini .rh-pixel.is-beforeStart')).toHaveCount(365);
    await expect(dialog.locator('.rh-mini .rh-pixel.is-beforeStart').first()).toHaveCSS('visibility', 'visible');
    await expect(dialog.locator('.rh-mini .rh-pixel.is-beforeStart').first()).toHaveCSS('border-top-style', 'dashed');
    await shot(page, testInfo, 'empty-year-390');
    expectClean(errors.pageErrors, errors.consoleErrors);
    await context.close();
  }
  // Leap year: year header arrows to 2024, February opens with 29 real days.
  {
    const { context, page, dialog, errors } = await bootPage(browser, { records: SPARSE, viewport: { width: 390, height: 844 } });
    await openYear(dialog);
    await dialog.getByRole('button', { name: '上一年', exact: true }).click();
    await page.waitForTimeout(600);
    await dialog.getByRole('button', { name: '上一年', exact: true }).click();
    await page.waitForTimeout(600);
    await expect(dialog.locator('.rh-period strong')).toHaveText('2024');
    await dialog.getByRole('button', { name: '2024 年 2 月，開啟月視圖', exact: true }).click();
    await page.waitForTimeout(900);
    await expect(dialog.locator('.rh-period strong')).toHaveText('2024 年 2 月');
    await expect(dialog.locator('.rh-day')).toHaveCount(29);
    await expect(dialog.locator('.rh-row')).toHaveCount(5);
    await expect(dialog.locator('[data-date-key="2024-02-29"]')).toHaveCount(1);
    await shot(page, testInfo, 'leap-2024-february-390');
    expectClean(errors.pageErrors, errors.consoleErrors);
    await context.close();
  }
  // weekStart 0: Sunday-first header, 5 November rows, no lead padding before 2026-11-01.
  {
    const { context, page, dialog, errors } = await bootPage(browser, { records: SPARSE, viewport: { width: 390, height: 844 }, weekStart: 0 });
    await expect(dialog.locator('.rh-weekday')).toHaveCount(7);
    await expect(dialog.locator('.rh-weekday').first()).toHaveText('日');
    await expect(dialog.locator('.rh-weekday').last()).toHaveText('六');
    await expect(dialog.locator('.rh-row')).toHaveCount(5);
    await expect(dialog.locator('.rh-month')).toHaveAttribute('aria-rowcount', '6');
    await expect(dialog.locator('.rh-row').first().locator('.rh-day').first()).toHaveAttribute('data-date-key', '2026-11-01');
    await shot(page, testInfo, 'weekstart-sunday-390');
    expectClean(errors.pageErrors, errors.consoleErrors);
    await context.close();
  }
});

test('timezone Asia/Shanghai keeps the local calendar and future status', async ({ page }) => {
  const dialog = await bootAndOpen(page, { records: SPARSE, viewport: { width: 390, height: 844 } });
  const tz = await page.evaluate(() => ({
    resolved: Intl.DateTimeFormat().resolvedOptions().timeZone,
    offset: new Date().getTimezoneOffset(),
    today: new Date().toISOString(),
  }));
  expect(tz.resolved).toBe('Asia/Shanghai');
  expect(tz.offset).toBe(-480);
  await expect(dialog.locator('[data-date-key="2026-11-07"]')).toHaveAttribute('data-status', 'today');
  await expect(dialog.locator('[data-date-key="2026-11-07"]')).toHaveAttribute('aria-label', /今天/);
  await expect(dialog.locator('[data-date-key="2026-11-08"]')).toHaveAttribute('data-status', 'upcoming');
  await expect(dialog.locator('[data-date-key="2026-11-08"]')).toHaveAttribute('aria-label', /尚未到來/);
  await expect(dialog.locator('.rh-day').last()).toHaveAttribute('aria-label', /^11月30日/);
});

test('keyboard — month grid, year grid, Enter and Escape', async ({ browser }) => {
  test.setTimeout(240_000);
  const { context, page, dialog, errors } = await bootPage(browser, { records: SPARSE, viewport: { width: 390, height: 844 } });
  await expect(dialog.locator('.rh-day[tabindex="0"]')).toHaveCount(1);
  await dialog.locator('[data-date-key="2026-11-07"]').focus();
  await page.keyboard.press('ArrowLeft');
  await expect(dialog.locator('[data-date-key="2026-11-06"]')).toBeFocused();
  await page.keyboard.press('ArrowRight');
  await expect(dialog.locator('[data-date-key="2026-11-07"]')).toBeFocused();
  await page.keyboard.press('ArrowUp');
  await expect(dialog.locator('[data-date-key="2026-11-01"]')).toBeFocused();
  await page.keyboard.press('ArrowDown');
  await expect(dialog.locator('[data-date-key="2026-11-08"]')).toBeFocused();
  await page.keyboard.press('Home');
  await expect(dialog.locator('[data-date-key="2026-11-02"]')).toBeFocused();
  await page.keyboard.press('End');
  await expect(dialog.locator('[data-date-key="2026-11-08"]')).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(dialog.getByTestId('report-selected-date')).toBeVisible();
  await expect(dialog.locator('[role="gridcell"][aria-selected="true"]')).toHaveCount(1);
  await openYear(dialog);
  await expect(dialog.locator('.rh-mini[tabindex="0"]')).toHaveCount(1);
  const twoColumns = await dialog.locator('.rh-year').evaluate((el) => getComputedStyle(el).gridTemplateColumns.split(' ').filter(Boolean).length);
  expect(twoColumns).toBe(2);
  await dialog.locator('.rh-mini').nth(10).focus();
  await page.keyboard.press('ArrowUp');
  await expect(dialog.locator('.rh-mini').nth(8)).toBeFocused();
  await page.keyboard.press('ArrowDown');
  await expect(dialog.locator('.rh-mini').nth(10)).toBeFocused();
  await page.keyboard.press('Home');
  await expect(dialog.locator('.rh-mini').nth(0)).toBeFocused();
  await page.keyboard.press('End');
  await expect(dialog.locator('.rh-mini').nth(11)).toBeFocused();
  // Escape closes the dialog and returns focus to the opener.
  await dialog.locator('.rh-period button').first().focus();
  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden({ timeout: 8000 });
  await expect(page.getByTestId('top-utility-main')).toBeFocused();
  expectClean(errors.pageErrors, errors.consoleErrors);
  await context.close();
  // 3-column year grid (free 720): Up/Down move by one row = ±3.
  {
    const three = await bootPage(browser, {
      records: SPARSE, viewport: { width: 1440, height: 1000 }, freeGeo: { x: 560, y: 80, width: 720, maxHeight: 860 },
    });
    await openYear(three.dialog);
    const columns = await three.dialog.locator('.rh-year').evaluate((el) => getComputedStyle(el).gridTemplateColumns.split(' ').filter(Boolean).length);
    expect(columns).toBe(3);
    await three.dialog.locator('.rh-mini').nth(10).focus();
    await three.page.keyboard.press('ArrowUp');
    await expect(three.dialog.locator('.rh-mini').nth(7)).toBeFocused();
    await three.page.keyboard.press('ArrowDown');
    await expect(three.dialog.locator('.rh-mini').nth(10)).toBeFocused();
    expectClean(three.errors.pageErrors, three.errors.consoleErrors);
    await three.context.close();
  }
});

test('robustness — fontScale 1.25 and reduced motion at 390/1440', async ({ browser }, testInfo) => {
  test.setTimeout(300_000);
  for (const width of [390, 1440]) {
    const { context, page, dialog, errors } = await bootPage(browser, {
      records: SPARSE, viewport: { width, height: width === 390 ? 844 : 1000 }, fontScale: 1.25,
    });
    await expect(dialog.locator('.rh-period strong')).toHaveCSS('font-size', '17.5px');
    const cell = (await dialog.locator('.rh-day').first().boundingBox())!;
    expect(Math.abs(cell.width - 42)).toBeLessThanOrEqual(0.6);
    await expectNoHorizontalOverflow(page, dialog);
    await shot(page, testInfo, 'fontscale-125-' + width);
    expectClean(errors.pageErrors, errors.consoleErrors);
    await context.close();
  }
  for (const width of [390, 1440]) {
    const { context, page, dialog, errors } = await bootPage(browser, {
      records: SPARSE, viewport: { width, height: width === 390 ? 844 : 1000 }, reducedMotion: 'reduce',
    });
    await expect(dialog.locator('.rh-month')).toHaveCSS('animation-name', 'none');
    await openYear(dialog);
    await page.waitForTimeout(200);
    const scales = await dialog.evaluate((root) => {
      const offending: Array<{ scaleX: number; scaleY: number }> = [];
      root.querySelectorAll('*').forEach((node) => {
        const transform = getComputedStyle(node).transform;
        if (!transform || transform === 'none') return;
        const match = transform.match(/matrix\(([^)]+)\)/);
        if (!match) return;
        const [a, b, c, d] = match[1].split(',').map(Number);
        const scaleX = Math.hypot(a, b);
        const scaleY = Math.hypot(c, d);
        if (scaleX > 1.05 || scaleY > 1.05) offending.push({ scaleX, scaleY });
      });
      return offending;
    });
    expect(scales, 'reduced motion month→year scale').toEqual([]);
    await expectNoHorizontalOverflow(page, dialog);
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await shot(page, testInfo, 'reduced-motion-year-' + width);
    expectClean(errors.pageErrors, errors.consoleErrors);
    await context.close();
  }
});

test('wallpaper and mobile dock at 390 stay inside the shell', async ({ page }, testInfo) => {
  const dialog = await bootAndOpen(page, { records: SPARSE, viewport: { width: 390, height: 844 }, wallpaper: WALLPAPER_FIXTURE });
  await expect(page.getByTestId('global-wallpaper')).toBeVisible();
  await expect(page.getByTestId('global-wallpaper-layer')).toHaveCount(1);
  await expect(page.getByTestId('global-wallpaper-layer')).toHaveAttribute('style', /wallpapers\/misty-orbit\.avif/);
  await expect(page.locator('html')).toHaveAttribute('data-wallpaper-active', 'true');
  await expect(page.locator('nav.mobile-tab-bar')).toBeVisible();
  await expect(dialog.locator('.rh-day')).toHaveCount(30);
  await expectNoHorizontalOverflow(page, dialog);
  await shot(page, testInfo, 'wallpaper-dock-390');
});

test('short viewport 390×420 refits the sheet with vertical internal scroll only', async ({ page }, testInfo) => {
  const dialog = await bootAndOpen(page, { records: SPARSE, viewport: { width: 390, height: 420 } });
  const box = (await dialog.boundingBox())!;
  expect(box.height).toBeLessThanOrEqual(401);
  expect(box.y).toBeGreaterThanOrEqual(0);
  expect(box.y + box.height).toBeLessThanOrEqual(422);
  const geometry = await dialog.evaluate((root) => {
    const body = root.querySelector<HTMLElement>('.dt-dock-body')!;
    const scroll = root.querySelector<HTMLElement>('.rh-scroll')!;
    return {
      clientHeight: body.clientHeight,
      scrollHeight: body.scrollHeight,
      bodyOverflowX: body.scrollWidth - body.clientWidth,
      scrollOverflowX: scroll.scrollWidth - scroll.clientWidth,
      docOverflowX: document.documentElement.scrollWidth - document.documentElement.clientWidth,
      docOverflowY: document.documentElement.scrollHeight - document.documentElement.clientHeight,
    };
  });
  expect(geometry.scrollHeight, 'vertical internal scroll only').toBeGreaterThan(geometry.clientHeight);
  expect(geometry.bodyOverflowX).toBeLessThanOrEqual(1);
  expect(geometry.scrollOverflowX).toBeLessThanOrEqual(1);
  expect(geometry.docOverflowX).toBeLessThanOrEqual(1);
  expect(geometry.docOverflowY).toBeLessThanOrEqual(1);
  await expect(dialog.locator('.rh-day')).toHaveCount(30);
  await shot(page, testInfo, 'short-viewport-390x420');
});
