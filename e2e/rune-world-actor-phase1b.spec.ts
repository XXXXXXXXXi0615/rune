import { expect, test, type Page } from '@playwright/test';
import { collectErrors, prepareInteractiveApp, unlockWithDefaults } from './helpers/unlock';

type Snapshot = { worldX: number; worldY: number; facing: string; motion: string; animationFrame: number };
type Harness = { setMovement: (x: number, y: number) => void; stop: () => void; step: (ms: number) => void; getSnapshot: () => Snapshot };

async function boot(page: Page, width = 390) {
  await page.setViewportSize({ width, height: width === 1440 ? 900 : width === 360 ? 800 : width === 390 ? 844 : 932 });
  await unlockWithDefaults(page);
  await page.goto('/?runeActorHarness=1');
  await prepareInteractiveApp(page);
  await expect(page.getByTestId('rune-pixel-world')).toHaveAttribute('data-art-state', 'available');
  await expect(page.getByTestId('rune-world-actor').locator('img')).toHaveJSProperty('naturalWidth', 2688);
}

async function drive(page: Page, action: 'move' | 'step' | 'stop', x = 0, y = 0) {
  return page.evaluate(({ action, x, y }) => {
    const harness = (window as Window & { __runeActorHarness?: Harness }).__runeActorHarness!;
    if (action === 'move') harness.setMovement(x, y);
    if (action === 'step') harness.step(x);
    if (action === 'stop') harness.stop();
    return harness.getSnapshot();
  }, { action, x, y });
}

test('four walk sheets, 8 FPS frames, and last-facing idle return', async ({ page }, testInfo) => {
  const errors = collectErrors(page);
  await boot(page, 1440);
  const actor = page.getByTestId('rune-world-actor');
  await expect(actor).toHaveAttribute('data-facing', 'down');
  await expect(actor).toHaveAttribute('data-motion', 'idle');
  for (const [facing, x, y] of [['right', 1, 0], ['left', -1, 0], ['up', 0, -1], ['down', 0, 1]] as const) {
    const before = await actor.boundingBox();
    await drive(page, 'move', x, y);
    await expect(actor).toHaveAttribute('data-facing', facing);
    await expect(actor).toHaveAttribute('data-sprite-kind', 'walk');
    await expect(actor.locator('img')).toHaveAttribute('src', new RegExp(`walk-${facing}-4f\\.runtime\\.png$`));
    await expect(actor.locator('img')).toHaveJSProperty('naturalWidth', 2688);
    const switched = await actor.boundingBox();
    expect(Math.abs(switched!.x - before!.x)).toBeLessThan(0.1);
    expect(Math.abs(switched!.y - before!.y)).toBeLessThan(0.1);
    expect(switched!.width).toBeCloseTo(before!.width, 2);
    expect(switched!.height).toBeCloseTo(before!.height, 2);
    for (const frame of [1, 2, 3, 0]) {
      await drive(page, 'step', 125);
      await expect(actor).toHaveAttribute('data-frame', String(frame));
      const frameBox = await actor.boundingBox();
      expect(frameBox!.width).toBeCloseTo(switched!.width, 2);
      expect(frameBox!.height).toBeCloseTo(switched!.height, 2);
      const crop = await actor.evaluate((node) => {
        const wrapper = node.getBoundingClientRect();
        const sheet = node.querySelector('img')!.getBoundingClientRect();
        return { overflow: getComputedStyle(node).overflow, sheetWidthRatio: sheet.width / wrapper.width };
      });
      expect(crop.overflow).toBe('hidden');
      expect(crop.sheetWidthRatio).toBeCloseTo(4, 2);
      if (frame === 2) {
        const chatHotspot = page.locator('[data-module-id="chat"]');
        await chatHotspot.focus();
        await expect(actor).toHaveAttribute('data-frame', '2');
        await chatHotspot.evaluate((node) => (node as HTMLElement).blur());
        await expect(actor).toHaveAttribute('data-frame', '2');
      }
    }
    if (facing === 'right' || facing === 'up') {
      await page.locator('.app-main').evaluate((node) => { node.scrollTop = node.scrollHeight; });
      await page.screenshot({ path: `e2e/screenshots/rune-world-actor-phase1b-walk-${facing}-1440-${testInfo.project.name}.png`, fullPage: true });
    }
    await drive(page, 'stop');
    await expect(actor).toHaveAttribute('data-motion', 'idle');
    await expect(actor).toHaveAttribute('data-facing', facing);
    await expect(actor).toHaveAttribute('data-sprite-kind', 'idle');
    await expect(actor.locator('img')).toHaveAttribute('src', /idle-4dir\.runtime\.png$/);
    const idleOffset = await actor.evaluate((node) => (node as HTMLElement).style.getPropertyValue('--actor-frame-offset'));
    expect(idleOffset).toBe(`${-['down', 'up', 'left', 'right'].indexOf(facing) * 100}%`);
    await page.locator('.app-main').evaluate((node) => { node.scrollTop = node.scrollHeight; });
    await page.screenshot({ path: `e2e/screenshots/rune-world-actor-phase1b-idle-${facing}-1440-${testInfo.project.name}.png`, fullPage: true });
  }
  expect(errors.consoleErrors).toEqual([]);
  expect(errors.pageErrors).toEqual([]);
});

