/**
 * Rune Observatory Motion Capsule — Phase 1 browser acceptance.
 *
 * Real-browser verification of the header daily-status capsule's motion
 * presentation. Runs on Chromium and WebKit; no unit test is accepted as a
 * substitute for this file.
 *
 * Covered:
 *   A  PENDING shows the observation star and 今日未報備
 *   B  a successful report plays the confirmation sequence exactly once
 *   C  a repeated report never plays a new animation
 *   D  a reload never replays the confirmation
 *   E  reduced motion switches state statically
 *   F  Keyboard Enter / Space still open the Daily Status float
 *   G  Escape closes the float and restores focus to the capsule
 *   H  Light and Dark both render the capsule correctly
 *   I  narrow viewports never overflow the frame or clip the label
 *   J  the animation never changes the canonical check-in data
 */
import { expect, test, type Page } from '@playwright/test';
import { collectErrors, expectClean, prepareInteractiveApp, unlockWithDefaults } from './helpers/unlock';

const FIXED_NOW = new Date(2026, 9, 12, 9, 5, 0); // 2026-10-12 09:05 local — before the 10:00 deadline
const REPORTED_TIME = '09:05';

/** Step the controlled clock forward and record every distinct data-phase. */
async function drivePhases(page: Page, steps: number[], seen: string[]): Promise<string[]> {
  for (const step of steps) {
    await page.clock.runFor(step);
    const phase = await page.getByTestId('observatory-motion-capsule').getAttribute('data-phase');
    if (phase && seen.at(-1) !== phase) seen.push(phase);
  }
  return seen;
}

async function reportToday(page: Page) {
  const capsule = page.getByTestId('top-utility-main');
  await capsule.click();
  const dialog = page.getByRole('dialog', { name: '今日狀態' });
  await expect(dialog).toBeVisible();
  await dialog.getByTestId('report-action').click();
  await expect(dialog.getByTestId('report-today-result')).toContainText('今日已報備');
  return { capsule, dialog };
}

test.beforeEach(async ({ page }) => {
  // Isolate this presentation suite from the unrelated optional telemetry relay
  // so a local absence cannot surface as a console error.
  await page.route('http://127.0.0.1:47832/events', route => route.fulfill({
    status: 200,
    contentType: 'text/event-stream',
    headers: { 'Access-Control-Allow-Origin': 'http://127.0.0.1:5173' },
    body: ': transport fixture\n\n',
  }));
  await page.clock.install({ time: FIXED_NOW });
  // Clear the canonical check-in store once per context so a reload inside a
  // test keeps its receipt (test D depends on it).
  await page.addInitScript(() => {
    if (!sessionStorage.getItem('observatory-fixture-ready')) {
      localStorage.removeItem('lunartide-check-in');
      sessionStorage.setItem('observatory-fixture-ready', '1');
    }
  });
  await unlockWithDefaults(page);
});

test('A — PENDING shows the observation star and 今日未報備', async ({ page }) => {
  const errors = collectErrors(page);
  await page.goto('/');
  await prepareInteractiveApp(page);

  const capsule = page.getByTestId('top-utility-main');
  await expect(capsule).toContainText('今日未報備');
  await expect(capsule).toContainText(REPORTED_TIME);
  await expect(page.getByTestId('observatory-motion-capsule')).toHaveAttribute('data-phase', 'pending');

  // Reference geometry port: four-point star (8 vertices) + halo + seal ring.
  const star = capsule.locator('.obs-glyph__star');
  await expect(star).toHaveCount(1);
  const points = await star.getAttribute('points');
  expect(points!.trim().split(/\s+/)).toHaveLength(8);
  await expect(capsule.locator('.obs-glyph__halo')).toHaveCount(1);
  await expect(capsule.locator('.obs-glyph__seal')).toHaveCount(1);
  // No animation is running in the resting state.
  await expect(page.getByTestId('observatory-motion-capsule')).toHaveAttribute('data-confirming', 'false');

  expectClean(errors.pageErrors, errors.consoleErrors);
});

test('B — a successful report plays the confirmation sequence exactly once', async ({ page }) => {
  const errors = collectErrors(page);
  await page.goto('/');
  await prepareInteractiveApp(page);

  const phases: string[] = [];
  const { capsule, dialog } = await reportToday(page);

  // Drive the controlled clock through the full 1000ms budget and beyond.
  await drivePhases(page, [100, 200, 250, 400, 500, 600, 700], phases);

  expect(phases.filter((phase) => phase === 'morph')).toHaveLength(1);
  expect(phases.filter((phase) => phase === 'seal')).toHaveLength(1);
  expect(phases.indexOf('morph')).toBeLessThan(phases.indexOf('seal'));
  expect(phases.indexOf('seal')).toBeLessThan(phases.indexOf('confirmed'));
  expect(phases.at(-1)).toBe('confirmed');

  // The real receipt time, from the canonical record.
  await expect(capsule).toContainText(`今日已報備 · ${REPORTED_TIME}`);
  // The sequence settles and never loops.
  await expect(page.getByTestId('observatory-motion-capsule')).toHaveAttribute('data-confirming', 'false');
  await page.keyboard.press('Escape');
  await expect(dialog).toHaveCount(0);
  expect(await drivePhases(page, [600, 400], phases)).toEqual(phases);

  expectClean(errors.pageErrors, errors.consoleErrors);
});

