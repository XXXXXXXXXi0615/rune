import { mkdir, writeFile } from 'node:fs/promises';
import { expect, test, type Locator, type Page } from '@playwright/test';
import { collectErrors, expectClean, prepareInteractiveApp, unlockWithDefaults } from './helpers/unlock';

/**
 * Rune Daily Status — Phase D final acceptance matrix (existing-implementation verification).
 *
 * Covers the acceptance clauses the corner-resize spec does not:
 *  - desktop viewports 1024 / 1280 / 1440 (grip target, resize, viewport-bounded clamps),
 *  - the container-reflow matrix at 380 / 406 / 480 / 580 / 720 (overview tiers, 7-column
 *    calendar, >= 44x48 date targets, no horizontal overflow, fixed type, scrollable height),
 *  - explicit both-axis shrink, close/unmount mid-resize cancellation,
 *  - keyboard steps / clamps / persistence / Tab navigation / focus ring,
 *  - the grip glyph staying inside the shell's rounded corner.
 */

const EVIDENCE = 'docs/reports/evidence/rune-daily-status-phase-d';
const KEY = 'lunartide-daily-tide-window-position';
const NOW = new Date('2026-10-16T04:58:00');
const EXTENDED = JSON.stringify({ x: 120, y: 140, width: 560, maxHeight: 500 });

