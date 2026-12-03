import { expect, test, type Page } from '@playwright/test';

async function seed(page: Page) {
  await page.addInitScript(() => {
    sessionStorage.setItem('lunartide_session', 'true'); sessionStorage.setItem('lunartide_auth_unlocked', 'true'); localStorage.setItem('lunartide_update_seen_version_v1', '2026.06.15');
    localStorage.setItem('lunartide_data', JSON.stringify({ state: { auth: { authEnabled: false }, profile: { displayName: 'Grab QA' }, memoryEntries: [], activityLogs: [], subscriptions: [], agentTools: [], chatContacts: [], providers: [], conversations: [], messages: [], aiPrompting: { worldBookEntries: [] } }, version: 0 }));
    (window as typeof window & { __grabUnhandled?: string[] }).__grabUnhandled = []; addEventListener('unhandledrejection', (event) => (window as typeof window & { __grabUnhandled: string[] }).__grabUnhandled.push(String(event.reason)));
  });
}

async function ready(page: Page) {
  const errors: string[] = []; page.on('console', (message) => { if (message.type() === 'error') errors.push(message.text()); }); page.on('pageerror', (error) => errors.push(error.message));
  await page.goto('/', { waitUntil: 'commit' }); await expect(page.locator('html')).toHaveAttribute('data-shell-ready', 'true', { timeout: 15_000 });
  return { host: page.getByTestId('companion-pet-host'), pet: page.getByRole('button', { name: /月潮陪伴寵物/ }), errors };
}

async function point(page: Page) { const box = await page.getByRole('button', { name: /月潮陪伴寵物/ }).boundingBox(); if (!box) throw new Error('CLAWD box unavailable'); return { x: box.x + box.width / 2, y: box.y + box.height / 2 }; }
async function emit(page: Page, event: Record<string, unknown>) { await page.evaluate(async (value) => { const bridge = await import('/src/features/clawdRuntime/ClawdAgentEventBridge.ts'); bridge.emitClawdNormalizedEvent(value as never); }, event); }
async function clean(page: Page, errors: string[]) { expect(errors).toEqual([]); expect(await page.evaluate(() => (window as typeof window & { __grabUnhandled?: string[] }).__grabUnhandled ?? [])).toEqual([]); }
async function perch(page: Page) { const clock = await page.locator('[data-pet-perch-surface="home-flow-clock"]').boundingBox(); const petBox = await page.getByRole('button', { name: /月潮陪伴寵物/ }).boundingBox(); if (!clock || !petBox) throw new Error('perch geometry unavailable'); const start = { x: petBox.x + petBox.width / 2, y: petBox.y + petBox.height / 2 }; const pointerYForFoot = clock.y + 10 - petBox.height * .94 + petBox.height / 2; await page.mouse.move(start.x, start.y); await page.mouse.down(); await page.mouse.move(start.x + 8, start.y, { steps: 2 }); await page.mouse.move(clock.x + clock.width / 2, pointerYForFoot, { steps: 10 }); await page.mouse.up(); await expect(page.getByTestId('companion-pet-host')).toHaveAttribute('data-clawd-placement', 'clock-perch'); }

test.beforeEach(async ({ page }) => { await seed(page); await page.emulateMedia({ reducedMotion: 'no-preference' }); });

test('short click stays out of held while 320ms hold owns a dedicated grab visual and suppresses click', async ({ page }) => {
  const { host, pet, errors } = await ready(page); let p = await point(page); await page.mouse.move(p.x, p.y); await page.mouse.down(); await expect(pet).toHaveAttribute('data-clawd-interaction', 'pressing'); expect(await pet.evaluate((node) => node.hasPointerCapture(1))).toBe(true); await page.waitForTimeout(120); await page.mouse.up(); await page.waitForTimeout(420); await expect(pet).toHaveAttribute('data-clawd-reaction', 'tap');
  await page.waitForTimeout(750); p = await point(page); await page.mouse.move(p.x, p.y); await page.mouse.down(); await page.waitForTimeout(340); await expect(pet).toHaveAttribute('data-clawd-interaction', 'held'); await expect(host).toHaveAttribute('data-clawd-asset-id', 'reaction-hold'); await page.mouse.up(); await page.waitForTimeout(430); await expect(pet).toHaveAttribute('data-clawd-interaction', 'none'); await expect(pet).not.toHaveAttribute('data-clawd-reaction'); await clean(page, errors);
});