test('C — a repeated report never plays a new animation', async ({ page }) => {
  const errors = collectErrors(page);
  await page.goto('/');
  await prepareInteractiveApp(page);

  const phases: string[] = [];
  const { dialog } = await reportToday(page);
  await drivePhases(page, [200, 400, 500, 600], phases);

  // The once-per-day gate removes the report action entirely.
  await expect(dialog.getByTestId('report-action')).toHaveCount(0);
  await expect(dialog.getByTestId('report-today-result')).toBeVisible();

  // Advancing further must not start a second morphology.
  const morphsBefore = phases.filter((phase) => phase === 'morph').length;
  await drivePhases(page, [800, 800], phases);
  expect(phases.filter((phase) => phase === 'morph')).toHaveLength(morphsBefore);
  expect(phases.filter((phase) => phase === 'seal')).toHaveLength(1);
  expect(phases.at(-1)).toBe('confirmed');

  expectClean(errors.pageErrors, errors.consoleErrors);
});

test('D — a reload never replays the confirmation', async ({ page }) => {
  const errors = collectErrors(page);
  await page.goto('/');
  await prepareInteractiveApp(page);

  await reportToday(page);
  await drivePhases(page, [400, 500, 600], []);

  await page.keyboard.press('Escape');
  await page.reload();
  await prepareInteractiveApp(page);

  // The receipt is restored directly, with no transient phase at all.
  const phases: string[] = [];
  await drivePhases(page, [50, 100, 200, 400], phases);
  expect(phases).toEqual(['confirmed']);

  const capsule = page.getByTestId('top-utility-main');
  await expect(capsule).toContainText(`今日已報備 · ${REPORTED_TIME}`);
  await expect(page.getByTestId('observatory-motion-capsule')).toHaveAttribute('data-phase', 'confirmed');

  expectClean(errors.pageErrors, errors.consoleErrors);
});

test('E — reduced motion switches state statically', async ({ page }) => {
  const errors = collectErrors(page);
  await page.goto('/');
  await prepareInteractiveApp(page);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.reload();
  await prepareInteractiveApp(page);

  const phases: string[] = [];
  const { capsule } = await reportToday(page);
  await drivePhases(page, [100, 200, 400, 600], phases);

  // No morph, no seal — the receipt state is reached directly.
  expect(phases).not.toContain('morph');
  expect(phases).not.toContain('seal');
  await expect(capsule).toContainText(`今日已報備 · ${REPORTED_TIME}`);

  // Transitions are disabled, not merely short.
  const transition = await page.getByTestId('observatory-motion-capsule')
    .locator('.obs-glyph__star')
    .evaluate((el) => getComputedStyle(el).transitionDuration);
  expect(transition).toBe('0s');

  expectClean(errors.pageErrors, errors.consoleErrors);
});

test('F/G — keyboard opens the float, Escape restores focus to the capsule', async ({ page }) => {
  const errors = collectErrors(page);
  await page.goto('/');
  await prepareInteractiveApp(page);

  const capsule = page.getByTestId('top-utility-main');
  await capsule.focus();
  await expect(capsule).toBeFocused();

  // F — Enter opens.
  await page.keyboard.press('Enter');
  const dialog = page.getByRole('dialog', { name: '今日狀態' });
  await expect(dialog).toBeVisible();
  await expect(capsule).toHaveAttribute('aria-expanded', 'true');
  await page.keyboard.press('Escape');

  // F — Space opens too.
  await expect(capsule).toBeFocused();
  await page.keyboard.press('Space');
  await expect(dialog).toBeVisible();
  await expect(capsule).toHaveAttribute('aria-expanded', 'true');

  // G — Escape closes and returns focus.
  await page.keyboard.press('Escape');
  await expect(dialog).toHaveCount(0);
  await expect(capsule).toBeFocused();
  await expect(capsule).toHaveAttribute('aria-expanded', 'false');

  expectClean(errors.pageErrors, errors.consoleErrors);
});

