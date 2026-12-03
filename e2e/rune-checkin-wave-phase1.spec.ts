import { expect, test, type Page } from '@playwright/test';
import { collectErrors, expectClean, prepareInteractiveApp, unlockWithDefaults } from './helpers/unlock';

type Harness = {
  startWander: (now: number) => void;
  advanceWander: (now: number) => void;
  getSnapshot: () => { worldX: number; worldY: number; reaction: string; reactionFrame: number };
  getReaction: () => { reaction: string; reactionFrame: number; pending: boolean };
  getMovementCommandSnapshot: () => { movementSource: string; target: { x: number; y: number } | null };
};

async function boot(page: Page, home = true) {
  const errors = collectErrors(page);
  await page.clock.install({ time: new Date('2026-09-28T10:00:00') });
  await unlockWithDefaults(page);
  await page.goto(home ? '/?runeActorHarness=1' : '/settings');
  await prepareInteractiveApp(page);
  if (home) {
    await expect(page.getByTestId('rune-world-actor')).toBeVisible();
    await page.evaluate(() => (window as Window & { __runeActorHarness?: Harness }).__runeActorHarness!.startWander(0));
  }
  return errors;
}

async function report(page: Page) {
  await page.getByTestId('top-utility-main').click();
  await page.getByTestId('report-action').click();
  await expect(page.getByTestId('report-today-result')).toBeVisible();
}

test('first check-in plays six wave frames once and reload never replays', async ({ page }) => {
  const errors = await boot(page);
  await report(page);
  const actor = page.getByTestId('rune-world-actor');
  await expect(actor).toHaveAttribute('data-sprite-kind', 'wave');
  await expect(actor.locator('img')).toHaveAttribute('src', /character-rune-wave-down-6f\.runtime\.png$/);
  for (let frame = 0; frame < 6; frame++) {
    await page.evaluate((now) => (window as Window & { __runeActorHarness?: Harness }).__runeActorHarness!.advanceWander(now), frame * 125);
    await expect(actor).toHaveAttribute('data-frame', String(frame));
  }
  await page.evaluate(() => (window as Window & { __runeActorHarness?: Harness }).__runeActorHarness!.advanceWander(750));
  await expect(actor).toHaveAttribute('data-sprite-kind', 'idle');
  await page.reload();
  await prepareInteractiveApp(page);
  await expect(page.getByTestId('rune-world-actor')).toHaveAttribute('data-sprite-kind', 'idle');
  expectClean(errors.pageErrors, errors.consoleErrors);
});

test('user target finishes before wave; new user command interrupts wave', async ({ page }) => {
  const errors = await boot(page);
  const viewport = page.locator('.rune-pixel-world__viewport');
  await viewport.scrollIntoViewIfNeeded();
  const clickTarget = async (target: { x: number; y: number }) => {
    const point = await viewport.evaluate((node, target) => {
      const box = node.getBoundingClientRect();
      return { x: box.left + target.x / 941 * node.clientWidth, y: box.top + target.y / 1672 * node.clientHeight };
    }, target);
    await page.mouse.click(point.x, point.y);
  };
  await clickTarget({ x: 455, y: 1024 });
  await report(page);
  let state = await page.evaluate(() => (window as Window & { __runeActorHarness?: Harness }).__runeActorHarness!.getReaction());
  expect(state).toMatchObject({ reaction: 'none', pending: true });
  for (let now = 16; now < 3000 && state.reaction !== 'wave'; now += 16) {
    state = await page.evaluate((now) => {
      const h = (window as Window & { __runeActorHarness?: Harness }).__runeActorHarness!;
      h.advanceWander(now);
      return h.getReaction();
    }, now);
  }
  expect(state.reaction).toBe('wave');
  await page.keyboard.press('Escape');
  await expect(page.getByTestId('report-action')).toHaveCount(0);
  await clickTarget({ x: 445, y: 1015 });
  state = await page.evaluate(() => (window as Window & { __runeActorHarness?: Harness }).__runeActorHarness!.getReaction());
  expect(state).toMatchObject({ reaction: 'none', pending: false });
  await expect(page.getByTestId('rune-world-actor')).toHaveAttribute('data-sprite-kind', 'walk');
  expectClean(errors.pageErrors, errors.consoleErrors);
});

test('outside Home check-in succeeds and returning Home has no deferred wave', async ({ page }) => {
  const errors = await boot(page, false);
  await report(page);
  await page.goto('/?runeActorHarness=1');
  await prepareInteractiveApp(page);
  await expect(page.getByTestId('rune-world-actor')).toHaveAttribute('data-sprite-kind', 'idle');
  expectClean(errors.pageErrors, errors.consoleErrors);
});

test('mood selection does not start another Rune wave', async ({ page }) => {
  await page.route('http://127.0.0.1:47832/events', r => r.fulfill({contentType:'text/event-stream',headers:{'Access-Control-Allow-Origin':'*'},body:': no activity\n\n'}));
  const errors = await boot(page);
  await report(page);
  await page.evaluate(() => (window as Window & { __runeActorHarness?: Harness }).__runeActorHarness!.advanceWander(750));
  await expect(page.getByTestId('rune-world-actor')).toHaveAttribute('data-sprite-kind', 'idle');
  await page.getByTestId('daily-mood').getByRole('slider', { name: '今日心境' }).press('End');
  expect(await page.evaluate(() => (window as Window & { __runeActorHarness?: Harness }).__runeActorHarness!.getReaction()))
    .toMatchObject({ reaction: 'none', pending: false });
  expectClean(errors.pageErrors, errors.consoleErrors);
});

test('live Home scheduler completes the one-shot wave without a test clock', async ({ page }) => {
  const errors = collectErrors(page);
  await unlockWithDefaults(page);
  await page.goto('/');
  await prepareInteractiveApp(page);
  await expect(page.getByTestId('rune-world-actor')).toBeVisible();
  await page.getByTestId('top-utility-main').click();
  await page.locator('.rune-pixel-world__viewport').scrollIntoViewIfNeeded();
  await page.getByTestId('report-action').click();
  const actor = page.getByTestId('rune-world-actor');
  await expect(actor).toHaveAttribute('data-sprite-kind', 'wave');
  await expect(actor).toHaveAttribute('data-sprite-kind', 'idle', { timeout: 3000 });
  expectClean(errors.pageErrors, errors.consoleErrors);
});
