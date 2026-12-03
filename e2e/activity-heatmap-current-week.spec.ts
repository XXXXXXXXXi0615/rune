import { expect, test } from '@playwright/test';

test('activity heatmap includes the current incomplete week and guards future cells', async ({ page }) => {
  const errors: string[] = [];
  const pageErrors: string[] = [];
  page.on('console', (message) => { if (message.type() === 'error') errors.push(message.text()); });
  page.on('pageerror', (error) => pageErrors.push(String(error)));
  await page.addInitScript(() => {
    const now = new Date(2026, 6, 16, 12, 0, 0).getTime();
    const diaryEntries = ['2026-07-13', '2026-07-14', '2026-07-15', '2026-07-16'].map((date, index) => ({
      id: `heatmap-diary-${index}`, author: 'user', visibility: 'private', title: '活動測試', content: '測試', date,
      createdAt: now, updatedAt: now, source: 'manual',
    }));
    const memoryEntries = [{ id: 'heatmap-reading', category: 'reading', scene: '', triggerText: '', bodyThoughts: '', anxietyLevel: 0, nextStep: '', entryShared: false, messages: [], createdAt: now, updatedAt: now }];
    const activityLogs = [{ id: 'heatmap-music', type: 'music', title: '測試音樂', detail: '', createdAt: now, read: true, level: 'info' }];
    localStorage.setItem('lunartide_data', JSON.stringify({ state: {
      auth: { authEnabled: true, username: 'test', passwordHash: 'test', isUnlocked: false },
      profile: { displayName: '測試', avatarInitial: '測', avatarColor: 'user' }, partner: { name: 'LUNARIS', avatarInitial: 'L', avatarColor: 'char' },
      diaryEntries, memoryEntries, activityLogs, conversations: [], activeConversationId: null,
    }, version: 0 }));
    sessionStorage.setItem('lunartide_auth_unlocked', 'true');
  });
  await page.goto('/');
  const updateClose = page.locator('[aria-label="關閉更新公告"], [aria-label="关闭更新公告"]');
  if (await updateClose.count()) await updateClose.first().click();
  const heatmap = page.locator('.ah-heatmap-layer');
  await expect(heatmap).toBeVisible();
  for (const date of ['2026-07-13', '2026-07-14', '2026-07-15', '2026-07-16']) {
    await expect(heatmap.locator(`button[aria-label^="${date}"]`)).toBeVisible();
  }
  const today = heatmap.locator('button[aria-label^="2026-07-16"]');
  await expect(today).toBeEnabled();
  await today.click();
  await expect(page.locator('.ah-day-sheet-date')).toHaveText('2026/07/16');
  await expect(page.locator('.ah-day-sheet')).toContainText('音樂');
  await expect(page.locator('.ah-day-sheet')).toContainText('閱讀');
  await expect(page.locator('.ah-day-sheet')).toContainText('日記');
  await expect(heatmap.locator('button[aria-label^="2026-07-17"]')).toBeDisabled();
  await expect(heatmap.locator('button[aria-label^="2026-07-18"]')).toBeDisabled();
  await expect(heatmap.locator('button[aria-label^="2026-07-19"]')).toBeDisabled();
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
  expect(errors).toEqual([]);
  expect(pageErrors).toEqual([]);
  await page.screenshot({ path: 'e2e-screenshots/activity-heatmap-current-week.png' });
});
