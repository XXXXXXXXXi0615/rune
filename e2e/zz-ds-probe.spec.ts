import { test } from '@playwright/test';
import { prepareInteractiveApp, unlockWithDefaults } from './helpers/unlock';

test('daily status capability probe', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.route('http://127.0.0.1:47832/**', r => r.fulfill({ status: 503 }));
  await unlockWithDefaults(page);
  await page.goto('/');
  await prepareInteractiveApp(page);
  await page.getByTestId('top-utility-main').click();
  await page.waitForTimeout(600);
  const tabs = await page.locator('.dt-dock-tabs [role="tab"]').allTextContents();
  console.log('TABS ' + JSON.stringify(tabs));
  const calBefore = await page.locator('.dt-calendar-cell').count();
  const checkinTab = page.locator('.dt-dock-tabs [role="tab"]').first();
  await checkinTab.click();
  await page.waitForTimeout(500);
  const calAfter = await page.locator('.dt-calendar-cell').count();
  const todayCells = await page.locator('.dt-calendar-cell--today').count();
  console.log('CAL before=' + calBefore + ' after=' + calAfter + ' today=' + todayCells);
  await page.screenshot({ path: '/tmp/ds-checkin-tab.png' });
});
