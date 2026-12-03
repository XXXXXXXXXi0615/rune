import { expect, test, type Page } from '@playwright/test';
import { collectErrors, expectClean, prepareInteractiveApp, unlockWithDefaults } from './helpers/unlock';

const DESKTOP = [
  { width: 1024, height: 768 },
  { width: 1280, height: 800 },
  { width: 1440, height: 900 },
] as const;

const MOBILE = [
  { width: 360, height: 800 },
  { width: 390, height: 844 },
  { width: 430, height: 932 },
] as const;

async function boot(page: Page, width: number, height: number) {
  const errors = collectErrors(page);
  await page.setViewportSize({ width, height });
  await unlockWithDefaults(page);
  await page.goto('/calendar?date=2026-10-03', { waitUntil: 'commit' });
  await prepareInteractiveApp(page);
  await expect(page.getByTestId('calendar-main-stage')).toBeVisible();
  return errors;
}

async function documentOverflow(page: Page) {
  return page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
}

for (const viewport of DESKTOP) {
  test(`${viewport.width} desktop workspace is content-height and remains a two-part composition`, async ({ page }) => {
    const errors = await boot(page, viewport.width, viewport.height);
    const stage = page.getByTestId('calendar-main-stage');
    await expect(stage).toHaveAttribute('data-calendar-workspace', 'docked');

    const geometry = await page.evaluate(() => {
      const rect = (selector: string) => {
        const box = document.querySelector(selector)!.getBoundingClientRect();
        return { x: box.x, y: box.y, width: box.width, height: box.height, bottom: box.bottom };
      };
      return {
        view: rect('.timehub-view'),
        stage: rect('.calendar-main-stage'),
        card: rect('.timehub-calendar-card'),
        layout: rect('.calendar-utility-layout'),
        panel: rect('.calendar-utility-panel'),
        rail: rect('.calendar-utility-rail'),
        monthFontSize: Number.parseFloat(getComputedStyle(document.querySelector('.cal-month-label')!).fontSize),
      };
    });

    expect(geometry.card.width).toBeGreaterThanOrEqual(560);
    expect(geometry.card.width).toBeLessThanOrEqual(600);
    expect(geometry.panel.width).toBeGreaterThanOrEqual(280);
    expect(geometry.panel.width).toBeLessThanOrEqual(320);
    expect(geometry.rail.width).toBeGreaterThanOrEqual(44);
    expect(geometry.rail.width).toBeLessThanOrEqual(48);
    expect(Math.abs(geometry.card.y - geometry.panel.y)).toBeLessThanOrEqual(1);
    expect(geometry.stage.height).toBeLessThanOrEqual(Math.max(geometry.card.height, geometry.layout.height) + 1);
    expect(geometry.view.bottom - geometry.stage.bottom).toBeLessThanOrEqual(28);
    expect(geometry.monthFontSize).toBeLessThanOrEqual(22);
    expect(await documentOverflow(page)).toBe(0);
    expectClean(errors.pageErrors, errors.consoleErrors);
  });
}

for (const viewport of MOBILE) {
  test(`${viewport.width} mobile sheet geometry remains frozen`, async ({ page }) => {
    const errors = await boot(page, viewport.width, viewport.height);
    const stage = page.getByTestId('calendar-main-stage');
    await expect(stage).toHaveAttribute('data-calendar-workspace', 'sheet');
    await expect(page.locator('.calendar-utility-rail')).toHaveCount(0);

    const day = page.locator('.cal-day:not(.other-month)').filter({ hasText: /^12/ }).first();
    await day.click();
    const sheet = page.locator('.mobile-shell-overlay--dialog.calendar-inspector-modal');
    await expect(sheet.getByTestId('calendar-utility-panel')).toBeVisible();
    await expect(sheet.getByTestId('calendar-utility-panel')).toHaveAttribute('data-presentation', 'modal');
    expect(await documentOverflow(page)).toBe(0);
    expectClean(errors.pageErrors, errors.consoleErrors);
  });
}
