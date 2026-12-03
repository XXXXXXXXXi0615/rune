import { expect, test, type Page } from '@playwright/test';
import { prepareInteractiveApp, unlockWithDefaults } from './helpers/unlock';

/**
 * Calendar C3 — Interaction & Presentation Polish acceptance.
 *
 * A. Holiday presentation deduplication: one compact identity per selected day,
 *    the duplicate inspector card retired, and the 「下一個節假日」 card suppressed
 *    while the selected date falls inside the span that card would describe.
 * B. the Countdown ⋯ menu is a body portal: anchored, collision-aware, flips
 *    above when there is no room below, never clipped, 44px pointer target.
 * C. the Canvas artboard is shown at a derived presentation scale so the whole
 *    5:7 page fits the Quick Float with no scrolling, while drag still converts
 *    the displayed scale back into canonical scene coordinates.
 * D. the Canvas sticker picker and photo viewer are body portals, so the Quick
 *    Float's `overflow: hidden` / `backdrop-filter` cannot clip them.
 * E. the Canvas composer is one row: 新增便箋 never wraps, and a disabled action
 *    reads as disabled rather than as broken.
 * F. the Countdown delete confirmation is a compact portal popover with the exact
 *    copy, which never resizes or covers the card.
 * G. the lunar-label inconsistency is an audit-only finding, documented
 *    separately in `docs/reports/bug-lunar-date-approximation-vs-holiday-identity.md`.
 */

const EVIDENCE = 'docs/reports/evidence/calendar-c3';
const HOLIDAY_DATE = '2026-09-25';
const TODAY = '2026-09-23';
const CANONICAL_WIDTH = 1000;
const CANONICAL_HEIGHT = 1400;

type SeededCountdown = { id: string; title: string; targetAt: string };

interface BootOptions {
  path?: string;
  viewport?: { width: number; height: number };
  /** Freezes the page clock — needed whenever the assertion depends on "today". */
  time?: Date;
  region?: 'CN' | 'TW' | 'HK' | 'JP' | 'US' | null;
  theme?: 'light' | 'dark';
  countdowns?: SeededCountdown[];
}

async function boot(page: Page, options: BootOptions = {}) {
  const errors: string[] = [];
  page.on('console', (message) => { if (message.type() === 'error') errors.push(message.text()); });
  page.on('pageerror', (error) => errors.push(error.message));

  if (options.time) await page.clock.install({ time: options.time });
  await page.setViewportSize(options.viewport ?? { width: 1440, height: 900 });
  await unlockWithDefaults(page);

  // Init scripts run on every navigation, so they are guarded to seed once per
  // tab — otherwise a reload would silently restore the pre-test state.
  await page.addInitScript(({ region, theme }) => {
    const raw = localStorage.getItem('lunartide_data');
    const data = raw ? JSON.parse(raw) : { state: {}, version: 0 };
    data.state = { ...(data.state || {}), holidayRegion: region, theme };
    localStorage.setItem('lunartide_data', JSON.stringify(data));
  }, { region: options.region ?? null, theme: options.theme ?? 'light' });

  if (options.countdowns) {
    await page.addInitScript((payload: SeededCountdown[]) => {
      if (sessionStorage.getItem('c3-countdown-seeded')) return;
      sessionStorage.setItem('c3-countdown-seeded', '1');
      localStorage.setItem('lunartide_countdown_v1', JSON.stringify({
        version: 1,
        state: {
          events: payload.map((event, index) => ({
            ...event,
            timezone: 'Asia/Taipei',
            direction: 'until',
            recurrence: { type: 'none' },
            includeTargetDay: false,
            showTime: false,
            pinnedToHome: false,
            createdAt: 1_700_000_000_000 + index,
            updatedAt: 1_700_000_000_000 + index,
          })),
          schemaVersion: 1,
          widgetConfig: {},
        },
      }));
    }, options.countdowns);
  }

  await page.goto(options.path ?? `/calendar?date=${HOLIDAY_DATE}`, { waitUntil: 'commit' });
  await prepareInteractiveApp(page);
  await expect(page.getByTestId('calendar-main-stage')).toBeVisible({ timeout: 15_000 });
  return errors;
}

const rail = (page: Page) => page.getByRole('navigation', { name: '日曆工具' });

