import { expect, test, type Page } from '@playwright/test';
import { collectErrors, prepareInteractiveApp, unlockWithDefaults } from './helpers/unlock';

/**
 * Life Ledger item migration idempotency.
 *
 * `resyncItemsStoreAfterWrite` writes canonical items back into the
 * `lunartide_object_memory` mirror using the canonical entry id. The boot
 * migration must not treat those mirrors as legacy source records, while genuine
 * legacy ObjectMemory records must keep migrating exactly once.
 *
 * Reads use `lifeLedgerRepository` only (stateless IndexedDB accessor).
 */

type ItemRow = {
  id: string;
  title: string;
  revision: number | null;
  owner: string | null;
  legacyId: string | null;
};

async function readItems(page: Page): Promise<ItemRow[]> {
  return page.evaluate(async () => {
    const { lifeLedgerRepository: repository } = await import('/src/features/lifeLedger/repository.ts');
    const entries = await repository.getEntriesByType('item');
    return entries
      .filter((entry) => !entry.deletedAt)
      .map((entry) => ({
        id: entry.id,
        title: entry.title,
        revision: entry.revision ?? null,
        owner: entry.source?.owner ?? null,
        legacyId: entry.source?.legacyId ?? null,
      }));
  });
}

async function clearCanonicalItems(page: Page) {
  await page.evaluate(async () => {
    const { lifeLedgerRepository: repository } = await import('/src/features/lifeLedger/repository.ts');
    for (const entry of await repository.getEntriesByType('item')) await repository.deleteById('entries', entry.id);
    for (const event of await repository.getAll('item_lifecycle_events')) await repository.deleteById('item_lifecycle_events', event.id);
  });
}

async function boot(page: Page, path: string) {
  const errors = collectErrors(page);
  await unlockWithDefaults(page);
  await page.goto(path);
  await prepareInteractiveApp(page);
  return errors;
}

async function reload(page: Page) {
  await page.reload();
  await prepareInteractiveApp(page);
}

async function createItem(page: Page, name: string) {
  await page.getByRole('button', { name: '＋ 加入物品' }).first().click();
  await expect(page.locator('.rew-window')).toBeVisible();
  await page.getByPlaceholder('這件物品叫什麼？').fill(name);
  await page.getByRole('button', { name: '確認收錄' }).click();
  await expect(page.locator('.rew-window')).toHaveCount(0);
}

test('A–D. a native item stays single and identical across repeated boots', async ({ page }) => {
  const errors = await boot(page, '/objects');
  await clearCanonicalItems(page);
  await createItem(page, '冪等相機');

  const created = await readItems(page);
  expect(created).toHaveLength(1);
  expect(created[0]).toMatchObject({ title: '冪等相機', owner: 'life-ledger', legacyId: '', revision: 1 });
  const nativeId = created[0].id;
  expect(nativeId.startsWith('item:')).toBe(true);

  await reload(page);
  const afterFirstReload = await readItems(page);
  expect(afterFirstReload).toHaveLength(1);
  expect(afterFirstReload[0]).toMatchObject({ id: nativeId, owner: 'life-ledger', legacyId: '', revision: 1 });

  await reload(page);
  const afterSecondReload = await readItems(page);
  expect(afterSecondReload).toHaveLength(1);
  expect(afterSecondReload[0]).toMatchObject({ id: nativeId, owner: 'life-ledger', legacyId: '', revision: 1 });

  expect(errors.consoleErrors).toEqual([]);
  expect(errors.pageErrors).toEqual([]);
});

test('E–F. a genuine legacy ObjectMemory record still migrates exactly once', async ({ page }) => {
  const errors = collectErrors(page);
  await page.addInitScript(() => {
    sessionStorage.setItem('lunartide_auth_unlocked', 'true');
    localStorage.setItem('lunartide_update_seen_version_v1', '2026.06.15');
    if (!localStorage.getItem('lunartide_data')) {
      localStorage.setItem('lunartide_data', JSON.stringify({ state: { auth: { authEnabled: false } }, version: 0 }));
    }
    if (!sessionStorage.getItem('legacy-seeded')) {
      sessionStorage.setItem('legacy-seeded', '1');
      localStorage.setItem('lunartide_object_memory', JSON.stringify({
        state: {
          objects: [{
            id: 'legacy-uuid-9f1c', name: '舊檯燈', category: '家具', lifecycleState: 'farewell',
            startDate: '2020-01-01', endDate: null, notes: '陪了很久', usageDays: 2000,
            usageLogs: [], lifecycleEvents: [], createdAt: 10, updatedAt: 20,
          }],
        },
        version: 0,
      }));
    }
  });

  await page.goto('/objects');
  await prepareInteractiveApp(page);

  const migrated = await readItems(page);
  const legacyRows = migrated.filter((item) => item.title === '舊檯燈');
  expect(legacyRows).toHaveLength(1);
  expect(legacyRows[0].owner).toBe('object-memory');
  expect(legacyRows[0].legacyId).toBe('item:legacy-uuid-9f1c');
  const migratedId = legacyRows[0].id;

  await reload(page);
  const afterReload = (await readItems(page)).filter((item) => item.title === '舊檯燈');
  expect(afterReload).toHaveLength(1);
  expect(afterReload[0].id).toBe(migratedId);

  await reload(page);
  expect((await readItems(page)).filter((item) => item.title === '舊檯燈')).toHaveLength(1);

  expect(errors.consoleErrors).toEqual([]);
  expect(errors.pageErrors).toEqual([]);
});

test('G–H. Calendar Life and the Objects dashboard show the item once after a reload', async ({ page }) => {
  const errors = await boot(page, '/objects');
  await clearCanonicalItems(page);
  await createItem(page, '投影相機');
  await reload(page);

  // G — Calendar Life projection
  await page.goto('/calendar');
  await prepareInteractiveApp(page);
  await page.getByRole('button', { name: '生活', exact: true }).click();
  const panel = page.getByTestId('calendar-utility-panel');
  await expect(panel).toBeVisible();
  await expect(panel.locator('.compact-life-list li')).toHaveCount(1);
  await expect(panel.locator('.compact-life-list')).toContainText('投影相機');
  await expect(panel.locator('.compact-life-summary dd').first()).toHaveText('1');

  // H — Objects dashboard
  await page.goto('/objects');
  await prepareInteractiveApp(page);
  await expect(page.locator('.olm-dash-item-name', { hasText: '投影相機' })).toHaveCount(1);

  expect(await readItems(page)).toHaveLength(1);
  expect(errors.consoleErrors).toEqual([]);
  expect(errors.pageErrors).toEqual([]);
});