for (const width of [360, 390, 430, 1440]) {
  test(`${width}px moving actor keeps map-local position across resize and scroll`, async ({ page }, testInfo) => {
    const errors = collectErrors(page);
    await boot(page, width);
    const actor = page.getByTestId('rune-world-actor');
    await drive(page, 'move', 1, 0);
    const moving = await drive(page, 'step', 250);
    await expect(actor).toHaveAttribute('data-frame', '2');
    expect(moving.worldX).toBe(500);
    const geometry = async () => actor.evaluate((node) => {
      const viewport = document.querySelector<HTMLElement>('.rune-pixel-world__viewport')!.getBoundingClientRect();
      const box = node.getBoundingClientRect();
      return {
        x: (box.left + box.width * .488095 - viewport.left) / viewport.width,
        y: (box.top + box.height * .903646 - viewport.top) / viewport.height,
        width: box.width,
        height: box.height,
        overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
        pointerEvents: getComputedStyle(node).pointerEvents,
      };
    });
    const before = await geometry();
    expect(Math.abs(before.x - moving.worldX / 941)).toBeLessThan(.002);
    expect(Math.abs(before.y - moving.worldY / 1672)).toBeLessThan(.002);
    expect(before.pointerEvents).toBe('none');
    expect(before.overflow).toBe(0);
    await page.setViewportSize({ width: width === 1440 ? 390 : 1440, height: 900 });
    await page.locator('.app-main').evaluate((node) => { node.scrollTop = node.scrollHeight; });
    const after = await geometry();
    expect(Math.abs(after.x - before.x)).toBeLessThan(.002);
    expect(Math.abs(after.y - before.y)).toBeLessThan(.002);
    await expect(actor).toHaveAttribute('data-frame', '2');
    expect(after.overflow).toBe(0);
    if (width === 390) {
      await page.setViewportSize({ width: 390, height: 844 });
      await page.locator('.app-main').evaluate((node) => { node.scrollTop = node.scrollHeight; });
      await page.screenshot({ path: `e2e/screenshots/rune-world-actor-phase1b-moving-390-${testInfo.project.name}.png`, fullPage: true });
    }
    expect(errors.consoleErrors).toEqual([]);
    expect(errors.pageErrors).toEqual([]);
  });
}

test('right to up switches sheet without moving the wrapper until time advances', async ({ page }) => {
  await boot(page);
  const actor = page.getByTestId('rune-world-actor');
  await drive(page, 'move', 1, 0);
  await drive(page, 'step', 125);
  const before = await actor.boundingBox();
  await drive(page, 'move', 0, -1);
  await expect(actor).toHaveAttribute('data-facing', 'up');
  await expect(actor).toHaveAttribute('data-frame', '0');
  await expect(actor.locator('img')).toHaveAttribute('src', /walk-up-4f\.runtime\.png$/);
  const after = await actor.boundingBox();
  expect(after).toEqual(before);
  await drive(page, 'step', 125);
  await expect(actor).toHaveAttribute('data-frame', '1');
  await drive(page, 'stop');
  await expect(actor).toHaveAttribute('data-facing', 'up');
  await expect(actor).toHaveAttribute('data-sprite-kind', 'idle');
});

test('failed walk sheet falls back to that facing idle without disturbing hotspots', async ({ page }) => {
  await page.route('**/character-rune-walk-right-4f.runtime.png', (route) => route.fulfill({ status: 200, contentType: 'image/png', body: 'invalid image data' }));
  await boot(page);
  await drive(page, 'move', 1, 0);
  const actor = page.getByTestId('rune-world-actor');
  await expect(actor).toHaveAttribute('data-facing', 'right');
  await expect(actor).toHaveAttribute('data-sprite-kind', 'idle');
  await expect(actor.locator('img')).toHaveAttribute('src', /idle-4dir\.runtime\.png$/);
  await expect(page.locator('.rune-world-hotspot')).toHaveCount(6);
  await page.locator('[data-module-id="chat"]').click();
  await expect(page).toHaveURL(/\/chat$/);
});

test('normal Home has no movement harness', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await unlockWithDefaults(page);
  await page.goto('/');
  await prepareInteractiveApp(page);
  await expect(page.getByTestId('rune-world-actor')).toHaveAttribute('data-motion', 'idle');
  expect(await page.evaluate(() => '__runeActorHarness' in window)).toBe(false);
});
