import { mkdir, writeFile } from 'node:fs/promises';
import { expect, test, type Locator, type Page } from '@playwright/test';
import { collectErrors, expectClean, prepareInteractiveApp, unlockWithDefaults } from './helpers/unlock';

/**
 * Rune Daily Status — Phase D.1: universal desktop resize affordance.
 *
 * One grip in both desktop presentations. From Anchored, a drag past the activation
 * threshold hands the live pointer gesture to the existing free resize runtime from the
 * anchored box: same element, same capture, no jump, no stale payload, no remount.
 * A click (or a sub-threshold move) leaves Anchored untouched and writes nothing.
 */

const EVIDENCE = 'docs/reports/evidence/rune-daily-status-phase-d1';
const KEY = 'lunartide-daily-tide-window-position';
const NOW = new Date('2026-10-16T04:58:00');
const EXTENDED = JSON.stringify({ x: 120, y: 140, width: 560, maxHeight: 500 });
const LEGACY = JSON.stringify({ x: 99, y: 88 });
/** A stored free box far from the anchored placement: a promoted drag must ignore it. */
const STALE = JSON.stringify({ x: 40, y: 60, width: 390, maxHeight: 430 });

async function boot(page: Page, width: number, height: number, geometry: string = LEGACY) {
  const errors = collectErrors(page);
  await page.route('http://127.0.0.1:47832/events', route => route.fulfill({
    status: 200,
    contentType: 'text/event-stream',
    headers: { 'Access-Control-Allow-Origin': 'http://127.0.0.1:5173' },
    body: ': no telemetry' + String.fromCharCode(10) + String.fromCharCode(10),
  }));
  await page.clock.install({ time: NOW });
  await unlockWithDefaults(page);
  await page.addInitScript(({ geometry }) => {
    const record = (date: string, status: 'completed' | 'late' | 'makeup_required') => ({
      id: 'phase-d1-' + date, date, kind: 'clock_in', status,
      clockInAt: status === 'makeup_required' ? null : date + 'T04:30:00.000Z',
      clockOutAt: null, isLate: status === 'late', graceMinutesUsed: 0,
      report: null, makeupReason: null, moonDewAwarded: 0,
      ticketNumber: 'PD1-' + date, createdAt: date + 'T04:30:00.000Z', updatedAt: date + 'T04:30:00.000Z',
    });
    if (!localStorage.getItem('lunartide-check-in')) {
      localStorage.setItem('lunartide-check-in', JSON.stringify({ version: 1, state: {
        records: [record('2026-10-02', 'completed'), record('2026-10-08', 'makeup_required'), record('2026-10-15', 'late')],
        corrections: [], settlements: [],
        policy: { mode: 'simple', clockInDeadline: '23:59', clockOutDeadline: '23:59', graceMinutes: 30, makeupHours: 48, consequenceLevel: 'standard', requireReport: false },
        milestoneRewards: [], dismissedTodayDate: null,
      } }));
    }
    if (!localStorage.getItem('lunartide-daily-tide-window-position')) {
      localStorage.setItem('lunartide-daily-tide-window-position', geometry);
    }
    (window as Window & { __phaseD1Rejections?: number }).__phaseD1Rejections = 0;
    window.addEventListener('unhandledrejection', () => {
      const state = window as Window & { __phaseD1Rejections?: number };
      state.__phaseD1Rejections = (state.__phaseD1Rejections ?? 0) + 1;
    });
    window.addEventListener('pointerdown', (event) => {
      (window as Window & { __phaseD1PointerId?: number }).__phaseD1PointerId = event.pointerId;
    }, true);
  }, { geometry });
  await page.setViewportSize({ width, height });
  await page.goto('/', { waitUntil: 'commit' });
  await expect(page.locator('#pre-splash')).toHaveCount(0, { timeout: 15_000 });
  await prepareInteractiveApp(page);
  await page.getByTestId('top-utility-main').click();
  const dialog = page.getByRole('dialog', { name: '今日狀態', exact: true });
  await expect(dialog).toHaveAttribute('data-motion', 'open');
  return { dialog, errors };
}

