import { expect, test, type Page } from '@playwright/test';
import { collectErrors, expectClean, prepareInteractiveApp, unlockWithDefaults } from './helpers/unlock';

const MOBILE = [
  { width: 360, height: 800 },
  { width: 390, height: 844 },
  { width: 430, height: 932 },
  { width: 820, height: 700 },
] as const;

const DESKTOP = [
  { width: 1024, height: 768 },
  { width: 1440, height: 900 },
] as const;

async function boot(page: Page, viewport: { width: number; height: number }) {
  const errors = collectErrors(page);
  await page.setViewportSize(viewport);
  await unlockWithDefaults(page);
  await page.goto('/calendar?date=2026-10-03', { waitUntil: 'commit' });
  await prepareInteractiveApp(page);
  await expect(page.getByTestId('calendar-main-stage')).toBeVisible();
  return errors;
}

async function documentOverflow(page: Page) {
  return page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
}

for (const viewport of MOBILE) {
  test(`${viewport.width} mobile-first calendar uses one column and the canonical inspector sheet`, async ({ page }) => {
    const errors = await boot(page, viewport);
    const stage = page.getByTestId('calendar-main-stage');
    await expect(stage).toHaveAttribute('data-calendar-workspace', 'sheet');
    await expect(page.locator('.calendar-utility-rail')).toHaveCount(0);
    await expect(page.getByTestId('calendar-utility-panel')).toHaveCount(0);
    expect(await documentOverflow(page)).toBe(0);

    const card = page.locator('.timehub-calendar-card');
    const cardBox = await card.boundingBox();
    expect(cardBox).not.toBeNull();
    const appBox = await page.locator('#app').boundingBox();
    expect(cardBox!.x).toBeGreaterThanOrEqual(appBox!.x + 3);
    expect(cardBox!.x + cardBox!.width).toBeLessThanOrEqual(appBox!.x + appBox!.width - 3);
    expect(cardBox!.width).toBeGreaterThan(appBox!.width - 12);

    const day = page.locator('.cal-day:not(.other-month)').filter({ hasText: /^12/ }).first();
    await day.click();
    await expect(day).toHaveAttribute('aria-pressed', 'true');
    const sheet = page.locator('.mobile-shell-overlay--sheet.calendar-inspector-sheet');
    const inspector = sheet.getByTestId('calendar-utility-panel');
    await expect(inspector).toBeVisible();
    await expect(inspector).toHaveAttribute('data-presentation', 'sheet');
    await expect(inspector.locator('.calendar-inspector-date')).toContainText('10月12日');
    await expect(inspector).toContainText('當日日程');
    await expect(inspector.getByTestId('calendar-todo-list')).toBeVisible();

    const tabs = sheet.getByRole('navigation', { name: '日曆工具' });
    await expect(tabs).toBeVisible();
    const targets = await tabs.getByRole('button').evaluateAll((nodes) => nodes.map((node) => {
      const box = node.getBoundingClientRect();
      return { width: box.width, height: box.height };
    }));
    expect(targets.every(({ width, height }) => width >= 43.99 && height >= 43.99)).toBe(true);
    await tabs.getByRole('button', { name: '身體' }).click();
    await expect(inspector.getByTestId('body-workspace')).toBeVisible();
    await inspector.getByRole('button', { name: '關閉身體面板' }).click();
    await expect(page.getByTestId('calendar-utility-panel')).toHaveCount(0);
    await expect(day).toBeVisible();
    expect(await documentOverflow(page)).toBe(0);

    const density = await page.locator('.timehub-view').evaluate((node) => {
      const view = node.getBoundingClientRect();
      const stageBox = node.querySelector('.calendar-main-stage')!.getBoundingClientRect();
      return { trailingSpace: view.bottom - stageBox.bottom, scrollHeight: node.scrollHeight };
    });
    expect(density.trailingSpace).toBeLessThanOrEqual(28);
    expect(density.scrollHeight).toBeLessThan(760);
    expectClean(errors.pageErrors, errors.consoleErrors);
  });
}

for (const viewport of DESKTOP) {
  test(`${viewport.width} desktop keeps a bounded calendar and narrow Day Inspector`, async ({ page }) => {
    const errors = await boot(page, viewport);
    const stage = page.getByTestId('calendar-main-stage');
    await expect(stage).toHaveAttribute('data-calendar-workspace', 'docked');
    const viewBox = await page.locator('.timehub-view').boundingBox();
    const cardBox = await page.locator('.timehub-calendar-card').boundingBox();
    const panelBox = await page.getByTestId('calendar-utility-panel').boundingBox();
    expect(viewBox).not.toBeNull();
    expect(cardBox).not.toBeNull();
    expect(panelBox).not.toBeNull();
    expect(viewBox!.width).toBeLessThanOrEqual(960);
    expect(cardBox!.width).toBeGreaterThanOrEqual(560);
    expect(cardBox!.width).toBeLessThanOrEqual(620);
    expect(panelBox!.width).toBeGreaterThanOrEqual(280);
    expect(panelBox!.width).toBeLessThanOrEqual(320);
    await expect(page.locator('.calendar-utility-rail')).toBeVisible();
    expect(await documentOverflow(page)).toBe(0);
    expectClean(errors.pageErrors, errors.consoleErrors);
  });
}
