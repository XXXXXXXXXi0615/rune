import { expect, test, type Page } from '@playwright/test';

const SHOTS = 'e2e/screenshots';

async function seed(page: Page) {
  await page.addInitScript(() => {
    sessionStorage.setItem('lunartide_session', 'true'); sessionStorage.setItem('lunartide_auth_unlocked', 'true');
    localStorage.setItem('lunartide_update_seen_version_v1', '2026.06.15');
    localStorage.setItem('lunartide_data', JSON.stringify({ state: { auth: { authEnabled: false }, profile: { displayName: 'Scale QA' }, memoryEntries: [], activityLogs: [], subscriptions: [], agentTools: [], chatContacts: [], providers: [], conversations: [], messages: [], aiPrompting: { worldBookEntries: [] } }, version: 0 }));
    (window as typeof window & { __scaleUnhandled?: string[] }).__scaleUnhandled = [];
    window.addEventListener('unhandledrejection', (event) => (window as typeof window & { __scaleUnhandled: string[] }).__scaleUnhandled.push(String(event.reason)));
  });
}

async function ready(page: Page, path = '/') {
  const errors: string[] = []; page.on('console', (message) => { if (message.type() === 'error') errors.push(`console:${message.text()}`); }); page.on('pageerror', (error) => errors.push(`page:${error.message}`));
  await page.goto(path, { waitUntil: 'commit' }); await expect(page.locator('html')).toHaveAttribute('data-shell-ready', 'true', { timeout: 15_000 });
  const host = page.getByTestId('companion-pet-host'); const pet = page.locator('.companion-pet'); const image = pet.locator('img'); await expect(image).toBeVisible(); return { host, pet, image, errors };
}

async function emit(page: Page, event: Record<string, unknown>) { await page.evaluate(async (value) => { const bridge = await import('/src/features/clawdRuntime/ClawdAgentEventBridge.ts'); bridge.emitClawdNormalizedEvent(value as never); }, event); }
async function reset(page: Page) { await page.evaluate(async () => { const { clawdRuntimeController } = await import('/src/features/clawdRuntime/ClawdRuntimeController.ts'); clawdRuntimeController.reset(); }); }
async function noErrors(page: Page, errors: string[]) { expect(errors).toEqual([]); expect(await page.evaluate(() => (window as typeof window & { __scaleUnhandled?: string[] }).__scaleUnhandled ?? [])).toEqual([]); }

test.beforeEach(async ({ page }) => { await seed(page); await page.emulateMedia({ reducedMotion: 'no-preference' }); });

test('desktop full states share calibrated visible scale and foot anchor', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 }); const { host, pet, image, errors } = await ready(page);
  await expect(host).toHaveAttribute('data-clawd-visible-height', /5[0-9]/); await expect(host).toHaveAttribute('data-clawd-foot-anchor-y', '0.94'); await pet.screenshot({ path: `${SHOTS}/clawd-scale-idle-desktop.png` });
  await emit(page, { type: 'session-start', sessionId: 'scale', timestamp: 1 }); await emit(page, { type: 'prompt-submit', sessionId: 'scale', timestamp: 2 }); await expect(host).toHaveAttribute('data-clawd-asset-id', 'thinking'); await pet.screenshot({ path: `${SHOTS}/clawd-scale-thinking-desktop.png` });
  await emit(page, { type: 'tool-start', sessionId: 'scale', timestamp: 3, toolId: 'tool' }); await expect(host).toHaveAttribute('data-clawd-asset-id', 'working-typing'); await pet.screenshot({ path: `${SHOTS}/clawd-scale-working-desktop.png` });
  await emit(page, { type: 'tool-failure', sessionId: 'scale', timestamp: 4 }); await expect(host).toHaveAttribute('data-clawd-asset-id', 'error'); await pet.screenshot({ path: `${SHOTS}/clawd-scale-error-desktop.png` });
  await reset(page); const box = await pet.boundingBox(); await page.mouse.move(box!.x + 40, box!.y + 40); await page.mouse.down(); await page.waitForTimeout(340); await expect(pet).toHaveAttribute('data-clawd-interaction', 'held'); await pet.screenshot({ path: `${SHOTS}/clawd-scale-held-desktop.png` }); await page.mouse.up();
  const hostBox = await pet.boundingBox(); expect(hostBox!.width).toBeGreaterThanOrEqual(88); expect(await pet.evaluate((node) => getComputedStyle(node).overflow)).toBe('hidden'); await noErrors(page, errors);
});

test('sleep and mobile retain companion presence without changing the hit target', async ({ page }) => {
  await page.clock.install(); let state = await ready(page); await page.clock.runFor(600_000); await expect(state.host).toHaveAttribute('data-clawd-asset-id', 'sleeping'); await expect(state.host).toHaveAttribute('data-clawd-visible-height', /4[0-9]/); await state.pet.screenshot({ path: `${SHOTS}/clawd-scale-sleeping-desktop.png` });
  await page.setViewportSize({ width: 390, height: 844 }); await page.reload(); state = { ...state, host: page.getByTestId('companion-pet-host'), pet: page.locator('.companion-pet'), image: page.locator('.companion-pet>img') }; await expect(state.host).toHaveAttribute('data-clawd-visible-height', /4[5-9]|5[0-9]/); let box = await state.pet.boundingBox(); expect(box!.width).toBeGreaterThanOrEqual(44); expect(box!.height).toBeGreaterThanOrEqual(44); await state.pet.screenshot({ path: `${SHOTS}/clawd-scale-mobile-idle.png` });
  await emit(page, { type: 'session-start', sessionId: 'mobile', timestamp: 700_001 }); await emit(page, { type: 'tool-start', sessionId: 'mobile', timestamp: 700_002, toolId: 'tool' }); await expect(state.host).toHaveAttribute('data-clawd-asset-id', 'working-typing'); await state.pet.screenshot({ path: `${SHOTS}/clawd-scale-mobile-working.png` });
  await reset(page); await page.clock.runFor(600_000); await expect(state.host).toHaveAttribute('data-clawd-asset-id', 'sleeping'); await state.pet.screenshot({ path: `${SHOTS}/clawd-scale-mobile-sleeping.png` }); box = await state.pet.boundingBox(); expect(box!.width).toBeGreaterThanOrEqual(44); await noErrors(page, state.errors);
});

