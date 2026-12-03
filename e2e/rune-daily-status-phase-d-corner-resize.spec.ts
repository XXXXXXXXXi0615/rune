import { mkdir, writeFile } from 'node:fs/promises';
import { expect, test, type Locator, type Page } from '@playwright/test';
import { collectErrors, expectClean, prepareInteractiveApp, unlockWithDefaults } from './helpers/unlock';

/**
 * Rune Daily Status — Phase D: bottom-right corner resize.
 *
 * Acceptance for the free window's one resize affordance:
 *  - free mode only (anchored renders nothing, the mobile sheet is isolated),
 *  - press-and-drag with no long press, pointer capture, snapshot/project/commit,
 *  - width 380…min(720, 100vw − 24) and the existing max-height cap clamp,
 *  - Escape / pointercancel / blur restore the pointerdown box and write nothing,
 *  - the reserved corner gutter keeps the grip off every dock-body control,
 *  - container-query reflow with fixed (non-scaling) fonts,
 *  - one geometry owner, one key, one writer.
 */

const EVIDENCE = 'docs/reports/evidence/rune-daily-status-phase-d';
const KEY = 'lunartide-daily-tide-window-position';
const NOW = new Date('2026-10-16T04:58:00');
const EXTENDED = JSON.stringify({ x: 120, y: 140, width: 560, maxHeight: 500 });
const LEGACY = JSON.stringify({ x: 99, y: 88 });

interface BootOptions {
  /** Seed the geometry key when the fixture does not provide one (never overwrites). */
  geometry?: string;
}

async function boot(page: Page, width: number, height: number, options: BootOptions = {}) {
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
      id: 'phase-d-' + date, date, kind: 'clock_in', status,
      clockInAt: status === 'makeup_required' ? null : date + 'T04:30:00.000Z',
      clockOutAt: null, isLate: status === 'late', graceMinutesUsed: 0,
      report: null, makeupReason: null, moonDewAwarded: 0,
      ticketNumber: 'PD-' + date, createdAt: date + 'T04:30:00.000Z', updatedAt: date + 'T04:30:00.000Z',
    });
    if (!localStorage.getItem('lunartide-check-in')) {
      localStorage.setItem('lunartide-check-in', JSON.stringify({ version: 1, state: {
        records: [record('2026-10-02', 'completed'), record('2026-10-08', 'makeup_required'), record('2026-10-15', 'late')],
        corrections: [], settlements: [],
        policy: { mode: 'simple', clockInDeadline: '23:59', clockOutDeadline: '23:59', graceMinutes: 30, makeupHours: 48, consequenceLevel: 'standard', requireReport: false },
        milestoneRewards: [], dismissedTodayDate: null,
      } }));
    }
    if (geometry && !localStorage.getItem('lunartide-daily-tide-window-position')) {
      localStorage.setItem('lunartide-daily-tide-window-position', geometry);
    }
    (window as Window & { __phaseDRejections?: number }).__phaseDRejections = 0;
    window.addEventListener('unhandledrejection', () => {
      const state = window as Window & { __phaseDRejections?: number };
      state.__phaseDRejections = (state.__phaseDRejections ?? 0) + 1;
    });
    // Records the live pointer id so a synthetic pointercancel can target it.
    window.addEventListener('pointerdown', (event) => {
      (window as Window & { __phaseDPointerId?: number }).__phaseDPointerId = event.pointerId;
    }, true);
  }, { geometry: options.geometry ?? null });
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
  await expect.poll(() => page.evaluate(() => (window as Window & { __phaseDRejections?: number }).__phaseDRejections ?? 0)).toBe(0);
  expectClean(errors.pageErrors, errors.consoleErrors);
}

const readStored = (page: Page) => page.evaluate((key) => localStorage.getItem(key), KEY);

async function windowBox(dialog: Locator) {
  return dialog.evaluate((node) => {
    const rect = node.getBoundingClientRect();
    const style = getComputedStyle(node);
    return {
      x: Math.round(rect.x), y: Math.round(rect.y),
      width: Math.round(rect.width), height: Math.round(rect.height),
      maxHeight: style.maxHeight, mode: node.getAttribute('data-window-mode'),
      bodyOverflowY: getComputedStyle(node.querySelector<HTMLElement>('.dt-dock-body')!).overflowY,
    };
  });
}

