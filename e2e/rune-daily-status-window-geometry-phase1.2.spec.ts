import { expect, test, type Page } from '@playwright/test';
import { collectErrors, expectClean, prepareInteractiveApp, unlockWithDefaults } from './helpers/unlock';

// Archived contract: Phase 2 retires desktop window chrome/geometry and authenticated Companion.
test.skip(true, 'Superseded by daily-status-capsule-phase2.spec.ts; retired desktop window contract.');

const KEY = 'lunartide-daily-tide-window-position';
const seedGeometry = { x: 60, y: 80, width: 680, maxHeight: 500 };

async function boot(page: Page, width: number, height: number) {
  const errors = collectErrors(page);
  const unhandled: string[] = [];
  page.on('unhandledrejection', (error) => unhandled.push(String(error)));
  await unlockWithDefaults(page);
  await page.addInitScript(({ key, geometry }) => localStorage.setItem(key, JSON.stringify(geometry)), { key: KEY, geometry: seedGeometry });
  await page.setViewportSize({ width, height });
  await page.goto('/', { waitUntil: 'commit' });
  await expect(page.locator('#pre-splash')).toHaveCount(0, { timeout: 20_000 });
  await prepareInteractiveApp(page);
  await page.getByTestId('top-utility-main').click();
  await expect(page.locator('.dt-window, .dt-sheet')).toBeVisible();
  return { errors, unhandled };
}

const box = async (page: Page) => {
  const value = await page.locator('.dt-window').boundingBox();
  if (!value) throw new Error('Daily Status desktop window missing');
  return value;
};

async function resetWindow(page: Page) {
  await page.evaluate(({ key, geometry }) => localStorage.setItem(key, JSON.stringify(geometry)), { key: KEY, geometry: seedGeometry });
  await page.reload({ waitUntil: 'commit' });
  await expect(page.locator('#pre-splash')).toHaveCount(0, { timeout: 20_000 });
  await prepareInteractiveApp(page);
  await page.getByTestId('top-utility-main').click();
  await expect(page.locator('.dt-window')).toBeVisible();
}

async function resizeCorner(page: Page, corner: string, dx: number, dy: number) {
  const handle = page.locator(`[data-resize-corner="${corner}"]`);
  const hit = await handle.boundingBox();
  if (!hit) throw new Error(`${corner} handle missing`);
  await page.mouse.move(hit.x + hit.width / 2, hit.y + hit.height / 2);
  await page.mouse.down();
  await expect(page.locator('body')).toHaveClass(/dt-window-resizing/);
  await page.mouse.move(hit.x + hit.width / 2 + dx, hit.y + hit.height / 2 + dy, { steps: 8 });
  await page.mouse.up();
  await expect(page.locator('body')).not.toHaveClass(/dt-window-resizing/);
  await page.waitForTimeout(80);
}

const desktopViewports = [
  { width: 1440, height: 900 },
  { width: 1280, height: 800 },
  { width: 1024, height: 768 },
  { width: 820, height: 700 },
];

for (const viewport of desktopViewports) {
  test(`desktop ${viewport.width}x${viewport.height}: four corners preserve opposite edges and window controls`, async ({ page }) => {
    const runtime = await boot(page, viewport.width, viewport.height);
    const win = page.locator('.dt-window');
    await expect(win.locator('[data-dt-resize]')).toHaveCount(4);
    await expect(win.locator('[data-resize-corner="top-left"]')).toHaveCSS('cursor', 'nwse-resize');
    await expect(win.locator('[data-resize-corner="top-right"]')).toHaveCSS('cursor', 'nesw-resize');
    await expect(win.locator('[data-resize-corner="bottom-left"]')).toHaveCSS('cursor', 'nesw-resize');
    await expect(win.locator('[data-resize-corner="bottom-right"]')).toHaveCSS('cursor', 'nwse-resize');

    for (const contract of [
      { corner: 'bottom-right', dx: 36, dy: 28, fixed: ['x', 'y'] as const },
      { corner: 'bottom-left', dx: -36, dy: 28, fixed: ['right', 'y'] as const },
      { corner: 'top-right', dx: 36, dy: -28, fixed: ['x', 'bottom'] as const },
      { corner: 'top-left', dx: -36, dy: -28, fixed: ['right', 'bottom'] as const },
    ]) {
      await resetWindow(page);
      const before = await box(page);
      await resizeCorner(page, contract.corner, contract.dx, contract.dy);
      const after = await box(page);
      const edge = (value: typeof before, key: 'x' | 'y' | 'right' | 'bottom') => key === 'right' ? value.x + value.width : key === 'bottom' ? value.y + value.height : value[key];
      for (const fixed of contract.fixed) expect(Math.abs(edge(after, fixed) - edge(before, fixed)), `${contract.corner} keeps ${fixed}`).toBeLessThanOrEqual(2);
      expect(after.width).toBeGreaterThan(before.width + 20);
      expect(after.height).toBeGreaterThan(before.height + 15);
      expect(after.x).toBeGreaterThanOrEqual(11);
      expect(after.y).toBeGreaterThanOrEqual(11);
      expect(after.x + after.width).toBeLessThanOrEqual(viewport.width - 11);
      expect(after.y + after.height).toBeLessThanOrEqual(viewport.height - 11);
    }

    const lights = win.locator('.dt-light');
    await lights.nth(1).click();
    await expect(win.locator('[data-dt-resize]')).toHaveCount(0);
    await lights.nth(1).click();
    await expect(win.locator('[data-dt-resize]')).toHaveCount(4);
    await lights.nth(2).click();
    await expect(win.locator('[data-dt-resize]')).toHaveCount(0);
    await lights.nth(2).click();
    await expect(win.locator('[data-dt-resize]')).toHaveCount(4);

    const moved = await box(page);
    await page.mouse.move(moved.x + moved.width / 2, moved.y + 25);
    await page.mouse.down();
    await page.mouse.move(moved.x + moved.width / 2 + 20, moved.y + 35, { steps: 4 });
    await page.mouse.up();
    await expect.poll(async () => (await box(page)).x).toBeGreaterThan(moved.x + 10);

    const afterDrag = await box(page);
    await resizeCorner(page, 'bottom-right', 24, 20);
    const afterResizeFollowingDrag = await box(page);
    expect(afterResizeFollowingDrag.x).toBeCloseTo(afterDrag.x, 0);
    expect(afterResizeFollowingDrag.y).toBeCloseTo(afterDrag.y, 0);
    expect(afterResizeFollowingDrag.width).toBeGreaterThan(afterDrag.width + 12);

    for (const label of ['報備', '飲水', '使用']) {
      await win.getByRole('button', { name: label, exact: true }).first().click();
      await expect(win).toBeVisible();
    }
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
    expect(runtime.unhandled).toEqual([]);
    expectClean(runtime.errors.pageErrors, runtime.errors.consoleErrors);
  });
}

