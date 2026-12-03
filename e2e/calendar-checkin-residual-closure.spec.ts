import { expect, test, type Page } from '@playwright/test';
import { prepareInteractiveApp, unlockWithDefaults } from './helpers/unlock';

const VIEWPORTS = [
  { width: 360, height: 800 },
  { width: 390, height: 844 },
  { width: 430, height: 932 },
  { width: 1440, height: 900 },
] as const;

const CALENDAR_ENTRY_POINTS = [
  '/calendar',
  '/calendar?tab=checkin',
  '/calendar?view=checkin',
] as const;

async function assertRetiredCalendarCheckIn(page: Page, width: number) {
  const calendar = page.locator('#calendar-view');
  await expect(calendar).toBeVisible();
  await expect(calendar.getByText('Rune 打卡', { exact: true })).toHaveCount(0);
  await expect(calendar.getByText('記錄每一天。', { exact: true })).toHaveCount(0);
  await expect(calendar.getByRole('button', { name: '回到 Rune', exact: true })).toHaveCount(0);
  await expect(calendar.getByText('連續天數', { exact: true })).toHaveCount(0);
  await expect(calendar.getByText('本月打卡', { exact: true })).toHaveCount(0);
  await expect(calendar.getByText('本月漏簽', { exact: true })).toHaveCount(0);
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBe(0);
  expect(await page.evaluate(() => document.querySelector('.app-main')?.scrollWidth ?? 0)).toBeLessThanOrEqual(width);
  await page.locator('.app-main').evaluate((node) => { node.scrollTop = node.scrollHeight; });
  const panelBox = await calendar.locator('[role="tabpanel"]:visible').boundingBox();
  const dockBox = await page.locator('.mobile-tab-bar').boundingBox();
  expect(panelBox && dockBox && panelBox.y + panelBox.height <= dockBox.y).toBe(true);
}

for (const viewport of VIEWPORTS) {
  test(`${viewport.width}x${viewport.height}: Calendar has no residual check-in presentation`, async ({ page }) => {
    const runtime = { consoleErrors: [] as string[], pageErrors: [] as string[] };
    page.on('console', (message) => {
      if (message.type() === 'error') runtime.consoleErrors.push(message.text());
    });
    page.on('pageerror', (error) => runtime.pageErrors.push(error.message));
    await page.addInitScript(() => {
      (window as Window & { __calendarUnhandled?: string[] }).__calendarUnhandled = [];
      window.addEventListener('unhandledrejection', (event) => {
        (window as Window & { __calendarUnhandled?: string[] }).__calendarUnhandled?.push(String(event.reason));
      });
    });
    await page.setViewportSize(viewport);
    await unlockWithDefaults(page);

    for (const route of CALENDAR_ENTRY_POINTS) {
      await page.goto(route);
      await prepareInteractiveApp(page);
      await assertRetiredCalendarCheckIn(page, viewport.width);
    }

    expect(runtime.consoleErrors).toEqual([]);
    expect(runtime.pageErrors).toEqual([]);
    expect(await page.evaluate(() => (window as Window & { __calendarUnhandled?: string[] }).__calendarUnhandled ?? [])).toEqual([]);
  });
}
