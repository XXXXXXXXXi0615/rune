import { expect, test, type Page } from '@playwright/test';
import { isInRuneWanderZone } from '../src/features/home/runeWorldActorRuntime';
import { collectErrors, prepareInteractiveApp, unlockWithDefaults } from './helpers/unlock';

type State = {
  actor: { worldX: number; worldY: number; motion: string; facing: string };
  wander: { wanderPhase: string; wanderTarget: { x: number; y: number } | null; idleUntil: number };
  command: { movementSource: 'wander' | 'user'; target: { x: number; y: number } | null };
};
type Harness = {
  startWander: (now: number) => void;
  advanceWander: (now: number) => void;
  getSnapshot: () => State['actor'];
  getWanderSnapshot: () => State['wander'];
  getMovementCommandSnapshot: () => State['command'];
};

async function boot(page: Page, width: number) {
  await page.setViewportSize({ width, height: width === 1440 ? 900 : width === 360 ? 800 : width === 390 ? 844 : 932 });
  await unlockWithDefaults(page);
  await page.goto('/?runeActorHarness=1');
  await prepareInteractiveApp(page);
  await expect(page.getByTestId('rune-pixel-world')).toHaveAttribute('data-art-state', 'available');
  await expect(page.getByTestId('rune-world-actor')).toBeVisible();
  await page.locator('.app-main').evaluate((node) => { node.scrollTop = node.scrollHeight; });
}

async function state(page: Page, now?: number, start = false): Promise<State> {
  return page.evaluate(({ now, start }) => {
    const harness = (window as Window & { __runeActorHarness?: Harness }).__runeActorHarness!;
    if (now !== undefined) {
      if (start) harness.startWander(now);
      else harness.advanceWander(now);
    }
    return { actor: harness.getSnapshot(), wander: harness.getWanderSnapshot(), command: harness.getMovementCommandSnapshot() };
  }, { now, start });
}

async function pointOnScreen(page: Page, point: { x: number; y: number }) {
  return page.locator('.rune-pixel-world__viewport').evaluate((node, world) => {
    const viewport = node as HTMLElement;
    const box = viewport.getBoundingClientRect();
    return {
      x: box.left + viewport.clientLeft + world.x / 941 * viewport.clientWidth,
      y: box.top + viewport.clientTop + world.y / 1672 * viewport.clientHeight,
    };
  }, point);
}

async function clickGround(page: Page, point: { x: number; y: number }, tap = false) {
  const screen = await pointOnScreen(page, point);
  if (tap) await page.touchscreen.tap(screen.x, screen.y);
  else await page.mouse.click(screen.x, screen.y);
}

async function expectPointerTarget(page: Page, actual: { x: number; y: number } | null, desired: { x: number; y: number }) {
  expect(actual).not.toBeNull();
  const size = await page.locator('.rune-pixel-world__viewport').evaluate((node) => ({
    width: (node as HTMLElement).clientWidth,
    height: (node as HTMLElement).clientHeight,
  }));
  // WebKit quantizes dispatched pointer coordinates to CSS pixels. Bound error by one rendered pixel.
  expect(Math.abs(actual!.x - desired.x)).toBeLessThanOrEqual(941 / size.width + .01);
  expect(Math.abs(actual!.y - desired.y)).toBeLessThanOrEqual(1672 / size.height + .01);
}

async function arrive(page: Page, startAt: number) {
  let now = startAt;
  let current = await state(page);
  for (let index = 0; index < 80 && current.command.movementSource === 'user'; index += 1) {
    now += 16;
    current = await state(page, now);
    expect(isInRuneWanderZone({ x: current.actor.worldX, y: current.actor.worldY })).toBe(true);
  }
  expect(current.command).toEqual({ movementSource: 'wander', target: null });
  return { current, now };
}

test('desktop click overrides walking wander, replaces target, arrives and resumes after idle', async ({ page }, testInfo) => {
  const errors = collectErrors(page);
  await boot(page, 1440);
  await page.screenshot({ path: `e2e/screenshots/rune-world-actor-phase2a-desktop-before-${testInfo.project.name}.png`, fullPage: true });
  let current = await state(page, 0, true);
  const wanderAt = current.wander.idleUntil;
  current = await state(page, wanderAt);
  expect(current.wander.wanderPhase).toBe('walking');
  expect(current.wander.wanderTarget).not.toBeNull();
  const firstTarget = { x: 455, y: 1024 };
  await clickGround(page, firstTarget);
  current = await state(page);
  expect(current.command.movementSource).toBe('user');
  await expectPointerTarget(page, current.command.target, firstTarget);
  expect(current.wander.wanderTarget).toBeNull();
  expect(current.actor.motion).toBe('walking');
  current = await state(page, wanderAt + 125);
  expect(current.actor.motion).toBe('walking');
  await page.screenshot({ path: `e2e/screenshots/rune-world-actor-phase2a-desktop-walking-${testInfo.project.name}.png`, fullPage: true });
  const secondTarget = { x: 445, y: 1015 };
  expect(isInRuneWanderZone(secondTarget)).toBe(true);
  await clickGround(page, secondTarget);
  current = await state(page);
  await expectPointerTarget(page, current.command.target, secondTarget);
  const resolvedTarget = current.command.target!;
  const reached = await arrive(page, wanderAt + 125);
  expect(reached.current.actor.worldX).toBeCloseTo(resolvedTarget.x, 5);
  expect(reached.current.actor.worldY).toBeCloseTo(resolvedTarget.y, 5);
  expect(reached.current.actor.motion).toBe('idle');
  expect(reached.current.wander.idleUntil - reached.now).toBeGreaterThanOrEqual(2000);
  expect(reached.current.wander.idleUntil - reached.now).toBeLessThanOrEqual(5000);
  await page.screenshot({ path: `e2e/screenshots/rune-world-actor-phase2a-desktop-arrival-${testInfo.project.name}.png`, fullPage: true });
  current = await state(page, reached.current.wander.idleUntil - 1);
  expect(current.actor.motion).toBe('idle');
  current = await state(page, reached.current.wander.idleUntil);
  expect(current.wander.wanderPhase).toBe('walking');
  expect(current.command.movementSource).toBe('wander');
  expect(errors.consoleErrors).toEqual([]);
  expect(errors.pageErrors).toEqual([]);
});

