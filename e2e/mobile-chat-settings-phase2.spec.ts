import { expect, test, type Page } from '@playwright/test';
import { collectErrors, expectClean, prepareInteractiveApp, unlockWithDefaults } from './helpers/unlock';

async function open(page: Page, route: string, width = 390, height = 844) {
  await page.setViewportSize({ width, height });
  await unlockWithDefaults(page);
  await page.goto(route);
  await prepareInteractiveApp(page);
}

test('AI connection is a plain route page with no provider dialog', async ({ page }) => {
  const errors = collectErrors(page);
  await open(page, '/settings/advanced/providers');
  await expect(page).toHaveURL(/\/settings\/chat\/ai-connection$/);
  await expect(page.getByRole('heading', { name: '閘道連線' })).toBeVisible();
  await expect(page.getByRole('button', { name: /新增提供者/ })).toHaveCount(0);
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(page.locator('#app')).not.toHaveClass(/app--mobile-overlay-open/);
  await page.getByTestId('settings-ai-advanced').locator('summary').click();
  await expect(page.getByText('上下文訊息數')).toBeVisible();
  await expect(page.getByText('思考動畫')).toHaveCount(0);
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