test('movement over 6px drags immediately, resolves direction with hysteresis, and never clicks', async ({ page }) => {
  const { host, pet, errors } = await ready(page); const p = await point(page); await page.mouse.move(p.x, p.y); await page.mouse.down(); await page.mouse.move(p.x + 8, p.y); await expect(pet).toHaveAttribute('data-clawd-interaction', 'dragging'); await expect(pet).toHaveAttribute('data-clawd-drag-direction', 'right'); await expect(host).toHaveAttribute('data-clawd-asset-id', 'reaction-drag-right');
  await page.mouse.move(p.x + 12, p.y); await expect(pet).toHaveAttribute('data-clawd-drag-direction', 'right'); await page.mouse.move(p.x + 11, p.y + 8); await expect(pet).toHaveAttribute('data-clawd-drag-direction', 'neutral'); await expect(host).toHaveAttribute('data-clawd-asset-id', 'reaction-drag'); await page.mouse.move(p.x - 10, p.y + 8); await expect(pet).toHaveAttribute('data-clawd-drag-direction', 'left'); await expect(host).toHaveAttribute('data-clawd-asset-id', 'reaction-drag-left');
  await page.mouse.up(); await page.waitForTimeout(180); await expect(pet).toHaveAttribute('data-clawd-interaction', 'none'); await page.waitForTimeout(430); await expect(pet).not.toHaveAttribute('data-clawd-reaction'); await clean(page, errors);
});

test('release resumes latest runtime, not the state captured at pointerdown', async ({ page }) => {
  const { host, pet, errors } = await ready(page); await emit(page, { type: 'session-start', sessionId: 'latest', timestamp: 1 }); await emit(page, { type: 'prompt-submit', sessionId: 'latest', timestamp: 2 }); await expect(host).toHaveAttribute('data-clawd-runtime-state', 'thinking'); const p = await point(page); await page.mouse.move(p.x, p.y); await page.mouse.down(); await page.waitForTimeout(340); await expect(host).toHaveAttribute('data-clawd-asset-id', 'reaction-hold');
  await emit(page, { type: 'tool-start', sessionId: 'latest', timestamp: 3, toolId: 'tool' }); await expect(host).toHaveAttribute('data-clawd-runtime-state', 'working'); await expect(host).toHaveAttribute('data-clawd-asset-id', 'reaction-hold'); await page.mouse.up(); await expect(host).toHaveAttribute('data-clawd-asset-id', 'working-typing'); await clean(page, errors);
});

test('pointercancel and lostpointercapture recover without stale interaction', async ({ page }) => {
  const { pet, errors } = await ready(page); let p = await point(page); await page.mouse.move(p.x, p.y); await page.mouse.down(); await page.waitForTimeout(340); await pet.dispatchEvent('pointercancel', { pointerId: 1, pointerType: 'mouse', clientX: p.x, clientY: p.y }); await expect(pet).toHaveAttribute('data-clawd-interaction', 'none'); await page.mouse.up();
  p = await point(page); await page.mouse.move(p.x, p.y); await page.mouse.down(); await page.waitForTimeout(340); await pet.dispatchEvent('lostpointercapture', { pointerId: 1, pointerType: 'mouse' }); await expect(pet).toHaveAttribute('data-clawd-interaction', 'none'); await page.mouse.up(); await clean(page, errors);
});

test('clock perch survives hold-only, detaches on drag, and Reduced Motion removes squash transition', async ({ page }) => {
  const { host, pet, errors } = await ready(page); await perch(page); let p = await point(page); await page.mouse.move(p.x, p.y); await page.mouse.down(); await page.waitForTimeout(340); await expect(pet).toHaveAttribute('data-clawd-interaction', 'held'); await page.mouse.up(); await expect(host).toHaveAttribute('data-clawd-placement', 'clock-perch');
  p = await point(page); await page.mouse.move(p.x, p.y); await page.mouse.down(); await page.waitForTimeout(340); await page.mouse.move(p.x + 8, p.y); await expect(pet).toHaveAttribute('data-clawd-interaction', 'dragging'); await expect(host).toHaveAttribute('data-clawd-placement', 'free'); await page.mouse.up();
  await page.emulateMedia({ reducedMotion: 'reduce' }); p = await point(page); await page.mouse.move(p.x, p.y); await page.mouse.down(); await page.waitForTimeout(340); await expect(pet).toHaveAttribute('data-clawd-interaction', 'held'); await expect(pet.locator('img')).toHaveCSS('transition-duration', '0s'); await page.mouse.up(); await clean(page, errors);
});