async function boot(
  page: Page,
  width: number,
  height: number,
  geometry: string = EXTENDED,
  options: { replace?: boolean } = {},
) {
  const errors = collectErrors(page);
  await page.route('http://127.0.0.1:47832/events', route => route.fulfill({
    status: 200,
    contentType: 'text/event-stream',
    headers: { 'Access-Control-Allow-Origin': 'http://127.0.0.1:5173' },
    body: ': no telemetry' + String.fromCharCode(10) + String.fromCharCode(10),
  }));
  await page.clock.install({ time: NOW });
  await unlockWithDefaults(page);
  await page.addInitScript(({ geometry, options }) => {
    const record = (date: string, status: 'completed' | 'late' | 'makeup_required') => ({
      id: 'phase-dm-' + date, date, kind: 'clock_in', status,
      clockInAt: status === 'makeup_required' ? null : date + 'T04:30:00.000Z',
      clockOutAt: null, isLate: status === 'late', graceMinutesUsed: 0,
      report: null, makeupReason: null, moonDewAwarded: 0,
      ticketNumber: 'PDM-' + date, createdAt: date + 'T04:30:00.000Z', updatedAt: date + 'T04:30:00.000Z',
    });
    if (!localStorage.getItem('lunartide-check-in')) {
      localStorage.setItem('lunartide-check-in', JSON.stringify({ version: 1, state: {
        records: [record('2026-10-02', 'completed'), record('2026-10-08', 'makeup_required'), record('2026-10-15', 'late')],
        corrections: [], settlements: [],
        policy: { mode: 'simple', clockInDeadline: '23:59', clockOutDeadline: '23:59', graceMinutes: 30, makeupHours: 48, consequenceLevel: 'standard', requireReport: false },
        milestoneRewards: [], dismissedTodayDate: null,
      } }));
    }
    if (options.replace || !localStorage.getItem('lunartide-daily-tide-window-position')) {
      localStorage.setItem('lunartide-daily-tide-window-position', geometry);
    }
    (window as Window & { __phaseDmRejections?: number }).__phaseDmRejections = 0;
    window.addEventListener('unhandledrejection', () => {
      const state = window as Window & { __phaseDmRejections?: number };
      state.__phaseDmRejections = (state.__phaseDmRejections ?? 0) + 1;
    });
  }, { geometry, options });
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
  await expect.poll(() => page.evaluate(() => (window as Window & { __phaseDmRejections?: number }).__phaseDmRejections ?? 0)).toBe(0);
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

async function resizeOnce(page: Page, dialog: Locator, dx: number, dy: number) {
  const { startX, startY } = await pressGrip(page, dialog);
  await page.mouse.move(startX + dx, startY + dy, { steps: 8 });
  await page.mouse.up();
}

async function reflowProbe(dialog: Locator) {
  return dialog.evaluate((node) => {
    const overview = node.querySelector<HTMLElement>('.dt-status-overview')!;
    const body = node.querySelector<HTMLElement>('.dt-dock-body')!;
    const weeks = Array.from(node.querySelectorAll<HTMLElement>('.dt-honeycomb-week'));
    const cells = Array.from(node.querySelectorAll<HTMLElement>('.dt-calendar-cell[data-date-key]'));
    const cell = cells[0]?.getBoundingClientRect();
    const fonts = ['.dt-status-summary strong', '.dt-status-summary time', '.dt-calendar-cell-num']
      .map((selector) => {
        const el = node.querySelector<HTMLElement>(selector);
        return el ? getComputedStyle(el).fontSize : 'missing';
      });
    return {
      shellWidth: Math.round(node.getBoundingClientRect().width),
      overviewWidth: Math.round(overview.getBoundingClientRect().width),
      overviewColumns: getComputedStyle(overview).gridTemplateColumns.split(' ').filter(Boolean).length,
      shellTransform: getComputedStyle(node).transform,
      weekCount: weeks.length,
      columnsPerWeek: weeks.length ? getComputedStyle(weeks[0]).gridTemplateColumns.split(' ').filter(Boolean).length : 0,
      cellWidth: cell ? Math.round(cell.width) : 0,
      cellHeight: cell ? Math.round(cell.height) : 0,
      pageOverflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
      bodyOverflow: body.scrollWidth - body.clientWidth,
      bodyScrolls: body.scrollHeight > body.clientHeight,
      fonts,
    };
  });
}

test.beforeAll(async () => { await mkdir(EVIDENCE, { recursive: true }); });

/* ── §8 desktop viewport matrix ── */

for (const width of [1024, 1280, 1440] as const) {
  test('desktop ' + width + ': free mode exposes the grip and resizes inside the viewport clamps', async ({ page }) => {
    const { dialog, errors } = await boot(page, width, 900);
    // Phase D.1: one grip in both desktop presentations (it promotes to Free on a drag).
    await expect(dialog.locator('[data-testid="daily-status-resize-handle"]')).toHaveCount(1);
    await switchToFree(dialog);
    const grip = await dialog.getByTestId('daily-status-resize-handle').boundingBox();
    expect(grip?.width).toBeGreaterThanOrEqual(44);
    expect(grip?.height).toBeGreaterThanOrEqual(44);
    await resizeOnce(page, dialog, 400, 400);
    const grown = await box(dialog);
    expect(grown.width).toBe(720);
    expect(grown.x + grown.width).toBeLessThanOrEqual(width - 12);
    expect(grown.y + grown.height).toBeLessThanOrEqual(900 - 12);
    expect(await readStored(page)).toBe(JSON.stringify({ x: 120, y: 140, width: 720, maxHeight: 748 }));
    await resizeOnce(page, dialog, -400, -400);
    const shrunk = await box(dialog);
    expect(shrunk.width).toBe(380);
    expect(shrunk.x).toBeGreaterThanOrEqual(12);
    expect(shrunk.y).toBeGreaterThanOrEqual(12);
    await verifyRuntime(page, errors);
  });
}

/* ── §2 explicit both-axis shrink ── */

test('dragging up-left decreases width and height live, then commits on pointerup', async ({ page }) => {
  const { dialog, errors } = await boot(page, 1440, 900);
  await switchToFree(dialog);
  const before = await box(dialog);
  const { startX, startY } = await pressGrip(page, dialog);
  await page.mouse.move(startX - 120, startY - 40, { steps: 8 });
  const live = await box(dialog);
  expect(live.width).toBe(before.width - 120);
  expect(live.maxHeight).toBe('460px');
  expect(live.height).toBeLessThanOrEqual(before.height);
  expect(await readStored(page)).toBe(EXTENDED);
  await page.mouse.up();
  await expect.poll(() => readStored(page)).toBe(JSON.stringify({ x: 120, y: 140, width: 440, maxHeight: 460 }));
  await verifyRuntime(page, errors);
});

/* ── §4 container reflow matrix ── */

for (const width of [380, 406, 480, 580, 720] as const) {
  test('reflow at ' + width + 'px: overview tier, 7-column calendar, 44x48 targets, no overflow', async ({ page }) => {
    const { dialog, errors } = await boot(page, 1440, 900, JSON.stringify({ x: 120, y: 140, width, maxHeight: 500 }));
    await switchToFree(dialog);
    const probe = await reflowProbe(dialog);
    expect(probe.shellWidth).toBe(width);
    expect(probe.shellTransform).toBe('none');
    expect(probe.pageOverflow).toBeLessThanOrEqual(0);
    expect(probe.bodyOverflow).toBeLessThanOrEqual(0);
    expect(probe.weekCount).toBeGreaterThan(0);
    expect(probe.columnsPerWeek).toBe(7);
    expect(probe.cellWidth).toBeGreaterThanOrEqual(44);
    expect(probe.cellHeight).toBeGreaterThanOrEqual(48);
    // Compact at the 380px floor; the >= 370px container tier gives two columns from 406 up.
    expect(probe.overviewColumns).toBe(width === 380 ? 1 : 2);
    expect(probe.fonts).toEqual(['14px', '24px', '12px']);
    await verifyRuntime(page, errors);
  });
}

test('reflow matrix keeps the type identical and the content operable at both extremes', async ({ page }) => {
  const { dialog, errors } = await boot(page, 1440, 900, JSON.stringify({ x: 120, y: 140, width: 380, maxHeight: 500 }));
  await switchToFree(dialog);
  const narrow = await reflowProbe(dialog);
  // Hydration, boundary and mood stay operable at the floor.
  await dialog.getByRole('tab', { name: '飲水', exact: true }).click();
  await expect(dialog.getByTestId('hyd-total')).toBeVisible();
  await dialog.getByRole('tab', { name: '作息', exact: true }).click();
  await expect(dialog.getByLabel('作息狀態', { exact: true })).toBeVisible();
  await dialog.getByRole('tab', { name: '報備', exact: true }).click();
  await expect(dialog.getByTestId('report-calendar')).toBeVisible();
  // Mood summary + editor stay operable at the 380px floor.
  await expect(dialog.getByTestId('daily-mood-summary')).toBeVisible();
  await dialog.locator('.dt-mood-summary__toggle').click();
  await expect(dialog.locator('#daily-mood-editor')).toBeVisible();
  await expect(dialog.locator('#daily-mood-editor input[type="range"]').first()).toBeVisible();
  // Widening to the ceiling never rescales the type.
  await resizeOnce(page, dialog, 2000, 0);
  const wide = await reflowProbe(dialog);
  expect(wide.shellWidth).toBe(720);
  expect(wide.fonts).toEqual(narrow.fonts);
  expect(wide.pageOverflow).toBeLessThanOrEqual(0);
  await verifyRuntime(page, errors);
});

test('a short window keeps the content scrollable instead of clipping it', async ({ page }) => {
  const { dialog, errors } = await boot(page, 1440, 900);
  await switchToFree(dialog);
  // Cap floor 420: the check-in content is taller, so the body must scroll.
  await resizeOnce(page, dialog, 0, -2000);
  expect((await box(dialog)).maxHeight).toBe('420px');
  const scroll = await dialog.evaluate((node) => {
    const body = node.querySelector<HTMLElement>('.dt-dock-body')!;
    const last = node.querySelector<HTMLElement>('.dt-calendar-legend');
    body.scrollTop = body.scrollHeight;
    const bodyRect = body.getBoundingClientRect();
    const lastRect = last?.getBoundingClientRect();
    return {
      scrollable: body.scrollHeight > body.clientHeight,
      overflowY: getComputedStyle(body).overflowY,
      shellOverflowY: getComputedStyle(node).overflowY,
      lastVisible: !!lastRect && lastRect.bottom <= bodyRect.bottom + 1 && lastRect.top >= bodyRect.top - 1,
      bodies: node.querySelectorAll('.dt-dock-body').length,
    };
  });
  expect(scroll).toMatchObject({ scrollable: true, overflowY: 'auto', shellOverflowY: 'hidden', bodies: 1 });
  expect(scroll.lastVisible).toBe(true);
  await verifyRuntime(page, errors);
});

/* ── §3 close / unmount mid-resize ── */

test('closing the window during a live resize cancels it, releases capture and writes nothing', async ({ page }) => {
  const { dialog, errors } = await boot(page, 1440, 900);
  await switchToFree(dialog);
  const snapshot = await box(dialog);
  const { startX, startY } = await pressGrip(page, dialog);
  await page.mouse.move(startX + 140, startY + 90, { steps: 6 });
  expect((await box(dialog)).width).toBe(snapshot.width + 140);
  await page.evaluate(() => {
    document.body.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, pointerId: 4343 }));
  });
  await expect(dialog).toHaveCount(0);
  expect(await page.evaluate(() => document.body.className.includes('dt-window-resizing'))).toBe(false);
  expect(await readStored(page)).toBe(EXTENDED);
  await page.mouse.move(300, 300, { steps: 3 });
  await page.mouse.up();
  await page.waitForTimeout(150);
  expect(await readStored(page)).toBe(EXTENDED);
  await page.getByTestId('top-utility-main').click();
  const reopened = page.getByRole('dialog', { name: '今日狀態', exact: true });
  await expect(reopened).toHaveAttribute('data-window-mode', 'anchored');
  await switchToFree(reopened);
  expect(await box(reopened)).toMatchObject({ width: snapshot.width, x: snapshot.x, y: snapshot.y });
  expect(await readStored(page)).toBe(EXTENDED);
  await verifyRuntime(page, errors);
});

