import { expect, test, type Page } from '@playwright/test';
import { prepareInteractiveApp } from './helpers/unlock';
import { HOME_WIDGET_REGISTRY, WIDGET_GALLERY_CATEGORIES } from '../src/features/home/widgetRegistry';

type RuntimeProbe = { consoleErrors: string[]; pageErrors: string[] };

function watchRuntime(page: Page): RuntimeProbe {
  const probe: RuntimeProbe = { consoleErrors: [], pageErrors: [] };
  page.on('console', (message) => { if (message.type() === 'error') probe.consoleErrors.push(message.text()); });
  page.on('pageerror', (error) => probe.pageErrors.push(error.message));
  return probe;
}

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    const today = new Date().toLocaleDateString('sv-SE');
    localStorage.setItem('lunartide_data', JSON.stringify({ version: 0, state: { auth: { authEnabled: false }, theme: 'light', profile: { displayName: '月潮測試' }, partner: { name: 'LUNARIS' }, todos: [], focusSessionLog: [], healthRecords: [], mealEntries: [], diaryEntries: [], activityLogs: [], conversations: [], messages: [], providers: [], memoryEntries: [], subscriptions: [], agentTools: [], chatContacts: [], aiPrompting: { worldBookEntries: [] } } }));
    localStorage.setItem('lunartide_update_seen_version_v1', '2026.08.09');
    if (!sessionStorage.getItem('home-phase16-ready')) {
      localStorage.removeItem('lunartide-home-widget-layout-v1');
      localStorage.setItem('lunartide-check-in', JSON.stringify({ version: 1, state: { records: [], corrections: [], settlements: [], milestoneRewards: [], dismissedTodayDate: today } }));
      sessionStorage.setItem('home-phase16-ready', '1');
    }
    (window as Window & { __phase16Unhandled?: string[] }).__phase16Unhandled = [];
    window.addEventListener('unhandledrejection', (event) => (window as Window & { __phase16Unhandled?: string[] }).__phase16Unhandled!.push(String(event.reason)));
  });
});

async function openHome(page: Page) {
  await page.goto('/');
  await prepareInteractiveApp(page);
  await expect(page.locator('[data-home-editable-grid]')).toBeVisible();
}

test('default desktop matches the canonical default-visible registry set', async ({ page }) => {
  const runtime = watchRuntime(page);
  await page.setViewportSize({ width: 1440, height: 1000 });
  await openHome(page);
  const expectedVisible = Object.values(HOME_WIDGET_REGISTRY).filter((widget) => widget.defaultVisible).map((widget) => widget.id).sort();
  const actualVisible = (await page.locator('[data-widget-id]:not([hidden])').evaluateAll((nodes) => nodes.map((node) => node.getAttribute('data-widget-id')).filter(Boolean).sort())) as string[];
  expect(actualVisible).toEqual(expectedVisible);
  expect(new Set(actualVisible).size).toBe(actualVisible.length);
  for (const widget of Object.values(HOME_WIDGET_REGISTRY).filter((item) => !item.defaultVisible)) {
    await expect(page.locator(`[data-widget-id="${widget.id}"]`)).toHaveCount(0);
  }
  await page.locator('.home-fixed-zone').scrollIntoViewIfNeeded();
  await page.screenshot({ path: 'e2e/screenshots/home-workspace-phase1.6-desktop.png' });
  await page.screenshot({ path: 'e2e/screenshots/home-visual-default-light.png' });
  expect(runtime).toEqual({ consoleErrors: [], pageErrors: [] });
});

test('gallery adds, removes, groups and persists a widget', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await openHome(page);
  await page.getByRole('button', { name: '編輯首頁' }).click();
  await page.getByRole('button', { name: '新增小組件' }).click();
  const gallery = page.getByRole('dialog', { name: '新增小組件' });
  const expectedCategories = WIDGET_GALLERY_CATEGORIES.map((category) => category.label);
  expect(await gallery.getByRole('tab').allTextContents()).toEqual(expectedCategories);
  expect(new Set(expectedCategories).size).toBe(expectedCategories.length);
  for (const category of expectedCategories) await expect(gallery.getByRole('tab', { name: category, exact: true })).toBeVisible();
  const hydration = gallery.locator('.hwg-gallery-item').filter({ hasText: '今日飲水' });
  await expect(hydration).toContainText('快捷：+100 ml · +250 ml · +500 ml');
  await hydration.getByRole('button', { name: '＋ 加入桌面' }).click();
  await page.getByRole('button', { name: '關閉' }).click();
  await expect(page.locator('[data-widget-id="home-hydration"]')).toBeVisible();
  await page.getByRole('button', { name: '新增小組件' }).click();
  await gallery.locator('.hwg-gallery-item').filter({ hasText: '今日飲水' }).getByRole('button', { name: '移除桌面' }).click();
  await page.getByRole('button', { name: '關閉' }).click();
  await expect(page.locator('[data-widget-id="home-hydration"]')).toHaveCount(0);
  await page.getByRole('button', { name: '新增小組件' }).click();
  await gallery.locator('.hwg-gallery-item').filter({ hasText: '今日飲水' }).getByRole('button', { name: '＋ 加入桌面' }).click();
  await page.getByRole('button', { name: '關閉' }).click();
  await page.getByRole('button', { name: '完成' }).click();
  await page.reload();
  await prepareInteractiveApp(page);
  await expect(page.locator('[data-widget-id="home-hydration"]')).toBeVisible();
});