async function gripBox(dialog: Locator) {
  return dialog.getByTestId('daily-status-resize-handle').evaluate((node) => {
    const rect = node.getBoundingClientRect();
    const style = getComputedStyle(node);
    const shell = node.closest<HTMLElement>('.dt-window')!.getBoundingClientRect();
    return {
      x: Math.round(rect.x), y: Math.round(rect.y),
      width: Math.round(rect.width), height: Math.round(rect.height),
      rightInset: Math.round(shell.right - rect.right),
      bottomInset: Math.round(shell.bottom - rect.bottom),
      cursor: style.cursor, background: style.backgroundColor,
      borderWidth: style.borderTopWidth, touchAction: style.touchAction,
      ariaLabel: node.getAttribute('aria-label'),
      tag: node.tagName.toLowerCase(),
    };
  });
}

async function bodyPadding(dialog: Locator) {
  return dialog.evaluate((node) => {
    const body = node.querySelector<HTMLElement>('.dt-dock-body')!;
    return Math.round(Number.parseFloat(getComputedStyle(body).paddingBottom) || 0);
  });
}

async function bottomMeta(dialog: Locator) {
  return dialog.evaluate((node) => {
    const shell = node.getBoundingClientRect();
    const body = node.querySelector<HTMLElement>('.dt-dock-body')!;
    body.scrollTop = body.scrollHeight;
    const grip = node.querySelector<HTMLElement>('[data-testid="daily-status-resize-handle"]')!;
    const gripRect = grip.getBoundingClientRect();
    const bodyRect = body.getBoundingClientRect();
    const intersects = (a: DOMRect, b: DOMRect) =>
      Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 0
      && Math.min(a.right, b.right) - Math.max(a.left, b.left) > 0;
    const controls = Array.from(body.querySelectorAll<HTMLElement>('button, input, select, textarea, a[href], [role="tab"], [tabindex]'))
      .filter((el) => el.getClientRects().length > 0 && !el.closest('[hidden], [inert]'));
    const centre = document.elementFromPoint(gripRect.x + gripRect.width / 2, gripRect.y + gripRect.height / 2) as HTMLElement | null;
    return {
      paddingBottom: Math.round(Number.parseFloat(getComputedStyle(body).paddingBottom) || 0),
      scrollbarClearance: Math.round(bodyRect.right - gripRect.right),
      gripTopFromShellBottom: Math.round(shell.bottom - gripRect.top),
      controlCount: controls.length,
      overlapping: controls.filter((el) => intersects(el.getBoundingClientRect(), gripRect))
        .map((el) => el.getAttribute('data-testid') ?? el.getAttribute('data-date-key') ?? el.className),
      gripHitTest: !!centre && (grip.contains(centre) || centre === grip),
    };
  });
}

async function contentProbe(dialog: Locator) {
  return dialog.evaluate((node) => {
    const overview = node.querySelector<HTMLElement>('.dt-status-overview')!;
    const probe = (selector: string) => {
      const el = node.querySelector<HTMLElement>(selector);
      return el ? getComputedStyle(el).fontSize : null;
    };
    return {
      shellWidth: Math.round(node.getBoundingClientRect().width),
      overviewWidth: Math.round(overview.getBoundingClientRect().width),
      overviewColumns: getComputedStyle(overview).gridTemplateColumns.split(' ').filter(Boolean).length,
      shellTransform: getComputedStyle(node).transform,
      fonts: {
        status: probe('.dt-status-summary strong'),
        clock: probe('.dt-status-summary time'),
        cell: probe('.dt-calendar-cell-num'),
        rail: probe('.dt-crystal-rail__heading strong'),
      },
    };
  });
}

