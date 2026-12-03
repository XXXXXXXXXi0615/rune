import { expect, test, type Page } from '@playwright/test';
import path from 'node:path';

const screenshots = path.join('e2e', 'screenshots', 'life-ledger-phase1b');

/**
 * Post-MoonDiet retarget: `/life-ledger` is a legacy compatibility redirect to
 * the canonical Calendar Life workspace (`/calendar?view=life`). The retired
 * `LifeLedgerPage` surface is no longer routed; the canonical read projections
 * are owned by the Calendar Life Tools phases. This spec keeps its Phase 1B
 * intent — the canonical Life Ledger read surface renders canonical data at
 * every viewport, browsing is read-only, and retired routes stay retired.
 * Historical archive records (food / recipes / cooking logs) remain stored but
 * never surface as an active product feature.
 */

async function seed(page: Page) {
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
        { id: 'income-1', type: 'income', title: '稿費', occurredAt: '2026-08-23T10:00:00.000Z', createdAt: '2026-08-23T10:00:00.000Z', source: source('money-transaction', 'tx:2'), monetary: { amountMinor: 500000, currency: 'JPY', accountId: 'bank', categoryId: 'work', origin: 'manual' } },
      ],
      recipes: [{ id: 'recipe-1', source: source('diet', 'recipe:1'), title: '潮汐湯', category: '晚餐', ingredients: ['海帶', '水'], steps: ['煮滾', '慢燉'], isFavorite: true, createdAt: '2026-08-20', updatedAt: '2026-08-25' }],
      cooking_logs: [{ id: 'cook-1', source: source('diet', 'cooking:1'), title: '晚餐煮湯', cookedAt: '2026-08-25T18:00:00.000Z', updatedAt: '2026-08-25T19:00:00.000Z', mealType: 'dinner', ingredients: ['海帶', '水'], steps: ['煮滾', '慢燉'], notes: '少鹽', tags: ['家常'], saveAsRecipe: true, recipeId: 'recipe-1' }],
      item_lifecycle_events: [
        { id: 'life-2', itemEntryId: 'item-1', sequence: 2, source: source('object-memory', 'life:2'), from: 'aging', to: 'farewell', action: 'transitioned', reason: '正式告別', emotion: '平靜', createdAt: '2026-08-25' },
        { id: 'life-1', itemEntryId: 'item-1', sequence: 1, source: source('object-memory', 'life:1'), from: 'active', to: 'aging', action: 'transitioned', reason: '開始老化', emotion: '不捨', createdAt: '2026-08-24' },
      ],
      diet_receipts: [{ id: 'receipt-1', source: source('diet', 'receipt:1'), date: '2026-08-25', mealEntryIds: ['food-1'], totals: { calories: 420, protein: 18, carbs: 52, fat: 12, water: 300 }, viewed: true, createdAt: '2026-08-25', updatedAt: '2026-08-25' }],
      migration_meta: [{ migrationVersion: 2, schemaVersion: 2, startedAt: '2026-08-25', completedAt: '2026-08-25', verifiedAt: '2026-08-25', status: 'verified', source: [], target: [], verification: { sourceCounts: {}, targetCounts: {}, nutritionTotals: {}, monetaryTotals: {}, lifecycleOrderPreserved: true, readableAssetCount: 1, failedAssetCount: 0, duplicateCount: 0, legacyBytesUnchanged: true, missingRatesRemainUndefined: true, unresolvedRecordCount: 0, errors: [] }, failureSummary: [], cookingLogStrategy: { classification: 'independent', migration: 'canonical cooking_logs store' } }],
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

/** Canonical data stores only — `migration_meta` is legitimately rewritten by
 *  the boot shadow migration on every full load. */
async function snapshot(page: Page) {
  return page.evaluate(async () => new Promise<string>((resolve, reject) => {
    const request = indexedDB.open('lunartide-life-ledger-v1', 2);
    request.onsuccess = async () => {
      const db = request.result;
      const names = ['entries', 'recipes', 'item_lifecycle_events', 'diet_receipts', 'cooking_logs'];
      const tx = db.transaction(names, 'readonly');
      const result: Record<string, unknown[]> = {};
      await Promise.all(names.map((name) => new Promise<void>((done, fail) => { const get = tx.objectStore(name).getAll(); get.onsuccess = () => { result[name] = get.result; done(); }; get.onerror = () => fail(get.error); })));
      db.close(); resolve(JSON.stringify(result));
    }; request.onerror = () => reject(request.error);
  }));
}

