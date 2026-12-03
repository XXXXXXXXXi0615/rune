import { expect, test, type Locator, type Page } from '@playwright/test';

const SHOTS = 'e2e/screenshots';

async function seed(page: Page) {
  await page.addInitScript(() => {
    sessionStorage.setItem('lunartide_session', 'true'); sessionStorage.setItem('lunartide_auth_unlocked', 'true');
    localStorage.setItem('lunartide_update_seen_version_v1', '2026.06.15');
    localStorage.setItem('lunartide_data', JSON.stringify({ state: { auth: { authEnabled: false }, profile: { displayName: 'Asset QA' }, memoryEntries: [], activityLogs: [], subscriptions: [], agentTools: [], chatContacts: [], providers: [], conversations: [], messages: [], aiPrompting: { worldBookEntries: [] } }, version: 0 }));
    (window as typeof window & { __assetUnhandled?: string[] }).__assetUnhandled = [];
    window.addEventListener('unhandledrejection', (event) => (window as typeof window & { __assetUnhandled: string[] }).__assetUnhandled.push(String(event.reason)));
  });
}

async function ready(page: Page, path = '/') {
  const errors: string[] = [];
  page.on('console', (message) => { if (message.type() === 'error') errors.push(`console:${message.text()}`); });
  page.on('pageerror', (error) => errors.push(`page:${error.message}`));
  await page.goto(path, { waitUntil: 'commit' }); await expect(page.locator('html')).toHaveAttribute('data-shell-ready', 'true', { timeout: 15_000 });
  const host = page.getByTestId('companion-pet-host'); const pet = page.locator('.companion-pet'); const image = pet.locator('img');
  await expect(host).toHaveAttribute('data-clawd-asset-family', 'clawd-pet-mit'); await expect(image).toHaveAttribute('src', /vendor\/clawd-pet\/pets\/clawd-/);
  return { host, pet, image, errors };
}

async function emit(page: Page, event: Record<string, unknown>) { await page.evaluate(async (value) => { const bridge = await import('/src/features/clawdRuntime/ClawdAgentEventBridge.ts'); bridge.emitClawdNormalizedEvent(value as never); }, event); }
async function reset(page: Page) { await page.evaluate(async () => { const { clawdRuntimeController } = await import('/src/features/clawdRuntime/ClawdRuntimeController.ts'); clawdRuntimeController.reset(); }); }
async function expectAsset(host: Locator, image: Locator, id: string, file: RegExp) { await expect(host).toHaveAttribute('data-clawd-asset-id', id); await expect(image).toHaveAttribute('data-companion-rendered-asset', id); await expect(image).toHaveAttribute('src', file); await expect(image).not.toHaveAttribute('src', /checkin-pet|assets\/lunaris|\.gif/); }
async function clean(page: Page, errors: string[]) { expect(errors).toEqual([]); expect(await page.evaluate(() => (window as typeof window & { __assetUnhandled?: string[] }).__assetUnhandled ?? [])).toEqual([]); }

test.beforeEach(async ({ page }) => { await seed(page); await page.emulateMedia({ reducedMotion: 'no-preference' }); });

test('runtime states resolve exclusively through the production MIT CLAWD manifest', async ({ page }) => {
  const { host, pet, image, errors } = await ready(page);
  await expectAsset(host, image, 'idle', /clawd-idle-living\.svg/); await pet.screenshot({ path: `${SHOTS}/clawd-production-idle.png` });
  await emit(page, { type: 'session-start', sessionId: 'asset', timestamp: 1 }); await emit(page, { type: 'prompt-submit', sessionId: 'asset', timestamp: 2 });
  await expectAsset(host, image, 'thinking', /clawd-working-thinking\.svg/); await pet.screenshot({ path: `${SHOTS}/clawd-production-thinking.png` });
  await emit(page, { type: 'tool-start', sessionId: 'asset', timestamp: 3, toolId: 'a' });
  await expectAsset(host, image, 'working-typing', /clawd-working-typing\.svg/); await pet.screenshot({ path: `${SHOTS}/clawd-production-working.png` });
  await emit(page, { type: 'session-start', sessionId: 'asset-b', timestamp: 4 }); await emit(page, { type: 'tool-start', sessionId: 'asset-b', timestamp: 5, toolId: 'b' });
  await emit(page, { type: 'session-start', sessionId: 'asset-c', timestamp: 6 }); await emit(page, { type: 'tool-start', sessionId: 'asset-c', timestamp: 7, toolId: 'c' });
  await expectAsset(host, image, 'working-building', /clawd-working-building\.svg/);
  await emit(page, { type: 'subagent-start', sessionId: 'asset', timestamp: 8, subagentId: 'one' }); await emit(page, { type: 'subagent-start', sessionId: 'asset', timestamp: 9, subagentId: 'two' });
  await expectAsset(host, image, 'juggling', /clawd-working-juggling\.svg/);
  await emit(page, { type: 'tool-failure', sessionId: 'asset', timestamp: 10 }); await expectAsset(host, image, 'error', /clawd-error\.svg/); await pet.screenshot({ path: `${SHOTS}/clawd-production-error.png` });
  await reset(page); await emit(page, { type: 'session-start', sessionId: 'notice', timestamp: 11 }); await emit(page, { type: 'permission-request', sessionId: 'notice', timestamp: 12 });
  await expectAsset(host, image, 'notification', /clawd-notification\.svg/); await pet.screenshot({ path: `${SHOTS}/clawd-production-notification.png` });
  await clean(page, errors);
});

