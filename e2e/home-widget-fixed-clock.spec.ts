import { expect, test, type Page } from '@playwright/test';
import { unlockWithDefaults, prepareInteractiveApp } from './helpers/unlock';

/**
 * Home Fixed Clock Zone — current contract.
 *
 * The Home Widget Grid has been retired. This spec verifies only the
 * canonical fixed clock presentation and its settings persistence.
 */

function localToday(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

async function seedHome(page: Page, opts: { today?: string } = {}) {
  const today = opts.today ?? localToday();
  await unlockWithDefaults(page);
  await page.addInitScript((opts2: { today: string }) => {
    const alreadySeeded = sessionStorage.getItem('__lunartide_seed_done');
    if (!alreadySeeded) {
      const data = JSON.parse(localStorage.getItem('lunartide_data') || '{}');
      data.state = data.state || {};
      data.state.auth = { authEnabled: false };
      localStorage.setItem('lunartide_data', JSON.stringify(data));
      localStorage.setItem('lunartide_update_seen_version_v1', '2026.06.15');
      localStorage.removeItem('lunartide-home-widget-layout-v1');
      localStorage.removeItem('lunartide-home-clock-v1');
      sessionStorage.setItem('__lunartide_seed_done', '1');
    }
  }, { today });
  await page.goto('/');
  await prepareInteractiveApp(page);
  const closeDailyTide = page.locator('.dt-dock-close[aria-label="關閉"]');
  if (await closeDailyTide.isVisible().catch(() => false)) await closeDailyTide.click();
  await page.waitForTimeout(1000);
}

test.describe('Home Fixed Clock Zone — current contract', () => {

  test('exactly one fixed clock section exists', async ({ page }) => {
    page.setViewportSize({ width: 1280, height: 900 });
    await seedHome(page);
    await expect(page.locator('[data-home-fixed-clock]')).toHaveCount(1);
    await expect(page.locator('[data-home-fixed-clock] .moon-glass-clock')).toHaveCount(1);
  });

  test('DOM contains no [data-widget-id="home-clock"]', async ({ page }) => {
    page.setViewportSize({ width: 1280, height: 900 });
    await seedHome(page);
    expect(await page.locator('[data-widget-id="home-clock"]').count()).toBe(0);
  });

  test('no editable widget grid exists on Home', async ({ page }) => {
    page.setViewportSize({ width: 1280, height: 900 });
    await seedHome(page);
    expect(await page.locator('[data-home-editable-grid]').count()).toBe(0);
    expect(await page.getByRole('button', { name: '編輯首頁' }).count()).toBe(0);
    expect(await page.getByRole('button', { name: '新增小組件' }).count()).toBe(0);
    expect(await page.getByRole('button', { name: '整理桌面' }).count()).toBe(0);
  });

  test('fixed Hero rejects retired geometry and persists current presentation preferences', async ({ page }) => {
    page.setViewportSize({ width: 1280, height: 900 });
    await seedHome(page);

    await page.goto('/settings/appearance/home-clock');
    await prepareInteractiveApp(page);
    await expect(page.getByRole('button', { name: '右', exact: true })).toHaveCount(0);
    await expect(page.locator('input[aria-label="時鐘大小"]')).toHaveCount(0);
    await page.evaluate(async () => {
      const { useHomeClockStore } = await import('/src/store/useHomeClockStore.ts');
      useHomeClockStore.getState().update({
        align: 'right', scale: 1.3, offsetX: 80, offsetY: 40, draggable: true,
        displayMode: 'digital-primary', showSeconds: false, showSolarTerm: false,
        showShichen: false, showPillarOutline: true,
      });
    });

    await page.goto('/');
    await prepareInteractiveApp(page);
    const closeDailyTide = page.locator('.dt-dock-close[aria-label="關閉"]');
    if (await closeDailyTide.isVisible().catch(() => false)) await closeDailyTide.click();
    const clock = page.getByTestId('moon-glass-clock');
    await expect(page.locator('.home-clock-zone')).toHaveClass(/is-center/);
    await expect(clock).toHaveAttribute('data-display-mode', 'flowday-primary');
    await expect(clock.locator('.fdc-context-line')).toHaveCount(0);
    await expect(clock.locator('.fdc-digital-clock')).not.toContainText(/:\d{2}:\d{2}/);
    const persisted = await page.evaluate(() => JSON.parse(localStorage.getItem('lunartide-home-clock-v1') || 'null')?.state?.settings);
    expect(persisted).toMatchObject({ displayMode: 'digital-primary', showSeconds: false, showSolarTerm: false, showShichen: false, showPillarOutline: true });
    expect(persisted).not.toHaveProperty('align');
    expect(persisted).not.toHaveProperty('scale');
    expect(persisted).not.toHaveProperty('offsetX');
    expect(persisted).not.toHaveProperty('draggable');
  });

  test('no console.error / pageerror / unhandledrejection on Home', async ({ page }) => {
    const errors: string[] = [];
    const pageErrors: string[] = [];
    const rejections: string[] = [];
    page.on('console', (msg) => { if (msg.type() === 'error') errors.push(msg.text()); });
    page.on('pageerror', (err) => pageErrors.push(err.message));
    page.on('unhandledrejection', () => rejections.push('rejection'));

    page.setViewportSize({ width: 1280, height: 900 });
    await seedHome(page);
    await page.waitForTimeout(500);

    expect(errors).toEqual([]);
    expect(pageErrors).toEqual([]);
    expect(rejections).toEqual([]);
  });
});