/* ── §6 keyboard accessibility ── */

test('keyboard resize steps, clamps, persists and keeps Tab navigation intact', async ({ page }, info) => {
  const { dialog, errors } = await boot(page, 1440, 900);
  await switchToFree(dialog);
  const grip = dialog.getByTestId('daily-status-resize-handle');

  // The grip is the first focusable control of the free window (the drag strip above
  // it is aria-hidden) and programmatic focus works in both engines.
  await grip.focus();
  expect(await page.evaluate(() => document.activeElement?.getAttribute('data-testid'))).toBe('daily-status-resize-handle');

  // Forward Tab leaves the grip for the window's canonical tablist: nothing is trapped
  // and no focus order was changed by the resize affordance.
  await page.keyboard.press('Tab');
  const afterTab = await page.evaluate(() => {
    const el = document.activeElement as HTMLElement | null;
    return { role: el?.getAttribute('role') ?? null, label: el?.getAttribute('aria-label') ?? null };
  });
  expect(afterTab.role).toBe('tab');

  if (info.project.name === 'chromium') {
    // Full keyboard access: grip -> active tab -> mode switch.
    expect(afterTab.label).toBe('報備');
    await page.keyboard.press('Tab');
    expect(await page.evaluate(() => document.activeElement?.getAttribute('data-testid'))).toBe('daily-status-mode-toggle');
  } else {
    // WebKit's default reduced tab order cycles the tablist and skips plain buttons in
    // this surface (the grip, the mode switch, the report button and the calendar cells
    // alike) — pre-existing engine behaviour, unchanged by Phase D.
    expect(afterTab.label).toBe('報備');
  }

  // Shift+Tab from the grip also leaves it: focus is never stuck on the affordance.
  await grip.focus();
  await page.keyboard.press('Shift+Tab');
  expect(await page.evaluate(() => document.activeElement?.getAttribute('data-testid'))).not.toBe('daily-status-resize-handle');
  await expect(dialog).toHaveCount(1);

  // Keyboard focus is visibly indicated wherever the engine grants :focus-visible.
  await grip.focus();
  const ring = await grip.evaluate((node) => ({
    focusVisible: node.matches(':focus-visible'),
    outlineStyle: getComputedStyle(node).outlineStyle,
    outlineWidth: getComputedStyle(node).outlineWidth,
  }));
  if (ring.focusVisible) {
    expect(ring.outlineStyle).toBe('solid');
    expect(ring.outlineWidth).not.toBe('0px');
  }
  // Steps: 8px, Shift 32px, each press committed through the single writer.
  await page.keyboard.press('ArrowRight');
  await expect.poll(() => readStored(page)).toBe(JSON.stringify({ x: 120, y: 140, width: 568, maxHeight: 500 }));
  await page.keyboard.press('Shift+ArrowUp');
  await expect.poll(() => readStored(page)).toBe(JSON.stringify({ x: 120, y: 140, width: 568, maxHeight: 468 }));
  // Clamps hold under repeated presses: width floor 380, cap floor 420.
  for (let i = 0; i < 30; i += 1) await page.keyboard.press('Shift+ArrowLeft');
  await expect.poll(() => readStored(page)).toBe(JSON.stringify({ x: 120, y: 140, width: 380, maxHeight: 468 }));
  for (let i = 0; i < 10; i += 1) await page.keyboard.press('Shift+ArrowUp');
  await expect.poll(() => readStored(page)).toBe(JSON.stringify({ x: 120, y: 140, width: 380, maxHeight: 420 }));
  // Clamps hold in the other direction too: width ceiling 720, cap ceiling y + cap <= vh - 12.
  for (let i = 0; i < 30; i += 1) await page.keyboard.press('Shift+ArrowRight');
  await expect.poll(() => readStored(page)).toBe(JSON.stringify({ x: 120, y: 140, width: 720, maxHeight: 420 }));
  for (let i = 0; i < 30; i += 1) await page.keyboard.press('Shift+ArrowDown');
  const committed = JSON.parse((await readStored(page)) ?? '{}') as { width: number; maxHeight: number };
  expect(committed.width).toBe(720);
  expect(committed.maxHeight).toBe(748);
  expect((await box(dialog)).width).toBe(720);
  await verifyRuntime(page, errors);
});

