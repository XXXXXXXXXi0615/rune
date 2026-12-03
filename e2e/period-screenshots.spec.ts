import { test, type Page } from '@playwright/test';
import { unlockWithDefaults, prepareInteractiveApp } from './helpers/unlock';
import { expect } from '@playwright/test';

const PERIOD_LAYOUT = {
  state: {
    desktop: [
      { widgetId: 'home-checkin', size: 'wide', order: 0, hidden: false },
      { widgetId: 'home-period', size: 'small', order: 1, hidden: false },
      { widgetId: 'home-today-task', size: 'wide', order: 2, hidden: false },
      { widgetId: 'home-anniversary', size: 'small', order: 3, hidden: false },
      { widgetId: 'home-lunaris', size: 'medium', order: 4, hidden: false },
      { widgetId: 'home-activity-heatmap', size: 'full', order: 5, hidden: false },
    ],
    tablet: [
      { widgetId: 'home-checkin', size: 'wide', order: 0, hidden: false },
      { widgetId: 'home-period', size: 'small', order: 1, hidden: false },
      { widgetId: 'home-today-task', size: 'wide', order: 2, hidden: false },
      { widgetId: 'home-anniversary', size: 'small', order: 3, hidden: false },
      { widgetId: 'home-lunaris', size: 'medium', order: 4, hidden: false },
      { widgetId: 'home-activity-heatmap', size: 'full', order: 5, hidden: false },
    ],
    mobile: [
      { widgetId: 'home-checkin', size: 'wide', order: 0, hidden: false },
      { widgetId: 'home-period', size: 'small', order: 1, hidden: false },
      { widgetId: 'home-today-task', size: 'wide', order: 2, hidden: false },
      { widgetId: 'home-anniversary', size: 'small', order: 3, hidden: false },
      { widgetId: 'home-lunaris', size: 'medium', order: 4, hidden: false },
      { widgetId: 'home-activity-heatmap', size: 'full', order: 5, hidden: false },
    ],
    version: 3, schemaVersion: 3, userEdited: false,
    updatedAt: new Date().toISOString(),
  },
  version: 3,
};

async function seed(page: Page) {
  await unlockWithDefaults(page);
  await page.addInitScript((layout: unknown) => {
    const done = sessionStorage.getItem('__period_ss');
    if (!done) {
      const t = new Date();
      const ds = `${t.getFullYear()}-${String(t.getMonth() + 1).padStart(2, '0')}-${String(t.getDate()).padStart(2, '0')}`;
      localStorage.setItem('lunartide_data', JSON.stringify({
        state: { auth: { authEnabled: false }, water: { goalMl: 2000, cupMl: 250, todayMl: 500, updatedDate: ds, reminderOn: false, reminderInterval: 60, dailyLogs: {} } },
      }));
      localStorage.setItem('lunartide-home-widget-layout-v1', JSON.stringify(layout));
      const recs = [{ id: 'seed-p1', startDate: ds, endDate: ds, symptoms: ['腹痛'], notes: '', createdAt: Date.now(), mood: 'calm', flowLevel: '中', symptomRawText: '腹痛', symptomTags: ['腹痛'], _schemaVersion: 1 }];
      localStorage.setItem('lunartide_period_records_v1', JSON.stringify(recs));
      sessionStorage.setItem('__period_ss', '1');
    }
  }, PERIOD_LAYOUT);
  await page.goto('/period');
  await prepareInteractiveApp(page);
  await page.waitForTimeout(1500);
}

test('screenshots', async ({ page }) => {
  // Desktop dashboard
  await page.setViewportSize({ width: 1280, height: 900 });
  await seed(page);
  await page.screenshot({ path: 'artifacts/period-phase3.2a-desktop-dashboard.png', fullPage: false });

  // Desktop symptoms modal
  await page.locator('[data-card-id="symptoms"]').click();
  await page.waitForTimeout(400);
  await page.screenshot({ path: 'artifacts/period-phase3.2a-desktop-symptoms.png', fullPage: false });

  // Close modal (shared composer family: clean close via cancel)
  await page.getByTestId('period-record-sheet').getByRole('button', { name: '取消' }).click();
  await expect(page.getByTestId('period-record-sheet')).toHaveCount(0);
  await page.waitForTimeout(300);

  // Mobile dashboard
  await page.setViewportSize({ width: 390, height: 844 });
  await page.waitForTimeout(500);
  await page.screenshot({ path: 'artifacts/period-phase3.2a-mobile-dashboard.png', fullPage: false });

  // Mobile sleep modal
  await page.locator('[data-card-id="sleep"]').click();
  await page.waitForTimeout(400);
  await page.screenshot({ path: 'artifacts/period-phase3.2a-mobile-sleep.png', fullPage: false });
});
