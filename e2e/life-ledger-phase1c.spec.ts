import { expect, test, type Page } from '@playwright/test';
import path from 'node:path';
import { collectErrors, expectClean } from './helpers/unlock';

const screenshots = path.join('e2e', 'screenshots', 'life-ledger-phase1c');

/**
 * Post-MoonDiet retarget: Home is the canonical widget dashboard (the launcher
 * tile surface is retired — no production component renders `data-launcher-id`)
 * and `/life-ledger` is a legacy compatibility redirect to Everyday Archive.
 * Calendar keeps its date-scoped Life workspace and canonical writer bridges;
 * neither route owns a duplicate data store.
 */

async function seedAndUnlock(page: Page) {
  await page.addInitScript(async () => {
    sessionStorage.setItem('lunartide_auth_unlocked', 'true');
    localStorage.setItem('lunartide_data', JSON.stringify({ state: { auth: { authEnabled: false }, todos: [], water: {}, memoryEntries: [], activityLogs: [], subscriptions: [], agentTools: [], chatContacts: [], providers: [], conversations: [], messages: [], aiPrompting: { worldBookEntries: [] } }, version: 1 }));
    localStorage.setItem('lunartide_update_seen_version_v1', '2026.06.15');
    const source = (owner: string, legacyId: string) => ({ owner, legacyId, migrationVersion: 2 });
    const stores: Record<string, unknown[]> = {
      entries: [
        { id: 'food-1', type: 'food', title: '月光早餐', occurredAt: '2026-08-25T08:30:00.000Z', createdAt: '2026-08-25T08:30:00.000Z', source: source('diet', 'meal:1'), food: { mealType: 'breakfast', status: 'eaten', calories: 420, protein: 18, carbs: 52, fat: 12, water: 300 } },
        { id: 'item-1', type: 'item', title: '舊相機', occurredAt: '2026-08-24T09:00:00.000Z', createdAt: '2026-08-24T09:00:00.000Z', source: source('object-memory', 'item:1'), item: { category: '工具', lifecycleState: 'farewell', startDate: '2024-01-01', usageDays: 600 } },
        { id: 'expense-1', type: 'expense', title: '底片', occurredAt: '2026-08-26T10:00:00.000Z', createdAt: '2026-08-26T10:00:00.000Z', source: source('money-transaction', 'tx:1'), monetary: { amountMinor: 12345, currency: 'TWD', accountId: 'cash', categoryId: 'photo', origin: 'manual' } },
      ],
      recipes: [], cooking_logs: [], item_lifecycle_events: [], diet_receipts: [],
      migration_meta: [{ migrationVersion: 2, schemaVersion: 2, startedAt: '2026-08-25', completedAt: '2026-08-25', verifiedAt: '2026-08-25', status: 'verified', source: [], target: [], verification: { sourceCounts: {}, targetCounts: {}, nutritionTotals: {}, monetaryTotals: {}, lifecycleOrderPreserved: true, readableAssetCount: 0, failedAssetCount: 0, duplicateCount: 0, legacyBytesUnchanged: true, missingRatesRemainUndefined: true, unresolvedRecordCount: 0, errors: [] }, failureSummary: [], cookingLogStrategy: { classification: 'independent', migration: 'canonical cooking_logs store' } }],
    };
    await new Promise<void>((resolve, reject) => {
      const request = indexedDB.open('lunartide-life-ledger-v1', 2);
      request.onupgradeneeded = () => {
        const db = request.result;
        for (const name of ['entries', 'recipes', 'item_lifecycle_events', 'diet_receipts', 'cooking_logs']) if (!db.objectStoreNames.contains(name)) db.createObjectStore(name, { keyPath: 'id' });
        if (!db.objectStoreNames.contains('migration_meta')) db.createObjectStore('migration_meta', { keyPath: 'migrationVersion' });
      };
      request.onsuccess = () => {
        const db = request.result; const tx = db.transaction(Object.keys(stores), 'readwrite');
        for (const [name, records] of Object.entries(stores)) for (const record of records) tx.objectStore(name).put(record);
        tx.oncomplete = () => { db.close(); resolve(); }; tx.onerror = () => reject(tx.error);
      };
      request.onerror = () => reject(request.error);
    });
  });
}

