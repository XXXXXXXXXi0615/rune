import { expect, test, type Page } from '@playwright/test';
import { isInRuneWanderZone, RUNE_WANDER_ZONE } from '../src/features/home/runeWorldActorRuntime';
import { collectErrors, prepareInteractiveApp, unlockWithDefaults } from './helpers/unlock';

type State = {
  actor: { worldX: number; worldY: number; facing: string; motion: string; animationFrame: number };
  wander: { wanderPhase: 'idle' | 'walking'; wanderTarget: { x: number; y: number } | null; idleUntil: number };
};
type Harness = {
  startWander: (now: number) => void;
  advanceWander: (now: number) => void;
  getSnapshot: () => State['actor'];
  getWanderSnapshot: () => State['wander'];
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

async function advance(page: Page, now: number, start = false): Promise<State> {
  return page.evaluate(({ now, start }) => {
    const harness = (window as Window & { __runeActorHarness?: Harness }).__runeActorHarness!;
    if (start) harness.startWander(now);
    else harness.advanceWander(now);
    return { actor: harness.getSnapshot(), wander: harness.getWanderSnapshot() };
  }, { now, start });
}

async function screenshot(page: Page, name: string, browser: string) {
  await page.screenshot({ path: `e2e/screenshots/rune-world-actor-phase1c-${name}-${browser}.png`, fullPage: true });
}

for (const width of [1440, 390]) {
  test(`${width}px deterministic two-cycle wander stays on road`, async ({ page }, testInfo) => {
    const errors = collectErrors(page);
    await boot(page, width);
    const actor = page.getByTestId('rune-world-actor');
    let state = await advance(page, 0, true);
    expect(state.actor.motion).toBe('idle');
    expect(state.wander.idleUntil).toBeGreaterThanOrEqual(2000);
    expect(state.wander.idleUntil).toBeLessThanOrEqual(5000);
    await screenshot(page, width === 1440 ? 'desktop-idle' : '390-idle', testInfo.project.name);

    for (let cycle = 0; cycle < 2; cycle += 1) {
      const until = state.wander.idleUntil;
      state = await advance(page, until - 1);
      expect(state.wander.wanderPhase).toBe('idle');
      state = await advance(page, until);
      expect(state.wander.wanderPhase).toBe('walking');
      expect(state.wander.wanderTarget).not.toBeNull();
      expect(isInRuneWanderZone(state.wander.wanderTarget!)).toBe(true);
      const target = state.wander.wanderTarget!;
      const distance = Math.hypot(target.x - state.actor.worldX, target.y - state.actor.worldY);
      expect(distance).toBeGreaterThanOrEqual(14);
      expect(distance).toBeLessThanOrEqual(32);
      const facing = state.actor.facing;
      await expect(actor).toHaveAttribute('data-sprite-kind', 'walk');
      await expect(actor.locator('img')).toHaveAttribute('src', new RegExp(`walk-${facing}-4f\\.runtime\\.png$`));

      let tick = until;
      let midShot = false;
      for (let i = 0; i < 50 && state.wander.wanderPhase === 'walking'; i += 1) {
        tick += 16;
        state = await advance(page, tick);
        expect(isInRuneWanderZone({ x: state.actor.worldX, y: state.actor.worldY })).toBe(true);
        if (!midShot && i >= 8 && cycle === 0) {
          await screenshot(page, width === 1440 ? 'desktop-midwalk' : '390-wandering', testInfo.project.name);
          midShot = true;
        }
      }
      expect(state.wander.wanderPhase).toBe('idle');
      expect(state.wander.wanderTarget).toBeNull();
      expect(state.actor.motion).toBe('idle');
      expect(state.actor.facing).toBe(facing);
      expect(state.actor.worldX).toBeCloseTo(target.x, 5);
      expect(state.actor.worldY).toBeCloseTo(target.y, 5);
      expect(state.wander.idleUntil - tick).toBeGreaterThanOrEqual(2000);
      expect(state.wander.idleUntil - tick).toBeLessThanOrEqual(5000);
      if (width === 1440 && cycle === 1) await screenshot(page, 'desktop-second-position', testInfo.project.name);
    }
    expect(await actor.evaluate((node) => getComputedStyle(node).pointerEvents)).toBe('none');
    expect(errors.consoleErrors).toEqual([]);
    expect(errors.pageErrors).toEqual([]);
  });
}

test('resize preserves world state and target at every viewport width', async ({ page }) => {
  const errors = collectErrors(page);
  await boot(page, 1440);
  let state = await advance(page, 0, true);
  const firstMoveAt = state.wander.idleUntil;
  state = await advance(page, firstMoveAt);
  state = await advance(page, firstMoveAt + 125);
  const before = state;
  for (const width of [360, 390, 430, 1440]) {
    await page.setViewportSize({ width, height: width === 1440 ? 900 : 844 });
    await page.locator('.app-main').evaluate((node) => { node.scrollTop = node.scrollHeight; });
    const next = await page.evaluate(() => {
      const harness = (window as Window & { __runeActorHarness?: Harness }).__runeActorHarness!;
      const actor = document.querySelector<HTMLElement>('[data-testid="rune-world-actor"]')!;
      const viewport = document.querySelector<HTMLElement>('.rune-pixel-world__viewport')!;
      const rect = actor.getBoundingClientRect();
      const world = viewport.getBoundingClientRect();
      return {
        state: { actor: harness.getSnapshot(), wander: harness.getWanderSnapshot() },
        x: (rect.left + rect.width * .488095 - world.left) / world.width,
        y: (rect.top + rect.height * .903646 - world.top) / world.height,
        overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
      };
    });
    expect(next.state).toEqual(before);
    expect(next.x).toBeCloseTo(before.actor.worldX / 941, 2);
    expect(next.y).toBeCloseTo(before.actor.worldY / 1672, 2);
    expect(next.overflow).toBe(0);
  }
  expect(errors.consoleErrors).toEqual([]);
  expect(errors.pageErrors).toEqual([]);
});

test('route cleanup and return make one fresh actor and no test runtime leak', async ({ page }) => {
  const errors = collectErrors(page);
  await boot(page, 390);
  const actor = page.getByTestId('rune-world-actor');
  let state = await advance(page, 0, true);
  state = await advance(page, state.wander.idleUntil);
  expect(state.wander.wanderPhase).toBe('walking');
  await page.locator('[data-module-id="chat"]').click();
  await expect(page).toHaveURL(/\/chat$/);
  await expect(actor).toHaveCount(0);
  expect(await page.evaluate(() => '__runeActorHarness' in window)).toBe(false);
  await page.goto('/?runeActorHarness=1');
  await prepareInteractiveApp(page);
  await expect(actor).toHaveCount(1);
  const returned = await page.evaluate(() => {
    const harness = (window as Window & { __runeActorHarness?: Harness }).__runeActorHarness!;
    return { actor: harness.getSnapshot(), wander: harness.getWanderSnapshot() };
  });
  expect(returned.actor.worldX).toBe(480);
  expect(returned.actor.worldY).toBe(1020);
  expect(returned.actor.motion).toBe('idle');
  expect(returned.wander.wanderTarget).toBeNull();
  expect(errors.consoleErrors).toEqual([]);
  expect(errors.pageErrors).toEqual([]);
});

test('debug-only zone overlay documents safe convex road area', async ({ page }, testInfo) => {
  await boot(page, 1440);
  await page.evaluate((points) => {
    const viewport = document.querySelector<HTMLElement>('.rune-pixel-world__viewport')!;
    const overlay = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    overlay.setAttribute('viewBox', '0 0 941 1672');
    overlay.setAttribute('preserveAspectRatio', 'none');
    overlay.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;pointer-events:none;z-index:20';
    const polygon = document.createElementNS('http://www.w3.org/2000/svg', 'polygon');
    polygon.setAttribute('points', points.map((point) => `${point.x},${point.y}`).join(' '));
    polygon.setAttribute('fill', 'rgba(26,255,170,.22)');
    polygon.setAttribute('stroke', '#00ffaa');
    polygon.setAttribute('stroke-width', '3');
    overlay.append(polygon);
    viewport.append(overlay);
  }, RUNE_WANDER_ZONE.map((point) => ({ ...point })));
  await screenshot(page, 'zone-debug', testInfo.project.name);
});

test('normal Home autonomously walks, pauses off-route, and remounts once', async ({ page }) => {
  const errors = collectErrors(page);
  await page.setViewportSize({ width: 390, height: 844 });
  await unlockWithDefaults(page);
  await page.clock.install();
  await page.goto('/');
  await prepareInteractiveApp(page);
  await expect(page.getByTestId('rune-pixel-world')).toHaveAttribute('data-art-state', 'available');
  expect(await page.evaluate(() => '__runeActorHarness' in window)).toBe(false);
  await page.locator('.app-main').evaluate((node) => { node.scrollTop = node.scrollHeight; });
  await expect(page.getByTestId('rune-world-actor')).toBeInViewport();
  await page.evaluate(() => {
    const actor = document.querySelector('[data-testid="rune-world-actor"]')!;
    (window as Window & { __runeWanderObserved?: string[] }).__runeWanderObserved = [actor.getAttribute('data-motion')!];
    const observer = new MutationObserver(() => {
      (window as Window & { __runeWanderObserved?: string[] }).__runeWanderObserved!.push(actor.getAttribute('data-motion')!);
    });
    observer.observe(actor, { attributes: true, attributeFilter: ['data-motion'] });
  });
  await page.clock.runFor(8000);
  const observed = await page.evaluate(() => (window as Window & { __runeWanderObserved?: string[] }).__runeWanderObserved!);
  expect(observed).toContain('walking');
  expect(observed.slice(observed.indexOf('walking') + 1)).toContain('idle');
  await page.locator('[data-module-id="chat"]').click();
  await expect(page.getByTestId('rune-world-actor')).toHaveCount(0);
  await page.goto('/');
  await prepareInteractiveApp(page);
  await expect(page.getByTestId('rune-world-actor')).toHaveCount(1);
  expect(errors.consoleErrors).toEqual([]);
  expect(errors.pageErrors).toEqual([]);
});