async function verifyRuntime(page: Page, errors: ReturnType<typeof collectErrors>) {
  await expect.poll(() => page.evaluate(() => (window as Window & { __phaseD1Rejections?: number }).__phaseD1Rejections ?? 0)).toBe(0);
  expectClean(errors.pageErrors, errors.consoleErrors);
}

const readStored = (page: Page) => page.evaluate((key) => localStorage.getItem(key), KEY);

async function box(dialog: Locator) {
  return dialog.evaluate((node) => {
    const rect = node.getBoundingClientRect();
    const style = getComputedStyle(node);
    return {
      x: Math.round(rect.x), y: Math.round(rect.y),
      width: Math.round(rect.width), height: Math.round(rect.height),
      maxHeight: style.maxHeight, mode: node.getAttribute('data-window-mode'),
    };
  });
}

async function pressGrip(page: Page, dialog: Locator) {
  const grip = await dialog.getByTestId('daily-status-resize-handle').boundingBox();
  if (!grip) throw new Error('resize grip has no box');
  const startX = grip.x + grip.width / 2;
  const startY = grip.y + grip.height / 2;
  await page.mouse.move(startX, startY);
  await page.mouse.down();
  return { startX, startY };
}

async function switchToFree(dialog: Locator) {
  await dialog.getByTestId('daily-status-mode-toggle').click();
  await expect(dialog).toHaveAttribute('data-window-mode', 'free');
}

const storedNumber = async (page: Page, field: string) => {
  const raw = await readStored(page);
  return raw ? (JSON.parse(raw) as Record<string, number>)[field] : Number.NaN;
};

test.beforeAll(async () => { await mkdir(EVIDENCE, { recursive: true }); });

/* ── §10.1 / §10.2 one grip in both presentations ── */

test('both desktop presentations expose the same 44x44 grip with the corner gutter', async ({ page }) => {
  const { dialog, errors } = await boot(page, 1440, 900, LEGACY);
  const grip = dialog.getByTestId('daily-status-resize-handle');
  await expect(grip).toHaveCount(1);
  const anchored = await grip.evaluate((node) => {
    const rect = node.getBoundingClientRect();
    const style = getComputedStyle(node);
    return { width: Math.round(rect.width), height: Math.round(rect.height), cursor: style.cursor, background: style.backgroundColor, borderWidth: style.borderTopWidth, label: node.getAttribute('aria-label'), title: node.getAttribute('title') };
  });
  expect(anchored).toMatchObject({ width: 44, height: 44, cursor: 'nwse-resize', background: 'rgba(0, 0, 0, 0)', borderWidth: '0px', label: '調整視窗大小' });
  expect(anchored.title).toContain('浮動視窗');
  // Anchored reserves the same corner gutter and never covers a control.
  const anchoredMeta = await dialog.evaluate((node) => {
    const body = node.querySelector<HTMLElement>('.dt-dock-body')!;
    body.scrollTop = body.scrollHeight;
    const gripRect = node.querySelector<HTMLElement>('[data-testid="daily-status-resize-handle"]')!.getBoundingClientRect();
    const controls = Array.from(body.querySelectorAll<HTMLElement>('button, input, select, textarea, a[href], [role="tab"], [tabindex]'))
      .filter((el) => el.getClientRects().length > 0 && !el.closest('[hidden], [inert]'));
    const overlaps = controls.filter((el) => {
      const r = el.getBoundingClientRect();
      return Math.min(r.bottom, gripRect.bottom) - Math.max(r.top, gripRect.top) > 0
        && Math.min(r.right, gripRect.right) - Math.max(r.left, gripRect.left) > 0;
    });
    return { paddingBottom: Math.round(Number.parseFloat(getComputedStyle(body).paddingBottom) || 0), overlaps: overlaps.length };
  });
  expect(anchoredMeta).toEqual({ paddingBottom: 60, overlaps: 0 });
  await switchToFree(dialog);
  await expect(grip).toHaveCount(1);
  expect((await box(dialog)).mode).toBe('free');
  await verifyRuntime(page, errors);
});