test('home is the canonical widget dashboard and resurrects no launcher tile', async ({ page }) => {
  const { consoleErrors, pageErrors } = collectErrors(page);
  await seedAndUnlock(page); await page.setViewportSize({ width: 390, height: 844 }); await page.goto('/');
  await expect(page.locator('#pre-splash')).toHaveCount(0, { timeout: 20_000 });
  await expect(page.getByTestId('home-widget-stack')).toBeVisible();
  // The launcher tile surface is retired: no tile exists, so the retired
  // diet / objects / ledger entries and the legacy consolidated lifeLedger
  // tile can never resurface as navigation.
  expect(await page.locator('[data-launcher-id]').count()).toBe(0);
  for (const id of ['lifeLedger', 'diet', 'objects', 'ledger']) {
    await expect(page.locator(`[data-launcher-id="${id}"]`)).toHaveCount(0);
  }
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
  expect(overflow).toBe(0);
  await page.screenshot({ path: path.join(screenshots, 'home-390x844.png'), timeout: 30_000 });
  expectClean(pageErrors, consoleErrors);
});

test('legacy /life-ledger resolves to Everyday Archive without losing the module identity', async ({ page }) => {
  const { consoleErrors, pageErrors } = collectErrors(page);
  await seedAndUnlock(page); await page.setViewportSize({ width: 390, height: 844 }); await page.goto('/life-ledger');
  await expect(page.locator('#pre-splash')).toHaveCount(0, { timeout: 20_000 });
  await expect(page).toHaveURL(/\/everyday-archive$/);
  await expect(page.getByTestId('everyday-archive-page')).toBeVisible();
  await expect(page.getByRole('heading', { name: '日常檔案' })).toBeVisible();
  expectClean(pageErrors, consoleErrors);
});

test('retired Diet redirects to Calendar while retained legacy owners remain functional', async ({ page }) => {
  const { consoleErrors, pageErrors } = collectErrors(page);
  await seedAndUnlock(page);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/diet');
  await expect(page.locator('#pre-splash')).toHaveCount(0, { timeout: 20_000 });
  expect(new URL(page.url()).pathname).toBe('/calendar');
  for (const route of ['/objects']) {
    await page.setViewportSize({ width: 390, height: 844 }); await page.goto(route);
    await expect(page.locator('#pre-splash')).toHaveCount(0, { timeout: 20_000 });
    expect(new URL(page.url()).pathname).toBe(route);
  }
  // Phase D: /ledger is a compatibility redirect to Home (no Tide Ledger shell).
  await page.setViewportSize({ width: 390, height: 844 }); await page.goto('/ledger');
  await expect(page.locator('#pre-splash')).toHaveCount(0, { timeout: 20_000 });
  expect(new URL(page.url()).pathname).toBe('/');
  expectClean(pageErrors, consoleErrors);
});

test('Calendar life panel bridge actions remain available and browser Back returns', async ({ page }) => {
  const { consoleErrors, pageErrors } = collectErrors(page);
  await seedAndUnlock(page); await page.setViewportSize({ width: 390, height: 844 }); await page.goto('/calendar?view=life');
  await expect(page.getByTestId('life-workspace')).toBeVisible({ timeout: 20_000 });

  // 物品分頁連到共用的 Everyday Archive 物品收藏；舊 /objects 路由仍保留相容。
  await page.getByRole('tab', { name: '物品', exact: true }).click();
  const panel = page.getByRole('region', { name: '生命週期' });
  const itemsBridge = panel.getByRole('link', { name: '查看全部收藏' });
  await expect(itemsBridge).toHaveAttribute('href', '/everyday-archive?category=items');
  await itemsBridge.click();
  await page.waitForURL('**/everyday-archive?category=items**', { timeout: 10_000 });
  expect(new URL(page.url()).pathname).toBe('/everyday-archive');
  await page.goBack();
  await expect(page.getByTestId('life-workspace')).toBeVisible({ timeout: 10_000 });

  await expect(page.getByRole('tab', { name: 'Selene', exact: true })).toBeVisible();
  await expect(page.getByRole('tab', { name: '紀念日', exact: true })).toBeVisible();
  expectClean(pageErrors, consoleErrors);
});

test('Calendar life projections remain unchanged after Everyday Archive routing', async ({ page }) => {
  const { consoleErrors, pageErrors } = collectErrors(page);
  await seedAndUnlock(page); await page.setViewportSize({ width: 390, height: 844 }); await page.goto('/calendar?view=life');
  await expect(page.getByTestId('life-workspace')).toBeVisible({ timeout: 20_000 });

  // 物品 projects the canonical item archive (no lifecycle events seeded yet).
  await page.getByRole('tab', { name: '物品', exact: true }).click();
  const panel = page.getByRole('region', { name: '生命週期' });
  await expect(panel.getByText('告別期').locator('..').getByRole('definition')).toHaveText('1');
  await expect(panel).toContainText('舊相機');
  await expect(panel).not.toContainText('底片');
  expectClean(pageErrors, consoleErrors);
});