for (const theme of ['light', 'dark'] as const) {
  test(`H — ${theme} theme renders the capsule correctly`, async ({ page }) => {
    const errors = collectErrors(page);
    await page.goto('/');
    await prepareInteractiveApp(page);

    const current = await page.locator('html').getAttribute('data-theme');
    if (current !== theme) {
      await page.locator('.home-theme-toggle').click();
      await expect(page.locator('html')).toHaveAttribute('data-theme', theme);
    }

    const capsule = page.getByTestId('top-utility-main');
    await expect(capsule).toContainText('今日未報備');
    await expect(capsule.locator('.obs-glyph__star')).toBeVisible();
    // The geolocated theme actually reaches the glyph colours.
    const starFill = await capsule.locator('.obs-glyph__star').evaluate((el) => getComputedStyle(el).fill);
    expect(starFill).not.toBe('none');
    expect(starFill).not.toBe('rgba(0, 0, 0, 0)');

    // Confirmed state in the same theme.
    await reportToday(page);
    await drivePhases(page, [400, 500, 600], []);
    await expect(capsule).toContainText(`今日已報備 · ${REPORTED_TIME}`);
    const sealStroke = await capsule.locator('.obs-glyph__seal').evaluate((el) => getComputedStyle(el).stroke);
    expect(sealStroke).not.toBe('none');

    expectClean(errors.pageErrors, errors.consoleErrors);
  });
}

for (const width of [360, 390, 430, 1024, 1280, 1440]) {
  test(`I — ${width}px does not overflow and never clips the label`, async ({ page }) => {
    const errors = collectErrors(page);
    await page.setViewportSize({ width, height: 900 });
    await page.goto('/');
    await prepareInteractiveApp(page);

    const capsule = page.getByTestId('top-utility-main');
    await expect(capsule).toContainText('今日未報備');

    const geometry = await page.evaluate(() => {
      const frame = document.getElementById('app')!.getBoundingClientRect();
      const launcher = document.querySelector('[data-testid="route-status-island"]')!.getBoundingClientRect();
      const status = document.querySelector('.capsule-status')!.getBoundingClientRect();
      const clipped = [...document.querySelectorAll<HTMLElement>('.usage-ctrl-checkin-label,.capsule-status time')]
        .map((el) => ({ text: el.textContent, scroll: el.scrollWidth, client: el.clientWidth }));
      const controls = [...document.querySelectorAll<HTMLElement>('.system-top-bar button')]
        .map((el) => ({ name: el.getAttribute('aria-label'), width: el.getBoundingClientRect().width, height: el.getBoundingClientRect().height }));
      return {
        overflow: document.documentElement.scrollWidth - window.innerWidth,
        statusRight: status.right, frameRight: frame.right,
        launcherRight: launcher.right,
        clipped, controls,
      };
    });

    expect(geometry.overflow).toBe(0);
    expect(geometry.statusRight).toBeLessThanOrEqual(geometry.frameRight + 1);
    expect(geometry.launcherRight).toBeLessThanOrEqual(geometry.statusRight);
    for (const item of geometry.clipped) {
      expect(item.scroll, item.text ?? '').toBeLessThanOrEqual(item.client + 1);
    }
    for (const control of geometry.controls) {
      expect(control.width, control.name ?? '').toBeGreaterThanOrEqual(44);
      expect(control.height, control.name ?? '').toBeGreaterThanOrEqual(44);
    }

    // The star itself must never push the status text out of the capsule.
    const starBox = await capsule.locator('.obs-host').boundingBox();
    const capsuleBox = await capsule.boundingBox();
    expect(starBox!.width).toBeLessThanOrEqual(capsuleBox!.width);

    expectClean(errors.pageErrors, errors.consoleErrors);
  });
}

test('J — the animation never changes the canonical check-in data', async ({ page }) => {
  const errors = collectErrors(page);
  await page.goto('/');
  await prepareInteractiveApp(page);

  const before = await page.evaluate(() => {
    const raw = localStorage.getItem('lunartide-check-in');
    return raw ? JSON.parse(raw) : null;
  });
  expect(before === null || before?.state?.records?.length === 0).toBe(true);

  await reportToday(page);
  await drivePhases(page, [400, 500, 600], []);

  const after = await page.evaluate(() => {
    const checkIn = JSON.parse(localStorage.getItem('lunartide-check-in')!);
    const app = JSON.parse(localStorage.getItem('lunartide_data')!);
    return {
      records: checkIn.state.records,
      moonDew: (app.state.moonDewLedger ?? []).filter((entry: { source: string }) => entry.source === 'check_in'),
    };
  });

  // Exactly one canonical record, one MoonDew settlement, real receipt time.
  expect(after.records).toHaveLength(1);
  expect(after.records[0]).toMatchObject({ date: '2026-10-12', kind: 'clock_in', status: 'completed' });
  expect(after.moonDew).toHaveLength(1);
  // One settlement per (date, kind) — the canonical idempotency key.
  expect(after.moonDew[0].idempotencyKey).toBe('checkin:2026-10-12:clock_in');
  expect(after.records[0].moonDewAwarded).toBeGreaterThanOrEqual(1);
  expect(after.records[0].moonDewAwarded).toBeLessThanOrEqual(3);

  // Re-rendering the capsule (clock ticks) does not write anything else.
  await drivePhases(page, [1100, 1100], []);
  const stable = await page.evaluate(() => JSON.parse(localStorage.getItem('lunartide-check-in')!).state.records.length);
  expect(stable).toBe(1);

  expectClean(errors.pageErrors, errors.consoleErrors);
});