/* ── §10.6 a click is not a resize ── */

test('a click or a sub-threshold move never leaves Anchored and never writes', async ({ page }) => {
  const { dialog, errors } = await boot(page, 1440, 900, LEGACY);
  const anchored = await box(dialog);
  const grip = dialog.getByTestId('daily-status-resize-handle');
  await grip.click();
  expect((await box(dialog)).mode).toBe('anchored');
  expect(await readStored(page)).toBe(LEGACY);
  // 3px is below the 4px activation threshold: still a click.
  const { startX, startY } = await pressGrip(page, dialog);
  await page.mouse.move(startX + 3, startY + 3, { steps: 2 });
  expect((await box(dialog)).mode).toBe('anchored');
  expect(await box(dialog)).toMatchObject({ x: anchored.x, y: anchored.y, width: anchored.width });
  expect(await readStored(page)).toBe(LEGACY);
  await page.mouse.up();
  expect((await box(dialog)).mode).toBe('anchored');
  expect(await readStored(page)).toBe(LEGACY);
  expect(await page.evaluate(() => document.body.className.includes('dt-window-resizing'))).toBe(false);
  await verifyRuntime(page, errors);
});

/* ── §10.3 / §10.4 / §10.5 / §10.9 promotion without a jump ── */

test('an anchored drag promotes to Free from the anchored box: no jump, no stale payload, commit on pointerup', async ({ page }) => {
  const { dialog, errors } = await boot(page, 1440, 900, STALE);
  const anchored = await box(dialog);
  const grip = dialog.getByTestId('daily-status-resize-handle');
  // Identity probes: the grip element and the surface must survive the promotion.
  await grip.evaluate((node) => { (node as HTMLElement & { __gripProbe?: string }).__gripProbe = 'kept'; });
  await dialog.evaluate((node) => { (node as HTMLElement & { __surfaceProbe?: string }).__surfaceProbe = 'kept'; });

  const { startX, startY } = await pressGrip(page, dialog);
  await page.mouse.move(startX + 8, startY, { steps: 2 });
  const promoted = await box(dialog);
  expect(promoted.mode).toBe('free');
  // The box continues from the anchored placement by exactly the pointer offset.
  expect(promoted.x).toBe(anchored.x);
  expect(promoted.y).toBe(anchored.y);
  expect(promoted.width).toBe(anchored.width + 8);
  expect(Math.abs(promoted.height - anchored.height)).toBeLessThanOrEqual(1);
  // The stale stored box (40/60/390/430) was never resumed.
  expect(promoted.x).not.toBe(40);
  // Nothing is written while the gesture is live.
  expect(await readStored(page)).toBe(STALE);

  await page.mouse.move(startX + 60, startY + 40, { steps: 6 });
  const live = await box(dialog);
  expect(live.width).toBe(anchored.width + 60);
  expect(live.maxHeight).toBe((anchored.height + 40) + 'px');
  expect(await readStored(page)).toBe(STALE);
  await page.mouse.up();

  await expect.poll(async () => storedNumber(page, 'width')).toBe(anchored.width + 60);
  const committed = JSON.parse((await readStored(page)) ?? '{}') as Record<string, number>;
  expect(Math.abs(committed.x - anchored.x)).toBeLessThanOrEqual(1);
  expect(Math.abs(committed.y - anchored.y)).toBeLessThanOrEqual(1);
  expect(Math.abs(committed.maxHeight - (anchored.height + 40))).toBeLessThanOrEqual(1);

  // Same DOM nodes, same tab content, no remount.
  expect(await grip.evaluate((node) => (node as HTMLElement & { __gripProbe?: string }).__gripProbe)).toBe('kept');
  expect(await dialog.evaluate((node) => (node as HTMLElement & { __surfaceProbe?: string }).__surfaceProbe)).toBe('kept');
  await expect(dialog.getByTestId('daily-status-mode-toggle')).toHaveAttribute('aria-pressed', 'true');
  await expect(dialog.getByTestId('report-calendar')).toBeVisible();
  await verifyRuntime(page, errors);
});

