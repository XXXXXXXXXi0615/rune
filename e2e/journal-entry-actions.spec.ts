import { expect, test, type Page } from '@playwright/test';

const entry = {
  id: 'phase14-entry', kind: 'diary', author: 'user', access: 'normal', title: 'Phase 1.4 可逆手記', content: '這則內容要留在日期與搜尋。',
  createdAt: '2026-07-29T08:00:00.000Z', updatedAt: '2026-07-29T08:00:00.000Z', occurredOn: '2026-07-29', origin: 'user',
  tags: ['驗收'], attachments: [], favorite: false, pinned: false, archived: false, aiAccess: 'private', lifecycle: 'active', source: 'manual', captureMode: 'fragment',
};

async function seed(page: Page) {
  await page.addInitScript((seedEntry) => {
    if (sessionStorage.getItem('journal-phase14-seeded') === 'true') return;
    localStorage.setItem('lunartide_data', JSON.stringify({ state: {
      auth: { authEnabled: false }, theme: 'light', language: 'zh-TW', journalSchemaVersion: 2,
      journalWorkspaceEntries: [seedEntry], memoryEntries: [], diaryEntries: [], activityLogs: [], subscriptions: [], agentTools: [], chatContacts: [], providers: [], aiPrompting: { worldBookEntries: [] },
    }, version: 0 }));
    localStorage.setItem('lunartide_update_seen_version_v1', '2026.06.15');
    sessionStorage.setItem('lunartide_auth_unlocked', 'true');
    sessionStorage.setItem('lunartide_session', 'true');
    sessionStorage.setItem('journal-phase14-seeded', 'true');
  }, entry);
}

test.beforeEach(async ({ page }) => { await seed(page); });

test('hide is optimistic, undo restores, timeout persists, date and search retain entry', async ({ page }) => {
  const errors: string[] = [];
  page.on('console', (message) => { if (message.type() === 'error') errors.push(message.text()); });
  page.on('pageerror', (error) => errors.push(error.message));
  await page.addInitScript(() => window.addEventListener('unhandledrejection', (event) => console.error('[unhandledrejection]', event.reason)));
  await page.goto('/journal/overview');
  await expect(page.getByTestId('app-boot-splash')).toBeHidden({ timeout: 10000 });
  const latest = page.getByTestId('journal-latest');
  await expect(latest).toContainText(entry.title);
  await latest.getByRole('button', { name: '手記操作' }).click();
  await page.getByRole('menuitem', { name: '從總覽隱藏' }).click();
  await expect(page.getByTestId('journal-latest')).toHaveCount(0);
  const toast = page.getByTestId('journal-undo-toast');
  await expect(toast).toContainText('已從總覽隱藏這則手記');
  await toast.getByRole('button', { name: '復原' }).click();
  await expect(page.getByTestId('journal-latest')).toContainText(entry.title);

  await latest.getByRole('button', { name: '手記操作' }).click();
  await page.getByRole('menuitem', { name: '從總覽隱藏' }).click();
  await expect(toast).toBeHidden({ timeout: 7000 });
  await page.reload();
  await expect(page.getByTestId('journal-latest')).toHaveCount(0);
  const persisted = await page.evaluate(() => JSON.parse(localStorage.getItem('lunartide_data') || '{}').state.journalWorkspaceEntries.find((item: { id: string }) => item.id === 'phase14-entry'));
  expect(persisted.visibility.hiddenFromOverview).toBe(true);
  expect(persisted.archived).toBe(false);

  await page.goto('/journal/calendar?date=2026-07-29');
  await expect(page.getByTestId('journal-day-history')).toContainText(entry.title);
  await page.goto('/journal/fragments?q=Phase%201.4');
  await expect(page.locator('[data-entry-id="phase14-entry"]')).toContainText(entry.title);
  expect(errors).toEqual([]);
});

test('390px menu stays in viewport and supports right click, arrows and Escape', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/journal/overview');
  await expect(page.getByTestId('app-boot-splash')).toBeHidden({ timeout: 10000 });
  const latest = page.getByTestId('journal-latest');
  await latest.click({ button: 'right' });
  const menu = page.getByRole('menu', { name: '手記操作選單' });
  await expect(menu).toBeVisible();
  const box = await menu.boundingBox();
  expect(box && box.x >= 0 && box.x + box.width <= 390).toBeTruthy();
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('Escape');
  await expect(menu).toBeHidden();
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBe(0);
});
