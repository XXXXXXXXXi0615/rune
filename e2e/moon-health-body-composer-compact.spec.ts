import { expect, test, type Page } from '@playwright/test';
import { collectErrors, expectClean, prepareInteractiveApp, unlockWithDefaults } from './helpers/unlock';

async function boot(page: Page, viewport = { width: 390, height: 844 }) {
  await page.setViewportSize(viewport);
  await unlockWithDefaults(page);
  await page.addInitScript(() => {
    localStorage.setItem('lunartide-companion-pet-v1', JSON.stringify({ state: { preferences: { enabled: false } }, version: 5 }));
    (window as Window & { __healthUnhandled?: string[] }).__healthUnhandled = [];
    window.addEventListener('unhandledrejection', (event) => (window as Window & { __healthUnhandled?: string[] }).__healthUnhandled?.push(String(event.reason)));
  });
  await page.goto('/health/body', { waitUntil: 'domcontentloaded' });
  await prepareInteractiveApp(page);
  await expect(page.getByTestId('body-workspace')).toBeVisible();
}

test('390px body composer is centered, compact, stable across tabs and dock-safe', async ({ page }) => {
  const errors = collectErrors(page); await boot(page);
  await expect(page.getByTestId('body-record-composer')).toHaveCount(0);
  await page.getByRole('button', { name: '新增身體紀錄' }).click();
  const composer = page.getByTestId('body-record-composer'); await expect(composer).toBeVisible();
  await composer.evaluate(async (element) => { await Promise.all(element.getAnimations().map((animation) => animation.finished)); });
  const initial = await composer.boundingBox(); if (!initial) throw new Error('body composer geometry missing');
  expect(initial.width).toBeLessThanOrEqual(360.5); expect(initial.width).toBeGreaterThanOrEqual(340);
  expect(Math.abs((initial.x + initial.width / 2) - 195)).toBeLessThanOrEqual(1);
  expect(initial.y).toBeGreaterThan(16); expect(initial.y + initial.height).toBeLessThan(780);
  await expect(composer.locator('.cal-create-footer')).toBeVisible();
  await expect(composer.getByRole('tab')).toHaveCount(4);
  // Content-driven compact height (max 72–78dvh), shell instance never remounts on tab switch.
  const compactCap = Math.min(844 * 0.78, 680) + 1;
  expect(initial.height).toBeLessThanOrEqual(compactCap);
  await composer.evaluate((node) => { node.dataset.instanceProof = 'compact-shell'; });
  await composer.getByRole('tab', { name: '睡眠' }).click();
  const sleep = await composer.boundingBox(); if (!sleep) throw new Error('sleep geometry missing');
  expect(Math.abs(sleep.width - initial.width)).toBeLessThanOrEqual(1);
  expect(sleep.height).toBeLessThanOrEqual(compactCap);
  await expect(composer).toHaveAttribute('data-instance-proof', 'compact-shell');
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(1);
  const dock = page.locator('.mobile-tab-bar'); if (await dock.isVisible()) { const dockBox = await dock.boundingBox(); if (dockBox) expect(sleep.y + sleep.height).toBeLessThanOrEqual(dockBox.y); }
  await composer.locator('button').last().focus(); await page.keyboard.press('Tab'); expect(await page.evaluate(() => Boolean(document.activeElement?.closest('[data-testid="body-record-composer"]')))).toBe(true);
  await page.keyboard.press('Escape'); await expect(composer).toHaveCount(0);
  await page.getByRole('button', { name: '新增身體紀錄' }).click();
  await page.locator('.cal-create-backdrop').click({ position: { x: 5, y: 5 } }); await expect(page.getByTestId('body-record-composer')).toHaveCount(0);
  expect(await page.evaluate(() => (window as Window & { __healthUnhandled?: string[] }).__healthUnhandled)).toEqual([]); expectClean(errors.pageErrors, errors.consoleErrors);
});

test('desktop keeps a compact modal and canonical HealthStore CRUD', async ({ page }) => {
  const errors = collectErrors(page); await boot(page, { width: 1280, height: 900 });
  await page.getByRole('button', { name: '新增身體紀錄' }).click(); const composer = page.getByTestId('body-record-composer');
  const box = await composer.boundingBox(); if (!box) throw new Error('desktop composer geometry missing'); expect(box.width).toBeLessThanOrEqual(420.5);
  await composer.getByLabel('體重 (kg)').fill('60.5'); await composer.getByRole('button', { name: '儲存' }).click();
  await expect(page.getByText('體重 60.5 kg')).toBeVisible();
  const persisted = await page.evaluate(() => JSON.parse(localStorage.getItem('lunartide-health-v1') || 'null'));
  expect(persisted?.state?.records?.some((record: { value: { kind: string } }) => record.value.kind === 'weight')).toBe(true);
  expectClean(errors.pageErrors, errors.consoleErrors);
});