/* ── §6 / §10.7 / §10.8 cancellation from both origins ── */

test('Escape during an anchored-started resize returns to Anchored with the payload untouched', async ({ page }) => {
  const { dialog, errors } = await boot(page, 1440, 900, STALE);
  const anchored = await box(dialog);
  const { startX, startY } = await pressGrip(page, dialog);
  await page.mouse.move(startX + 70, startY + 50, { steps: 5 });
  expect((await box(dialog)).mode).toBe('free');
  await page.keyboard.press('Escape');
  await expect(dialog).toHaveCount(1);
  await expect(dialog).toHaveAttribute('data-window-mode', 'anchored');
  const restored = await box(dialog);
  expect(restored).toMatchObject({ x: anchored.x, y: anchored.y, width: anchored.width });
  expect(Math.abs(restored.height - anchored.height)).toBeLessThanOrEqual(1);
  expect(await readStored(page)).toBe(STALE);
  expect(await page.evaluate(() => document.body.className.includes('dt-window-resizing'))).toBe(false);
  await page.mouse.up();
  await page.waitForTimeout(150);
  expect(await readStored(page)).toBe(STALE);
  // A second Escape (no live gesture) still closes the window.
  await page.keyboard.press('Escape');
  await expect(dialog).toHaveCount(0);
  await verifyRuntime(page, errors);
});

test('pointercancel from Anchored and window blur from Free both cancel without writing', async ({ page }) => {
  const { dialog, errors } = await boot(page, 1440, 900, STALE);
  const anchored = await box(dialog);
  const { startX, startY } = await pressGrip(page, dialog);
  await page.mouse.move(startX + 90, startY + 30, { steps: 5 });
  await page.evaluate(() => {
    const pointerId = (window as Window & { __phaseD1PointerId?: number }).__phaseD1PointerId ?? 1;
    window.dispatchEvent(new PointerEvent('pointercancel', { pointerId, bubbles: true }));
  });
  await expect(dialog).toHaveAttribute('data-window-mode', 'anchored');
  await expect.poll(async () => (await box(dialog)).width).toBe(anchored.width);
  expect(await readStored(page)).toBe(STALE);
  await page.mouse.up();

  // Free origin: the same gesture cancels back to the free box it started from.
  await switchToFree(dialog);
  const before = await box(dialog);
  const second = await pressGrip(page, dialog);
  await page.mouse.move(second.startX + 80, second.startY + 60, { steps: 5 });
  expect((await box(dialog)).width).toBe(before.width + 80);
  await page.evaluate(() => window.dispatchEvent(new Event('blur')));
  await expect.poll(async () => (await box(dialog)).width).toBe(before.width);
  expect(await box(dialog)).toMatchObject({ maxHeight: before.maxHeight, mode: 'free' });
  // Cancellation never writes: the seeded payload is still byte-identical.
  expect(await readStored(page)).toBe(STALE);
  await page.mouse.up();
  await page.waitForTimeout(150);
  expect(await readStored(page)).toBe(STALE);
  expect((await box(dialog)).width).toBe(before.width);
  await verifyRuntime(page, errors);
});

/* ── §8 keyboard activation from Anchored ── */

test('Enter enters Free from Anchored without writing, and arrows then resize', async ({ page }) => {
  const { dialog, errors } = await boot(page, 1440, 900, STALE);
  const anchored = await box(dialog);
  const grip = dialog.getByTestId('daily-status-resize-handle');
  await grip.focus();
  await page.keyboard.press('Enter');
  await expect(dialog).toHaveAttribute('data-window-mode', 'free');
  const entered = await box(dialog);
  expect(entered).toMatchObject({ x: anchored.x, y: anchored.y, width: anchored.width });
  expect(await readStored(page)).toBe(STALE);
  await page.keyboard.press('ArrowRight');
  await expect.poll(async () => storedNumber(page, 'width')).toBe(anchored.width + 8);
  await page.keyboard.press('Shift+ArrowDown');
  await expect.poll(async () => storedNumber(page, 'maxHeight')).toBe(anchored.height + 32);
  await page.keyboard.press('Space');
  expect((await box(dialog)).mode).toBe('free');
  await verifyRuntime(page, errors);
});