/** Phone frames keep the inspector in a sheet, opened from the rail. */
async function openInspector(page: Page, width: number) {
  if (width < 900) await rail(page).getByRole('button', { name: '日程' }).click();
  await expect(page.getByTestId('calendar-utility-panel')).toBeVisible();
}

async function openCanvas(page: Page) {
  await rail(page).getByRole('button', { name: '畫布' }).click();
  const float = page.getByTestId('canvas-quick-float');
  await expect(float).toBeVisible();
  return float;
}

const storedCountdownEvents = (page: Page) => page.evaluate(
  () => JSON.parse(localStorage.getItem('lunartide_countdown_v1') || '{}').state?.events ?? [],
);

const storedNotes = (page: Page, dateKey: string) => page.evaluate((key) => {
  const notes = JSON.parse(localStorage.getItem('lunartide_data') || '{}').state?.calendarNotes ?? [];
  const note = notes.find((entry: { dateKey: string }) => entry.dateKey === key);
  return note ? { x: note.x, y: note.y, width: note.width, height: note.height } : null;
}, dateKey);

// ─────────────────────────────────────────────────────────────────────────────
// A. Holiday presentation deduplication
// ─────────────────────────────────────────────────────────────────────────────

test('A. a selected holiday date has one compact identity and no duplicate card', async ({ page }, testInfo) => {
  const errors = await boot(page, {
    region: 'CN',
    time: new Date(`${TODAY}T09:00:00`),
    path: `/calendar?date=${HOLIDAY_DATE}&view=schedule`,
  });
  const panel = page.getByTestId('calendar-utility-panel');
  const identity = page.getByTestId('inspector-holiday-identity');

  // Exactly one compact identity presentation for the selected day.
  await expect(identity).toHaveCount(1);
  await expect(identity).toBeVisible();
  await expect(panel.getByText('中秋节', { exact: true })).toHaveCount(1);

  // The redundant large Holiday identity card is retired, rows and all.
  await expect(page.getByTestId('holiday-section')).toHaveCount(0);
  await expect(page.locator('.calendar-holiday-row')).toHaveCount(0);

  await page.screenshot({ path: `${EVIDENCE}/c3-a-identity-1440-${testInfo.project.name}.png` });
  expect(errors).toEqual([]);
});

test('A2. the duplicate countdown is suppressed only inside the same holiday span', async ({ page }) => {
  const errors = await boot(page, { region: 'CN', time: new Date(`${TODAY}T09:00:00`) });

  // "Today" is fixed to 2026-09-23, so the upcoming holiday is 中秋节假期
  // (2026-09-25 – 2026-09-27) for every case below.
  const cases: { date: string; suppressed: boolean; note: string }[] = [
    { date: '2026-09-23', suppressed: false, note: 'today, before the run' },
    { date: '2026-09-24', suppressed: false, note: 'day before the run' },
    { date: '2026-09-25', suppressed: true, note: 'run start — the countdown target itself' },
    { date: '2026-09-26', suppressed: true, note: 'inside the run' },
    { date: '2026-09-27', suppressed: true, note: 'run end' },
    { date: '2026-09-28', suppressed: false, note: 'after the run' },
  ];

  for (const { date, suppressed } of cases) {
    await page.goto(`/calendar?date=${date}&view=schedule`, { waitUntil: 'commit' });
    await prepareInteractiveApp(page);
    await expect(page.getByTestId('calendar-main-stage')).toBeVisible({ timeout: 15_000 });
    await expect(page.getByTestId('holiday-countdown')).toHaveCount(suppressed ? 0 : 1);
  }

  expect(errors).toEqual([]);
});

// ─────────────────────────────────────────────────────────────────────────────
// B. Countdown overflow menu
// ─────────────────────────────────────────────────────────────────────────────