/* ── §1 grip inside the rounded corner, never clipped ── */

test('the grip glyph stays inside the rounded corner and is never clipped by the shell', async ({ page }) => {
  const { dialog, errors } = await boot(page, 1440, 900);
  await switchToFree(dialog);
  const geometry = await dialog.evaluate((node) => {
    const shell = node.getBoundingClientRect();
    const grip = node.querySelector<HTMLElement>('[data-testid="daily-status-resize-handle"]')!;
    const glyph = grip.querySelector('svg')!;
    const glyphRect = glyph.getBoundingClientRect();
    // 1px inside each glyph corner: points exactly on the right/bottom edge are
    // outside the box for hit testing, which would probe the shell instead.
    const inset = 1;
    const points: Array<[number, number]> = [
      [glyphRect.left + inset, glyphRect.top + inset], [glyphRect.right - inset, glyphRect.top + inset],
      [glyphRect.left + inset, glyphRect.bottom - inset], [glyphRect.right - inset, glyphRect.bottom - inset],
    ];
    const gripStyle = getComputedStyle(grip);
    const gripRect = grip.getBoundingClientRect();
    const centreHit = document.elementFromPoint(gripRect.left + gripRect.width / 2, gripRect.top + gripRect.height / 2);
    return {
      gripBox: {
        x: Math.round(gripRect.left - shell.left), y: Math.round(gripRect.top - shell.top),
        w: Math.round(gripRect.width), h: Math.round(gripRect.height),
        zIndex: gripStyle.zIndex, position: gripStyle.position, pointerEvents: gripStyle.pointerEvents,
        visibility: gripStyle.visibility, display: gripStyle.display,
      },
      centreHit: centreHit ? centreHit.tagName.toLowerCase() + '.' + String((centreHit as HTMLElement).className).slice(0, 60) : 'none',
      centreInGrip: !!centreHit && (grip.contains(centreHit) || centreHit === grip),
      insideShell: glyphRect.left >= shell.left && glyphRect.top >= shell.top
        && glyphRect.right <= shell.right && glyphRect.bottom <= shell.bottom,
      cornerRadius: getComputedStyle(node).borderTopLeftRadius,
      glyphCornerPoints: points.map(([x, y]) => {
        const hit = document.elementFromPoint(x, y);
        return {
          x: Math.round(x - shell.left), y: Math.round(y - shell.top),
          inGrip: !!hit && (grip.contains(hit) || hit === grip),
          hit: hit ? hit.tagName.toLowerCase() + (hit.getAttribute('data-testid') ? '#' + hit.getAttribute('data-testid') : '') : 'none',
        };
      }),
      gripInsideShell: (() => {
        const g = grip.getBoundingClientRect();
        return g.left >= shell.left && g.top >= shell.top && g.right <= shell.right && g.bottom <= shell.bottom;
      })(),
    };
  });
  expect(geometry.insideShell).toBe(true);
  expect(geometry.gripInsideShell).toBe(true);
  expect(geometry.cornerRadius).toBe('20px');
  // Every glyph corner (viewport points relative to the shell) still hit-tests to the grip:
  // nothing about the affordance is clipped away by the rounded shell corner.
  expect(geometry.glyphCornerPoints.filter((point) => !point.inGrip)).toEqual([]);
  await verifyRuntime(page, errors);
});

