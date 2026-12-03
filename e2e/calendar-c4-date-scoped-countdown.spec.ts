import { expect, test, type Page } from '@playwright/test';
import { isEnvironmentalNoise, prepareInteractiveApp, unlockWithDefaults } from './helpers/unlock';

/**
 * Calendar C4 — date-scoped Countdown projection acceptance.
 *
 * The Calendar Day Inspector must project only the CountdownEvents bound to the
 * SELECTED date (`countdown.targetAt` compared as a full `YYYY-MM-DD` identity,
 * via the canonical recurrence engine). The global list stays on Home and
 * `/calendar/countdowns`.
 *
 * A. target 2026-11-17, selected 2026-11-16 → section hidden
 * B. selected 2026-11-17 → section + event + cover visible, 今天 presentation
 * C. selected 2026-11-18 → section hidden
 * D. an unrelated 2026-05-22 event never appears on 2026-11-17
 * E. Home Countdown Widget still shows the pinned global countdown
 * F. pin / unpin semantics unchanged (unpin never deletes)
 * G. custom cover unchanged
 * H. reload preserves the canonical CountdownEvent data
 * I. no duplicate CountdownEvent storage
 */

const EVIDENCE = 'docs/reports/evidence/calendar-c4';
const TARGET = '2026-11-17';
const UNRELATED = '2026-05-22';
/** Deliberately NOT the target date: proves the scope is the selected day, not "today". */
const TODAY = '2026-11-10';

type Seeded = {
  id: string;
  title: string;
  targetAt: string;
  recurrence?: { type: 'none' | 'monthly' | 'yearly' };
  pinnedToHome?: boolean;
  iconId?: string;
  colorToken?: string;
  coverAssetId?: string;
};

interface BootOptions {
  path?: string;
  viewport?: { width: number; height: number };
  time?: Date;
  theme?: 'light' | 'dark';
  countdowns?: Seeded[];
}

async function boot(page: Page, options: BootOptions = {}) {
  const errors: string[] = [];
  // `index.html` defers a remote Google Fonts stylesheet after `load`; this
  // sandbox blocks that host, so the aborted request is environmental noise
  // (the repo's own `isEnvironmentalNoise` filter), never a product error.
  page.on('console', (message) => {
    if (message.type() !== 'error') return;
    if (isEnvironmentalNoise(message.text())) return;
    errors.push(message.text());
  });
  page.on('pageerror', (error) => {
    if (isEnvironmentalNoise(error.message)) return;
    errors.push(error.message);
  });

  await page.clock.install({ time: options.time ?? new Date(`${TODAY}T10:00:00`) });
  await page.setViewportSize(options.viewport ?? { width: 1440, height: 900 });
  await unlockWithDefaults(page);

  await page.addInitScript(({ theme }) => {
    const raw = localStorage.getItem('lunartide_data');
    const data = raw ? JSON.parse(raw) : { state: {}, version: 0 };
    data.state = { ...(data.state || {}), holidayRegion: null, theme };
    localStorage.setItem('lunartide_data', JSON.stringify(data));
  }, { theme: options.theme ?? 'light' });

  if (options.countdowns) {
    await page.addInitScript((payload: Seeded[]) => {
      // Init scripts re-run on every navigation — seed once per tab, otherwise a
      // reload would silently restore the pre-test state.
      if (sessionStorage.getItem('c4-countdown-seeded')) return;
      sessionStorage.setItem('c4-countdown-seeded', '1');
      localStorage.setItem('lunartide_countdown_v1', JSON.stringify({
        version: 1,
        state: {
          events: payload.map((event, index) => ({
            ...event,
            timezone: 'Asia/Taipei',
            direction: 'until',
            recurrence: event.recurrence ?? { type: 'none' },
            includeTargetDay: false,
            showTime: false,
            pinnedToHome: event.pinnedToHome ?? false,
            createdAt: 1_700_000_000_000 + index,
            updatedAt: 1_700_000_000_000 + index,
          })),
          schemaVersion: 1,
          widgetConfig: {},
        },
      }));
    }, options.countdowns);
  }

  await page.goto(options.path ?? `/calendar?date=${TARGET}`, { waitUntil: 'commit' });
  await prepareInteractiveApp(page);
  await expect(page.getByTestId('calendar-main-stage')).toBeVisible({ timeout: 15_000 });
  return errors;
}