test('B. the ⋯ menu is a portalled, viewport-safe popover with a 44px target', async ({ page }, testInfo) => {
  // C4: the Day Inspector projects only the events bound to the selected date.
  const errors = await boot(page, { countdowns: [{ id: 'c3-b-1', title: '跨年倒數', targetAt: HOLIDAY_DATE }] });

  const trigger = page.getByTestId('countdown-section').getByRole('button', { name: '更多操作' }).first();
  const triggerBox = await trigger.boundingBox();
  expect(Math.round(triggerBox!.width)).toBeGreaterThanOrEqual(44);
  expect(Math.round(triggerBox!.height)).toBeGreaterThanOrEqual(44);

  await trigger.click();
  const menu = page.locator('.countdown-section-menu');
  await expect(menu).toBeVisible();

  const diag = await page.evaluate(() => {
    const node = document.querySelector('.countdown-section-menu') as HTMLElement;
    const rect = node.getBoundingClientRect();
    const scroller = document.querySelector('.calendar-utility-panel__body') as HTMLElement | null;
    const scrollerRect = scroller?.getBoundingClientRect();
    return {
      isBodyChild: node.parentElement === document.body,
      position: getComputedStyle(node).position,
      placement: node.getAttribute('data-placement'),
      box: { top: Math.round(rect.top), bottom: Math.round(rect.bottom), left: Math.round(rect.left), right: Math.round(rect.right) },
      viewport: { width: window.innerWidth, height: window.innerHeight },
      // The old inline menu lost 169px off the bottom of this scroller.
      scrollerOverflow: scrollerRect ? Math.round(rect.bottom - scrollerRect.bottom) : null,
      scrollerClips: scroller ? getComputedStyle(scroller).overflowY : null,
    };
  });

  // A body portal is the structural proof that no ancestor can clip it.
  expect(diag.isBodyChild).toBe(true);
  expect(diag.position).toBe('fixed');
  expect(diag.scrollerClips).toBe('auto');

  // Every item is fully inside the viewport.
  const items = menu.locator('[role="menuitem"]');
  await expect(items).toHaveCount(5);
  for (let index = 0; index < 5; index += 1) {
    const box = await items.nth(index).boundingBox();
    expect(box!.y).toBeGreaterThanOrEqual(0);
    expect(box!.y + box!.height).toBeLessThanOrEqual(diag.viewport.height);
    expect(box!.x).toBeGreaterThanOrEqual(0);
    expect(box!.x + box!.width).toBeLessThanOrEqual(diag.viewport.width);
  }
  expect(diag.box.bottom).toBeLessThanOrEqual(diag.viewport.height);
  expect(diag.box.right).toBeLessThanOrEqual(diag.viewport.width);

  // Escape closes it and focus returns to the trigger.
  await page.keyboard.press('Escape');
  await expect(menu).toHaveCount(0);

  await page.screenshot({ path: `${EVIDENCE}/c3-b-menu-1440-${testInfo.project.name}.png` });
  expect(errors).toEqual([]);
});

test('B2. the ⋯ menu flips above the trigger when there is no room below', async ({ page }) => {
  const errors = await boot(page, {
    viewport: { width: 1440, height: 420 },
    countdowns: Array.from({ length: 8 }, (_, index) => ({
      id: `c3-b2-${index}`,
      title: `倒數事件 ${index + 1}`,
      // C4: must be bound to the selected date to be projected into the panel.
      targetAt: HOLIDAY_DATE,
    })),
  });

  const trigger = page.getByTestId('countdown-section').getByRole('button', { name: '更多操作' }).last();
  await trigger.scrollIntoViewIfNeeded();
  await trigger.click();

  const menu = page.locator('.countdown-section-menu');
  await expect(menu).toBeVisible();
  await expect(menu).toHaveAttribute('data-placement', 'above');

  const box = await menu.boundingBox();
  expect(box!.y).toBeGreaterThanOrEqual(0);
  expect(box!.y + box!.height).toBeLessThanOrEqual(420);
  expect(errors).toEqual([]);
});

// ─────────────────────────────────────────────────────────────────────────────
// C. Canvas Quick Float fit-to-panel
// ─────────────────────────────────────────────────────────────────────────────

