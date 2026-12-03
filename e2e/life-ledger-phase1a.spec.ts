import { expect, test } from '@playwright/test';
import { collectErrors } from './helpers/unlock';

/**
 * Post-MoonDiet retirement baseline: the canonical `useAppStore` v3 migration
 * retires the legacy MoonDiet keys (`mealEntries` / `cookingLogs` / `recipes` /
 * `dietReceipts` / `dietSettings`) during hydration and writes the normalized
 * payload back BEFORE the Life Ledger shadow migration reads it. The boot
 * migration therefore archives only still-valid canonical data (money
 * transactions, object-memory items); retired MoonDiet sources never
 * resurrect a food entry, cooking counter, recipe or receipt.
 */
test('Phase 1A uses real IndexedDB, keeps profile UI, and does not mutate legacy bytes', async ({ page }) => {
  const { consoleErrors, pageErrors } = collectErrors(page);
  await page.addInitScript(() => {
    sessionStorage.setItem('lunartide_auth_unlocked', 'true');
    localStorage.setItem('lunartide_update_seen_version_v1', '2026.06.15');
    localStorage.setItem('lunartide_data', JSON.stringify({ state: {
      auth: { authEnabled: false }, profile: { displayName: '島鄉', avatarInitial: '島', avatarColor: 'user' },
      mealEntries: [{ id: 'browser-meal', createdAt: 1000, updatedAt: 1000, mealType: 'lunch', title: '測試餐', calories: 300 }],
      cookingLogs: [{ id: 'browser-cooking', createdAt: 1200, updatedAt: 1300, mealType: 'dinner', title: '料理紀錄', ingredients: ['水'], steps: ['煮'], saveAsRecipe: false }],
      recipes: [{ id: 'browser-recipe', title: '舊食譜', category: 'main', ingredients: ['水'], steps: ['煮'], isFavorite: false, createdAt: 1400, updatedAt: 1400 }],
      dietReceipts: [{ id: 'browser-receipt', date: '2026-08-25', mealEntries: [], totals: { calories: 0, protein: 0, carbs: 0, fat: 0, water: 0 }, viewed: false, createdAt: 1500, updatedAt: 1500 }],
      dietSettings: { settlementTime: '25:99' },
      moneyTransactions: [{ id: 'browser-tx', type: 'expense', amountMinor: 199, currency: 'TWD', accountId: 'cash', categoryId: 'food', source: 'manual', occurredAt: '2026-08-26T00:00:00Z', createdAt: '2026-08-26T00:00:00Z' }],
    }, version: 1 }));
    localStorage.setItem('lunartide_object_memory', JSON.stringify({ state: { objects: [] }, version: 0 }));
    sessionStorage.setItem('phase1a-objects-before', localStorage.getItem('lunartide_object_memory')!);
  });
  await page.goto('/');
  await expect(page.locator('#pre-splash')).toHaveCount(0, { timeout: 20_000 });
  // Snapshot AFTER first hydrate: the signature schema migration legitimately
  // rewrites lunartide_data once (idempotent); the editor itself must not.
  await page.evaluate(() => sessionStorage.setItem('phase1a-app-before', localStorage.getItem('lunartide_data')!));
  await expect(page.locator('[data-launcher-id="profile"]')).toHaveCount(0);
  await page.locator('[data-testid="user-avatar"]').click();
  await expect(page.locator('.profile-edit-sheet')).toBeVisible();
  await expect(page.getByText('編輯個人資料', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: '關閉' }).click();

  const result = await expect.poll(async () => page.evaluate(async () => {
    const db = await new Promise<IDBDatabase>((resolve, reject) => {
      const request = indexedDB.open('lunartide-life-ledger-v1');
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    const read = <T,>(store: string) => new Promise<T[]>((resolve, reject) => {
      const request = db.transaction(store).objectStore(store).getAll();
      request.onsuccess = () => resolve(request.result as T[]);
      request.onerror = () => reject(request.error);
    });
    const [entries, cooking, recipes, receipts, meta] = await Promise.all([
      read<{ type: string }>('entries'), read<{ id: string }>('cooking_logs'), read<{ id: string }>('recipes'),
      read<{ id: string }>('diet_receipts'), read<{ migrationVersion: number; status: string; verification?: { sourceCounts: Record<string, number> } }>('migration_meta'),
    ]);
    const audit = await window.__LUNARTIDE_LIFE_LEDGER_AUDIT__?.();
    db.close();
    const stored = JSON.parse(localStorage.getItem('lunartide_data') || '{}') as { state?: Record<string, unknown>; version?: number };
    const latest = meta.find((item) => item.migrationVersion === 2);
    const sourceCounts = latest?.verification?.sourceCounts ?? {};
    return {
      entryTypes: entries.map((entry) => entry.type).sort(), cookingCount: cooking.length,
      recipeCount: recipes.length, receiptCount: receipts.length,
      // The boot migration can only see post-retirement sources: the legacy
      // MoonDiet payload was dropped at the persistence boundary, the still
      // valid money transaction was archived.
      sourceCounts: { meals: sourceCounts.meals, cookingLogs: sourceCounts.cookingLogs, recipes: sourceCounts.recipes, dietReceipts: sourceCounts.dietReceipts, moneyTransactions: sourceCounts.moneyTransactions },
      status: latest?.status, storedVersion: stored.version,
      retiredKeysAbsent: ['mealEntries', 'cookingLogs', 'recipes', 'dietReceipts', 'dietSettings'].every((key) => !(key in (stored.state ?? {}))),
      audit: audit && { databaseVersion: audit.databaseVersion, migrationVersion: audit.migrationVersion, cookingLogClassification: audit.cookingLog.classification },
      appUnchanged: localStorage.getItem('lunartide_data') === sessionStorage.getItem('phase1a-app-before'),
      objectsUnchanged: localStorage.getItem('lunartide_object_memory') === sessionStorage.getItem('phase1a-objects-before'),
    };
  }), { timeout: 15_000 }).toEqual({
    entryTypes: ['expense'], cookingCount: 0, recipeCount: 0, receiptCount: 0,
    sourceCounts: { meals: 0, cookingLogs: 0, recipes: 0, dietReceipts: 0, moneyTransactions: 1 },
    status: 'verified', storedVersion: 3, retiredKeysAbsent: true,
    audit: { databaseVersion: 2, migrationVersion: 2, cookingLogClassification: 'independent' },
    appUnchanged: true, objectsUnchanged: true,
  });
  void result;
  expect(consoleErrors).toEqual([]);
  expect(pageErrors).toEqual([]);
});