for (const width of [360, 390, 430]) {
  test(`${width}px ground pointer converts to intrinsic target and survives resize`, async ({ page }) => {
    const errors = collectErrors(page);
    await boot(page, width);
    await state(page, 0, true);
    const target = { x: 455, y: 1024 };
    await clickGround(page, target);
    const before = await state(page);
    expect(before.command.movementSource).toBe('user');
    await expectPointerTarget(page, before.command.target, target);
    await page.setViewportSize({ width: 1440, height: 900 });
    expect(await state(page)).toEqual(before);
    await page.setViewportSize({ width, height: width === 360 ? 800 : width === 390 ? 844 : 932 });
    expect(await state(page)).toEqual(before);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBe(0);
    expect(errors.consoleErrors).toEqual([]);
    expect(errors.pageErrors).toEqual([]);
  });
}

test.describe('real 390px touch', () => {
  test.use({ hasTouch: true });
  test('tap on ground moves Rune; outside tap is ignored; hotspot retains navigation', async ({ page }, testInfo) => {
    const errors = collectErrors(page);
    await boot(page, 390);
    let current = await state(page, 0, true);
    await clickGround(page, { x: 455, y: 1024 }, true);
    current = await state(page);
    expect(current.command.movementSource).toBe('user');
    await expectPointerTarget(page, current.command.target, { x: 455, y: 1024 });
    await page.screenshot({ path: `e2e/screenshots/rune-world-actor-phase2a-390-tapped-${testInfo.project.name}.png`, fullPage: true });
    await clickGround(page, { x: 700, y: 950 }, true);
    expect((await state(page)).command).toEqual(current.command);
    current = await state(page, 125);
    expect(current.actor.motion).toBe('walking');
    await page.screenshot({ path: `e2e/screenshots/rune-world-actor-phase2a-390-walking-${testInfo.project.name}.png`, fullPage: true });
    const reached = await arrive(page, 125);
    expect(reached.current.actor.motion).toBe('idle');
    await page.screenshot({ path: `e2e/screenshots/rune-world-actor-phase2a-390-arrival-${testInfo.project.name}.png`, fullPage: true });
    await page.locator('[data-module-id="chat"]').tap();
    await expect(page).toHaveURL(/\/chat$/);
    await expect(page.getByTestId('rune-world-actor')).toHaveCount(0);
    expect(await page.evaluate(() => '__runeActorHarness' in window)).toBe(false);
    await page.goto('/?runeActorHarness=1');
    await prepareInteractiveApp(page);
    await expect(page.getByTestId('rune-world-actor')).toHaveCount(1);
    expect((await state(page)).command).toEqual({ movementSource: 'wander', target: null });
    expect(errors.consoleErrors).toEqual([]);
    expect(errors.pageErrors).toEqual([]);
  });
});

test('normal Home schedules user arrival then returns to autonomous wander', async ({ page }) => {
  const errors = collectErrors(page);
  await page.setViewportSize({ width: 390, height: 844 });
  await unlockWithDefaults(page);
  await page.clock.install();
  await page.goto('/');
  await prepareInteractiveApp(page);
  await expect(page.getByTestId('rune-pixel-world')).toHaveAttribute('data-art-state', 'available');
  await page.locator('.app-main').evaluate((node) => { node.scrollTop = node.scrollHeight; });
  const actor = page.getByTestId('rune-world-actor');
  await expect(actor).toBeInViewport();
  await page.clock.runFor(50);
  await clickGround(page, { x: 455, y: 1024 });
  await expect(actor).toHaveAttribute('data-motion', 'walking');
  await page.evaluate(() => {
    const element = document.querySelector('[data-testid="rune-world-actor"]')!;
    const observed = (window as Window & { __runeCommandMotion?: string[] });
    observed.__runeCommandMotion = [element.getAttribute('data-motion')!];
    new MutationObserver(() => observed.__runeCommandMotion!.push(element.getAttribute('data-motion')!))
      .observe(element, { attributes: true, attributeFilter: ['data-motion'] });
  });
  await page.clock.runFor(1000);
  await expect(actor).toHaveAttribute('data-motion', 'idle');
  await page.clock.runFor(6000);
  const observed = await page.evaluate(() => (window as Window & { __runeCommandMotion?: string[] }).__runeCommandMotion!);
  expect(observed).toContain('idle');
  expect(observed.slice(observed.indexOf('idle') + 1)).toContain('walking');
  expect(errors.consoleErrors).toEqual([]);
  expect(errors.pageErrors).toEqual([]);
});