test('C. the artboard fits the Quick Float and drag stays in canonical coordinates', async ({ page }, testInfo) => {
  const errors = await boot(page);
  const float = await openCanvas(page);

  // The Quick Float is still the only Canvas surface.
  await expect(page.locator('.calendar-canvas-workspace')).toHaveCount(0);
  await expect(page.getByRole('button', { name: '展開畫布' })).toHaveCount(0);

  const fit = await page.evaluate(() => {
    const shell = document.querySelector('.calendar-day-canvas-shell') as HTMLElement;
    const body = document.querySelector('.calendar-canvas-quick-body') as HTMLElement;
    const artboard = document.querySelector('.calendar-day-artboard') as HTMLElement;
    const header = document.querySelector('.calendar-day-paper-header') as HTMLElement;
    const b = body.getBoundingClientRect();
    const a = artboard.getBoundingClientRect();
    const h = header.getBoundingClientRect();
    return {
      scale: Number(shell.getAttribute('data-presentation-scale')),
      body: { top: b.top, bottom: b.bottom, left: b.left, right: b.right, scrollHeight: body.scrollHeight, clientHeight: body.clientHeight },
      artboard: { top: a.top, bottom: a.bottom, left: a.left, right: a.right, width: a.width, height: a.height },
      header: { top: h.top, bottom: h.bottom, left: h.left, right: h.right },
      aspect: a.width / a.height,
    };
  });

  // A derived presentation scale, always a downscale.
  expect(fit.scale).toBeGreaterThan(0);
  expect(fit.scale).toBeLessThan(1);
  expect(fit.aspect).toBeCloseTo(5 / 7, 2);

  // Fully visible inside the panel: no clipping, no scrolling.
  expect(fit.artboard.top).toBeGreaterThanOrEqual(fit.body.top - 1);
  expect(fit.artboard.bottom).toBeLessThanOrEqual(fit.body.bottom + 1);
  expect(fit.artboard.left).toBeGreaterThanOrEqual(fit.body.left - 1);
  expect(fit.artboard.right).toBeLessThanOrEqual(fit.body.right + 1);
  expect(fit.body.scrollHeight).toBeLessThanOrEqual(fit.body.clientHeight + 1);

  // The paper header (the day's date identity) is fully visible.
  expect(fit.header.top).toBeGreaterThanOrEqual(fit.artboard.top);
  expect(fit.header.bottom).toBeLessThanOrEqual(fit.artboard.bottom);
  expect(fit.header.left).toBeGreaterThanOrEqual(fit.artboard.left);
  expect(fit.header.right).toBeLessThanOrEqual(fit.artboard.right);

  await page.screenshot({ path: `${EVIDENCE}/c3-c-artboard-fit-1440-${testInfo.project.name}.png` });

  // Drag: the pointer delta is converted from the displayed scale back into
  // canonical scene coordinates, and the persisted x/y stay canonical.
  await float.getByLabel('便箋內容').fill('C3 拖曳便箋');
  await float.getByRole('button', { name: '新增便箋' }).click();
  const note = float.locator('.calendar-canvas-note').filter({ hasText: 'C3 拖曳便箋' });
  await expect(note).toHaveCount(1);

  // A freshly created note carries no persisted geometry — it only gets one when
  // the user moves it. So the displayed-scale → canonical conversion is measured
  // on the second drag, from a known persisted starting point.
  const drag = async (dx: number, dy: number) => {
    const box = await note.boundingBox();
    const startX = box!.x + 20;
    const startY = box!.y + 18;
    await note.dispatchEvent('pointerdown', { pointerId: 1, clientX: startX, clientY: startY });
    await page.locator('.calendar-day-artboard').dispatchEvent('pointermove', { pointerId: 1, clientX: startX + dx, clientY: startY + dy });
    await page.locator('.calendar-day-artboard').dispatchEvent('pointerup', { pointerId: 1, clientX: startX + dx, clientY: startY + dy });
  };

  // Persistence is synchronous on setState, but two drags in quick succession can
  // still be read mid-flight — so each measurement waits for two consecutive equal
  // reads and compares two committed states.
  const settledNotes = async () => {
    let previous: string | null = null;
    await expect.poll(async () => {
      const current = JSON.stringify(await storedNotes(page, HOLIDAY_DATE));
      const stable = previous !== null && current === previous;
      previous = current;
      return stable;
    }, { timeout: 5000 }).toBe(true);
    return storedNotes(page, HOLIDAY_DATE);
  };

  await drag(24, 16);
  const mid = await settledNotes();
  expect(mid).not.toBeNull();
  expect(typeof mid!.x).toBe('number');
  expect(typeof mid!.y).toBe('number');

  // Canonical bounds are untouched by the presentation scale.
  expect(mid!.x).toBeGreaterThanOrEqual(0);
  expect(mid!.x + mid!.width).toBeLessThanOrEqual(CANONICAL_WIDTH);
  expect(mid!.y).toBeGreaterThanOrEqual(0);
  expect(mid!.y + mid!.height).toBeLessThanOrEqual(CANONICAL_HEIGHT);

  // The conversion itself: a 40px pointer move must land 40 × 1000 / renderedWidth
  // canonical units away — and emphatically not the raw 40px.
  const artboardBox = await page.locator('.calendar-day-artboard').boundingBox();
  const expectedCanonicalDx = 40 * CANONICAL_WIDTH / artboardBox!.width;

  // Drag LEFT. A brand-new note's default placement is seeded from its random
  // UUID (`deterministicNotePlacement` → column 80 / 372 / 664), so its canonical
  // x differs per run; dragging right can hit the canonical clamp at
  // `DAY_PAGE_WIDTH - width` and mask the conversion. Every possible column leaves
  // mid.x ≥ 155.85 units of left headroom, so a −expectedCanonicalDx move can never
  // clamp. Asserted rather than assumed.
  expect(mid!.x).toBeGreaterThan(expectedCanonicalDx + 5);

  await drag(-40, 0);
  const after = await settledNotes();
  expect(Math.abs((after!.x - mid!.x) + expectedCanonicalDx)).toBeLessThan(3);
  expect(Math.abs((after!.x - mid!.x) + 40)).toBeGreaterThan(10);
  // A horizontal drag must not disturb the canonical y.
  expect(Math.abs(after!.y - mid!.y)).toBeLessThan(1);

  // Reload restores the same canonical position.
  await page.reload();
  await prepareInteractiveApp(page);
  await openCanvas(page);
  await expect(page.getByTestId('canvas-quick-float').locator('.calendar-canvas-note').filter({ hasText: 'C3 拖曳便箋' })).toHaveCount(1);
  expect(await storedNotes(page, HOLIDAY_DATE)).toEqual(after);

  expect(errors).toEqual([]);
});