async function switchToFree(dialog: Locator) {
  await dialog.getByTestId('daily-status-mode-toggle').click();
  await expect(dialog).toHaveAttribute('data-window-mode', 'free');
  await expect(dialog.getByTestId('daily-status-resize-handle')).toHaveCount(1);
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

async function resizeBy(page: Page, dialog: Locator, dx: number, dy: number, steps = 8) {
  const { startX, startY } = await pressGrip(page, dialog);
  await page.mouse.move(startX + dx, startY + dy, { steps });
}

async function resizeOnce(page: Page, dialog: Locator, dx: number, dy: number) {
  await resizeBy(page, dialog, dx, dy);
  await page.mouse.up();
}

test.beforeAll(async () => { await mkdir(EVIDENCE, { recursive: true }); });

/* ── Free mode only ── */

test('anchored exposes the same single grip and still never reads or writes the payload', async ({ page }) => {
  const { dialog, errors } = await boot(page, 1440, 900, { geometry: LEGACY });
  expect(await windowBox(dialog)).toMatchObject({ mode: 'anchored', width: 406 });
  // Phase D.1: one grip in both desktop presentations; the retired legacy handle stays gone.
  await expect(dialog.locator('[data-testid="daily-status-resize-handle"]')).toHaveCount(1);
  await expect(dialog.locator('[data-dt-resize]')).toHaveCount(1);
  await expect(dialog.locator('.dt-term-resize')).toHaveCount(0);
  // The corner gutter is reserved in Anchored too, because the grip lives there.
  expect(await bodyPadding(dialog)).toBe(60);
  await dialog.getByRole('tab', { name: '飲水', exact: true }).click();
  await expect(dialog.getByTestId('hyd-total')).toBeVisible();
  expect(await readStored(page)).toBe(LEGACY);
  await verifyRuntime(page, errors);
});

test('the free window exposes exactly one corner grip inside the bottom-right corner', async ({ page }) => {
  const { dialog, errors } = await boot(page, 1440, 900, { geometry: EXTENDED });
  await switchToFree(dialog);
  await expect(dialog.getByTestId('daily-status-resize-handle')).toHaveCount(1);
  const grip = await gripBox(dialog);
  expect(grip).toMatchObject({
    tag: 'button', cursor: 'nwse-resize', touchAction: 'none', ariaLabel: '調整視窗大小',
    width: 44, height: 44,
  });
  // Inside the shell, not on its edge, and a >= 44x44 pointer target.
  expect(grip.rightInset).toBeGreaterThan(0);
  expect(grip.bottomInset).toBeGreaterThan(0);
  expect(grip.width).toBeGreaterThanOrEqual(44);
  expect(grip.height).toBeGreaterThanOrEqual(44);
  // Minimal grip: strokes only, never a solid button.
  expect(grip.background).toBe('rgba(0, 0, 0, 0)');
  expect(grip.borderWidth).toBe('0px');
  // The ice-blue ink is theme-aware: the light theme uses the same token, not the dark value.
  const darkInk = await dialog.getByTestId('daily-status-resize-handle').evaluate((node) => getComputedStyle(node).color);
  await page.evaluate(() => { document.documentElement.dataset.theme = 'light'; });
  const lightInk = await dialog.getByTestId('daily-status-resize-handle').evaluate((node) => getComputedStyle(node).color);
  expect(lightInk).not.toBe(darkInk);
  await page.evaluate(() => { document.documentElement.dataset.theme = 'dark'; });
  await verifyRuntime(page, errors);
});

test('the grip never covers a dock-body control: reserved gutter, scrollbar clearance, hit test', async ({ page }) => {
  const { dialog, errors } = await boot(page, 1440, 900, { geometry: EXTENDED });
  await switchToFree(dialog);
  const meta = await bottomMeta(dialog);
  expect(meta.paddingBottom).toBe(60);
  expect(meta.gripHitTest).toBe(true);
  expect(meta.scrollbarClearance).toBeGreaterThanOrEqual(8);
  expect(meta.controlCount).toBeGreaterThan(0);
  expect(meta.overlapping).toEqual([]);
  // Same guarantee on the other tabs.
  await dialog.getByRole('tab', { name: '飲水', exact: true }).click();
  await expect(dialog.getByTestId('hyd-total')).toBeVisible();
  expect((await bottomMeta(dialog)).overlapping).toEqual([]);
  await verifyRuntime(page, errors);
});

/* ── Press-and-drag resize ── */

test('press and drag resizes immediately, updates live, and commits on pointerup only', async ({ page }) => {
  const { dialog, errors } = await boot(page, 1440, 900, { geometry: EXTENDED });
  await switchToFree(dialog);
  const before = await windowBox(dialog);
  expect(before).toMatchObject({ x: 120, y: 140, width: 560, maxHeight: '500px' });

  // No long press: the first small move already resizes.
  const { startX, startY } = await pressGrip(page, dialog);
  await page.mouse.move(startX + 9, startY, { steps: 1 });
  expect((await windowBox(dialog)).width).toBe(569);
  // Still nothing persisted mid-gesture.
  expect(await readStored(page)).toBe(EXTENDED);

  await page.mouse.move(startX + 120, startY + 80, { steps: 8 });
  const live = await windowBox(dialog);
  expect(live).toMatchObject({ x: 120, y: 140, width: 680, maxHeight: '580px' });
  expect(await readStored(page)).toBe(EXTENDED);
  await page.mouse.up();
  await expect.poll(() => readStored(page)).toBe(JSON.stringify({ x: 120, y: 140, width: 680, maxHeight: 580 }));
  expect(await windowBox(dialog)).toMatchObject({ width: 680, maxHeight: '580px' });
  // The grip gesture never moves the window.
  expect(await windowBox(dialog)).toMatchObject({ x: before.x, y: before.y });
  await verifyRuntime(page, errors);
});

test('resize honours the frozen width and height-cap clamps in every direction', async ({ page }) => {
  const { dialog, errors } = await boot(page, 1440, 900, { geometry: EXTENDED });
  await switchToFree(dialog);

  // Width floor 380.
  await resizeOnce(page, dialog, -2000, 0);
  await expect.poll(() => readStored(page)).toBe(JSON.stringify({ x: 120, y: 140, width: 380, maxHeight: 500 }));

  // Width ceiling 720 (the viewport is wide enough for x to stay put).
  await resizeOnce(page, dialog, 2000, 0);
  await expect.poll(() => readStored(page)).toBe(JSON.stringify({ x: 120, y: 140, width: 720, maxHeight: 500 }));
  expect((await windowBox(dialog)).width).toBe(720);

  // Height-cap floor 420.
  await resizeOnce(page, dialog, 0, -2000);
  await expect.poll(() => readStored(page)).toBe(JSON.stringify({ x: 120, y: 140, width: 720, maxHeight: 420 }));
  expect((await windowBox(dialog)).maxHeight).toBe('420px');

  // Height-cap ceiling: y(140) + cap must stop at the 12px viewport margin.
  await resizeOnce(page, dialog, 0, 2000);
  await expect.poll(() => readStored(page)).toBe(JSON.stringify({ x: 120, y: 140, width: 720, maxHeight: 748 }));
  const box = await windowBox(dialog);
  expect(box.y + 748).toBe(900 - 12);
  expect(box.bodyOverflowY).toBe('auto');
  await verifyRuntime(page, errors);
});

test('a horizontal-only resize keeps the legacy payload shape (no materialised cap)', async ({ page }) => {
  const { dialog, errors } = await boot(page, 1440, 900, { geometry: LEGACY });
  await switchToFree(dialog);
  await resizeOnce(page, dialog, 96, 0);
  await expect.poll(() => readStored(page)).toBe(JSON.stringify({ x: 99, y: 88, width: 502 }));
  expect(JSON.parse((await readStored(page)) ?? '{}')).not.toHaveProperty('maxHeight');
  await verifyRuntime(page, errors);
});

test('the top-left corner stays anchored and the box never leaves the viewport margins', async ({ page }) => {
  const { dialog, errors } = await boot(page, 1440, 900, { geometry: JSON.stringify({ x: 1200, y: 140, width: 406, maxHeight: 500 }) });
  await switchToFree(dialog);
  expect(await windowBox(dialog)).toMatchObject({ x: 1022, y: 140, width: 406 });
  await resizeOnce(page, dialog, 200, 40);
  const grown = await windowBox(dialog);
  expect(grown.width).toBe(606);
  expect(grown.x + grown.width).toBe(1440 - 12);
  expect(grown.y).toBe(140);
  // A wider window keeps the committed x inside the margin on the next entry.
  expect(await readStored(page)).toBe(JSON.stringify({ x: 822, y: 140, width: 606, maxHeight: 540 }));
  await verifyRuntime(page, errors);
});

/* ── Cancellation ── */

test('Escape cancels the resize and restores the pointerdown box', async ({ page }) => {
  const { dialog, errors } = await boot(page, 1440, 900, { geometry: EXTENDED });
  await switchToFree(dialog);
  const snapshot = await windowBox(dialog);
  await resizeBy(page, dialog, 160, 90);
  expect((await windowBox(dialog)).width).toBeGreaterThan(snapshot.width);
  await page.keyboard.press('Escape');
  await expect(dialog).toHaveCount(1);
  await expect(dialog).toHaveAttribute('data-motion', 'open');
  await expect.poll(async () => (await windowBox(dialog)).width).toBe(snapshot.width);
  expect(await windowBox(dialog)).toMatchObject({ width: snapshot.width, maxHeight: snapshot.maxHeight });
  expect(await readStored(page)).toBe(EXTENDED);
  await page.mouse.up();
  await page.waitForTimeout(150);
  expect(await readStored(page)).toBe(EXTENDED);
  // Escape with no live gesture still closes the window (frozen behaviour).
  await page.keyboard.press('Escape');
  await expect(dialog).toHaveCount(0);
  await verifyRuntime(page, errors);
});

test('pointercancel restores the pointerdown box and writes nothing', async ({ page }) => {
  const { dialog, errors } = await boot(page, 1440, 900, { geometry: EXTENDED });
  await switchToFree(dialog);
  const snapshot = await windowBox(dialog);
  await resizeBy(page, dialog, 180, 60);
  // 560 + 180 exceeds the 720 ceiling: the live box clamps, then cancels back.
  expect((await windowBox(dialog)).width).toBe(720);
  await page.evaluate(() => {
    const pointerId = (window as Window & { __phaseDPointerId?: number }).__phaseDPointerId ?? 1;
    window.dispatchEvent(new PointerEvent('pointercancel', { pointerId, bubbles: true }));
  });
  await expect.poll(async () => (await windowBox(dialog)).width).toBe(snapshot.width);
  expect(await windowBox(dialog)).toMatchObject({ maxHeight: snapshot.maxHeight });
  expect(await readStored(page)).toBe(EXTENDED);
  await page.mouse.up();
  await page.waitForTimeout(150);
  expect(await readStored(page)).toBe(EXTENDED);
  await expect(dialog).toHaveCount(1);
  await verifyRuntime(page, errors);
});

test('window blur cancels the resize and restores the snapshot', async ({ page }) => {
  const { dialog, errors } = await boot(page, 1440, 900, { geometry: EXTENDED });
  await switchToFree(dialog);
  const snapshot = await windowBox(dialog);
  await resizeBy(page, dialog, 140, 70);
  await page.evaluate(() => window.dispatchEvent(new Event('blur')));
  await expect.poll(async () => (await windowBox(dialog)).width).toBe(snapshot.width);
  expect(await readStored(page)).toBe(EXTENDED);
  await page.mouse.up();
  await page.waitForTimeout(150);
  expect(await readStored(page)).toBe(EXTENDED);
  await verifyRuntime(page, errors);
});

/* ── One gesture at a time / no accidental entries ── */

test('a live resize owns the window: the drag strip and the content cannot move it', async ({ page }) => {
  const { dialog, errors } = await boot(page, 1440, 900, { geometry: EXTENDED });
  await switchToFree(dialog);
  const snapshot = await windowBox(dialog);
  const { startX, startY } = await pressGrip(page, dialog);
  await page.mouse.move(startX + 100, startY + 40, { steps: 4 });
  expect((await windowBox(dialog)).width).toBe(660);
  // A second pointerdown on the move grip is refused while the resize is live.
  await dialog.getByTestId('daily-status-drag-handle').dispatchEvent('pointerdown', { pointerId: 99, button: 0, clientX: 700, clientY: 200 });
  await page.mouse.move(startX + 100, startY + 40, { steps: 2 });
  expect(await windowBox(dialog)).toMatchObject({ x: snapshot.x, y: snapshot.y, width: 660 });
  await page.mouse.up();
  await expect.poll(() => readStored(page)).toBe(JSON.stringify({ x: 120, y: 140, width: 660, maxHeight: 540 }));
  await verifyRuntime(page, errors);
});

test('content entries never resize the window: tabs, calendar cells and the scroll body', async ({ page }) => {
  const { dialog, errors } = await boot(page, 1440, 900, { geometry: EXTENDED });
  await switchToFree(dialog);
  const before = await windowBox(dialog);
  const stored = await readStored(page);

  const pressAndDrag = async (target: Locator, dx: number, dy: number) => {
    await target.scrollIntoViewIfNeeded();
    const box = await target.boundingBox();
    if (!box) throw new Error('target has no box');
    const startX = box.x + box.width / 2;
    const startY = box.y + box.height / 2;
    expect(await page.evaluate(([x, y]) => {
      const surface = document.getElementById('daily-status-surface');
      const hit = document.elementFromPoint(x, y) as HTMLElement | null;
      return !!surface && !!hit && surface.contains(hit);
    }, [startX, startY])).toBe(true);
    await page.mouse.move(startX, startY);
    await page.mouse.down();
    await page.mouse.move(startX + dx, startY + dy, { steps: 4 });
    await page.mouse.up();
  };

  await pressAndDrag(dialog.getByRole('tab', { name: '飲水', exact: true }), -160, 120);
  expect(await windowBox(dialog)).toMatchObject({ width: before.width, maxHeight: before.maxHeight });
  expect(await readStored(page)).toBe(stored);

  await dialog.getByRole('tab', { name: '報備', exact: true }).click();
  await expect(dialog.getByTestId('report-calendar')).toBeVisible();
  await pressAndDrag(dialog.locator('[data-date-key="2026-10-02"]'), -140, 90);
  expect(await windowBox(dialog)).toMatchObject({ width: before.width, maxHeight: before.maxHeight });
  expect(await readStored(page)).toBe(stored);

  await pressAndDrag(dialog.locator('.dt-dock-body'), -90, 140);
  expect(await windowBox(dialog)).toMatchObject({ width: before.width, maxHeight: before.maxHeight });
  expect(await readStored(page)).toBe(stored);
  await verifyRuntime(page, errors);
});

/* ── Keyboard equivalent ── */

test('the focused grip resizes with the arrow keys through the same writer', async ({ page }) => {
  const { dialog, errors } = await boot(page, 1440, 900, { geometry: EXTENDED });
  await switchToFree(dialog);
  const grip = dialog.getByTestId('daily-status-resize-handle');
  await grip.focus();
  await page.keyboard.press('ArrowRight');
  await expect.poll(() => readStored(page)).toBe(JSON.stringify({ x: 120, y: 140, width: 568, maxHeight: 500 }));
  await page.keyboard.press('Shift+ArrowLeft');
  await expect.poll(() => readStored(page)).toBe(JSON.stringify({ x: 120, y: 140, width: 536, maxHeight: 500 }));
  await page.keyboard.press('Shift+ArrowDown');
  await expect.poll(() => readStored(page)).toBe(JSON.stringify({ x: 120, y: 140, width: 536, maxHeight: 532 }));
  await page.keyboard.press('ArrowUp');
  await expect.poll(() => readStored(page)).toBe(JSON.stringify({ x: 120, y: 140, width: 536, maxHeight: 524 }));
  expect(await windowBox(dialog)).toMatchObject({ width: 536, maxHeight: '524px' });
  await verifyRuntime(page, errors);
});

/* ── Persistence ── */

test('reload restores the committed size and reopens anchored', async ({ page }) => {
  const { dialog, errors } = await boot(page, 1440, 900, { geometry: EXTENDED });
  await switchToFree(dialog);
  await resizeOnce(page, dialog, 60, 110);
  const committed = JSON.stringify({ x: 120, y: 140, width: 620, maxHeight: 610 });
  await expect.poll(() => readStored(page)).toBe(committed);
  await verifyRuntime(page, errors);

  await page.reload({ waitUntil: 'commit' });
  await expect(page.locator('#pre-splash')).toHaveCount(0, { timeout: 15_000 });
  await prepareInteractiveApp(page);
  await page.getByTestId('top-utility-main').click();
  const reopened = page.getByRole('dialog', { name: '今日狀態', exact: true });
  await expect(reopened).toHaveAttribute('data-motion', 'open');
  await expect(reopened).toHaveAttribute('data-window-mode', 'anchored');
  // Phase D.1: the grip exists in Anchored too; the committed size still returns on switch.
  await expect(reopened.locator('[data-testid="daily-status-resize-handle"]')).toHaveCount(1);
  expect(await readStored(page)).toBe(committed);
  await switchToFree(reopened);
  expect(await windowBox(reopened)).toMatchObject({ x: 120, y: 140, width: 620, maxHeight: '610px' });
  expect(await readStored(page)).toBe(committed);
  const keys = await page.evaluate(() => Object.keys(localStorage).filter((key) => key.includes('daily-tide') || key.includes('daily-status')).sort());
  expect(keys).toEqual(['lunartide-daily-tide-window-position']);
});

test('anchored <-> free round trip keeps the committed size and never writes from anchored', async ({ page }) => {
  const { dialog, errors } = await boot(page, 1440, 900, { geometry: EXTENDED });
  await switchToFree(dialog);
  await resizeOnce(page, dialog, 80, 60);
  const committed = JSON.stringify({ x: 120, y: 140, width: 640, maxHeight: 560 });
  await expect.poll(() => readStored(page)).toBe(committed);
  await dialog.getByTestId('daily-status-mode-toggle').click();
  await expect(dialog).toHaveAttribute('data-window-mode', 'anchored');
  await expect(dialog.locator('[data-testid="daily-status-resize-handle"]')).toHaveCount(1);
  // Both desktop presentations reserve the same corner gutter.
  expect(await bodyPadding(dialog)).toBe(60);
  expect(await readStored(page)).toBe(committed);
  await switchToFree(dialog);
  expect(await windowBox(dialog)).toMatchObject({ width: 640, maxHeight: '560px' });
  expect(await readStored(page)).toBe(committed);
  await verifyRuntime(page, errors);
});

/* ── Viewport safety ── */

test('an unsupported viewport drops the grip with free mode and preserves the stored size', async ({ page }) => {
  const { dialog, errors } = await boot(page, 1440, 900, { geometry: EXTENDED });
  await switchToFree(dialog);
  await resizeOnce(page, dialog, 100, 20);
  const committed = JSON.stringify({ x: 120, y: 140, width: 660, maxHeight: 520 });
  await expect.poll(() => readStored(page)).toBe(committed);

  await page.setViewportSize({ width: 900, height: 700 });
  await expect.poll(async () => (await windowBox(dialog)).width).toBe(660);
  await expect(dialog.getByTestId('daily-status-resize-handle')).toHaveCount(1);
  expect(await readStored(page)).toBe(committed);

  await page.setViewportSize({ width: 1280, height: 400 });
  await expect(dialog).toHaveAttribute('data-window-mode', 'anchored');
  await expect(dialog.locator('[data-testid="daily-status-resize-handle"]')).toHaveCount(0);
  expect(await readStored(page)).toBe(committed);

  await page.setViewportSize({ width: 1280, height: 900 });
  await expect(dialog).toHaveAttribute('data-window-mode', 'free');
  await expect(dialog.getByTestId('daily-status-resize-handle')).toHaveCount(1);
  expect(await windowBox(dialog)).toMatchObject({ width: 660, maxHeight: '520px' });
  expect(await readStored(page)).toBe(committed);
  await verifyRuntime(page, errors);
});

for (const [width, height] of [[360, 800], [390, 844], [430, 932]] as const) {
  test('mobile ' + width + 'px bottom sheet has no resize grip and no geometry side effects', async ({ page }, info) => {
    const { dialog, errors } = await boot(page, width, height, { geometry: LEGACY });
    await expect(dialog).toHaveClass(/dt-sheet/);
    await expect(dialog.locator('[data-testid="daily-status-resize-handle"]')).toHaveCount(0);
    await expect(dialog.locator('[data-dt-resize], .dt-term-resize')).toHaveCount(0);
    await expect(dialog).toHaveAttribute('aria-modal', 'true');
    await dialog.getByRole('tab', { name: '飲水', exact: true }).click();
    await expect(dialog.getByTestId('hyd-total')).toBeVisible();
    expect(await readStored(page)).toBe(LEGACY);
    if (info.project.name === 'chromium' && width === 390) {
      await page.screenshot({ path: EVIDENCE + '/mobile-390-sheet-chromium.png' });
    }
    await verifyRuntime(page, errors);
  });
}

/* ── Content reflow / fixed type ── */

test('content reflows by container query while fonts stay fixed', async ({ page }) => {
  const { dialog, errors } = await boot(page, 1440, 900, { geometry: EXTENDED });
  await switchToFree(dialog);
  await resizeOnce(page, dialog, -2000, 0);
  await expect.poll(async () => (await windowBox(dialog)).width).toBe(380);
  const narrow = await contentProbe(dialog);
  expect(narrow.shellWidth).toBe(380);
  expect(narrow.shellTransform).toBe('none');
  expect(narrow.overviewColumns).toBe(1);

  await resizeOnce(page, dialog, 2000, 0);
  await expect.poll(async () => (await windowBox(dialog)).width).toBe(720);
  const wide = await contentProbe(dialog);
  expect(wide.shellWidth).toBe(720);
  expect(wide.overviewWidth).toBeGreaterThan(narrow.overviewWidth);
  expect(wide.overviewColumns).toBe(2);
  expect(wide.fonts).toEqual(narrow.fonts);
  expect(wide.fonts).toMatchObject({ clock: '24px' });
  await verifyRuntime(page, errors);
});

/* ── Evidence ── */

test('evidence: grip states, live resize, clamps and reflow captures', async ({ page }, info) => {
  test.skip(info.project.name !== 'chromium', 'evidence capture is Chromium-only');
  const { dialog, errors } = await boot(page, 1440, 900, { geometry: EXTENDED });
  await switchToFree(dialog);
  await page.screenshot({ path: EVIDENCE + '/A-free-grip-1440.png' });
  const grip = await gripBox(dialog);
  await dialog.getByTestId('daily-status-resize-handle').hover();
  await page.screenshot({
    path: EVIDENCE + '/B-grip-hover-1440.png',
    clip: { x: grip.x - 110, y: grip.y - 70, width: 200, height: 150 },
  });
  const { startX, startY } = await pressGrip(page, dialog);
  await page.mouse.move(startX + 120, startY + 90, { steps: 6 });
  const live = await windowBox(dialog);
  await page.screenshot({ path: EVIDENCE + '/C-resizing-live-1440.png' });
  await page.mouse.up();
  const committed = await windowBox(dialog);
  await page.screenshot({ path: EVIDENCE + '/D-resized-committed-1440.png' });
  await resizeOnce(page, dialog, -2000, -2000);
  const floorClamped = await windowBox(dialog);
  await page.screenshot({ path: EVIDENCE + '/E-clamped-min-1440.png' });
  await resizeOnce(page, dialog, 2000, 2000);
  const ceilingClamped = await windowBox(dialog);
  await page.screenshot({ path: EVIDENCE + '/F-clamped-max-1440.png' });
  const probe = await contentProbe(dialog);
  await page.evaluate(() => { document.documentElement.dataset.theme = 'light'; });
  const lightGrip = await gripBox(dialog);
  await page.screenshot({
    path: EVIDENCE + '/G-grip-light-1440.png',
    clip: { x: lightGrip.x - 110, y: lightGrip.y - 70, width: 200, height: 150 },
  });
  await page.evaluate(() => { document.documentElement.dataset.theme = 'dark'; });
  await writeFile(EVIDENCE + '/metrics-phase-d.json', JSON.stringify({
    key: KEY,
    engine: info.project.name,
    viewport: { width: 1440, height: 900 },
    seeded: JSON.parse(EXTENDED),
    grip,
    lightGrip,
    live,
    committed,
    floorClamped,
    ceilingClamped,
    content: probe,
    storedAfterResizes: await readStored(page),
  }, null, 2));
  await verifyRuntime(page, errors);
});
