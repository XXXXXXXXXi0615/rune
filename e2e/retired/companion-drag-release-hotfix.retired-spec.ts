import { expect, test, type Page } from '@playwright/test';
import { companionHitPoint } from './helpers/companion';
import { unlockWithDefaults } from './helpers/unlock';

type RoutePosition = { x?: number; y?: number };
type ReleaseWrite = { routeKey: string; position: RoutePosition | null };
type ProbeWindow = Window & { __companionReleaseWrites?: ReleaseWrite[]; __companionUnhandled?: string[] };

const runtimeErrors = new WeakMap<Page, string[]>();

test.beforeEach(async ({ page }) => {
  const errors: string[] = [];
  runtimeErrors.set(page, errors);
  page.on('console', (message) => { if (message.type() === 'error' && !/ERR_(FAILED|CONNECTION_CLOSED)/.test(message.text())) errors.push(`console.error:${message.text()}`); });
  page.on('pageerror', (error) => errors.push(`pageerror:${error.message}`));
  await page.addInitScript(() => {
    const probe = window as ProbeWindow;
    probe.__companionReleaseWrites = [];
    probe.__companionUnhandled = [];
    window.addEventListener('unhandledrejection', (event) => probe.__companionUnhandled?.push(String(event.reason)));
    const nativeSetItem = Storage.prototype.setItem;
    Storage.prototype.setItem = function setItem(key, value) {
      if (key === 'lunartide-companion-pet-v1') {
        try {
          const routePresentation = JSON.parse(value)?.state?.preferences?.routePresentation ?? {};
          const routeKey = window.location.pathname.replace(/\/+$/, '') || '/';
          probe.__companionReleaseWrites?.push({ routeKey, position: routePresentation[routeKey] ?? null });
        } catch {
          probe.__companionReleaseWrites?.push({ routeKey: window.location.pathname, position: null });
        }
      }
      return nativeSetItem.call(this, key, value);
    };
  });
  await page.route('**/*', (route) => /fonts\.(googleapis|gstatic)\.com/.test(route.request().url()) ? route.abort() : route.continue());
  await unlockWithDefaults(page);
});

test.afterEach(async ({ page }) => {
  expect(runtimeErrors.get(page)).toEqual([]);
  expect(await page.evaluate(() => (window as ProbeWindow).__companionUnhandled ?? [])).toEqual([]);
});

async function ready(page: Page, route: string) {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(route, { waitUntil: 'commit' });
  await expect(page.locator('#pre-splash')).toHaveCount(0, { timeout: 15_000 });
  const host = page.getByTestId('companion-pet-host');
  await expect(host).toBeVisible();
  await expect(host).toHaveAttribute('data-companion-mode', 'manual-only');
  await expect(host).toHaveAttribute('data-timer-owner', 'none');
  await page.waitForTimeout(100);
  await page.evaluate(() => { (window as ProbeWindow).__companionReleaseWrites = []; });
}

async function persistedPosition(page: Page, routeKey: string): Promise<RoutePosition | null> {
  return page.evaluate((key) => {
    const raw = localStorage.getItem('lunartide-companion-pet-v1');
    return raw ? JSON.parse(raw)?.state?.preferences?.routePresentation?.[key] ?? null : null;
  }, routeKey);
}

async function dragBy(page: Page, dx: number, dy: number, end: 'up' | 'cancel' = 'up') {
  // C1: the drag starts on the painted character (hit region), not the box centre.
  const pet = page.locator('.companion-pet');
  const start = await companionHitPoint(page);
  const finish = { x: start.x + dx, y: start.y + dy };
  await page.mouse.move(start.x, start.y);
  await page.mouse.down();
  await expect(pet).toHaveClass(/is-dragging/);
  await page.mouse.move(finish.x, finish.y, { steps: 6 });
  if (end === 'cancel') {
    await page.evaluate(({ x, y }) => window.dispatchEvent(new PointerEvent('pointercancel', {
      bubbles: true, cancelable: true, pointerId: 1, pointerType: 'mouse', button: 0, buttons: 0, clientX: x, clientY: y,
    })), finish);
    await page.mouse.up();
  } else {
    await page.mouse.up();
  }
  await expect(pet).not.toHaveClass(/is-dragging/);
}

/**
 * Distinct persisted positions the route reached in the measured window, minus
 * the position it started from. Unrelated store ticks also persist this key while
 * merely re-recording the current position, so the contract under test is "the
 * gesture reached exactly one new position" — never a raw write count.
 */
async function newPositionsSince(page: Page, routeKey: string, beforePosition: RoutePosition | null) {
  return page.evaluate(({ key, before }) => {
    const encodedBefore = JSON.stringify(before ?? null);
    const values = new Set<string>();
    for (const write of (window as ProbeWindow).__companionReleaseWrites ?? []) {
      if (write.routeKey !== key || write.position === null) continue;
      const encoded = JSON.stringify(write.position);
      if (encoded !== encodedBefore) values.add(encoded);
    }
    return [...values];
  }, { key: routeKey, before: beforePosition });
}

test('rapid release, pointercancel and repeated drags finalize exactly once', async ({ page }) => {
  await ready(page, '/');

  for (const [dx, dy, end] of [[-20, -18, 'up'], [24, -12, 'up'], [-16, 20, 'cancel']] as const) {
    const before = await persistedPosition(page, '/');
    await page.evaluate(() => { (window as ProbeWindow).__companionReleaseWrites = []; });
    await dragBy(page, dx, dy, end);
    await expect.poll(() => persistedPosition(page, '/')).not.toEqual(before);
    await page.waitForTimeout(60);
    const reached = await newPositionsSince(page, '/', before);
    expect(reached, 'the gesture must reach exactly one new position').toHaveLength(1);
    expect(await persistedPosition(page, '/'), 'the persisted position must be the reached one').toEqual(JSON.parse(reached[0]));
  }
});

for (const route of ['/chat', '/stash'] as const) {
  test(`${route} release remains route-scoped and reload-safe`, async ({ page }) => {
    await ready(page, route);
    const before = await persistedPosition(page, route);
    await page.evaluate(() => { (window as ProbeWindow).__companionReleaseWrites = []; });
    await dragBy(page, -20, -18);
    const saved = await persistedPosition(page, route);
    expect(saved).toMatchObject({ x: expect.any(Number), y: expect.any(Number) });
    await page.waitForTimeout(60);
    const reached = await newPositionsSince(page, route, before);
    expect(reached, 'the gesture must reach exactly one new position').toHaveLength(1);
    expect(reached[0], 'the persisted position must be the reached one').toBe(JSON.stringify(saved));

    await page.goto('/', { waitUntil: 'commit' });
    await expect(page.getByTestId('companion-pet-host')).toBeVisible();
    expect(await persistedPosition(page, route)).toEqual(saved);

    await page.goto(route, { waitUntil: 'commit' });
    await expect(page.locator('#pre-splash')).toHaveCount(0, { timeout: 15_000 });
    const host = page.getByTestId('companion-pet-host');
    await expect(host).toHaveAttribute('data-companion-position-x', saved!.x!.toFixed(4));
    await expect(host).toHaveAttribute('data-companion-position-y', saved!.y!.toFixed(4));
    await page.reload({ waitUntil: 'commit' });
    await expect(page.locator('#pre-splash')).toHaveCount(0, { timeout: 15_000 });
    await expect(host).toHaveAttribute('data-companion-position-x', saved!.x!.toFixed(4));
    await expect(host).toHaveAttribute('data-companion-position-y', saved!.y!.toFixed(4));
  });
}