const rail = (page: Page) => page.getByRole('navigation', { name: '日曆工具' });

/** Phone frames keep the inspector in a sheet, opened from the selected day. */
async function openInspector(page: Page, width: number) {
  if (width < 900) await page.locator('.cal-day[aria-pressed="true"]').click();
  await expect(page.getByTestId('calendar-utility-panel')).toBeVisible();
}

/** Re-navigate to another selected date and (re)open the inspector if needed. */
async function selectDate(page: Page, dateKey: string, width = 1440) {
  await page.goto(`/calendar?date=${dateKey}`, { waitUntil: 'commit' });
  await prepareInteractiveApp(page);
  await expect(page.getByTestId('calendar-main-stage')).toBeVisible({ timeout: 15_000 });
  await openInspector(page, width);
}

const dayItems = (page: Page) => page.getByTestId('countdown-section').locator('.countdown-section-item');
const dayHeader = (page: Page) => page.locator('.calendar-utility-panel .countdown-section-header');

const storedEvents = (page: Page) => page.evaluate(
  () => JSON.parse(localStorage.getItem('lunartide_countdown_v1') || '{}').state?.events ?? [],
);

// ─────────────────────────────────────────────────────────────────────────────
// A / B / C / D — the projection is scoped to the selected date
// ─────────────────────────────────────────────────────────────────────────────

test('A/B/C/D: the Day Inspector projects only the events bound to the selected date', async ({ page }, testInfo) => {
  const errors = await boot(page, {
    countdowns: [
      { id: 'c4-birthday', title: '生日', targetAt: TARGET, iconId: 'star', colorToken: 'amber' },
      { id: 'c4-may', title: '五月事件', targetAt: UNRELATED },
    ],
  });

  // A — the day before the target: nothing is bound, so the section is gone
  // entirely (not a large empty state).
  await selectDate(page, '2026-11-16');
  await expect(dayHeader(page)).toHaveCount(0);
  await expect(page.getByTestId('countdown-section')).toHaveCount(0);

  // B — the target date: section, event and cover are visible, presented as D0.
  await selectDate(page, TARGET);
  await expect(dayHeader(page)).toBeVisible();
  await expect(dayHeader(page).locator('h2')).toHaveText('重要日');
  await expect(dayHeader(page).locator('p')).toHaveText('生日、紀念日與重要時刻');
  await expect(dayHeader(page).locator('.countdown-section-count')).toHaveText('1 個事件');
  await expect(dayItems(page)).toHaveCount(1);

  const card = dayItems(page).filter({ hasText: '生日' });
  await expect(card).toHaveCount(1);
  await expect(card.locator('.countdown-cover')).toHaveCount(1);
  await expect(card.locator('.countdown-cover')).toBeVisible();
  await expect(card.locator('strong')).toHaveText('生日');
  // D0 presentation: the date plus 今天, and never "還有 N 天" (N would be 0).
  await expect(card.locator('.countdown-section-meta small')).toContainText(TARGET);
  await expect(card.locator('.countdown-section-meta small')).toContainText('今天');
  await expect(card).not.toContainText('還有');
  await expect(card.locator('.countdown-section-days')).toHaveAttribute('data-scope-state', 'today');
  await expect(card.locator('.countdown-section-num')).toHaveCount(0);
  // D — the unrelated May event must not leak onto this date.
  await expect(dayItems(page).filter({ hasText: '五月事件' })).toHaveCount(0);

  await page.screenshot({ path: `${EVIDENCE}/c4-scoped-day-1440-${testInfo.project.name}.png` });

  // C — the day after the target: hidden again.
  await selectDate(page, '2026-11-18');
  await expect(dayHeader(page)).toHaveCount(0);
  await expect(page.getByTestId('countdown-section')).toHaveCount(0);

  // The unrelated event is reachable on its OWN date — and only there.
  await selectDate(page, UNRELATED);
  await expect(dayItems(page)).toHaveCount(1);
  await expect(dayItems(page).filter({ hasText: '五月事件' })).toHaveCount(1);
  await expect(dayItems(page).filter({ hasText: '生日' })).toHaveCount(0);
  await expect(dayItems(page).first().locator('.countdown-section-meta small')).toContainText(UNRELATED);

  expect(errors).toEqual([]);
});