// ─────────────────────────────────────────────────────────────────────────────
// D. Canvas popovers
// ─────────────────────────────────────────────────────────────────────────────

test('D. the sticker picker is a portalled popover that never leaves the panel', async ({ page }, testInfo) => {
  const errors = await boot(page);
  const float = await openCanvas(page);

  await float.getByRole('button', { name: '貼紙' }).click();
  const picker = page.locator('.calendar-sticker-picker');
  await expect(picker).toBeVisible();

  const diag = await page.evaluate(() => {
    const node = document.querySelector('.calendar-sticker-picker') as HTMLElement;
    const float = document.querySelector('[data-testid="canvas-quick-float"]') as HTMLElement;
    const rect = node.getBoundingClientRect();
    const floatRect = float.getBoundingClientRect();
    return {
      isBodyChild: node.parentElement === document.body,
      position: getComputedStyle(node).position,
      picker: { top: rect.top, bottom: rect.bottom, left: rect.left, right: rect.right },
      float: { top: floatRect.top, bottom: floatRect.bottom, left: floatRect.left, right: floatRect.right },
      viewport: { width: window.innerWidth, height: window.innerHeight },
    };
  });

  expect(diag.isBodyChild).toBe(true);
  expect(diag.position).toBe('fixed');
  // Never extends outside the Quick Float (it used to lose 53px off the left edge).
  expect(diag.picker.top).toBeGreaterThanOrEqual(diag.float.top - 1);
  expect(diag.picker.bottom).toBeLessThanOrEqual(diag.float.bottom + 1);
  expect(diag.picker.left).toBeGreaterThanOrEqual(diag.float.left - 1);
  expect(diag.picker.right).toBeLessThanOrEqual(diag.float.right + 1);
  expect(diag.picker.top).toBeGreaterThanOrEqual(0);
  expect(diag.picker.bottom).toBeLessThanOrEqual(diag.viewport.height);
  expect(diag.picker.left).toBeGreaterThanOrEqual(0);
  expect(diag.picker.right).toBeLessThanOrEqual(diag.viewport.width);

  await page.screenshot({ path: `${EVIDENCE}/c3-d-sticker-picker-1440-${testInfo.project.name}.png` });

  // Choosing a sticker still writes the canonical document and closes the menu.
  await page.getByRole('menuitem', { name: '星星貼紙' }).click();
  await expect(picker).toHaveCount(0);
  await expect(float.locator('.calendar-canvas-element.is-sticker')).toHaveCount(1);
  expect(errors).toEqual([]);
});

