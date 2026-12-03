import { expect, test, type Page } from '@playwright/test';
import { prepareInteractiveApp } from './helpers/unlock';

type RuntimeProbe = { consoleErrors: string[]; pageErrors: string[] };

function watchRuntime(page: Page): RuntimeProbe {
  const probe: RuntimeProbe = { consoleErrors: [], pageErrors: [] };
  page.on('console', (message) => { if (message.type() === 'error') probe.consoleErrors.push(message.text()); });
  page.on('pageerror', (error) => probe.pageErrors.push(error.message));
  return probe;
}

async function seed(page: Page, mode: 'empty' | 'populated', size: 'medium' | 'full' = 'medium', theme = 'light') {
  await page.addInitScript(({ activityMode, widgetSize, selectedTheme }) => {
    const at = (offset: number, count: number) => Array.from({ length: count }, (_, index) => ({
      id: `activity-${offset}-${index}`, type: 'todo', title: '測試活動', createdAt: Date.now() + offset * 86400000 + index * 1000, read: false, level: 'info',
    }));
    const logs = activityMode === 'populated'
      ? [...at(0, 7), ...at(-1, 4), ...at(-2, 2), ...at(-3, 1), ...at(2, 9)]
      : [];
    localStorage.setItem('lunartide_data', JSON.stringify({ version: 0, state: { auth: { authEnabled: false }, theme: selectedTheme, activityLogs: logs, todos: [], focusSessionLog: [], healthRecords: [], mealEntries: [], diaryEntries: [], conversations: [], messages: [], providers: [], memoryEntries: [], subscriptions: [], agentTools: [], chatContacts: [], aiPrompting: { worldBookEntries: [] } } }));
    const placement = { widgetId: 'home-activity-heatmap', size: widgetSize, x: 0, y: 0, w: widgetSize === 'full' ? 12 : 6, h: 2, hidden: false };
    const hidden = ['home-checkin', 'home-today-task', 'home-period', 'home-hydration', 'home-anniversary', 'home-lunaris'].map((widgetId, order) => ({ widgetId, size: 'small', x: 0, y: order + 2, w: 2, h: 2, hidden: true }));
    localStorage.setItem('lunartide-home-widget-layout-v1', JSON.stringify({ version: 5, state: { desktop: [placement, ...hidden], tablet: [placement, ...hidden], mobile: [placement, ...hidden], version: 5, schemaVersion: 5, layoutMode: 'free', userEdited: true, updatedAt: new Date().toISOString() } }));
    localStorage.setItem('lunartide_update_seen_version_v1', '2026.08.09');
    (window as Window & { __activityUnhandled?: string[] }).__activityUnhandled = [];
    window.addEventListener('unhandledrejection', (event) => (window as Window & { __activityUnhandled?: string[] }).__activityUnhandled!.push(String(event.reason)));
  }, { activityMode: mode, widgetSize: size, selectedTheme: theme });
  await page.goto('/');
  await prepareInteractiveApp(page);
  await expect(page.locator('[data-home-widget-id="home-activity-heatmap"]')).toBeVisible();
}

async function expectClean(page: Page, runtime: RuntimeProbe) {
  expect(runtime).toEqual({ consoleErrors: [], pageErrors: [] });
  expect(await page.evaluate(() => (window as Window & { __activityUnhandled?: string[] }).__activityUnhandled)).toEqual([]);
}

function localDateKey(offset: number) {
  const date = new Date(Date.now() + offset * 86400000);
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
}

test('empty medium always renders eight deterministic weeks', async ({ page }, testInfo) => {
  const runtime = watchRuntime(page);
  await page.setViewportSize({ width: 1280, height: 900 });
  await seed(page, 'empty');
  const widget = page.locator('[data-home-widget-id="home-activity-heatmap"]');
  await expect(widget.locator('.home-activity-widget__cell')).toHaveCount(56);
  await expect(widget.locator('[data-count="0"]')).toHaveCount(56);
  await expect(widget).toContainText('暫無活動 · 從今天留下第一格');
  expect((await widget.boundingBox())!.height).toBeLessThanOrEqual(220);
  if (testInfo.project.name === 'chromium') await widget.screenshot({ path: 'e2e/screenshots/home-activity-empty-heatmap.png' });
  await page.reload();
  await prepareInteractiveApp(page);
  await expect(widget.locator('.home-activity-widget__cell')).toHaveCount(56);
  await expectClean(page, runtime);
});

test('real counts map to levels and full mode renders sixteen weeks', async ({ page }, testInfo) => {
  const runtime = watchRuntime(page);
  await page.setViewportSize({ width: 1440, height: 900 });
  await seed(page, 'populated', 'full');
  const widget = page.locator('[data-home-widget-id="home-activity-heatmap"]');
  await expect(widget.locator('.home-activity-widget__cell')).toHaveCount(112);
  await expect(widget.locator(`[data-date="${localDateKey(-3)}"][data-count="1"][data-level="1"]`)).toHaveCount(1);
  await expect(widget.locator(`[data-date="${localDateKey(-2)}"][data-count="2"][data-level="2"]`)).toHaveCount(1);
  await expect(widget.locator(`[data-date="${localDateKey(-1)}"][data-count="4"][data-level="3"]`)).toHaveCount(1);
  await expect(widget.locator(`[data-date="${localDateKey(0)}"][data-level="4"]`)).toHaveCount(1);
  await expect(widget.locator('.is-future:not([data-count="0"])')).toHaveCount(0);
  await expect(widget).toContainText(/本週 \d+ 次 · 連續 4 天/);
  if (testInfo.project.name === 'chromium') await widget.screenshot({ path: 'e2e/screenshots/home-activity-populated-heatmap.png' });
  await expectClean(page, runtime);
});

test('390px dark mode has no overflow and cell tap reveals date and count', async ({ page }, testInfo) => {
  const runtime = watchRuntime(page);
  await page.setViewportSize({ width: 390, height: 844 });
  await seed(page, 'empty', 'medium', 'dark');
  const widget = page.locator('[data-home-widget-id="home-activity-heatmap"]');
  await widget.locator('.home-activity-widget__cell:not(.is-future)').first().click();
  await expect(widget.locator('.home-activity-widget__selection')).toContainText('0 次活動');
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);
  if (testInfo.project.name === 'chromium') await page.screenshot({ path: 'e2e/screenshots/home-activity-mobile-390.png', fullPage: true });
  await expectClean(page, runtime);
});