test('the scoped projection uses the canonical recurrence engine (yearly / monthly)', async ({ page }) => {
  const errors = await boot(page, {
    countdowns: [
      { id: 'c4-anniv', title: '周年紀念', targetAt: '2020-11-17', recurrence: { type: 'yearly' } },
      { id: 'c4-rent', title: '每月租金', targetAt: '2026-01-15', recurrence: { type: 'monthly' } },
    ],
  });

  // A yearly event anchored in 2020 occurs on 2026-11-17.
  await selectDate(page, TARGET);
  await expect(dayItems(page).filter({ hasText: '周年紀念' })).toHaveCount(1);
  await expect(dayItems(page).filter({ hasText: '每月租金' })).toHaveCount(0);
  await expect(dayHeader(page).locator('.countdown-section-count')).toHaveText('1 個事件');

  // The monthly event occurs on the 15th of any month.
  await selectDate(page, '2026-12-15');
  await expect(dayItems(page).filter({ hasText: '每月租金' })).toHaveCount(1);
  await expect(dayItems(page).filter({ hasText: '周年紀念' })).toHaveCount(0);

  // …and not on the day before its monthly occurrence.
  await selectDate(page, '2026-12-14');
  await expect(page.getByTestId('countdown-section')).toHaveCount(0);

  expect(errors).toEqual([]);
});

// ─────────────────────────────────────────────────────────────────────────────
// E / F / I — Home stays global; pin semantics and storage are untouched
// ─────────────────────────────────────────────────────────────────────────────

test('E/F/I: Home keeps the global pinned countdown and pin/unpin never duplicates or deletes', async ({ page }) => {
  const errors = await boot(page, {
    countdowns: [
      { id: 'c4-pinned', title: '生日', targetAt: TARGET, pinnedToHome: true, iconId: 'moon', colorToken: 'teal' },
      { id: 'c4-may', title: '五月事件', targetAt: UNRELATED },
    ],
  });

  // I — exactly two canonical records, one storage key.
  const keys = await page.evaluate(() => Object.keys(localStorage).filter((key) => /countdown/i.test(key)));
  expect(keys).toEqual(['lunartide_countdown_v1']);
  expect(await storedEvents(page)).toHaveLength(2);

  // E — Home is the global surface: the pinned event renders even though the
  // Day Inspector is scoped to a single day.
  await page.goto('/', { waitUntil: 'commit' });
  await prepareInteractiveApp(page);
  const widget = page.getByTestId('home-countdown-widget');
  await expect(widget).toBeVisible();
  await expect(widget).toHaveAttribute('data-pinned-count', '1');
  const row = widget.locator('.hcap-item[data-event-id="c4-pinned"]');
  await expect(row).toHaveCount(1);
  await expect(row.locator('.hcap-item-meta strong')).toHaveText('生日');
  // Home keeps its own day count — a real number, not the D0 marker.
  await expect(row.locator('.hcap-item-count b')).toHaveText(/^\d+$/);

  // F — unpin from the Day Inspector's ⋯ menu removes the Home row but never
  // deletes the event.
  await page.goto(`/calendar?date=${TARGET}`, { waitUntil: 'commit' });
  await prepareInteractiveApp(page);
  await openInspector(page, 1440);
  const card = dayItems(page).filter({ hasText: '生日' });
  await card.getByRole('button', { name: '更多操作' }).click();
  await page.getByRole('menuitem', { name: '取消釘選' }).click();
  await expect(card.locator('.countdown-section-pin')).toHaveAttribute('aria-label', '釘選到首頁');

  const afterUnpin = await storedEvents(page);
  expect(afterUnpin).toHaveLength(2);
  expect(afterUnpin.find((event: Seeded) => event.id === 'c4-pinned')?.pinnedToHome).toBe(false);

  await page.goto('/', { waitUntil: 'commit' });
  await prepareInteractiveApp(page);
  await expect(page.getByTestId('home-countdown-widget')).toHaveCount(0);

  // Re-pin restores it — still exactly two records.
  await page.goto(`/calendar?date=${TARGET}`, { waitUntil: 'commit' });
  await prepareInteractiveApp(page);
  await openInspector(page, 1440);
  await dayItems(page).filter({ hasText: '生日' }).getByRole('button', { name: '更多操作' }).click();
  await page.getByRole('menuitem', { name: '釘選到首頁' }).click();
  expect(await storedEvents(page)).toHaveLength(2);
  expect((await storedEvents(page)).find((event: Seeded) => event.id === 'c4-pinned')?.pinnedToHome).toBe(true);

  expect(errors).toEqual([]);
});

