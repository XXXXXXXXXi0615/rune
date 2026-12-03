import { expect, test, type Page } from '@playwright/test';

async function seed(page: Page) { await page.addInitScript(() => {
  sessionStorage.setItem('lunartide_session', 'true'); sessionStorage.setItem('lunartide_auth_unlocked', 'true'); localStorage.setItem('lunartide_update_seen_version_v1', '2026.06.15');
  localStorage.setItem('lunartide_data', JSON.stringify({ state: { auth: { authEnabled: false }, profile: { displayName: 'Mini' }, memoryEntries: [], activityLogs: [], subscriptions: [], agentTools: [], chatContacts: [], providers: [], conversations: [], messages: [], aiPrompting: { worldBookEntries: [] } }, version: 0 }));
}); }
async function ready(page: Page) { await page.goto('/', { waitUntil: 'commit' }); await expect(page.locator('html')).toHaveAttribute('data-shell-ready', 'true', { timeout: 15_000 }); }
async function emit(page: Page, event: Record<string, unknown>) { await page.evaluate(async value => { const mod = await import('/src/features/agentActivity/agentActivityState.ts'); mod.emitAgentActivity(value as never); }, event); }
async function dragTo(page: Page, x: number, y: number) { const pet = page.locator('.companion-pet'); const box = await pet.boundingBox(); if (!box) throw new Error('pet missing'); await page.mouse.move(box.x + Math.min(20, box.width / 2), box.y + 20); await page.mouse.down(); await page.mouse.move(x, y, { steps: 8 }); await page.mouse.up(); await page.waitForTimeout(180); }

test.beforeEach(async ({ page }) => { await seed(page); });

test('desktop left/right snap, hover, drag-out, restore and runtime composition', async ({ page }) => {
  const errors: string[] = []; page.on('console', message => { if (message.type() === 'error') errors.push(message.text()); }); page.on('pageerror', error => errors.push(error.message));
  await page.setViewportSize({ width: 1440, height: 900 }); await ready(page); const host = page.getByTestId('companion-pet-host');
  await dragTo(page, 5, 430); await expect(host).toHaveAttribute('data-clawd-presentation-mode', 'mini-left'); await expect(page.getByRole('button', { name: '展開桌寵' })).toBeVisible();
  await page.screenshot({ path: 'artifacts/clawd-mini-left-collapsed.png' });
  const pet = page.getByRole('button', { name: '展開桌寵' }); await page.mouse.move(500, 100); await page.waitForTimeout(250); await pet.hover(); await expect(host).toHaveAttribute('data-clawd-mini-expanded', 'true'); await page.screenshot({ path: 'artifacts/clawd-mini-left-expanded.png' });
  await emit(page, { type: 'request_started', requestId: 'mini', at: 1 }); await emit(page, { type: 'tool_call_started', requestId: 'mini', toolId: 'tool', at: 2 }); await expect(host).toHaveAttribute('data-clawd-runtime-state', 'working'); await page.screenshot({ path: 'artifacts/clawd-mini-working.png' });
  await emit(page, { type: 'request_failed', requestId: 'mini', at: 3 }); await expect(host).toHaveAttribute('data-clawd-runtime-state', 'error'); await page.screenshot({ path: 'artifacts/clawd-mini-error.png' });
  await dragTo(page, 720, 360); await expect(host).toHaveAttribute('data-clawd-presentation-mode', 'free'); await page.screenshot({ path: 'artifacts/clawd-mini-drag-out.png' });
  await dragTo(page, 1437, 410); await expect(host).toHaveAttribute('data-clawd-presentation-mode', 'mini-right'); await page.screenshot({ path: 'artifacts/clawd-mini-right-collapsed.png' });
  await page.mouse.move(500, 100); await page.waitForTimeout(250); await page.locator('.companion-pet').hover(); await expect(host).toHaveAttribute('data-clawd-mini-expanded', 'true'); await page.screenshot({ path: 'artifacts/clawd-mini-right-expanded.png' });
  await page.reload(); await expect(page.locator('html')).toHaveAttribute('data-shell-ready', 'true'); await expect(host).toHaveAttribute('data-clawd-presentation-mode', 'mini-right');
  await page.setViewportSize({ width: 900, height: 650 }); await page.waitForTimeout(250); const box = await page.locator('.companion-pet').boundingBox(); expect(box!.x + box!.width).toBeLessThanOrEqual(900); expect(box!.y + box!.height).toBeLessThanOrEqual(650);
  expect(errors).toEqual([]);
});

test('390px mini tap toggles, Phase 3 hold survives, drag-out clears mini and dock stays clear', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 }); await ready(page); const host = page.getByTestId('companion-pet-host');
  await dragTo(page, 2, 360); await expect(host).toHaveAttribute('data-clawd-presentation-mode', 'mini-left'); const collapsed = page.getByRole('button', { name: '展開桌寵' }); await expect(collapsed).toBeVisible();
  await collapsed.click(); await expect(host).toHaveAttribute('data-clawd-mini-expanded', 'true'); await expect(page.locator('.companion-pet')).toHaveAttribute('data-clawd-interaction', 'none'); await page.screenshot({ path: 'artifacts/clawd-mini-mobile-390.png' });
  const pet = page.locator('.companion-pet'); const box = await pet.boundingBox(); await pet.dispatchEvent('pointerdown', { pointerId: 31, pointerType: 'mouse', button: 0, clientX: box!.x + 20, clientY: box!.y + 20 }); await page.waitForTimeout(570); await expect(pet).toHaveAttribute('data-clawd-interaction', 'held'); await pet.dispatchEvent('pointerup', { pointerId: 31, pointerType: 'mouse', button: 0, clientX: box!.x + 20, clientY: box!.y + 20 });
  await page.getByRole('button', { name: '收起桌寵' }).click(); await expect(host).toHaveAttribute('data-clawd-mini-expanded', 'false');
  await dragTo(page, 200, 320); await expect(host).toHaveAttribute('data-clawd-presentation-mode', 'free');
  const dock = page.locator('.mobile-tab-bar'); const [petBox, dockBox] = await Promise.all([pet.boundingBox(), dock.boundingBox()]); expect(Math.max(0, Math.min(petBox!.x + petBox!.width, dockBox!.x + dockBox!.width) - Math.max(petBox!.x, dockBox!.x)) * Math.max(0, Math.min(petBox!.y + petBox!.height, dockBox!.y + dockBox!.height) - Math.max(petBox!.y, dockBox!.y))).toBe(0);
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
});