test('core widgets retain free reorder and auto packing modes', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await openHome(page);
  await page.getByRole('button', { name: '編輯首頁' }).click();
  const checkIn = page.locator('[data-widget-id="home-checkin"]');
  const before = await checkIn.evaluate((element) => ({ column: getComputedStyle(element).gridColumnStart, row: getComputedStyle(element).gridRowStart }));
  const handle = checkIn.locator('.hwg-drag-handle');
  const box = await handle.boundingBox();
  if (!box) throw new Error('check-in drag handle missing');
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await page.mouse.move(box.x + 220, box.y + 190, { steps: 8 });
  await page.mouse.up();
  const after = await checkIn.evaluate((element) => ({ column: getComputedStyle(element).gridColumnStart, row: getComputedStyle(element).gridRowStart }));
  expect(after).not.toEqual(before);
  await page.getByRole('button', { name: '切換到自動模式' }).click();
  await page.getByRole('button', { name: '整理並切換' }).click();
  await expect(page.getByRole('button', { name: '切換到自由模式' })).toBeVisible();
  await expect.poll(() => checkIn.evaluate((element) => getComputedStyle(element).transform)).toBe('none');
  const rectangles = await page.locator('[data-widget-id]').evaluateAll((nodes) => nodes.map((node) => { const rect = node.getBoundingClientRect(); return { id: node.getAttribute('data-widget-id'), className: node.className, transform: getComputedStyle(node).transform, left: rect.left, top: rect.top, right: rect.right, bottom: rect.bottom }; }));
  for (let i = 0; i < rectangles.length; i += 1) for (let j = i + 1; j < rectangles.length; j += 1) {
    const a = rectangles[i]; const b = rectangles[j];
    expect(a.right <= b.left || b.right <= a.left || a.bottom <= b.top || b.bottom <= a.top, `${a.id} overlaps ${b.id}: ${JSON.stringify({ a, b })}`).toBe(true);
  }
});

test('one tap check-in updates the widget and shows an accurate receipt', async ({ page }) => {
  const runtime = watchRuntime(page);
  await page.setViewportSize({ width: 1440, height: 1000 });
  await openHome(page);
  const widget = page.locator('[data-widget-id="home-checkin"]');
  await expect(widget).toContainText('五行流日打卡');
  await widget.getByRole('button', { name: '留下今日潮印', exact: true }).click();
  const receipt = page.getByTestId('home-checkin-receipt');
  await expect(receipt).toBeVisible();
  await receipt.locator('.home-checkin-receipt').hover();
  await page.screenshot({ path: 'e2e/screenshots/home-workspace-phase1.6-desktop-receipt.png' });
  await page.screenshot({ path: 'e2e/screenshots/home-visual-checkin-receipt.png' });
  const expectedDate = await page.evaluate(() => new Date().toLocaleDateString('sv-SE'));
  await expect(receipt).toContainText('月潮簽到回執');
  await expect(receipt).toContainText(expectedDate);
  await expect(receipt).toContainText(/\d{2}:\d{2}/);
  await expect(receipt).toContainText('今日已打卡');
  await expect(receipt).toContainText('連續簽到1 天');
  await expect(receipt).toContainText('本月打卡1 次');
  await expect(widget).toContainText(/今日潮印 \d{2}:\d{2}/);
  await receipt.getByRole('button', { name: '查看詳情' }).click();
  await expect(page.locator('.dt-window')).toBeVisible();
  expect(runtime).toEqual({ consoleErrors: [], pageErrors: [] });
  expect(await page.evaluate(() => (window as Window & { __phase16Unhandled?: string[] }).__phase16Unhandled)).toEqual([]);
});

test('check-in and widget state survive reload', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await openHome(page);
  const widget = page.locator('[data-widget-id="home-checkin"]');
  await widget.getByRole('button', { name: '留下今日潮印', exact: true }).click();
  await expect(widget).toContainText('今日潮印');
  await page.reload();
  await prepareInteractiveApp(page);
  await expect(page.locator('[data-widget-id="home-checkin"]')).toContainText('今日潮印');
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem('lunartide-check-in') || '{}').state.records.length)).toBe(1);
});

for (const viewport of [{ name: 'mobile', width: 390, height: 844 }, { name: 'tablet', width: 820, height: 1000 }]) {
  test(`${viewport.name} layout has no horizontal overflow`, async ({ page }) => {
    const runtime = watchRuntime(page);
    await page.setViewportSize({ width: viewport.width, height: viewport.height });
    await openHome(page);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);
    if (viewport.name === 'mobile') {
      await page.locator('.home-fixed-zone').scrollIntoViewIfNeeded();
      await page.screenshot({ path: 'e2e/screenshots/home-workspace-phase1.6-mobile.png' });
      await page.screenshot({ path: 'e2e/screenshots/home-visual-mobile-390.png' });
    }
    expect(runtime).toEqual({ consoleErrors: [], pageErrors: [] });
  });
}