// ─────────────────────────────────────────────────────────────────────────────
// H — reload preserves the canonical data
// ─────────────────────────────────────────────────────────────────────────────

test('H: reload preserves the canonical CountdownEvent records and the scoped projection', async ({ page }) => {
  const errors = await boot(page, {
    countdowns: [
      { id: 'c4-birthday', title: '生日', targetAt: TARGET },
      { id: 'c4-may', title: '五月事件', targetAt: UNRELATED },
    ],
  });

  const before = await storedEvents(page);
  expect(before).toHaveLength(2);
  await expect(dayItems(page)).toHaveCount(1);

  await page.reload();
  await prepareInteractiveApp(page);
  await expect(page.getByTestId('calendar-main-stage')).toBeVisible({ timeout: 15_000 });
  await openInspector(page, 1440);

  // The projection is unchanged and the stored records are byte-identical.
  await expect(dayItems(page)).toHaveCount(1);
  await expect(dayItems(page).first().locator('strong')).toHaveText('生日');
  expect(await storedEvents(page)).toEqual(before);

  // Selecting another day re-scopes correctly after the reload.
  await selectDate(page, UNRELATED);
  await expect(dayItems(page)).toHaveCount(1);
  await expect(dayItems(page).first().locator('strong')).toHaveText('五月事件');

  expect(errors).toEqual([]);
});

// ─────────────────────────────────────────────────────────────────────────────
// G — custom cover unchanged
// ─────────────────────────────────────────────────────────────────────────────

test('G: a custom cover still renders on the scoped Day Inspector card', async ({ page }, testInfo) => {
  test.skip(test.info().project.name === 'webkit', 'WebKit IDB 無法儲存 Blob 資產（已記錄限制）：封面走資產儲存');
  const errors = await boot(page, { countdowns: [] });

  // Create the event through the real editor. The Day Inspector hides itself on
  // a day with nothing bound, so the create entry is the global page's.
  await page.goto('/calendar/countdowns', { waitUntil: 'commit' });
  await prepareInteractiveApp(page);
  await page.getByRole('button', { name: '建立第一個倒數' }).click();
  const editor = page.getByRole('dialog', { name: '建立倒數' });
  await expect(editor).toBeVisible();
  await editor.locator('input[type="text"]').fill('C4 封面倒數');
  await editor.locator('.cde-cover-card input[type="file"]').setInputFiles('public/branding/lunartide-logo-primary.png');
  await expect(editor.locator('.cde-cover-card-has')).toBeVisible();
  await editor.getByRole('button', { name: '建立' }).click();
  await expect(editor).toHaveCount(0);

  // The editor defaults the target date to today (the installed clock), so the
  // event is bound to TODAY — select that day and the scoped card must show it.
  await selectDate(page, TODAY);
  const card = dayItems(page).filter({ hasText: 'C4 封面倒數' });
  await expect(card).toHaveCount(1);
  const cover = card.locator('.countdown-cover');
  await expect(cover).toHaveAttribute('data-cover', 'image');
  await expect(cover.locator('img')).toHaveAttribute('src', /^blob:/);

  await page.screenshot({ path: `${EVIDENCE}/c4-scoped-cover-1440-${testInfo.project.name}.png` });

  // The canonical field is what carries it, and it survives a reload.
  const stored = await storedEvents(page);
  const covered = stored.find((event: Seeded) => event.title === 'C4 封面倒數');
  expect(typeof covered?.coverAssetId).toBe('string');
  expect(covered.coverAssetId.length).toBeGreaterThan(0);
  expect(covered.targetAt).toBe(TODAY);

  await page.reload();
  await prepareInteractiveApp(page);
  await openInspector(page, 1440);
  await expect(dayItems(page).filter({ hasText: 'C4 封面倒數' }).locator('.countdown-cover')).toHaveAttribute('data-cover', 'image');

  expect(errors).toEqual([]);
});

// ─────────────────────────────────────────────────────────────────────────────
// §8 — the 新建 entry prefills the selected date through the existing contract
// ─────────────────────────────────────────────────────────────────────────────