test('an arrow press in Anchored promotes and commits in one keystroke', async ({ page }) => {
  const { dialog, errors } = await boot(page, 1440, 900, STALE);
  const anchored = await box(dialog);
  const grip = dialog.getByTestId('daily-status-resize-handle');
  await grip.focus();
  await page.keyboard.press('ArrowRight');
  await expect(dialog).toHaveAttribute('data-window-mode', 'free');
  await expect.poll(async () => storedNumber(page, 'width')).toBe(anchored.width + 8);
  const committed = JSON.parse((await readStored(page)) ?? '{}') as Record<string, number>;
  expect(Math.abs(committed.x - anchored.x)).toBeLessThanOrEqual(1);
  expect(Math.abs(committed.y - anchored.y)).toBeLessThanOrEqual(1);
  await verifyRuntime(page, errors);
});

/* ── §10.10 / §10.11 / §10.12 promotion keeps the window whole ── */

test('a promoted window reloads to its committed size and keeps every tab operable', async ({ page }) => {
  const { dialog, errors } = await boot(page, 1440, 900, STALE);
  const anchored = await box(dialog);
  const { startX, startY } = await pressGrip(page, dialog);
  await page.mouse.move(startX + 40, startY + 20, { steps: 4 });
  await page.mouse.up();
  const committed = JSON.stringify({ x: anchored.x, y: anchored.y, width: anchored.width + 40, maxHeight: anchored.height + 20 });
  await expect.poll(() => readStored(page)).toBe(committed);

  await page.reload({ waitUntil: 'commit' });
  await expect(page.locator('#pre-splash')).toHaveCount(0, { timeout: 15_000 });
  await prepareInteractiveApp(page);
  await page.getByTestId('top-utility-main').click();
  const reopened = page.getByRole('dialog', { name: '今日狀態', exact: true });
  await expect(reopened).toHaveAttribute('data-motion', 'open');
  // Reopened anchored; the committed size comes back through the explicit switch.
  await expect(reopened).toHaveAttribute('data-window-mode', 'anchored');
  await expect(reopened.getByTestId('daily-status-resize-handle')).toHaveCount(1);
  await switchToFree(reopened);
  expect(await box(reopened)).toMatchObject({ x: anchored.x, y: anchored.y, width: anchored.width + 40 });
  expect((await box(reopened)).maxHeight).toBe((anchored.height + 20) + 'px');
  // Every tab still works after promotion + reload.
  await reopened.getByRole('tab', { name: '飲水', exact: true }).click();
  await expect(reopened.getByTestId('hyd-total')).toBeVisible();
  await reopened.getByRole('tab', { name: '作息', exact: true }).click();
  await expect(reopened.getByLabel('作息狀態', { exact: true })).toBeVisible();
  await reopened.getByRole('tab', { name: '報備', exact: true }).click();
  await expect(reopened.getByTestId('report-calendar')).toBeVisible();
  await reopened.locator('.dt-mood-summary__toggle').click();
  await expect(reopened.locator('#daily-mood-editor')).toBeVisible();
  await expect(reopened.locator('#daily-mood-editor input[type="range"]').first()).toBeVisible();
  await verifyRuntime(page, errors);
});