/* ── Evidence: container reflow matrix ── */

test('evidence: container reflow matrix at 380/406/480/580/720', async ({ page }, info) => {
  test.skip(info.project.name !== 'chromium', 'evidence capture is Chromium-only');
  const rows: Array<Record<string, unknown>> = [];
  const seeded = JSON.stringify({ x: 120, y: 140, width: 380, maxHeight: 500 });
  const { dialog, errors } = await boot(page, 1440, 900, seeded);
  await switchToFree(dialog);
  // One real resize per tier: the grip is dragged to each acceptance width and the
  // resulting (measured) width is asserted, so the capture is the live window.
  for (const width of [380, 406, 480, 580, 720] as const) {
    const current = (await box(dialog)).width;
    if (current !== width) {
      await resizeOnce(page, dialog, width - current, 0);
      await expect.poll(async () => (await box(dialog)).width).toBe(width);
    }
    const probe = await reflowProbe(dialog);
    await dialog.screenshot({ path: EVIDENCE + '/H-reflow-' + width + '.png' });
    rows.push({ requested: width, ...probe });
    await verifyRuntime(page, errors);
  }
  await writeFile(EVIDENCE + '/metrics-phase-d-matrix.json', JSON.stringify({
    key: KEY,
    engine: info.project.name,
    viewport: { width: 1440, height: 900 },
    rows,
  }, null, 2));
});
