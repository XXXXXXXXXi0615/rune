import { expect, test, type Page } from '@playwright/test';
import { companionHitPoint } from './helpers/companion';
import { prepareInteractiveApp, unlockWithDefaults } from './helpers/unlock';

const KEY = 'lunartide-companion-pet-v1';
const sizes = [{ width: 1440, height: 900 }, { width: 390, height: 844 }];
const persisted = (page: Page) => page.evaluate((key) => JSON.parse(localStorage.getItem(key)!).state.preferences, KEY);

async function boot(page: Page, size: { width: number; height: number }, preferences: Record<string, unknown>) {
  await page.setViewportSize(size);
  await unlockWithDefaults(page);
  await page.addInitScript(({ key, seed }) => {
    if (!localStorage.getItem(key)) localStorage.setItem(key, JSON.stringify({ state: { preferences: seed }, version: 6 }));
  }, { key: KEY, seed: { version: 6, enabled: true, pinned: false, manuallyHidden: false, selectedPetPackId: 'clawd', scale: 1, routePresentation: {}, ...preferences } });
  await page.goto('/stash');
  await prepareInteractiveApp(page);
}

async function companionAction(page: Page, action: 'setScale' | 'resetPosition' | 'resetRoutePresentation', value: number | 'desktop' | 'mobile' | string) {
  await page.evaluate(async ({ action, value }) => {
    const { useCompanionPetStore } = await import('/src/store/useCompanionPetStore.ts');
    const store = useCompanionPetStore.getState();
    if (action === 'setScale') store.setScale(value as number);
    if (action === 'resetPosition') store.resetPosition(value as 'desktop' | 'mobile');
    if (action === 'resetRoutePresentation') store.resetRoutePresentation(value as string);
  }, { action, value });
}

for (const size of sizes) {
  test(`default scale preserves route override and route reset falls back at ${size.width}`, async ({ page }) => {
    const errors: string[] = [];
    page.on('console', (message) => { if (message.type() === 'error') errors.push(message.text()); });
    page.on('pageerror', (error) => errors.push(String(error)));
    await boot(page, size, { scale: 1, routePresentation: { '/stash': { scale: 1.2 } } });
    await expect(page.locator('.companion-pet')).toBeVisible();
    await companionAction(page, 'setScale', 1.3);
    expect((await persisted(page)).scale).toBe(1.3);
    expect((await persisted(page)).routePresentation['/stash'].scale).toBe(1.2);
    expect((await page.locator('.companion-pet').boundingBox())!.width).toBeCloseTo((size.width < 768 ? 64 : 88) * 1.2, 0);
    const { x, y } = await companionHitPoint(page);
    await page.mouse.click(x, y, { button: 'right' });
    await page.getByRole('button', { name: '重設此頁位置' }).click();
    expect((await persisted(page)).routePresentation['/stash']?.scale).toBeUndefined();
    expect((await page.locator('.companion-pet').boundingBox())!.width).toBeCloseTo((size.width < 768 ? 64 : 88) * 1.3, 0);
    await page.reload();
    await prepareInteractiveApp(page);
    expect((await persisted(page)).scale).toBe(1.3);
    expect((await page.locator('.companion-pet').boundingBox())!.width).toBeCloseTo((size.width < 768 ? 64 : 88) * 1.3, 0);
    expect(errors).toEqual([]);
  });

  test(`default position reset changes only this device breakpoint at ${size.width}`, async ({ page }) => {
    const errors: string[] = [];
    page.on('console', (message) => { if (message.type() === 'error') errors.push(message.text()); });
    page.on('pageerror', (error) => errors.push(String(error)));
    const route = { x: .4, y: .4, scale: 1.15, hidden: true };
    await boot(page, size, { scale: 1.05, position: { desktop: { x: .3, y: .3 }, tablet: { x: .2, y: .2 }, mobile: { x: .4, y: .4 } }, routePresentation: { '/stash': route } });
    const before = await persisted(page);
    await companionAction(page, 'resetPosition', size.width < 768 ? 'mobile' : 'desktop');
    const after = await persisted(page);
    const breakpoint = size.width < 768 ? 'mobile' : 'desktop';
    expect(after.position[breakpoint]).toEqual(size.width < 768 ? { x: .86, y: .68 } : { x: .94, y: .78 });
    expect(after.position[size.width < 768 ? 'desktop' : 'mobile']).toEqual(before.position[size.width < 768 ? 'desktop' : 'mobile']);
    expect(after.routePresentation['/stash']).toEqual(route);
    expect(after.scale).toBe(1.05);
    await page.reload();
    await prepareInteractiveApp(page);
    expect((await persisted(page)).routePresentation['/stash']).toEqual(route);
    expect((await persisted(page)).position[breakpoint]).toEqual(after.position[breakpoint]);
    expect(errors).toEqual([]);
  });
}

test('existing route reset removes scale and hidden with the whole override', async ({ page }) => {
  const errors: string[] = [];
  page.on('console', (message) => { if (message.type() === 'error') errors.push(message.text()); });
  page.on('pageerror', (error) => errors.push(String(error)));
  const route = { x: .4, y: .5, scale: 1.2, hidden: true };
  await boot(page, { width: 1440, height: 900 }, { scale: 1.05, routePresentation: { '/stash': route } });
  await expect(page.locator('.companion-pet')).toHaveCount(0);
  await companionAction(page, 'resetRoutePresentation', '/stash');
  expect((await persisted(page)).routePresentation['/stash']?.scale).toBeUndefined();
  expect((await persisted(page)).routePresentation['/stash']?.hidden).toBeUndefined();
  await expect(page.locator('.companion-pet')).toBeVisible();
  expect(errors).toEqual([]);
});
