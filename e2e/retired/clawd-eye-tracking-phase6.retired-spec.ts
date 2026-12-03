import { expect, test, type Page } from '@playwright/test';

const SHOTS = 'e2e/screenshots';

async function seed(page: Page) {
  await page.addInitScript(() => {
    sessionStorage.setItem('lunartide_session', 'true');
    sessionStorage.setItem('lunartide_auth_unlocked', 'true');
    localStorage.setItem('lunartide_update_seen_version_v1', '2026.06.15');
    localStorage.setItem('lunartide_data', JSON.stringify({ state: { auth: { authEnabled: false }, profile: { displayName: 'Eye QA' }, memoryEntries: [], activityLogs: [], subscriptions: [], agentTools: [], chatContacts: [], providers: [], conversations: [], messages: [], aiPrompting: { worldBookEntries: [] } }, version: 0 }));
    (window as typeof window & { __eyeUnhandled?: string[] }).__eyeUnhandled = [];
    window.addEventListener('unhandledrejection', (event) => (window as typeof window & { __eyeUnhandled: string[] }).__eyeUnhandled.push(String(event.reason)));
  });
}

async function ready(page: Page) {
  const errors: string[] = [];
  page.on('console', (message) => { if (message.type() === 'error') errors.push(`console:${message.text()}`); });
  page.on('pageerror', (error) => errors.push(`page:${error.message}`));
  await page.goto('/', { waitUntil: 'commit' });
  await expect(page.locator('html')).toHaveAttribute('data-shell-ready', 'true', { timeout: 15_000 });
  const host = page.getByTestId('companion-pet-host');
  await expect(host).toHaveAttribute('data-clawd-eye-capability', 'body-only');
  return { host, pet: page.locator('.companion-pet'), errors };
}

async function moveRelative(page: Page, x: number, y: number) {
  const box = await page.locator('.companion-pet').boundingBox();
  expect(box).not.toBeNull();
  await page.mouse.move(box!.x + box!.width / 2 + x, box!.y + box!.height / 2 + y);
  await page.waitForTimeout(120);
}

async function moveToViewportEdge(page: Page, edge: 'left' | 'right' | 'up') {
  const box = await page.locator('.companion-pet').boundingBox();
  const viewport = page.viewportSize()!;
  await page.mouse.move(edge === 'left' ? 1 : edge === 'right' ? viewport.width - 2 : box!.x + box!.width / 2, edge === 'up' ? 1 : box!.y + box!.height / 2);
  await page.waitForTimeout(120);
}

async function dragTo(page: Page, x: number, y: number) {
  const box = await page.locator('.companion-pet').boundingBox();
  await page.mouse.move(box!.x + 20, box!.y + 20); await page.mouse.down();
  await page.mouse.move(x, y, { steps: 8 }); await page.mouse.up(); await page.waitForTimeout(180);
}

async function expectRuntimeClean(page: Page, errors: string[]) {
  expect(errors).toEqual([]);
  expect(await page.evaluate(() => (window as typeof window & { __eyeUnhandled?: string[] }).__eyeUnhandled ?? [])).toEqual([]);
}

test.beforeEach(async ({ page }) => { await seed(page); await page.emulateMedia({ reducedMotion: 'no-preference' }); });

test('body-only gaze maps around the pet, clamps, resets and composes with runtime', async ({ page }) => {
  const { host, pet, errors } = await ready(page);
  await expect(host).toHaveAttribute('data-clawd-eye-tracking', 'active');
  await moveRelative(page, 0, 0); await expect(pet).toHaveAttribute('data-clawd-gaze-x', '0.000');
  await pet.screenshot({ path: `${SHOTS}/clawd-eyes-center.png` });

  await moveToViewportEdge(page, 'left'); expect(Number(await pet.getAttribute('data-clawd-gaze-x'))).toBeLessThan(0);
  expect(await pet.evaluate((node) => Number.parseFloat(getComputedStyle(node).getPropertyValue('--clawd-body-shift-x')))).toBeLessThan(0);
  await pet.screenshot({ path: `${SHOTS}/clawd-eyes-left.png` });
  await moveToViewportEdge(page, 'right'); expect(Number(await pet.getAttribute('data-clawd-gaze-x'))).toBeGreaterThan(0);
  expect(await pet.evaluate((node) => Number.parseFloat(getComputedStyle(node).getPropertyValue('--clawd-body-shift-x')))).toBeGreaterThan(0);
  expect(Math.abs(Number(await pet.getAttribute('data-clawd-gaze-x')))).toBeLessThanOrEqual(1);
  await pet.screenshot({ path: `${SHOTS}/clawd-eyes-right.png` });
  await moveToViewportEdge(page, 'up'); expect(Number(await pet.getAttribute('data-clawd-gaze-y'))).toBeLessThan(0);
  await pet.screenshot({ path: `${SHOTS}/clawd-eyes-up.png` });

  await page.evaluate(async () => { const bridge = await import('/src/features/clawdRuntime/ClawdAgentEventBridge.ts'); bridge.emitClawdNormalizedEvent({ type: 'session-start', sessionId: 'eyes', timestamp: Date.now() }); bridge.emitClawdNormalizedEvent({ type: 'prompt-submit', sessionId: 'eyes', timestamp: Date.now() }); });
  await expect(host).toHaveAttribute('data-clawd-runtime-state', 'thinking');
  await expect(host).toHaveAttribute('data-clawd-eye-tracking', 'inactive'); await expect(pet).toHaveAttribute('data-clawd-gaze-x', '0.000');
  await page.evaluate(async () => { const bridge = await import('/src/features/clawdRuntime/ClawdAgentEventBridge.ts'); bridge.emitClawdNormalizedEvent({ type: 'session-end', sessionId: 'eyes', timestamp: Date.now() }); });
  await expect(host).toHaveAttribute('data-clawd-eye-tracking', 'active');
  await moveToViewportEdge(page, 'right'); expect(Number(await pet.getAttribute('data-clawd-gaze-x'))).toBeGreaterThan(0);
  await page.locator('html').dispatchEvent('pointerleave', { pointerType: 'mouse' });
  await expect(pet).toHaveAttribute('data-clawd-gaze-x', '0.000');
  await expectRuntimeClean(page, errors);
});

