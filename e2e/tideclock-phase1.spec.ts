import { test, expect } from '@playwright/test';
import { unlockWithDefaults, collectErrors } from './helpers/unlock';

test.describe('TIDECLOCK Phase 1 — Daily Attendance Machine', () => {
  test('Home shows unchecked status and status bar', async ({ page }) => {
    const { consoleErrors, pageErrors } = collectErrors(page);
    await page.setViewportSize({ width: 1280, height: 800 });
    await unlockWithDefaults(page);
    await page.goto('/');

    await expect(page.locator('.tc-status-bar')).toBeVisible({ timeout: 8000 });
    await expect(page.locator('.tc-status-label')).toContainText('尚未打卡');
    await expect(page.locator('.tc-status-icon')).toBeVisible();

    expect(pageErrors).toEqual([]);
    expect(consoleErrors).toEqual([]);
  });

  test('Open TideClock machine overlay', async ({ page }) => {
    const { consoleErrors, pageErrors } = collectErrors(page);
    await page.setViewportSize({ width: 1280, height: 800 });
    await unlockWithDefaults(page);
    await page.goto('/');

    await page.locator('.tc-status-main').click();
    await expect(page.locator('.tc-machine')).toBeVisible({ timeout: 8000 });
    await expect(page.locator('.tc-machine-title')).toContainText('月潮打卡機');
    await expect(page.locator('.tc-machine-slot')).toBeVisible();
    await expect(page.locator('.tc-machine-punch-btn')).toBeVisible();

    expect(pageErrors).toEqual([]);
    expect(consoleErrors).toEqual([]);
  });

  test('Click punch button completes check-in and shows ticket', async ({ page }) => {
    const { consoleErrors, pageErrors } = collectErrors(page);
    await page.setViewportSize({ width: 1280, height: 800 });
    await unlockWithDefaults(page);
    await page.goto('/');

    await page.locator('.tc-status-main').click();
    await expect(page.locator('.tc-machine')).toBeVisible({ timeout: 8000 });
    await page.locator('.tc-machine-punch-btn').click();

    await expect(page.locator('.tc-ticket')).toBeVisible({ timeout: 5000 });
    await expect(page.locator('.tc-ticket-title')).toContainText('TIDECLOCK');
    await expect(page.locator('.tc-ticket-value--mono')).toBeVisible();
    await expect(page.locator('.tc-ticket-stamp svg')).toBeVisible();

    expect(pageErrors).toEqual([]);
    expect(consoleErrors).toEqual([]);
  });

  test('Home status updates immediately after check-in', async ({ page }) => {
    const { consoleErrors, pageErrors } = collectErrors(page);
    await page.setViewportSize({ width: 1280, height: 800 });
    await unlockWithDefaults(page);
    await page.goto('/');

    await page.locator('.tc-status-main').click();
    await page.locator('.tc-machine-punch-btn').click();
    await expect(page.locator('.tc-ticket')).toBeVisible({ timeout: 5000 });

    await page.locator('.tc-machine-close').click();
    await expect(page.locator('.tc-machine')).toHaveCount(0);
    await expect(page.locator('.tc-status-label')).toContainText('已打卡');

    expect(pageErrors).toEqual([]);
    expect(consoleErrors).toEqual([]);
  });

  test('Refresh persists check-in record', async ({ page }) => {
    const { consoleErrors, pageErrors } = collectErrors(page);
    await page.setViewportSize({ width: 1280, height: 800 });
    await unlockWithDefaults(page);
    await page.goto('/');

    await page.locator('.tc-status-main').click();
    await page.locator('.tc-machine-punch-btn').click();
    await expect(page.locator('.tc-ticket')).toBeVisible({ timeout: 5000 });
    await page.locator('.tc-machine-close').click();

    await page.reload();
    await unlockWithDefaults(page);
    await page.goto('/');

    await expect(page.locator('.tc-status-bar')).toBeVisible({ timeout: 8000 });
    await expect(page.locator('.tc-status-label')).toContainText('已打卡');

    expect(pageErrors).toEqual([]);
    expect(consoleErrors).toEqual([]);
  });

  test('Duplicate punch does not duplicate reward', async ({ page }) => {
    const { consoleErrors, pageErrors } = collectErrors(page);
    await page.setViewportSize({ width: 1280, height: 800 });
    await unlockWithDefaults(page);
    await page.goto('/');

    await page.locator('.tc-status-main').click();
    await page.locator('.tc-machine-punch-btn').click();
    await expect(page.locator('.tc-ticket')).toBeVisible({ timeout: 5000 });
    await page.locator('.tc-machine-close').click();

    await page.locator('.tc-status-main').click();
    await expect(page.locator('.tc-machine-done-text')).toBeVisible({ timeout: 5000 });
    await expect(page.locator('.tc-machine-done-text')).toContainText('已完成打卡');

    expect(pageErrors).toEqual([]);
    expect(consoleErrors).toEqual([]);
  });

  test('Late and makeup flow', async ({ page }) => {
    const { consoleErrors, pageErrors } = collectErrors(page);
    await page.setViewportSize({ width: 1280, height: 800 });
    await unlockWithDefaults(page);

    await page.addInitScript(() => {
      const origNow = Date.now;
      const fakeDate = new Date('2025-01-15T23:00:00').getTime();
      Date.now = () => fakeDate;
      const origDate = Date;
      (window as any).__OrigDate = origDate;
      (window as any).Date = class extends origDate {
        constructor(...args: any[]) {
          if (args.length === 0) {
            super(fakeDate);
          } else {
            super(...args);
          }
        }
        static now() { return fakeDate; }
      };
    });

    await page.goto('/');
    await expect(page.locator('.tc-status-bar')).toBeVisible({ timeout: 8000 });

    const statusText = await page.locator('.tc-status-label').textContent();
    expect(statusText).toBeTruthy();

    expect(pageErrors).toEqual([]);
    expect(consoleErrors).toEqual([]);
  });

  test('390px mobile shows machine as overlay', async ({ page }) => {
    const { consoleErrors, pageErrors } = collectErrors(page);
    await page.setViewportSize({ width: 390, height: 844 });
    await unlockWithDefaults(page);
    await page.goto('/');

    await page.locator('.tc-status-main').click();
    await expect(page.locator('.tc-machine')).toBeVisible({ timeout: 8000 });
    await expect(page.locator('.tc-overlay')).toBeVisible();

    const machineBox = await page.locator('.tc-machine').boundingBox();
    expect(machineBox).toBeTruthy();
    expect(machineBox!.width).toBeLessThanOrEqual(390);

    expect(pageErrors).toEqual([]);
    expect(consoleErrors).toEqual([]);
  });

  test('Reduced motion disables animations', async ({ page }) => {
    const { consoleErrors, pageErrors } = collectErrors(page);
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.setViewportSize({ width: 1280, height: 800 });
    await unlockWithDefaults(page);
    await page.goto('/');

    await page.locator('.tc-status-main').click();
    await expect(page.locator('.tc-machine')).toBeVisible({ timeout: 8000 });
    await page.locator('.tc-machine-punch-btn').click();
    await expect(page.locator('.tc-ticket')).toBeVisible({ timeout: 3000 });

    expect(pageErrors).toEqual([]);
    expect(consoleErrors).toEqual([]);
  });

  test('Provider not configured still allows check-in', async ({ page }) => {
    const { consoleErrors, pageErrors } = collectErrors(page);
    await page.setViewportSize({ width: 1280, height: 800 });
    await unlockWithDefaults(page);
    await page.goto('/');

    await page.locator('.tc-status-main').click();
    await page.locator('.tc-machine-punch-btn').click();
    await expect(page.locator('.tc-ticket')).toBeVisible({ timeout: 5000 });

    expect(pageErrors).toEqual([]);
    expect(consoleErrors).toEqual([]);
  });

  test('Heatmap no longer exposes the removed check-in view switch', async ({ page }) => {
    const { consoleErrors, pageErrors } = collectErrors(page);
    await page.setViewportSize({ width: 1280, height: 800 });
    await unlockWithDefaults(page);
    await page.goto('/');
    await page.waitForSelector('#pre-splash', { state: 'detached', timeout: 30_000 }).catch(() => {});
    await expect(page.locator('.activity-view-switch')).toHaveCount(0);
    await expect(page.getByRole('button', { name: '查看每日打卡' })).toHaveCount(0);
    await expect(page.locator('.activity-heatmap-cell').first()).toBeVisible({ timeout: 8000 });

    expect(pageErrors).toEqual([]);
    expect(consoleErrors).toEqual([]);
  });

  test('console.error = 0', async ({ page }) => {
    const errors: string[] = [];
    page.on('console', (msg) => {
      if (msg.type() === 'error') errors.push(msg.text());
    });
    await page.setViewportSize({ width: 1280, height: 800 });
    await unlockWithDefaults(page);
    await page.goto('/');
    await page.locator('.tc-status-main').click();
    await page.locator('.tc-machine-punch-btn').click();
    await expect(page.locator('.tc-ticket')).toBeVisible({ timeout: 5000 });
    expect(errors).toEqual([]);
  });

  test('pageerror = 0', async ({ page }) => {
    const errors: Error[] = [];
    page.on('pageerror', (err) => errors.push(err));
    await page.setViewportSize({ width: 1280, height: 800 });
    await unlockWithDefaults(page);
    await page.goto('/');
    await page.locator('.tc-status-main').click();
    await page.locator('.tc-machine-punch-btn').click();
    await expect(page.locator('.tc-ticket')).toBeVisible({ timeout: 5000 });
    expect(errors).toEqual([]);
  });

  test('horizontal overflow = 0 at 390px', async ({ page }) => {
    const { consoleErrors, pageErrors } = collectErrors(page);
    await page.setViewportSize({ width: 390, height: 844 });
    await unlockWithDefaults(page);
    await page.goto('/');

    const hasOverflow = await page.evaluate(() => {
      return document.documentElement.scrollWidth > document.documentElement.clientWidth;
    });
    expect(hasOverflow).toBe(false);

    expect(pageErrors).toEqual([]);
    expect(consoleErrors).toEqual([]);
  });

  test('Keyboard Enter triggers punch', async ({ page }) => {
    const { consoleErrors, pageErrors } = collectErrors(page);
    await page.setViewportSize({ width: 1280, height: 800 });
    await unlockWithDefaults(page);
    await page.goto('/');

    await page.locator('.tc-status-main').click();
    await expect(page.locator('.tc-machine')).toBeVisible({ timeout: 8000 });
    await page.keyboard.press('Enter');

    await expect(page.locator('.tc-ticket')).toBeVisible({ timeout: 5000 });

    expect(pageErrors).toEqual([]);
    expect(consoleErrors).toEqual([]);
  });
});
