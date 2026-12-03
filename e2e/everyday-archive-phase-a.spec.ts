import { expect, test, type Page } from '@playwright/test';
import path from 'node:path';
import { collectErrors, expectClean, prepareInteractiveApp } from './helpers/unlock';

const evidence = path.join('e2e', 'screenshots', 'everyday-archive-phase-a');

async function seedArchive(page: Page, theme: 'light' | 'dark' = 'light') {
  await page.addInitScript(async ({ selectedTheme }) => {
    sessionStorage.setItem('lunartide_auth_unlocked', 'true');
    localStorage.setItem('lunartide_update_seen_version_v1', '2026.06.15');
    localStorage.setItem('lunartide_data', JSON.stringify({
      version: 0,
      state: {
        auth: { authEnabled: false }, theme: selectedTheme,
        todos: [], water: {}, memoryEntries: [], activityLogs: [], agentTools: [], chatContacts: [], providers: [], conversations: [], messages: [],
        aiPrompting: { worldBookEntries: [] },
        paymentSources: [{ id: 'pay-wallet', name: '月光錢包', type: 'wallet', lastFour: '9988', isArchived: false, createdAt: '2026-01-01' }],
        subscriptions: [
          { id: 'sub-cloud', serviceName: 'Moon Cloud', purchaseType: '軟體', purchaseDate: '2026-01-02', renewalDate: '2026-12-02', price: 120, billingCycle: 'monthly', category: 'life', paymentReason: '', notes: '合成驗收資料', status: 'active', autoRenew: true, paymentSourceId: 'pay-wallet', createdAt: 1, updatedAt: 1 },
          { id: 'sub-book', serviceName: 'Paper Notes', purchaseType: '會員', purchaseDate: '2025-01-02', renewalDate: '2025-12-02', price: 60, billingCycle: 'yearly', category: 'study', paymentReason: '', notes: '', status: 'paused', autoRenew: false, createdAt: 1, updatedAt: 1 },
        ],
      },
    }));

    const source = (owner: string, legacyId: string) => ({ owner, legacyId, migrationVersion: 2 });
    const stores: Record<string, unknown[]> = {
      entries: [
        { id: 'item-cup', type: 'item', title: '月光杯', occurredAt: '2026-11-01T09:00:00.000Z', createdAt: '2026-11-01T09:00:00.000Z', source: source('object-memory', 'object-memory:item:cup'), notes: '合成物品資料', item: { category: '杯具', lifecycleState: 'active', startDate: '2026-11-01', usageDays: 14 } },
        { id: 'item-camera', type: 'item', title: '舊相機', occurredAt: '2025-01-10T09:00:00.000Z', createdAt: '2025-01-10T09:00:00.000Z', source: source('object-memory', 'object-memory:item:camera'), item: { category: '工具', lifecycleState: 'farewell', startDate: '2025-01-10', usageDays: 400 } },
        { id: 'expense-film', type: 'expense', title: '底片支出', occurredAt: '2026-11-02T09:00:00.000Z', createdAt: '2026-11-02T09:00:00.000Z', source: source('money-transaction', 'tx:film'), monetary: { amountMinor: 30000, currency: 'TWD', accountId: 'cash', categoryId: 'photo', origin: 'manual' } },
        { id: 'food-lunch', type: 'food', title: '午餐日誌', occurredAt: '2026-11-03T09:00:00.000Z', createdAt: '2026-11-03T09:00:00.000Z', source: source('diet', 'meal:lunch'), food: { mealType: 'lunch', status: 'eaten' } },
      ],
      recipes: [], cooking_logs: [], diet_receipts: [],
      item_lifecycle_events: [{ id: 'event-cup', itemEntryId: 'item-cup', sequence: 1, source: source('object-memory', 'item:cup'), to: 'active', action: 'created', reason: '加入收藏', emotion: 'neutral', note: '開始使用', createdAt: '2026-11-01T09:00:00.000Z' }],
      migration_meta: [],
    };
    await new Promise<void>((resolve, reject) => {
      const request = indexedDB.open('lunartide-life-ledger-v1', 2);
      request.onupgradeneeded = () => {
        const db = request.result;
        for (const name of ['entries', 'recipes', 'item_lifecycle_events', 'diet_receipts', 'cooking_logs']) if (!db.objectStoreNames.contains(name)) db.createObjectStore(name, { keyPath: 'id' });
        if (!db.objectStoreNames.contains('migration_meta')) db.createObjectStore('migration_meta', { keyPath: 'migrationVersion' });
      };
      request.onsuccess = () => {
        const db = request.result;
        const tx = db.transaction(Object.keys(stores), 'readwrite');
        for (const [name, rows] of Object.entries(stores)) for (const row of rows) tx.objectStore(name).put(row);
        tx.oncomplete = () => { db.close(); resolve(); };
        tx.onerror = () => { db.close(); reject(tx.error); };
      };
      request.onerror = () => reject(request.error);
    });
  }, { selectedTheme: theme });
}