for (const viewport of [{ width: 360, height: 800 }, { width: 390, height: 844 }, { width: 430, height: 932 }, { width: 1440, height: 900 }]) {
  test(`${viewport.width}x${viewport.height} canonical read surface`, async ({ page }) => {
    const errors: string[] = [];
    page.on('console', (message) => { if (message.type() === 'error') errors.push(`console:${message.text()}`); });
    page.on('pageerror', (error) => errors.push(`pageerror:${error.message}`));
    await seed(page); await page.setViewportSize(viewport); await page.goto('/life-ledger');
    await expect(page.locator('#pre-splash')).toHaveCount(0, { timeout: 20_000 });
    // Legacy route resolves to the single canonical Life workspace.
    await expect(page).toHaveURL(/\/calendar\?view=life$/);
    await expect(page.getByTestId('life-workspace')).toBeVisible();
    const utilities = page.locator('.life-tool-pill');
    await expect(utilities).toHaveCount(4);
    expect(await utilities.allTextContents()).toEqual(['物品', '生命周期', '潮汐账本', '收据']);

    // 物品 projects the canonical item archive and lifecycle events.
    await page.getByRole('button', { name: '物品', exact: true }).click();
    const panel = page.getByTestId('life-utility-panel');
    await expect(panel.locator('[data-state="farewell"] dd')).toHaveText('1');
    await expect(panel.locator('.life-recent li').nth(0)).toContainText('舊相機');
    await expect(panel.locator('.life-recent li').nth(0)).toContainText('漸老 → 告別期');
    await expect(panel.locator('.life-recent li').nth(1)).toContainText('使用中 → 漸老');

    // 潮汐账本 projects the canonical finance entry of the seeded day.
    await page.goto('/calendar?view=life&date=2026-08-26&sub=ledger', { waitUntil: 'commit' });
    await expect(page.locator('#pre-splash')).toHaveCount(0, { timeout: 20_000 });
    await expect(page.getByTestId('life-ledger-summary')).toContainText('$123.45');

    // 收据 projects the retained canonical receipt of the seeded day.
    await page.goto('/calendar?view=life&date=2026-08-25&sub=receipts', { waitUntil: 'commit' });
    await expect(page.locator('#pre-splash')).toHaveCount(0, { timeout: 20_000 });
    await expect(page.getByTestId('life-receipt-summary')).toContainText('生活收據');
    await expect(page.getByTestId('life-receipt-summary')).toContainText('1 餐 · 420 kcal');

    const geometry = await page.evaluate(() => ({
      horizontalOverflow: document.documentElement.scrollWidth - innerWidth,
      documentScrollTop: document.documentElement.scrollTop,
    }));
    expect(geometry.horizontalOverflow).toBe(0);
    expect(geometry.documentScrollTop).toBe(0);
    await page.screenshot({ path: path.join(screenshots, `${viewport.width}x${viewport.height}.png`), timeout: 30_000 });
    expect(errors).toEqual([]);
  });
}

test('reload and browsing perform zero canonical mutation', async ({ page }) => {
  await seed(page); await page.goto('/life-ledger');
  await expect(page.getByTestId('life-workspace')).toBeVisible();
  const before = await snapshot(page);
  for (const label of ['物品', '生命周期', '潮汐账本', '收据']) {
    await page.getByRole('button', { name: label, exact: true }).click();
    await expect(page.getByTestId('life-utility-panel')).toHaveCount(1);
    await page.getByRole('button', { name: `关闭${label}面板` }).click();
    await expect(page.getByTestId('life-utility-panel')).toHaveCount(0);
  }
  await page.reload(); await expect(page.getByTestId('life-workspace')).toBeVisible();
  expect(await snapshot(page)).toBe(before);
  await expect(page.getByText(/示範交易|假資料|Demo/i)).toHaveCount(0);
});

test('retired Diet redirects while retained legacy owners remain independent', async ({ page }) => {
  await seed(page);
  await page.goto('/diet'); await expect(page.locator('#pre-splash')).toHaveCount(0, { timeout: 20_000 });
  expect(new URL(page.url()).pathname).toBe('/calendar');
  await page.goto('/objects'); await expect(page.locator('#pre-splash')).toHaveCount(0, { timeout: 20_000 });
  expect(new URL(page.url()).pathname).toBe('/objects');
  // Phase D: the Tide Ledger is retired — /ledger is a compatibility redirect to Home.
  await page.goto('/ledger'); await expect(page.locator('#pre-splash')).toHaveCount(0, { timeout: 20_000 });
  expect(new URL(page.url()).pathname).toBe('/');
});