test('Mini 25px peek and 44px target remain frozen', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 }); const { host, pet, errors } = await ready(page); const drag = async (x: number) => { const box = await pet.boundingBox(); await page.mouse.move(box!.x + 20, box!.y + 20); await page.mouse.down(); await page.mouse.move(x, 430, { steps: 8 }); await page.mouse.up(); await page.waitForTimeout(200); };
  await drag(5); await expect(host).toHaveAttribute('data-clawd-presentation-mode', 'mini-left'); let box = await pet.boundingBox(); expect(Math.round(box!.width)).toBe(44); await page.screenshot({ path: `${SHOTS}/clawd-scale-mini-left.png` });
  await drag(1437); await expect(host).toHaveAttribute('data-clawd-presentation-mode', 'mini-right'); box = await pet.boundingBox(); expect(Math.round(box!.width)).toBe(44); await page.screenshot({ path: `${SHOTS}/clawd-scale-mini-right.png` }); await noErrors(page, errors);
});

test('calibrated visual remains inside canonical collision geometry across protected routes', async ({ page }) => {
  const { pet, errors } = await ready(page); const assertClear = async () => {
    await page.waitForTimeout(250); expect(await page.evaluate(() => {
      const pet = document.querySelector<HTMLElement>('.companion-pet'); if (!pet) return 0; const a = pet.getBoundingClientRect();
      return [...document.querySelectorAll<HTMLElement>('[data-pet-safe-region]')].filter((node) => node.offsetParent !== null).reduce((total, node) => { const b = node.getBoundingClientRect(); return total + Math.max(0, Math.min(a.right, b.right) - Math.max(a.left, b.left)) * Math.max(0, Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top)); }, 0);
    })).toBe(0); if (await pet.count()) expect(await pet.evaluate((node) => getComputedStyle(node).overflow)).toBe('hidden');
  };
  await assertClear(); const ritualTrigger = page.locator('.home-checkin-machine__pillar'); if (await ritualTrigger.isVisible()) { await ritualTrigger.click(); await expect(page.locator('.dt-window')).toBeVisible(); await assertClear(); await page.keyboard.press('Escape'); }
  for (const route of ['/settings', '/journal', '/chat']) { await page.goto(route); await expect(page.locator('html')).toHaveAttribute('data-shell-ready', 'true'); await assertClear(); }
  await noErrors(page, errors);
});

test('contact sheet records actual manifest metrics and production visuals', async ({ page }) => {
  const { errors } = await ready(page); await page.evaluate(async () => {
    const { getProductionClawdAsset } = await import('/src/features/clawdAssets/productionClawdAssetManifest.ts');
    const ids = ['idle', 'thinking', 'working-typing', 'working-groove', 'working-building', 'juggling', 'error', 'notification', 'reaction-annoyed', 'sleeping', 'mini-idle', 'mini-peek'] as const;
    const sheet = document.createElement('section'); sheet.id = 'clawd-scale-contact-sheet'; sheet.style.cssText = 'position:fixed;inset:20px;z-index:99999;display:grid;grid-template-columns:repeat(4,150px);gap:12px;width:max-content;padding:18px;background:#181715;color:#faf9f5;font:12px/1.3 ui-monospace;border:1px solid #665f56';
    for (const id of ids) { const asset = getProductionClawdAsset(id); const tile = document.createElement('figure'); tile.style.cssText = 'margin:0;width:150px;height:140px;display:grid;place-items:center;background:#24221f;overflow:hidden'; const frame = document.createElement('div'); frame.style.cssText = 'position:relative;width:88px;height:88px;overflow:hidden;border:1px solid #5b554c'; const image = document.createElement('img'); const scaledFoot = 1 - (1 - asset.normalization.visibleBounds.bottom) * asset.normalization.scaleY; const y = 88 * (asset.normalization.footAnchor - scaledFoot); image.src = asset.src; image.style.cssText = `width:88px;height:88px;object-fit:contain;object-position:center bottom;transform-origin:center bottom;transform:translateY(${asset.mode === 'mini' ? 7 : y}px) scale(${asset.normalization.scaleX},${asset.normalization.scaleY});image-rendering:pixelated`; frame.append(image); const caption = document.createElement('figcaption'); const h = Math.round(88 * (asset.normalization.visibleBounds.bottom - asset.normalization.visibleBounds.top) * asset.normalization.scaleY); const w = Math.round(88 * (asset.normalization.visibleBounds.right - asset.normalization.visibleBounds.left) * asset.normalization.scaleX); caption.textContent = `${id} · ${w}×${h} · foot ${asset.normalization.footAnchor}`; tile.append(frame, caption); sheet.append(tile); }
    document.body.append(sheet);
  });
  await page.locator('#clawd-scale-contact-sheet').screenshot({ path: `${SHOTS}/clawd-scale-contact-sheet.png` }); await page.locator('#clawd-scale-contact-sheet').evaluate((node) => node.remove()); await noErrors(page, errors);
});