test('interaction semantics use production CLAWD reactions for click, hold, and drag', async ({ page }) => {
  const { host, pet, image, errors } = await ready(page); await page.evaluate(() => { Math.random = () => 0.25; });
  const box = await pet.boundingBox();
  for (let index = 0; index < 2; index += 1) { await page.mouse.click(box!.x + 30, box!.y + 30); await page.waitForTimeout(80); }
  await page.waitForTimeout(430); await expectAsset(host, image, 'reaction-annoyed', /clawd-angry\.svg/); await pet.screenshot({ path: `${SHOTS}/clawd-production-annoyed.png` });
  await page.waitForTimeout(3_600); const heldBox = await pet.boundingBox(); await page.mouse.move(heldBox!.x + 25, heldBox!.y + 25); await page.mouse.down(); await page.waitForTimeout(570);
  await expect(pet).toHaveAttribute('data-clawd-interaction', 'held'); await expectAsset(host, image, 'reaction-hold', /clawd-surprised\.svg/); await pet.screenshot({ path: `${SHOTS}/clawd-production-held.png` });
  await page.mouse.move(heldBox!.x + 65, heldBox!.y + 65); await expect(pet).toHaveAttribute('data-clawd-interaction', 'dragging'); await expectAsset(host, image, 'reaction-drag-right', /clawd-crab-walking\.svg/); await page.mouse.up();
  await clean(page, errors);
});

test('Mini assets remain visual-only and alert mapping preserves Phase 4 geometry', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 }); const { host, pet, image, errors } = await ready(page);
  const drag = async (x: number) => { const box = await pet.boundingBox(); await page.mouse.move(box!.x + 20, box!.y + 20); await page.mouse.down(); await page.mouse.move(x, 430, { steps: 8 }); await page.mouse.up(); await page.waitForTimeout(180); };
  await drag(5); await expect(host).toHaveAttribute('data-clawd-presentation-mode', 'mini-left'); await expectAsset(host, image, 'mini-peek', /clawd-peeking\.svg/); await page.screenshot({ path: `${SHOTS}/clawd-production-mini-left.png` });
  await drag(1437); await expect(host).toHaveAttribute('data-clawd-presentation-mode', 'mini-right'); await expectAsset(host, image, 'mini-peek', /clawd-peeking\.svg/); await page.screenshot({ path: `${SHOTS}/clawd-production-mini-right.png` });
  await emit(page, { type: 'session-start', sessionId: 'mini', timestamp: 1 }); await emit(page, { type: 'permission-request', sessionId: 'mini', timestamp: 2 });
  await expectAsset(host, image, 'mini-alert', /clawd-notification\.svg/); await page.screenshot({ path: `${SHOTS}/clawd-production-mini-alert.png` });
  await clean(page, errors);
});

test('rest, Reduced Motion, eye capability, mobile and Settings never return to the pink family', async ({ page }) => {
  await page.clock.install(); let state = await ready(page); await expect(state.host).toHaveAttribute('data-clawd-eye-capability', 'body-only');
  await page.clock.runFor(600_000); await expect(state.host).toHaveAttribute('data-clawd-rest-state', 'sleeping'); await expectAsset(state.host, state.image, 'sleeping', /clawd-sleeping\.svg/); await state.pet.screenshot({ path: `${SHOTS}/clawd-production-sleeping.png` });
  await page.setViewportSize({ width: 390, height: 844 }); await page.reload(); await expect(state.host).toHaveAttribute('data-breakpoint', 'mobile'); await expect(state.host).toHaveAttribute('data-clawd-asset-family', 'clawd-pet-mit'); await page.screenshot({ path: `${SHOTS}/clawd-production-mobile-390.png` });
  await page.goto('/settings'); await expect(state.host).toHaveAttribute('data-clawd-asset-family', 'clawd-pet-mit'); await expect(state.image).not.toHaveAttribute('src', /checkin-pet|assets\/lunaris|\.gif/); await page.screenshot({ path: `${SHOTS}/clawd-production-settings.png` });
  await clean(page, state.errors);
});

test('Reduced Motion uses static CLAWD and QA comparison stays outside production UI', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' }); const { host, image, errors } = await ready(page); await expectAsset(host, image, 'static', /clawd-static-base\.svg/);
  await page.evaluate(() => { const panel = document.createElement('div'); panel.id = 'qa-clawd-comparison'; panel.style.cssText = 'position:fixed;inset:120px auto auto 120px;z-index:9999;display:flex;gap:24px;padding:24px;background:#faf6ee;border:1px solid #cfc3b2'; panel.innerHTML = '<figure><img width="120" height="120" src="/assets/checkin-pet/idle-static.png"><figcaption>Legacy pink</figcaption></figure><figure><img width="120" height="120" src="/vendor/clawd-pet/pets/clawd-static-base.svg"><figcaption>Production CLAWD</figcaption></figure>'; document.body.append(panel); });
  await page.locator('#qa-clawd-comparison').screenshot({ path: `${SHOTS}/old-pink-vs-new-clawd.png` }); await page.locator('#qa-clawd-comparison').evaluate((node) => node.remove()); await expect(page.locator('#qa-clawd-comparison')).toHaveCount(0);
  await clean(page, errors);
});