test('D2. the photo viewer covers the viewport instead of the panel', async ({ page }) => {
  test.skip(test.info().project.name === 'webkit', 'WebKit IDB cannot persist Blob assets (documented limitation)');
  const errors = await boot(page);
  const float = await openCanvas(page);

  await float.locator('input[type="file"]').setInputFiles('public/branding/lunartide-logo-primary.png');
  const photo = float.locator('.calendar-canvas-element.is-photo');
  await expect(photo).toHaveCount(1);
  await photo.dblclick();

  const viewer = page.locator('.calendar-photo-viewer');
  await expect(viewer).toBeVisible();

  const diag = await page.evaluate(() => {
    const node = document.querySelector('.calendar-photo-viewer') as HTMLElement;
    const close = node.querySelector('button') as HTMLElement;
    const rect = node.getBoundingClientRect();
    const closeRect = close.getBoundingClientRect();
    return {
      isBodyChild: node.parentElement === document.body,
      width: Math.round(rect.width),
      height: Math.round(rect.height),
      viewport: { width: window.innerWidth, height: window.innerHeight },
      closeColor: getComputedStyle(close).color,
      closeSize: { width: Math.round(closeRect.width), height: Math.round(closeRect.height) },
    };
  });

  expect(diag.isBodyChild).toBe(true);
  // The overlay covers the whole viewport, not just the float.
  expect(diag.width).toBe(diag.viewport.width);
  expect(diag.height).toBe(diag.viewport.height);
  // The close affordance stays legible on the dark scrim.
  expect(diag.closeColor).toBe('rgb(255, 255, 255)');
  expect(diag.closeSize.width).toBeGreaterThanOrEqual(44);
  expect(diag.closeSize.height).toBeGreaterThanOrEqual(44);
  expect(errors).toEqual([]);
});

// ─────────────────────────────────────────────────────────────────────────────
// E. Canvas toolbar compaction
// ─────────────────────────────────────────────────────────────────────────────

test('E. the composer never wraps and disabled actions read as disabled', async ({ page }) => {
  const errors = await boot(page);
  const float = await openCanvas(page);

  const submit = float.getByRole('button', { name: '新增便箋' });
  const input = float.getByLabel('便箋內容');

  const disabled = await submit.evaluate((el) => {
    const style = getComputedStyle(el);
    const rect = el.getBoundingClientRect();
    return {
      width: Math.round(rect.width),
      height: Math.round(rect.height),
      whiteSpace: style.whiteSpace,
      scrollHeight: el.scrollHeight,
      clientHeight: el.clientHeight,
      isDisabled: (el as HTMLButtonElement).disabled,
      color: style.color,
      cursor: style.cursor,
      borderStyle: style.borderStyle,
    };
  });

  // One line: an explicit no-wrap rule and no vertical text overflow.
  expect(disabled.whiteSpace).toBe('nowrap');
  expect(disabled.scrollHeight).toBeLessThanOrEqual(disabled.clientHeight + 1);
  expect(disabled.height).toBeGreaterThanOrEqual(44);
  expect(disabled.width).toBeGreaterThanOrEqual(60);

  // Input and add action share one row, both inside the bar.
  const row = await page.evaluate(() => {
    const input = document.querySelector('[aria-label="便箋內容"]') as HTMLElement;
    const submit = [...document.querySelectorAll('.calendar-day-canvas-quick-bar button')]
      .find((button) => button.textContent?.trim() === '新增便箋') as HTMLElement;
    const bar = document.querySelector('.calendar-day-canvas-quick-bar') as HTMLElement;
    const i = input.getBoundingClientRect();
    const s = submit.getBoundingClientRect();
    const b = bar.getBoundingClientRect();
    return {
      sameRow: Math.abs(i.top - s.top) <= 2,
      inputBeforeSubmit: i.right <= s.left + 1,
      submitInsideBar: s.right <= b.right + 1,
      inputWidth: Math.round(i.width),
    };
  });
  expect(row.sameRow).toBe(true);
  expect(row.inputBeforeSubmit).toBe(true);
  expect(row.submitInsideBar).toBe(true);
  expect(row.inputWidth).toBeGreaterThan(150);

  // Disabled reads as disabled — muted ink on the paper, never a near-white
  // label that reads as a broken control.
  expect(disabled.isDisabled).toBe(true);
  expect(disabled.cursor).toBe('not-allowed');
  const channels = disabled.color.match(/\d+/g)!.map(Number);
  expect(channels[0] + channels[1] + channels[2]).toBeLessThan(700);
  expect(disabled.borderStyle).toBe('dashed');

  // Enabling restores the normal action treatment.
  await input.fill('C3 便箋');
  const enabled = await submit.evaluate((el) => getComputedStyle(el).borderStyle);
  expect(enabled).toBe('solid');

  expect(errors).toEqual([]);
});

