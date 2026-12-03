import { mkdir, writeFile } from 'node:fs/promises';
import { expect, test, type Locator, type Page } from '@playwright/test';
import { collectErrors, expectClean, prepareInteractiveApp, unlockWithDefaults } from './helpers/unlock';

/**
 * Rune Daily Status — Phase C: Anchored / Free window runtime.
 *
 * Acceptance for the restored desktop window runtime:
 *  - Anchored remains the default popover (no drag runtime, no persistence access),
 *  - Free mode is an explicit switch inside the existing chrome (no second entry),
 *  - one geometry owner (TodayStatusFloat) and one key (lunartide-daily-tide-window-position),
 *  - explicit drag handle only, snapshot / commit / cancel pointer contract,
 *  - viewport clamp on resize + safe anchored fallback,
 *  - mobile (<768) stays the frozen bottom sheet with zero geometry side effects.
 *
 * No resize affordance is exercised here: the resize grip is Phase D.
 */

const EVIDENCE = 'docs/reports/evidence/rune-daily-status-phase-c';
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
    body: ': no telemetry\n\n',
  }));
  await page.clock.install({ time: NOW });
  await unlockWithDefaults(page);
  await page.addInitScript(({ geometry }) => {
    const record = (date: string, status: 'completed' | 'late' | 'makeup_required') => ({
      id: 'phase-c-' + date, date, kind: 'clock_in', status,
      clockInAt: status === 'makeup_required' ? null : date + 'T04:30:00.000Z',
      clockOutAt: null, isLate: status === 'late', graceMinutesUsed: 0,
      report: null, makeupReason: null, moonDewAwarded: 0,
      ticketNumber: 'PC-' + date, createdAt: date + 'T04:30:00.000Z', updatedAt: date + 'T04:30:00.000Z',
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
    (window as Window & { __phaseCRejections?: number }).__phaseCRejections = 0;
    window.addEventListener('unhandledrejection', () => {
      const state = window as Window & { __phaseCRejections?: number };
      state.__phaseCRejections = (state.__phaseCRejections ?? 0) + 1;
    });
    // Records the live pointer id so a synthetic pointercancel can target it.
    window.addEventListener('pointerdown', (event) => {
      (window as Window & { __phaseCPointerId?: number }).__phaseCPointerId = event.pointerId;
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
  await expect.poll(() => page.evaluate(() => (window as Window & { __phaseCRejections?: number }).__phaseCRejections ?? 0)).toBe(0);
  expectClean(errors.pageErrors, errors.consoleErrors);
}

const readStored = (page: Page) => page.evaluate((key) => localStorage.getItem(key), KEY);

async function windowBox(dialog: Locator) {
  return dialog.evaluate((node) => {
    const rect = node.getBoundingClientRect();
    const style = getComputedStyle(node);
    return {
      x: Math.round(rect.x),
      y: Math.round(rect.y),
      width: Math.round(rect.width),
      height: Math.round(rect.height),
      maxHeight: style.maxHeight,
      mode: node.getAttribute('data-window-mode'),
      shellOverflowY: style.overflowY,
      bodyOverflowY: getComputedStyle(node.querySelector<HTMLElement>('.dt-dock-body')!).overflowY,
    };
  });
}

async function switchToFree(dialog: Locator) {
  await dialog.getByTestId('daily-status-mode-toggle').click();
  await expect(dialog).toHaveAttribute('data-window-mode', 'free');
  await expect(dialog.getByTestId('daily-status-drag-handle')).toHaveCount(1);
}

async function dragBy(page: Page, dialog: Locator, dx: number, dy: number, steps = 6) {
  const handle = dialog.getByTestId('daily-status-drag-handle');
  const box = await handle.boundingBox();
  if (!box) throw new Error('drag handle has no box');
  const startX = box.x + box.width / 2;
  const startY = box.y + box.height / 2;
  await page.mouse.move(startX, startY);
  await page.mouse.down();
  await page.mouse.move(startX + dx, startY + dy, { steps });
}

test.beforeAll(async () => { await mkdir(EVIDENCE, { recursive: true }); });

/* ── Anchored mode (frozen presentation) ── */

test('anchored default: popover presentation, no drag runtime, untouched persistence', async ({ page }) => {
  const { dialog, errors } = await boot(page, 1440, 900, { geometry: LEGACY });
  expect(await windowBox(dialog)).toMatchObject({ mode: 'anchored', width: 406 });
  await expect(dialog).toHaveClass(/dt-status-popover/);
  await expect(dialog.getByTestId('daily-status-drag-handle')).toHaveCount(0);
  // Phase D.1 reopened the grip's display contract: the one resize affordance now exists in
  // Anchored too (it promotes to Free on a real drag). The frozen Phase C drag contract,
  // the anchored box, and the "no geometry read/write while anchored" rule are unchanged.
  await expect(dialog.locator('[data-dt-resize]')).toHaveCount(1);
  await expect(dialog.locator('.dt-term-resize')).toHaveCount(0);
  await expect(dialog.getByTestId('daily-status-mode-toggle')).toHaveCount(1);
  // Anchored mode never reads or writes the free geometry payload.
  await dialog.getByRole('tab', { name: '飲水', exact: true }).click();
  await expect(dialog.getByTestId('hyd-total')).toBeVisible();
  await dialog.getByRole('tab', { name: '報備', exact: true }).click();
  await expect(dialog.getByTestId('report-calendar')).toBeVisible();
  expect(await readStored(page)).toBe(LEGACY);
  await verifyRuntime(page, errors);
});

test('mode switch lives inside the existing chrome: no second Daily Status entry', async ({ page }) => {
  const { dialog, errors } = await boot(page, 1440, 900);
  await expect(page.getByTestId('top-utility-main')).toHaveCount(1);
  const toggle = dialog.getByTestId('daily-status-mode-toggle');
  await expect(toggle).toHaveCount(1);
  const box = await toggle.boundingBox();
  expect(box?.width).toBeGreaterThanOrEqual(44);
  expect(box?.height).toBeGreaterThanOrEqual(44);
  await expect(toggle).toHaveAttribute('aria-pressed', 'false');
  await expect(toggle).toHaveAttribute('aria-label', '切換為浮動視窗');
  await toggle.click();
  await expect(dialog).toHaveCount(1);
  await expect(dialog.getByTestId('daily-status-mode-toggle')).toHaveAttribute('aria-pressed', 'true');
  await expect(dialog.getByTestId('daily-status-mode-toggle')).toHaveAttribute('aria-label', '切換為貼齊視窗');
  await verifyRuntime(page, errors);
});

/* ── Free mode ── */

test('free mode reads the extended payload through the canonical parser and clamps it', async ({ page }) => {
  const { dialog, errors } = await boot(page, 1440, 900, { geometry: EXTENDED });
  expect(await readStored(page)).toBe(EXTENDED);
  await switchToFree(dialog);
  const box = await windowBox(dialog);
  expect(box).toMatchObject({ mode: 'free', x: 120, y: 140, width: 560 });
  expect(box.maxHeight).toBe('500px');
  // Entering Free mode is a read: the stored payload is not rewritten.
  expect(await readStored(page)).toBe(EXTENDED);
  await verifyRuntime(page, errors);
});

test('free mode without a payload uses the safe default (406 width) and never writes one', async ({ page }) => {
  const { dialog, errors } = await boot(page, 1440, 900);
  expect(await readStored(page)).toBeNull();
  await switchToFree(dialog);
  const box = await windowBox(dialog);
  expect(box.mode).toBe('free');
  expect(box.width).toBe(406);
  expect(box.maxHeight).toBe('648px');
  expect(await readStored(page)).toBeNull();
  await verifyRuntime(page, errors);
});

test('a legacy {x, y} payload stays readable and is not upgraded as a side effect', async ({ page }) => {
  const { dialog, errors } = await boot(page, 1440, 900, { geometry: LEGACY });
  await switchToFree(dialog);
  const box = await windowBox(dialog);
  expect(box).toMatchObject({ mode: 'free', x: 99, y: 88, width: 406 });
  expect(await readStored(page)).toBe(LEGACY);
  await verifyRuntime(page, errors);
});

test('an illegal payload is not overwritten: safe defaults until a drag commits', async ({ page }) => {
  const illegal = '{"x":"nope","y":null,"width":-4}';
  const { dialog, errors } = await boot(page, 1440, 900, { geometry: illegal });
  await switchToFree(dialog);
  const box = await windowBox(dialog);
  expect(box.mode).toBe('free');
  expect(box.width).toBe(406);
  expect(await readStored(page)).toBe(illegal);
  await verifyRuntime(page, errors);
});

/* ── Dragging ── */

test('drag: live box follows the pointer, commit happens on pointerup only, all directions clamp', async ({ page }) => {
  const { dialog, errors } = await boot(page, 1440, 900, { geometry: EXTENDED });
  await switchToFree(dialog);
  const before = await windowBox(dialog);

  // Live geometry while the button is held — nothing is persisted yet.
  await dragBy(page, dialog, 120, -40);
  const live = await windowBox(dialog);
  expect(live).toMatchObject({ x: before.x + 120, y: before.y - 40, width: before.width });
  expect(await readStored(page)).toBe(EXTENDED);
  await page.mouse.up();
  await expect.poll(() => readStored(page)).toBe(JSON.stringify({ x: 240, y: 100, width: 560, maxHeight: 500 }));

  // Opposite direction.
  await dragBy(page, dialog, -90, 60);
  await page.mouse.up();
  await expect.poll(() => readStored(page)).toBe(JSON.stringify({ x: 150, y: 160, width: 560, maxHeight: 500 }));
  expect(await windowBox(dialog)).toMatchObject({ x: 150, y: 160 });

  // Far beyond the bottom-right corner: clamped to the 12px viewport margins.
  await dragBy(page, dialog, 2000, 2000);
  await page.mouse.up();
  await expect.poll(() => readStored(page)).toBe(JSON.stringify({ x: 868, y: 388, width: 560, maxHeight: 500 }));
  const clamped = await windowBox(dialog);
  expect(clamped.x + clamped.width).toBeLessThanOrEqual(1440 - 12);
  expect(clamped.y + clamped.height).toBeLessThanOrEqual(900 - 12);

  // Far beyond the top-left corner.
  await dragBy(page, dialog, -2000, -2000);
  await page.mouse.up();
  await expect.poll(() => readStored(page)).toBe(JSON.stringify({ x: 12, y: 12, width: 560, maxHeight: 500 }));
  expect(await windowBox(dialog)).toMatchObject({ x: 12, y: 12 });
  await verifyRuntime(page, errors);
});

test('drag entries are explicit: tabs, calendar cells and the scroll body never move the window', async ({ page }) => {
  const { dialog, errors } = await boot(page, 1440, 900, { geometry: EXTENDED });
  await switchToFree(dialog);
  const before = await windowBox(dialog);
  const stored = await readStored(page);

  const pressAndDrag = async (target: Locator, dx: number, dy: number) => {
    // The gesture must start on a visible in-window point: a pointerdown outside
    // the surface is an outside click (the frozen close behaviour).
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

  await pressAndDrag(dialog.getByRole('tab', { name: '飲水', exact: true }), 160, 120);
  expect(await windowBox(dialog)).toMatchObject({ x: before.x, y: before.y });
  expect(await readStored(page)).toBe(stored);

  await dialog.getByRole('tab', { name: '報備', exact: true }).click();
  await expect(dialog.getByTestId('report-calendar')).toBeVisible();
  await pressAndDrag(dialog.locator('[data-date-key="2026-10-02"]'), 140, 90);
  expect(await windowBox(dialog)).toMatchObject({ x: before.x, y: before.y });
  expect(await readStored(page)).toBe(stored);

  await pressAndDrag(dialog.locator('.dt-dock-body'), 90, 140);
  expect(await windowBox(dialog)).toMatchObject({ x: before.x, y: before.y });
  expect(await readStored(page)).toBe(stored);
  await verifyRuntime(page, errors);
});

/* ── Pointer cancellation ── */

test('pointercancel restores the pointerdown snapshot and writes nothing', async ({ page }) => {
  const { dialog, errors } = await boot(page, 1440, 900, { geometry: EXTENDED });
  await switchToFree(dialog);
  const snapshot = await windowBox(dialog);
  await dragBy(page, dialog, 140, 90);
  expect(await windowBox(dialog)).toMatchObject({ x: snapshot.x + 140, y: snapshot.y + 90 });
  await page.evaluate(() => {
    const pointerId = (window as Window & { __phaseCPointerId?: number }).__phaseCPointerId ?? 1;
    window.dispatchEvent(new PointerEvent('pointercancel', { pointerId, bubbles: true }));
  });
  await expect.poll(async () => (await windowBox(dialog)).x).toBe(snapshot.x);
  expect(await windowBox(dialog)).toMatchObject({ x: snapshot.x, y: snapshot.y });
  expect(await readStored(page)).toBe(EXTENDED);
  await page.mouse.up();
  await page.waitForTimeout(150);
  expect(await readStored(page)).toBe(EXTENDED);
  await expect(dialog).toHaveCount(1);
  await verifyRuntime(page, errors);
});

test('Escape cancels the drag without closing the window', async ({ page }) => {
  const { dialog, errors } = await boot(page, 1440, 900, { geometry: EXTENDED });
  await switchToFree(dialog);
  const snapshot = await windowBox(dialog);
  await dragBy(page, dialog, 160, 80);
  await page.keyboard.press('Escape');
  await expect(dialog).toHaveCount(1);
  await expect(dialog).toHaveAttribute('data-motion', 'open');
  await expect.poll(async () => (await windowBox(dialog)).x).toBe(snapshot.x);
  expect(await windowBox(dialog)).toMatchObject({ x: snapshot.x, y: snapshot.y });
  expect(await readStored(page)).toBe(EXTENDED);
  await page.mouse.up();
  await page.waitForTimeout(150);
  expect(await readStored(page)).toBe(EXTENDED);
  // Escape with no active gesture still closes the window (unchanged behaviour).
  await page.keyboard.press('Escape');
  await expect(dialog).toHaveCount(0);
  await verifyRuntime(page, errors);
});

test('window blur cancels the drag and restores the snapshot', async ({ page }) => {
  const { dialog, errors } = await boot(page, 1440, 900, { geometry: EXTENDED });
  await switchToFree(dialog);
  const snapshot = await windowBox(dialog);
  await dragBy(page, dialog, 130, 70);
  await page.evaluate(() => window.dispatchEvent(new Event('blur')));
  await expect.poll(async () => (await windowBox(dialog)).y).toBe(snapshot.y);
  expect(await windowBox(dialog)).toMatchObject({ x: snapshot.x, y: snapshot.y });
  expect(await readStored(page)).toBe(EXTENDED);
  await page.mouse.up();
  await page.waitForTimeout(150);
  expect(await readStored(page)).toBe(EXTENDED);
  await verifyRuntime(page, errors);
});

/* ── Persistence ── */

test('reload restores the committed geometry and reopens anchored', async ({ page }) => {
  const { dialog, errors } = await boot(page, 1440, 900, { geometry: EXTENDED });
  await switchToFree(dialog);
  await dragBy(page, dialog, 60, 90);
  await page.mouse.up();
  const committed = JSON.stringify({ x: 180, y: 230, width: 560, maxHeight: 500 });
  await expect.poll(() => readStored(page)).toBe(committed);
  await verifyRuntime(page, errors);

  await page.reload({ waitUntil: 'commit' });
  await expect(page.locator('#pre-splash')).toHaveCount(0, { timeout: 15_000 });
  await prepareInteractiveApp(page);
  await page.getByTestId('top-utility-main').click();
  const reopened = page.getByRole('dialog', { name: '今日狀態', exact: true });
  await expect(reopened).toHaveAttribute('data-motion', 'open');
  // No mode key exists: a reopened window is anchored again.
  await expect(reopened).toHaveAttribute('data-window-mode', 'anchored');
  await expect(reopened.getByTestId('daily-status-drag-handle')).toHaveCount(0);
  expect(await readStored(page)).toBe(committed);
  // Switching back to Free restores the committed box.
  await switchToFree(reopened);
  expect(await windowBox(reopened)).toMatchObject({ x: 180, y: 230, width: 560 });
  expect(await readStored(page)).toBe(committed);
  const keys = await page.evaluate(() => Object.keys(localStorage).filter((key) => key.includes('daily-tide') || key.includes('daily-status')).sort());
  expect(keys).toEqual(['lunartide-daily-tide-window-position']);
});

test('anchored <-> free round trip keeps the stored free geometry', async ({ page }) => {
  const { dialog, errors } = await boot(page, 1440, 900, { geometry: EXTENDED });
  await switchToFree(dialog);
  await dragBy(page, dialog, 80, 60);
  await page.mouse.up();
  const committed = JSON.stringify({ x: 200, y: 200, width: 560, maxHeight: 500 });
  await expect.poll(() => readStored(page)).toBe(committed);

  await dialog.getByTestId('daily-status-mode-toggle').click();
  await expect(dialog).toHaveAttribute('data-window-mode', 'anchored');
  await expect(dialog.getByTestId('daily-status-drag-handle')).toHaveCount(0);
  expect((await windowBox(dialog)).mode).toBe('anchored');
  // Anchored mode keeps the payload intact and still never writes it.
  expect(await readStored(page)).toBe(committed);

  await switchToFree(dialog);
  expect(await windowBox(dialog)).toMatchObject({ x: 200, y: 200, width: 560 });
  expect(await readStored(page)).toBe(committed);
  await verifyRuntime(page, errors);
});

/* ── Viewport safety ── */

test('viewport resize re-clamps the free box without writing, then falls back to anchored when unsupported', async ({ page }) => {
  const { dialog, errors } = await boot(page, 1440, 900, { geometry: EXTENDED });
  await switchToFree(dialog);
  expect(await windowBox(dialog)).toMatchObject({ x: 120, y: 140 });

  // Smaller but still supported: re-clamped, never persisted.
  await page.setViewportSize({ width: 800, height: 600 });
  await expect.poll(async () => (await windowBox(dialog)).y).toBe(88);
  expect(await windowBox(dialog)).toMatchObject({ x: 120, y: 88, mode: 'free' });
  expect(await readStored(page)).toBe(EXTENDED);

  // Desktop width, but the viewport cannot host a free window (height < 444).
  await page.setViewportSize({ width: 1280, height: 400 });
  await expect(dialog).toHaveAttribute('data-window-mode', 'anchored');
  await expect(dialog.getByTestId('daily-status-drag-handle')).toHaveCount(0);
  await expect(dialog.getByTestId('daily-status-mode-toggle')).toHaveCount(0);
  expect(await readStored(page)).toBe(EXTENDED);

  // Recovered viewport: the preserved geometry returns.
  await page.setViewportSize({ width: 1280, height: 900 });
  await expect(dialog).toHaveAttribute('data-window-mode', 'free');
  expect(await windowBox(dialog)).toMatchObject({ x: 120, y: 88, width: 560 });
  expect(await readStored(page)).toBe(EXTENDED);
  await verifyRuntime(page, errors);
});

for (const [width, height] of [[360, 800], [390, 844], [430, 932]] as const) {
  test(`mobile ${width}px bottom sheet is isolated: no free mode, no handle, no persistence side effects`, async ({ page }, info) => {
    const { dialog, errors } = await boot(page, width, height, { geometry: LEGACY });
    await expect(dialog).toHaveClass(/dt-sheet/);
    expect(await dialog.getAttribute('data-window-mode')).toBeNull();
    await expect(dialog.getByTestId('daily-status-mode-toggle')).toHaveCount(0);
    await expect(dialog.getByTestId('daily-status-drag-handle')).toHaveCount(0);
    await expect(dialog.locator('[data-dt-resize], .dt-term-resize')).toHaveCount(0);
    // Modal semantics and internal scrolling stay intact.
    await expect(dialog).toHaveAttribute('aria-modal', 'true');
    expect(await dialog.evaluate((node) => getComputedStyle(node.querySelector<HTMLElement>('.dt-dock-body')!).overflowY)).toBe('auto');
    // Interactions never touch desktop geometry.
    await dialog.getByRole('tab', { name: '飲水', exact: true }).click();
    await expect(dialog.getByTestId('hyd-total')).toBeVisible();
    await dialog.getByRole('tab', { name: '報備', exact: true }).click();
    await dialog.locator('[data-date-key="2026-10-02"]').click();
    expect(await readStored(page)).toBe(LEGACY);
    if (info.project.name === 'chromium' && width === 390) {
      await page.screenshot({ path: EVIDENCE + '/mobile-390-sheet-chromium.png' });
    }
    await verifyRuntime(page, errors);
  });
}

/* ── Free-mode content integrity ── */

test('free mode keeps every tab operable and the body the only scroll owner', async ({ page }) => {
  const { dialog, errors } = await boot(page, 1440, 900, { geometry: EXTENDED });
  await switchToFree(dialog);
  const box = await windowBox(dialog);
  expect(box.shellOverflowY).toBe('hidden');
  expect(box.bodyOverflowY).toBe('auto');

  await dialog.getByRole('tab', { name: '飲水', exact: true }).click();
  await expect(dialog.getByTestId('hyd-total')).toBeVisible();
  await dialog.getByTestId('hyd-quick-500').click();
  await expect(dialog.getByTestId('hyd-total')).toHaveText('500');
  await dialog.getByRole('tab', { name: '作息', exact: true }).click();
  await expect(dialog.getByLabel('作息狀態', { exact: true })).toBeVisible();
  await dialog.getByRole('tab', { name: '報備', exact: true }).click();
  await expect(dialog.getByTestId('report-calendar')).toBeVisible();
  const report = dialog.getByTestId('report-action');
  if (await report.count()) {
    await report.click();
    await expect(dialog.getByTestId('report-today-result')).toContainText('今日已報備');
  }
  // Tab interaction never moves the window (the grip owns dragging).
  expect(await windowBox(dialog)).toMatchObject({ x: box.x, y: box.y });
  expect(await readStored(page)).toBe(EXTENDED);
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(overflow).toBeLessThanOrEqual(0);
  await verifyRuntime(page, errors);
});

/* ── Draft state & gesture teardown ── */

test('a live drag never remounts the content: the hydration draft and tab state survive', async ({ page }) => {
  const { dialog, errors } = await boot(page, 1440, 900, { geometry: EXTENDED });
  await switchToFree(dialog);
  await dialog.getByRole('tab', { name: '飲水', exact: true }).click();
  await dialog.getByTestId('hyd-custom-toggle').click();
  const input = dialog.getByTestId('hyd-custom-input');
  await input.fill('777');
  // An expando survives re-renders of the same DOM node and disappears on a remount.
  expect(await input.evaluate((node) => {
    const probe = node as HTMLElement & { __draftProbe?: string };
    probe.__draftProbe = 'kept';
    return { value: (node as HTMLInputElement).value, connected: node.isConnected };
  })).toEqual({ value: '777', connected: true });

  await dragBy(page, dialog, 110, 70);
  // While the pointer is held: draft, tab selection and the DOM node are untouched.
  expect((await windowBox(dialog)).x).toBe(230);
  expect(await input.inputValue()).toBe('777');
  expect(await input.evaluate((node) => (node as HTMLElement & { __draftProbe?: string }).__draftProbe)).toBe('kept');
  await expect(dialog.getByRole('tab', { name: '飲水', exact: true })).toHaveAttribute('aria-selected', 'true');

  await page.mouse.up();
  await expect.poll(() => readStored(page)).toBe(JSON.stringify({ x: 230, y: 210, width: 560, maxHeight: 500 }));
  expect(await input.inputValue()).toBe('777');
  expect(await input.evaluate((node) => (node as HTMLElement & { __draftProbe?: string }).__draftProbe)).toBe('kept');
  // No remount and no second scroll owner after the committed drag.
  const structure = await dialog.evaluate((node) => ({
    inputs: node.querySelectorAll('[data-testid="hyd-custom-input"]').length,
    bodies: node.querySelectorAll('.dt-dock-body').length,
  }));
  expect(structure).toEqual({ inputs: 1, bodies: 1 });
  await verifyRuntime(page, errors);
});

test('closing the window during a live drag cancels the gesture, releases capture and writes nothing', async ({ page }) => {
  const { dialog, errors } = await boot(page, 1440, 900, { geometry: EXTENDED });
  await switchToFree(dialog);
  const snapshot = await windowBox(dialog);
  await dragBy(page, dialog, 130, 80);
  expect((await windowBox(dialog)).x).toBe(snapshot.x + 130);

  // A pointerdown outside the surface (and outside the capsule anchor) is the
  // frozen outside-close path; it must tear the live gesture down, not persist it.
  await page.evaluate(() => {
    document.body.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, pointerId: 4242 }));
  });
  await expect(dialog).toHaveCount(0);
  // Drag state, body cursor / user-select effects and the capture are all released.
  expect(await page.evaluate(() => document.body.className.includes('dt-window-dragging'))).toBe(false);
  expect(await readStored(page)).toBe(EXTENDED);
  // A stale capture must never drag the closed window around.
  await page.mouse.move(400, 300, { steps: 4 });
  await page.mouse.up();
  await page.waitForTimeout(150);
  expect(await readStored(page)).toBe(EXTENDED);

  // Reopening is anchored again; the committed free box survived the cancelled gesture.
  await page.getByTestId('top-utility-main').click();
  const reopened = page.getByRole('dialog', { name: '今日狀態', exact: true });
  await expect(reopened).toHaveAttribute('data-window-mode', 'anchored');
  await expect(reopened.getByTestId('daily-status-drag-handle')).toHaveCount(0);
  await switchToFree(reopened);
  expect(await windowBox(reopened)).toMatchObject({ x: snapshot.x, y: snapshot.y, width: snapshot.width });
  expect(await readStored(page)).toBe(EXTENDED);
  await verifyRuntime(page, errors);
});

/* ── Evidence ── */

test('evidence: anchored / free / dragged / clamped captures', async ({ page }, info) => {
  test.skip(info.project.name !== 'chromium', 'evidence capture is Chromium-only');
  const { dialog, errors } = await boot(page, 1440, 900, { geometry: EXTENDED });
  await page.screenshot({ path: EVIDENCE + '/A-anchored-1440.png' });
  await switchToFree(dialog);
  await page.screenshot({ path: EVIDENCE + '/B-free-1440.png' });
  await dragBy(page, dialog, 220, 120);
  await page.mouse.up();
  await page.screenshot({ path: EVIDENCE + '/C-free-dragged-1440.png' });
  const dragged = await windowBox(dialog);
  await dragBy(page, dialog, 2000, 2000);
  await page.mouse.up();
  await page.screenshot({ path: EVIDENCE + '/D-free-clamped-1440.png' });
  const clamped = await windowBox(dialog);
  await dialog.getByTestId('daily-status-mode-toggle').click();
  await expect(dialog).toHaveAttribute('data-window-mode', 'anchored');
  await page.screenshot({ path: EVIDENCE + '/E-back-to-anchored-1440.png' });
  await writeFile(EVIDENCE + '/metrics-phase-c.json', JSON.stringify({
    key: KEY,
    engine: info.project.name,
    viewport: { width: 1440, height: 900 },
    seeded: JSON.parse(EXTENDED),
    dragged,
    clamped,
    storedAfterDrags: await readStored(page),
  }, null, 2));
  await verifyRuntime(page, errors);
});