async function openArchive(page: Page, route = '/everyday-archive') {
  await page.goto(route);
  await prepareInteractiveApp(page);
  await expect(page.getByTestId('everyday-archive-page')).toBeVisible();
}

test('compatibility route, canonical counts, search and honest empty categories', async ({ page }, testInfo) => {
  const { consoleErrors, pageErrors } = collectErrors(page);
  await seedArchive(page);
  await page.setViewportSize({ width: 390, height: 844 });
  await openArchive(page, '/life-ledger');
  await expect(page).toHaveURL(/\/everyday-archive$/);
  await expect(page.getByRole('heading', { name: '物品收藏' })).toBeVisible();
  const persistenceShape = await page.evaluate(async () => {
    const archiveKeys = Object.keys(localStorage).filter(key => /everyday.?archive|archive.?store/i.test(key));
    const stores = await new Promise<string[]>((resolve, reject) => {
      const request = indexedDB.open('lunartide-life-ledger-v1', 2);
      request.onsuccess = () => { const db = request.result; const names = [...db.objectStoreNames]; db.close(); resolve(names); };
      request.onerror = () => reject(request.error);
    });
    return { archiveKeys, stores: stores.sort() };
  });
  expect(persistenceShape.archiveKeys).toEqual([]);
  expect(persistenceShape.stores).toEqual(['cooking_logs', 'diet_receipts', 'entries', 'item_lifecycle_events', 'migration_meta', 'recipes']);
  await expect(page.locator('[data-record-kind="item"]')).toHaveCount(2);
  await expect(page.getByText('月光杯', { exact: true })).toBeVisible();
  await expect(page.getByText('底片支出')).toHaveCount(0);
  await expect(page.getByText('午餐日誌')).toHaveCount(0);
  await page.screenshot({ path: path.join(evidence, `after-items-390-${testInfo.project.name}.png`), fullPage: true });

  const search = page.getByRole('searchbox', { name: '搜尋目前分類' });
  await search.fill('月光杯');
  await expect(page.locator('[data-record-kind="item"]')).toHaveCount(1);
  await search.fill('');
  await page.locator('.everyday-archive-filters select').first().selectOption('farewell');
  await expect(page.locator('[data-record-kind="item"]')).toHaveCount(1);
  await expect(page.getByText('舊相機', { exact: true })).toBeVisible();

  await page.getByRole('tab', { name: /訂閱服務/ }).click();
  await expect(page.locator('[data-record-kind="subscription"]')).toHaveCount(2);
  const moonCloud = page.locator('[data-record-kind="subscription"]').filter({ hasText: 'Moon Cloud' });
  await moonCloud.locator('summary').click();
  await expect(moonCloud.getByText('月光錢包', { exact: true })).toBeVisible();
  await expect(page.getByText('9988')).toHaveCount(0);
  await page.screenshot({ path: path.join(evidence, `subscriptions-readonly-${testInfo.project.name}.png`), fullPage: true });

  await page.getByRole('tab', { name: /購物訂單/ }).click();
  await expect(page.getByTestId('orders-empty')).toContainText('既有支出不會被當成訂單');
  await page.getByRole('tab', { name: /外送紀錄/ }).click();
  await expect(page.getByTestId('deliveries-empty')).toContainText('飲食與料理紀錄不會被當成外送訂單');
  await page.screenshot({ path: path.join(evidence, `delivery-empty-${testInfo.project.name}.png`), fullPage: true });
  expectClean(pageErrors, consoleErrors);
});