// ─────────────────────────────────────────────────────────────────────────────
// F. Countdown delete confirmation
// ─────────────────────────────────────────────────────────────────────────────

test('F. the delete confirmation is compact, portalled, and never disturbs the card', async ({ page }, testInfo) => {
  const errors = await boot(page, {
    countdowns: [
      // C4: the Day Inspector projects only the events bound to the selected
      // date, so these must target HOLIDAY_DATE to be rendered at all.
      { id: 'c3-f-target', title: 'C3 刪除目標', targetAt: HOLIDAY_DATE },
      { id: 'c3-f-keep', title: 'C3 保留目標', targetAt: HOLIDAY_DATE },
    ],
  });

  const targetRow = page.locator('.countdown-section-item').filter({ hasText: 'C3 刪除目標' });
  const rowBefore = await targetRow.boundingBox();
  const titleBefore = await targetRow.locator('.countdown-section-meta strong').boundingBox();

  await targetRow.getByRole('button', { name: '更多操作' }).click();
  await page.getByRole('menuitem', { name: '刪除' }).click();

  const confirm = page.getByTestId('countdown-delete-confirm');
  await expect(confirm).toBeVisible();

  // Exact copy and actions.
  await expect(confirm).toContainText('刪除「C3 刪除目標」？');
  await expect(confirm).toContainText('此動作無法復原。');
  await expect(confirm.getByRole('button', { name: '取消', exact: true })).toBeVisible();
  await expect(confirm.getByRole('button', { name: '刪除', exact: true })).toBeVisible();
  await expect(confirm).toHaveAttribute('role', 'alertdialog');
  await expect(confirm).toHaveAttribute('aria-labelledby', 'countdown-delete-confirm-title');
  await expect(confirm).toHaveAttribute('aria-describedby', 'countdown-delete-confirm-body');

  // Structural: a body portal, so it can neither be clipped nor push the card.
  expect(await confirm.evaluate((el) => el.parentElement === document.body)).toBe(true);

  const confirmBox = await confirm.boundingBox();
  const rowAfter = await targetRow.boundingBox();
  const titleAfter = await targetRow.locator('.countdown-section-meta strong').boundingBox();

  // The card is not resized and the title is not covered. The title comparison is
  // tolerant of sub-pixel font-metric jitter (a web font can swap in between the
  // two measurements); a real layout change would move it by many pixels.
  expect(Math.round(rowAfter!.height)).toBe(Math.round(rowBefore!.height));
  expect(Math.abs(titleAfter!.y - titleBefore!.y)).toBeLessThan(1.5);
  const overlapsTitle = confirmBox!.y < titleAfter!.y + titleAfter!.height
    && confirmBox!.y + confirmBox!.height > titleAfter!.y;
  expect(overlapsTitle).toBe(false);

  // Inside the viewport.
  expect(confirmBox!.x).toBeGreaterThanOrEqual(0);
  expect(confirmBox!.y).toBeGreaterThanOrEqual(0);
  expect(confirmBox!.x + confirmBox!.width).toBeLessThanOrEqual(1440);
  expect(confirmBox!.y + confirmBox!.height).toBeLessThanOrEqual(900);

  await page.screenshot({ path: `${EVIDENCE}/c3-f-confirm-1440-${testInfo.project.name}.png` });

  // 取消 cancels — nothing is deleted.
  await confirm.getByRole('button', { name: '取消', exact: true }).click();
  await expect(confirm).toHaveCount(0);
  expect(await storedCountdownEvents(page)).toHaveLength(2);

  // 刪除 removes exactly one canonical CountdownEvent.
  await targetRow.getByRole('button', { name: '更多操作' }).click();
  await page.getByRole('menuitem', { name: '刪除' }).click();
  await page.getByTestId('countdown-delete-confirm').getByRole('button', { name: '刪除', exact: true }).click();
  await expect(page.getByTestId('countdown-delete-confirm')).toHaveCount(0);

  const remaining = await storedCountdownEvents(page);
  expect(remaining).toHaveLength(1);
  expect(remaining[0].id).toBe('c3-f-keep');
  await expect(page.locator('.countdown-section-item').filter({ hasText: 'C3 刪除目標' })).toHaveCount(0);

  expect(errors).toEqual([]);
});