test('a promoted window reflows at the width limits without horizontal overflow', async ({ page }) => {
  const { dialog, errors } = await boot(page, 1440, 900, STALE);
  const anchored = await box(dialog);
  // Promote, then shrink to the 380 floor.
  let { startX, startY } = await pressGrip(page, dialog);
  await page.mouse.move(startX + 6, startY, { steps: 2 });
  expect((await box(dialog)).mode).toBe('free');
  await page.mouse.move(startX - 2000, startY, { steps: 8 });
  await page.mouse.up();
  await expect.poll(async () => (await box(dialog)).width).toBe(380);
  const narrow = await dialog.evaluate((node) => {
    const overview = node.querySelector<HTMLElement>('.dt-status-overview')!;
    const body = node.querySelector<HTMLElement>('.dt-dock-body')!;
    const week = node.querySelector<HTMLElement>('.dt-honeycomb-week')!;
    const cell = node.querySelector<HTMLElement>('.dt-calendar-cell[data-date-key]')!.getBoundingClientRect();
    return {
      columns: getComputedStyle(overview).gridTemplateColumns.split(' ').filter(Boolean).length,
      weekColumns: getComputedStyle(week).gridTemplateColumns.split(' ').filter(Boolean).length,
      cellWidth: Math.round(cell.width), cellHeight: Math.round(cell.height),
      pageOverflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
      bodyOverflow: body.scrollWidth - body.clientWidth,
      shellTransform: getComputedStyle(node).transform,
    };
  });
  expect(narrow).toMatchObject({ columns: 1, weekColumns: 7, shellTransform: 'none' });
  expect(narrow.cellWidth).toBeGreaterThanOrEqual(44);
  expect(narrow.cellHeight).toBeGreaterThanOrEqual(48);
  expect(narrow.pageOverflow).toBeLessThanOrEqual(0);
  expect(narrow.bodyOverflow).toBeLessThanOrEqual(0);
  // And to the 720 ceiling.
  ({ startX, startY } = await pressGrip(page, dialog));
  await page.mouse.move(startX + 2000, startY, { steps: 8 });
  await page.mouse.up();
  await expect.poll(async () => (await box(dialog)).width).toBe(720);
  const wide = await dialog.evaluate((node) => ({
    columns: getComputedStyle(node.querySelector<HTMLElement>('.dt-status-overview')!).gridTemplateColumns.split(' ').filter(Boolean).length,
    pageOverflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
  }));
  expect(wide).toEqual({ columns: 2, pageOverflow: 0 });
  await verifyRuntime(page, errors);
});


/* ── Evidence ── */

test('evidence: anchored grip, sub-threshold click, promotion and committed resize', async ({ page }, info) => {
  test.skip(info.project.name !== 'chromium', 'evidence capture is Chromium-only');
  const { dialog, errors } = await boot(page, 1440, 900, LEGACY);
  await dialog.screenshot({ path: EVIDENCE + '/A-anchored-grip-1440.png' });
  const anchored = await box(dialog);

  const { startX, startY } = await pressGrip(page, dialog);
  await page.mouse.move(startX + 3, startY + 3, { steps: 1 });
  const subThreshold = await box(dialog);
  await page.mouse.move(startX + 120, startY + 90, { steps: 6 });
  const promoted = await box(dialog);
  await dialog.screenshot({ path: EVIDENCE + '/B-promoted-live-1440.png' });
  await page.mouse.up();
  const committed = await box(dialog);
  await dialog.screenshot({ path: EVIDENCE + '/C-committed-1440.png' });

  await writeFile(EVIDENCE + '/metrics-phase-d1.json', JSON.stringify({
    key: KEY,
    engine: info.project.name,
    viewport: { width: 1440, height: 900 },
    seeded: JSON.parse(LEGACY),
    anchored,
    subThreshold,
    promoted,
    committed,
    storedAfterCommit: await readStored(page),
  }, null, 2));
  await verifyRuntime(page, errors);
});

/* ── §9 mobile isolation ── */

for (const [width, height] of [[360, 800], [390, 844], [430, 932]] as const) {
  test('mobile ' + width + 'px sheet has no grip and never touches desktop geometry', async ({ page }) => {
    const { dialog, errors } = await boot(page, width, height, LEGACY);
    await expect(dialog).toHaveClass(/dt-sheet/);
    await expect(dialog.locator('[data-testid="daily-status-resize-handle"]')).toHaveCount(0);
    await expect(dialog.locator('[data-dt-resize]')).toHaveCount(0);
    await expect(dialog).toHaveAttribute('aria-modal', 'true');
    await dialog.getByRole('tab', { name: '飲水', exact: true }).click();
    await expect(dialog.getByTestId('hyd-total')).toBeVisible();
    expect(await readStored(page)).toBe(LEGACY);
    await verifyRuntime(page, errors);
  });
}
