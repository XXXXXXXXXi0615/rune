import { expect, test, type Page } from '@playwright/test';
import { collectErrors, expectClean, prepareInteractiveApp, unlockWithDefaults } from './helpers/unlock';

async function open(page: Page, route: string, width = 390, height = 844) {
  await page.setViewportSize({ width, height });
  await unlockWithDefaults(page);
  await page.goto(route);
  await prepareInteractiveApp(page);
}

test('provider editor is a centered full-screen mobile route surface', async ({ page }) => {
  const errors = collectErrors(page);
  await open(page, '/settings/advanced/providers');
  await page.getByRole('button', { name: /新增提供者/ }).first().click();
  const dialog = page.getByRole('dialog', { name: '新增提供者' });
  await expect(dialog).toBeVisible();
  const box = await dialog.boundingBox();
  expect(box).not.toBeNull();
  expect(box!.width).toBeGreaterThanOrEqual(388);
  expect(box!.height).toBeGreaterThanOrEqual(840);
  await dialog.getByRole('button', { name: '進階選項' }).click();
  await expect(dialog.getByText('上下文保留訊息數')).toBeVisible();
  await expect(dialog.getByText('思考動畫')).toHaveCount(0);
  await expect(dialog.locator('.pcw-type-grid, .pcw-type-btn')).toHaveCount(0);
  await expect(dialog.getByRole('combobox', { name: 'Provider' })).toBeVisible();
  await expect(dialog.getByLabel('Model ID')).toBeVisible();
  await expect(page.locator('#app')).toHaveClass(/app--mobile-overlay-open/);
  await dialog.getByRole('button', { name: '關閉' }).click();
  await expect(page.locator('#app')).not.toHaveClass(/app--mobile-overlay-open/);
  expectClean(errors.pageErrors, errors.consoleErrors);
});

test('retired response-display route redirects live controls to Appearance', async ({ page }) => {
  const errors = collectErrors(page);
  await open(page, '/settings');
  await expect(page.getByText('回覆顯示', { exact: true })).toHaveCount(0);
  await expect(page.getByText('思考動畫', { exact: true })).toHaveCount(0);
  await open(page, '/settings/chat/activity');
  await expect(page).toHaveURL(/\/settings\/appearance\/wallpaper#motion$/);
  const activity = page.getByTestId('appearance-activity-settings');
  await expect(activity.getByRole('heading', { name: '動畫與動態效果' })).toBeVisible();
  await expect(activity.getByRole('switch', { name: 'AI 活動動畫' })).toBeVisible();
  await expect(activity.getByRole('switch', { name: '顯示狀態文字' })).toBeVisible();
  await expect(activity.getByRole('combobox', { name: '減少動畫' })).toBeVisible();
  await expect(page.getByText('思考動畫', { exact: true })).toHaveCount(0);
  await page.goto('/settings/advanced/usage');
  await prepareInteractiveApp(page);
  await expect(page.getByText('尚無請求記錄。')).toBeVisible();
  expectClean(errors.pageErrors, errors.consoleErrors);
});

test('API usage storage keeps metadata only and prunes beyond 90 days', async ({ page }) => {
  await open(page, '/settings/advanced/usage');
  const result = await page.evaluate(async () => {
    const { useAppStore } = await import('/src/store/useAppStore.ts');
    const now = Date.now();
    useAppStore.getState().clearAiUsageLogs();
    useAppStore.getState().addAiUsageLog({ id: 'old', createdAt: now - 91 * 86400000, date: '2020-01-01', provider: 'test', model: 'old', source: 'chat', status: 'success' });
    useAppStore.getState().addAiUsageLog({ id: 'current', createdAt: now, date: new Date(now).toISOString().slice(0, 10), provider: 'test', model: 'current', source: 'chat', status: 'success', estimatedTotalTokens: 12, estimated: true });
    return useAppStore.getState().aiUsage.logs;
  });
  expect(result.map((entry) => entry.id)).toEqual(['current']);
  expect(JSON.stringify(result)).not.toContain('prompt');
  expect(JSON.stringify(result)).not.toContain('response');
  expect(JSON.stringify(result)).not.toContain('apiKey');
});