test('F2. the delete confirmation stays readable at 360 / 390 / 430 / 1440', async ({ page }) => {
  for (const width of [360, 390, 430, 1440]) {
    const height = width === 1440 ? 900 : 844;
    const errors = await boot(page, {
      viewport: { width, height },
      countdowns: [{ id: `c3-f2-${width}`, title: '跨年倒數', targetAt: HOLIDAY_DATE }],
    });
    await openInspector(page, width);

    const row = page.locator('.countdown-section-item').first();
    await row.getByRole('button', { name: '更多操作' }).click();
    await page.getByRole('menuitem', { name: '刪除' }).click();

    const confirm = page.getByTestId('countdown-delete-confirm');
    await expect(confirm).toBeVisible();
    await expect(confirm).toContainText('刪除「跨年倒數」？');

    const diag = await confirm.evaluate((el) => {
      const rect = el.getBoundingClientRect();
      const title = el.querySelector('strong') as HTMLElement;
      const body = el.querySelector('p') as HTMLElement;
      const actions = [...el.querySelectorAll('button')];
      return {
        box: { top: rect.top, bottom: rect.bottom, left: rect.left, right: rect.right },
        viewport: { width: window.innerWidth, height: window.innerHeight },
        titleClipped: title.scrollWidth > title.clientWidth + 1,
        bodyFontSize: Number.parseFloat(getComputedStyle(body).fontSize),
        actionHeights: actions.map((action) => Math.round(action.getBoundingClientRect().height)),
        actionCount: actions.length,
      };
    });

    expect(diag.box.left).toBeGreaterThanOrEqual(0);
    expect(diag.box.top).toBeGreaterThanOrEqual(0);
    expect(diag.box.right).toBeLessThanOrEqual(diag.viewport.width);
    expect(diag.box.bottom).toBeLessThanOrEqual(diag.viewport.height);
    expect(diag.titleClipped).toBe(false);
    expect(diag.bodyFontSize).toBeGreaterThanOrEqual(11);
    expect(diag.actionCount).toBe(2);
    // Same 44px pointer-target convention as the rest of the C3 chrome.
    for (const actionHeight of diag.actionHeights) expect(actionHeight).toBeGreaterThanOrEqual(44);

    expect(errors).toEqual([]);
  }
});

// ─────────────────────────────────────────────────────────────────────────────
// Dark theme — the same C3 chrome must hold
// ─────────────────────────────────────────────────────────────────────────────

test('dark theme: the C3 popovers keep their geometry and stay legible', async ({ page }) => {
  const errors = await boot(page, {
    theme: 'dark',
    countdowns: [{ id: 'c3-dark-1', title: '跨年倒數', targetAt: HOLIDAY_DATE }],
  });
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');

  const trigger = page.getByTestId('countdown-section').getByRole('button', { name: '更多操作' }).first();
  await trigger.click();
  const menu = page.locator('.countdown-section-menu');
  await expect(menu).toBeVisible();
  expect(await menu.evaluate((el) => el.parentElement === document.body)).toBe(true);

  await page.getByRole('menuitem', { name: '刪除' }).click();
  const confirm = page.getByTestId('countdown-delete-confirm');
  await expect(confirm).toBeVisible();

  const legibility = await confirm.evaluate((el) => {
    const style = getComputedStyle(el);
    const title = getComputedStyle(el.querySelector('strong') as HTMLElement);
    return { background: style.backgroundColor, titleColor: title.color };
  });
  // Dark surface, light title — never the reverse.
  const background = legibility.background.match(/[\d.]+/g)!.slice(0, 3).map(Number);
  const title = legibility.titleColor.match(/[\d.]+/g)!.slice(0, 3).map(Number);
  expect(background[0] + background[1] + background[2]).toBeLessThan(title[0] + title[1] + title[2]);

  expect(errors).toEqual([]);
});
