import { expect, test } from '@playwright/test';

test('Provider Usage IndexedDB survives repository reload with canonical schema', async ({ page }) => {
  await page.goto('/');
  const result = await page.evaluate(async () => {
    const module = await import('/src/features/apiUsage/providerUsageRepository.ts');
    await new Promise<void>((resolve, reject) => {
      const request = indexedDB.deleteDatabase(module.PROVIDER_USAGE_DB_NAME);
      request.onsuccess = () => resolve();
      request.onerror = () => reject(request.error);
    });
    const first = new module.IndexedDbProviderUsageRepository();
    await first.add({
      id: 'reload-record', requestId: 'reload-request', timestamp: 1, completedAt: 2,
      providerConfigId: 'provider-personal', providerType: 'openai',
      transportKind: 'openai-compatible', model: 'fixture', requestType: 'chat',
      streaming: false, usageProvenance: 'unavailable', latencyMs: 1, status: 'success',
    });
    const reloaded = new module.IndexedDbProviderUsageRepository();
    const rows = await reloaded.getAll();
    const open = indexedDB.open(module.PROVIDER_USAGE_DB_NAME);
    const db = await new Promise<IDBDatabase>((resolve, reject) => {
      open.onsuccess = () => resolve(open.result);
      open.onerror = () => reject(open.error);
    });
    const indexes = Array.from(db.transaction(module.PROVIDER_USAGE_RECORDS_STORE, 'readonly')
      .objectStore(module.PROVIDER_USAGE_RECORDS_STORE).indexNames);
    return { rows, stores: Array.from(db.objectStoreNames), indexes };
  });

  expect(result.rows).toHaveLength(1);
  expect(result.rows[0]).toMatchObject({ id: 'reload-record', providerConfigId: 'provider-personal' });
  expect(result.stores).toEqual(expect.arrayContaining([
    'provider_usage_records', 'provider_usage_daily_rollups', 'provider_usage_meta',
  ]));
  expect(result.indexes).toEqual(expect.arrayContaining([
    'completedAt', 'providerConfigId', 'providerType', 'model', 'requestType', 'operationId', 'status',
  ]));
});