test('§8: 新建 launched from a selected date prefills that date, without a second editor', async ({ page }) => {
  const errors = await boot(page, {
    countdowns: [{ id: 'c4-birthday', title: '生日', targetAt: TARGET }],
  });

  await expect(dayHeader(page)).toBeVisible();
  await expect(dayItems(page)).toHaveCount(1);
  await dayHeader(page).getByRole('button', { name: '新建' }).click();

  const editor = page.getByRole('dialog', { name: '建立倒數' });
  await expect(editor).toBeVisible();
  // CountdownEditorSheet already accepted `defaultDate` and CalendarPage already
  // passed `defaultDate={selectedDate}` — C4 added no second editor, so this is
  // the pre-existing contract doing the work.
  await expect(editor.locator('input[type="date"]')).toHaveValue(TARGET);
  await expect(editor.locator('.cde-trigger--date .cde-trigger-value')).toContainText('2026 年 11 月 17 日');

  // Saving binds the new event to the selected day, so the scoped panel picks it
  // up immediately — no navigation, no refresh.
  await editor.locator('input[type="text"]').fill('C4 預填');
  await editor.getByRole('button', { name: '建立' }).click();
  await expect(editor).toHaveCount(0);

  await expect(dayItems(page)).toHaveCount(2);
  await expect(dayItems(page).filter({ hasText: 'C4 預填' })).toHaveCount(1);
  await expect(dayHeader(page).locator('.countdown-section-count')).toHaveText('2 個事件');

  // The canonical record carries the selected date, and there is still only one
  // storage key (no duplicated source of truth).
  const stored = await storedEvents(page);
  expect(stored.find((event: Seeded) => event.title === 'C4 預填')?.targetAt).toBe(TARGET);
  const keys = await page.evaluate(() => Object.keys(localStorage).filter((key) => /countdown/i.test(key)));
  expect(keys).toEqual(['lunartide_countdown_v1']);

  expect(errors).toEqual([]);
});

// ─────────────────────────────────────────────────────────────────────────────
// Light + dark, and the phone sheet
// ─────────────────────────────────────────────────────────────────────────────

test('dark theme: the scoped section keeps its geometry and stays legible', async ({ page }, testInfo) => {
  const errors = await boot(page, {
    theme: 'dark',
    countdowns: [{ id: 'c4-birthday', title: '生日', targetAt: TARGET }],
  });
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  await expect(dayHeader(page).locator('h2')).toHaveText('重要日');
  await expect(dayItems(page)).toHaveCount(1);

  const card = dayItems(page).first();
  const legibility = await card.evaluate((el) => {
    const title = getComputedStyle(el.querySelector('strong') as HTMLElement);
    const meta = getComputedStyle(el.querySelector('.countdown-section-meta small') as HTMLElement);
    const scoped = el.querySelector('.countdown-section-days') as HTMLElement;
    return {
      titleColor: title.color,
      metaColor: meta.color,
      scopedState: scoped.getAttribute('data-scope-state'),
      scopedWidth: Math.round(scoped.getBoundingClientRect().width),
    };
  });
  const rgb = (value: string) => value.match(/[\d.]+/g)!.slice(0, 3).map(Number);
  // Dark theme: light ink on a dark surface.
  for (const color of [legibility.titleColor, legibility.metaColor]) {
    const [r, g, b] = rgb(color);
    expect(r + g + b).toBeGreaterThan(200);
  }
  expect(legibility.scopedState).toBe('today');
  expect(legibility.scopedWidth).toBeGreaterThanOrEqual(40);

  await page.screenshot({ path: `${EVIDENCE}/c4-scoped-day-dark-1440-${testInfo.project.name}.png` });
  expect(errors).toEqual([]);
});

test('phone frames: the scoped sheet shows the section only on the bound day', async ({ page }, testInfo) => {
  const errors = await boot(page, {
    viewport: { width: 390, height: 844 },
    countdowns: [{ id: 'c4-birthday', title: '生日', targetAt: TARGET }],
  });

  await openInspector(page, 390);
  await expect(dayHeader(page)).toBeVisible();
  await expect(dayItems(page)).toHaveCount(1);
  await expect(dayItems(page).first().locator('.countdown-section-meta small')).toContainText('今天');
  await page.screenshot({ path: `${EVIDENCE}/c4-scoped-sheet-390-${testInfo.project.name}.png` });

  // The day before: nothing bound, section gone in the sheet too.
  await selectDate(page, '2026-11-16', 390);
  await expect(page.getByTestId('countdown-section')).toHaveCount(0);
  await expect(dayHeader(page)).toHaveCount(0);

  expect(errors).toEqual([]);
});