test('held, dragging, sleeping and waking gate tracking', async ({ page }) => {
  await page.clock.install();
  const { host, pet, errors } = await ready(page);
  const box = await pet.boundingBox();
  await page.mouse.move(box!.x + 20, box!.y + 20); await page.mouse.down(); await page.clock.runFor(570);
  await expect(pet).toHaveAttribute('data-clawd-interaction', 'held'); await expect(host).toHaveAttribute('data-clawd-eye-tracking', 'inactive');
  await page.mouse.move(box!.x + 60, box!.y + 60); await expect(pet).toHaveAttribute('data-clawd-interaction', 'dragging'); await expect(host).toHaveAttribute('data-clawd-eye-tracking', 'inactive');
  await page.mouse.up(); await page.clock.runFor(180); await expect(host).toHaveAttribute('data-clawd-eye-tracking', 'active');
  await page.clock.runFor(600_000); await expect(host).toHaveAttribute('data-clawd-rest-state', 'sleeping'); await expect(host).toHaveAttribute('data-clawd-eye-tracking', 'inactive');
  await pet.click(); await expect(host).toHaveAttribute('data-clawd-rest-state', 'waking'); await expect(host).toHaveAttribute('data-clawd-eye-tracking', 'inactive');
  await page.clock.runFor(1_500); await expect(host).toHaveAttribute('data-clawd-rest-state', 'awake'); await expect(host).toHaveAttribute('data-clawd-eye-tracking', 'active');
  await expectRuntimeClean(page, errors);
});

test('collapsed Mini avoids tracking; expanded left and right use actual geometry', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  const { host, pet, errors } = await ready(page);
  await dragTo(page, 5, 430); await expect(host).toHaveAttribute('data-clawd-presentation-mode', 'mini-left'); await expect(host).toHaveAttribute('data-clawd-eye-tracking', 'inactive');
  await page.mouse.move(700, 100); await pet.hover(); await expect(host).toHaveAttribute('data-clawd-mini-expanded', 'true'); await expect(host).toHaveAttribute('data-clawd-eye-tracking', 'active');
  await moveRelative(page, 200, 0); await page.screenshot({ path: `${SHOTS}/clawd-eyes-mini-left.png` });
  await dragTo(page, 1437, 430); await expect(host).toHaveAttribute('data-clawd-presentation-mode', 'mini-right');
  await page.mouse.move(700, 100); await pet.hover(); await expect(host).toHaveAttribute('data-clawd-mini-expanded', 'true'); await expect(host).toHaveAttribute('data-clawd-eye-tracking', 'active');
  await moveRelative(page, -200, 0); await page.screenshot({ path: `${SHOTS}/clawd-eyes-mini-right.png` });
  await expectRuntimeClean(page, errors);
});

test('Reduced Motion fully disables decorative tracking', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  const { host, pet, errors } = await ready(page);
  await expect(host).toHaveAttribute('data-clawd-eye-tracking', 'inactive');
  await moveRelative(page, 300, 0); await expect(pet).toHaveAttribute('data-clawd-gaze-x', '0.000');
  await pet.screenshot({ path: `${SHOTS}/clawd-eyes-reduced-motion.png` });
  await expectRuntimeClean(page, errors);
});

test('rapid pointer input is RAF-coalesced without a persistent loop', async ({ page }) => {
  await page.clock.install();
  const { host, errors } = await ready(page); await expect(host).toHaveAttribute('data-clawd-eye-tracking', 'active');
  await page.evaluate(async () => { const { clawdPointerTracker } = await import('/src/features/clawdEyeTracking/clawdEyeTracking.ts'); clawdPointerTracker.resetStats(); for (let index = 0; index < 600; index += 1) window.dispatchEvent(new PointerEvent('pointermove', { pointerType: 'mouse', clientX: index % innerWidth, clientY: index % innerHeight })); });
  await page.clock.runFor(5_000);
  const stats = await page.evaluate(async () => { const { clawdPointerTracker } = await import('/src/features/clawdEyeTracking/clawdEyeTracking.ts'); return clawdPointerTracker.getStats(); });
  expect(stats.pointerEvents).toBe(600); expect(stats.scheduledFrames).toBe(1); expect(stats.visualUpdates).toBe(1); expect(stats.pendingFrame).toBe(false);
  await expectRuntimeClean(page, errors);
});