test('desktop resize clamps extremes and cancellation restores the pointer-down snapshot', async ({ page }) => {
  const runtime = await boot(page, 820, 700);

  await resizeCorner(page, 'bottom-right', -900, -900);
  let current = await box(page);
  expect(current.width).toBeGreaterThanOrEqual(579);
  expect(current.height).toBeGreaterThanOrEqual(419);
  const body = page.locator('.dt-window .dt-dock-body');
  await expect(body).toHaveCSS('overflow-y', 'auto');
  const scrollContract = await body.evaluate((node) => {
    const before = node.scrollTop;
    node.scrollTop = node.scrollHeight;
    return { before, after: node.scrollTop, clientHeight: node.clientHeight, scrollHeight: node.scrollHeight };
  });
  expect(scrollContract.scrollHeight).toBeGreaterThan(scrollContract.clientHeight);
  expect(scrollContract.after).toBeGreaterThan(scrollContract.before);

  await resizeCorner(page, 'bottom-right', 900, 900);
  current = await box(page);
  expect(current.x + current.width).toBeLessThanOrEqual(809);
  expect(current.y + current.height).toBeLessThanOrEqual(689);

  await resetWindow(page);
  const beforeEscape = await box(page);
  const topLeft = page.locator('[data-resize-corner="top-left"]');
  const hit = await topLeft.boundingBox();
  if (!hit) throw new Error('top-left handle missing');
  await page.mouse.move(hit.x + hit.width / 2, hit.y + hit.height / 2);
  await page.mouse.down();
  await page.mouse.move(hit.x - 30, hit.y - 24, { steps: 4 });
  await page.keyboard.press('Escape');
  await page.mouse.up();
  await expect.poll(async () => await box(page)).toEqual(beforeEscape);
  await expect(page.locator('.dt-window')).toBeVisible();

  const bottomLeft = page.locator('[data-resize-corner="bottom-left"]');
  const bottomLeftHit = await bottomLeft.boundingBox();
  if (!bottomLeftHit) throw new Error('bottom-left handle missing');
  await page.mouse.move(bottomLeftHit.x + bottomLeftHit.width / 2, bottomLeftHit.y + bottomLeftHit.height / 2);
  await page.mouse.down();
  await page.mouse.move(bottomLeftHit.x - 26, bottomLeftHit.y + bottomLeftHit.height + 20, { steps: 4 });
  await bottomLeft.dispatchEvent('pointercancel', { pointerId: 1 });
  await page.mouse.up();
  await expect.poll(async () => await box(page)).toEqual(beforeEscape);

  expect(runtime.unhandled).toEqual([]);
  expectClean(runtime.errors.pageErrors, runtime.errors.consoleErrors);
});

test('desktop close and reopen preserves the canonical resized geometry', async ({ page }) => {
  const runtime = await boot(page, 1280, 800);
  await resizeCorner(page, 'top-left', -32, -24);
  const resized = await box(page);
  await page.locator('.dt-light--close').click();
  await expect(page.locator('.dt-window')).toHaveCount(0);
  await page.getByTestId('top-utility-main').click();
  await expect(page.locator('.dt-window')).toBeVisible();
  const reopened = await box(page);
  for (const key of ['x', 'y', 'width', 'height'] as const) {
    expect(Math.abs(reopened[key] - resized[key]), `reopen preserves ${key}`).toBeLessThanOrEqual(2);
  }
  expect(runtime.unhandled).toEqual([]);
  expectClean(runtime.errors.pageErrors, runtime.errors.consoleErrors);
});

for (const viewport of [{ width: 430, height: 932 }, { width: 390, height: 844 }, { width: 360, height: 800 }]) {
  test(`mobile ${viewport.width}x${viewport.height}: frozen bottom sheet has no corner handles`, async ({ page }) => {
    const runtime = await boot(page, viewport.width, viewport.height);
    await expect(page.locator('.dt-sheet')).toBeVisible();
    await expect(page.locator('.dt-window')).toHaveCount(0);
    await expect(page.locator('[data-dt-resize]')).toHaveCount(0);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
    expect(runtime.unhandled).toEqual([]);
    expectClean(runtime.errors.pageErrors, runtime.errors.consoleErrors);
  });
}
