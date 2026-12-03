import { expect, test, type Page } from '@playwright/test';

async function seed(page: Page) { await page.addInitScript(() => {
  sessionStorage.setItem('lunartide_session', 'true'); sessionStorage.setItem('lunartide_auth_unlocked', 'true');
  localStorage.setItem('lunartide_update_seen_version_v1', '2026.06.15');
  localStorage.setItem('lunartide_data', JSON.stringify({ state: { auth: { authEnabled: false }, profile: { displayName: 'Phase 3' }, memoryEntries: [], activityLogs: [], subscriptions: [], agentTools: [], chatContacts: [], providers: [], conversations: [], messages: [], aiPrompting: { worldBookEntries: [] } }, version: 0 }));
}); }
async function ready(page: Page) { await page.goto('/', { waitUntil: 'commit' }); await expect(page.locator('html')).toHaveAttribute('data-shell-ready', 'true', { timeout: 15_000 }); }
async function emit(page: Page, event: Record<string, unknown>) { await page.evaluate(async value => { const mod = await import('/src/features/agentActivity/agentActivityState.ts'); mod.emitAgentActivity(value as never); }, event); }
async function rapidClicks(page: Page, count: number) {
  const pet = page.getByRole('button', { name: '月潮陪伴寵物' }); const box = await pet.boundingBox();
  if (!box) throw new Error('CLAWD bounding box unavailable');
  for (let index = 0; index < count; index += 1) await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2, { delay: 18 });
}
test.beforeEach(async ({ page }) => { await seed(page); });

test('click aggregation resolves tap, double poke branch, and four-click flail', async ({ page }) => {
  await ready(page); const pet = page.getByRole('button', { name: '月潮陪伴寵物' });
  await rapidClicks(page, 1); await page.waitForTimeout(420); await expect(pet).toHaveAttribute('data-clawd-reaction', 'tap'); await page.waitForTimeout(750);
  await page.evaluate(() => { Math.random = () => 0.75; }); await rapidClicks(page, 2); await page.waitForTimeout(420); await expect(pet).toHaveAttribute('data-clawd-reaction', 'poke'); await pet.screenshot({ path: 'artifacts/clawd-phase3-poke.png' });
  await page.waitForTimeout(3600); await rapidClicks(page, 4); await page.waitForTimeout(420); await expect(pet).toHaveAttribute('data-clawd-reaction', 'flail'); await pet.screenshot({ path: 'artifacts/clawd-phase3-flail.png' });
});

test('pressing, held, held-drag, landing and runtime restoration remain separate', async ({ page }) => {
  await ready(page); const host=page.getByTestId('companion-pet-host'); const pet=page.getByRole('button',{name:'月潮陪伴寵物'}); const box=await pet.boundingBox();
  await emit(page,{type:'request_started',requestId:'held',at:1}); await emit(page,{type:'tool_call_started',requestId:'held',toolId:'t',at:2});
  await page.mouse.move(box!.x+30,box!.y+30); await page.mouse.down(); await expect(pet).toHaveAttribute('data-clawd-interaction','pressing'); await pet.screenshot({path:'artifacts/clawd-phase3-pressed.png'});
  await page.waitForTimeout(340); await expect(pet).toHaveAttribute('data-clawd-interaction','held'); await pet.screenshot({path:'artifacts/clawd-phase3-held.png'});
  await page.mouse.move(box!.x-30,box!.y-20); await expect(pet).toHaveAttribute('data-clawd-interaction','dragging'); await pet.screenshot({path:'artifacts/clawd-phase3-dragging.png'});
  await page.mouse.up(); await expect(pet).toHaveAttribute('data-clawd-interaction','landing'); await pet.screenshot({path:'artifacts/clawd-phase3-landing.png'}); await page.waitForTimeout(170);
  await expect(host).toHaveAttribute('data-clawd-runtime-state','working'); await expect(host).toHaveAttribute('data-clawd-presentation','clawd-typing');
});

test('critical error waits for active hold release but interrupts click reaction', async ({ page }) => {
  await ready(page); const host=page.getByTestId('companion-pet-host'); const pet=page.getByRole('button',{name:'月潮陪伴寵物'}); const box=await pet.boundingBox();
  await page.mouse.move(box!.x+20,box!.y+20); await page.mouse.down(); await page.waitForTimeout(340); await emit(page,{type:'request_failed',requestId:'critical',at:1});
  await expect(pet).toHaveAttribute('data-clawd-interaction','held'); await page.mouse.up(); await expect(host).toHaveAttribute('data-clawd-presentation','clawd-error');
  await pet.click(); await page.waitForTimeout(420); await expect(pet).toHaveAttribute('data-clawd-interaction','none'); await expect(host).toHaveAttribute('data-clawd-presentation','clawd-error');
});

test('390px held and drag suppress native callout without overflow', async ({ page }) => {
  await page.setViewportSize({width:390,height:844}); await ready(page); const pet=page.getByRole('button',{name:'月潮陪伴寵物'}); const box=await pet.boundingBox();
  await page.mouse.move(box!.x+20,box!.y+20); await page.mouse.down(); await page.waitForTimeout(340); await expect(pet).toHaveAttribute('data-clawd-interaction','held'); await pet.screenshot({path:'artifacts/clawd-phase3-mobile-held.png'});
  await page.mouse.move(150,350); await expect(pet).toHaveAttribute('data-clawd-interaction','dragging'); await page.mouse.up(); await page.waitForTimeout(180);
  expect(await page.evaluate(()=>document.documentElement.scrollWidth-innerWidth)).toBeLessThanOrEqual(0); await expect(page.locator('.mobile-tab-bar')).toBeVisible();
});