for (const view of [
  { name: '360-light', width: 360, height: 800, theme: 'light' as const },
  { name: '390-dark', width: 390, height: 844, theme: 'dark' as const },
  { name: '430-light', width: 430, height: 932, theme: 'light' as const },
  { name: '1440-dark', width: 1440, height: 900, theme: 'dark' as const },
]) {
  test(`${view.name} layout has no horizontal overflow`, async ({ page }, testInfo) => {
    const { consoleErrors, pageErrors } = collectErrors(page);
    await seedArchive(page, view.theme);
    await page.setViewportSize({ width: view.width, height: view.height });
    await openArchive(page);
    await expect(page.getByRole('heading', { name: '日常檔案' })).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(1);
    await page.screenshot({ path: path.join(evidence, `${view.name}-${testInfo.project.name}.png`), fullPage: true });
    expectClean(pageErrors, consoleErrors);
  });
}

test('reload preserves canonical data and Calendar life workspace remains reachable', async ({ page }) => {
  const { consoleErrors, pageErrors } = collectErrors(page);
  await seedArchive(page);
  await openArchive(page);
  await expect(page.locator('[data-record-kind="item"]')).toHaveCount(2);
  await page.reload();
  await prepareInteractiveApp(page);
  await expect(page.locator('[data-record-kind="item"]')).toHaveCount(2);
  await page.goto('/calendar?view=life');
  await prepareInteractiveApp(page);
  await expect(page.getByTestId('life-workspace')).toBeVisible();
  await expect(page.getByRole('tab', { name: 'Selene', exact: true })).toBeVisible();
  await expect(page.getByRole('tab', { name: '紀念日', exact: true })).toBeVisible();
  await expect(page.getByRole('tab', { name: '物品', exact: true })).toBeVisible();
  await page.screenshot({ path: path.join(evidence, `calendar-life-before-${test.info().project.name}.png`), fullPage: true });
  expectClean(pageErrors, consoleErrors);
});

test('keyboard navigation and Pearl fallback remain operable', async ({ page, browserName }) => {
  const { consoleErrors, pageErrors } = collectErrors(page);
  await seedArchive(page, 'dark');
  await page.setViewportSize({ width: 390, height: 844 });
  await openArchive(page);

  const selectedTab = page.getByRole('tab', { name: /物品收藏/ });
  await selectedTab.focus();
  await page.keyboard.press('Home');
  await expect(page.getByRole('tab', { name: /購物訂單/ })).toHaveAttribute('aria-selected', 'true');
  await page.keyboard.press('End');
  await expect(page.getByRole('tab', { name: /物品收藏/ })).toHaveAttribute('aria-selected', 'true');
  const firstRecord = page.locator('[data-record-kind="item"]').first();
  await firstRecord.locator('summary').focus();
  await page.keyboard.press('Enter');
  await expect(firstRecord).toHaveAttribute('open', '');

  if (browserName === 'chromium') {
    const session = await page.context().newCDPSession(page);
    await session.send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-transparency', value: 'reduce' }] });
    await expect.poll(() => page.evaluate(() => matchMedia('(prefers-reduced-transparency: reduce)').matches)).toBe(true);
  } else {
    await page.emulateMedia({ contrast: 'more' });
    await expect.poll(() => page.evaluate(() => matchMedia('(prefers-contrast: more)').matches)).toBe(true);
  }
  const fallbackBackground = await page.locator('.everyday-archive-search').evaluate(element => getComputedStyle(element).backgroundColor);
  expect(fallbackBackground).not.toBe('rgba(0, 0, 0, 0)');
  expectClean(pageErrors, consoleErrors);
});
