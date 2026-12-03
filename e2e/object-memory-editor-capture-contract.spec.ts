import { expect, test, type Page } from '@playwright/test';
import { collectErrors, prepareInteractiveApp, unlockWithDefaults } from './helpers/unlock';

/**
 * Object Memory Editor — capture contract closure.
 *
 * The photo capture affordance was retired: ObjectMemoryEditor no longer offers a
 * picker because the canonical Life Ledger item payload has no image field, so a
 * chosen photo could never survive a canonical write + resync. Item capture,
 * canonical persistence, edit path, Calendar Life entry and the Objects dashboard
 * entry all stay unchanged.
 *
 * Reads use `lifeLedgerRepository` only (stateless IndexedDB accessor). No app
 * store is imported from the page.
 */

type CanonicalItem = {
  id: string;
  title: string;
  revision: number | null;
  category: string | null;
  lifecycleState: string | null;
  startDate: string | null;
  notes: string | null;
  hasImageKey: boolean;
};

async function readItems(page: Page): Promise<CanonicalItem[]> {
  return page.evaluate(async () => {
    const { lifeLedgerRepository: repository } = await import('/src/features/lifeLedger/repository.ts');
    const entries = await repository.getEntriesByType('item');
    return entries
      .filter((entry) => !entry.deletedAt)
      .map((entry) => ({
        id: entry.id,
        title: entry.title,
        revision: entry.revision ?? null,
        category: entry.item?.category ?? null,
        lifecycleState: entry.item?.lifecycleState ?? null,
        startDate: entry.item?.startDate ?? null,
        notes: entry.notes ?? null,
        hasImageKey: Object.prototype.hasOwnProperty.call(entry, 'image'),
      }));
  });
}

async function clearItems(page: Page) {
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

async function openEditorFromObjects(page: Page) {
  await page.getByRole('button', { name: '＋ 加入物品' }).first().click();
  const editor = page.locator('.rew-window');
  await expect(editor).toBeVisible();
  await expect(editor.locator('.rew-title')).toHaveText('加入物品');
  return editor;
}

test('A. ObjectMemoryEditor renders no photo picker and keeps the name capture', async ({ page }) => {
  const errors = await boot(page, '/objects');
  const editor = await openEditorFromObjects(page);

  await expect(editor.locator('input[type="file"]')).toHaveCount(0);
  await expect(editor.locator('.olm-cover-capture')).toHaveCount(0);
  await expect(editor.locator('.olm-capture-lead')).toHaveCount(0);
  await expect(editor.locator('img')).toHaveCount(0);
  for (const retired of ['拍下或選擇照片', '點擊上傳封面', '即將推出', '照片']) {
    await expect(editor.getByText(retired, { exact: true })).toHaveCount(0);
  }

  // The remaining capture surface and footer are intact.
  await expect(page.getByPlaceholder('這件物品叫什麼？')).toBeVisible();
  await expect(page.getByPlaceholder('未分類')).toBeVisible();
  await expect(page.getByText('生命旅程', { exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: '取消' })).toBeVisible();
  await expect(page.getByRole('button', { name: '確認收錄' })).toBeVisible();

  expect(errors.consoleErrors).toEqual([]);
  expect(errors.pageErrors).toEqual([]);
});

test('B. create persists title, category, description and lifecycle to the canonical item store', async ({ page }) => {
  const errors = await boot(page, '/objects');
  await clearItems(page);
  const editor = await openEditorFromObjects(page);

  await page.getByPlaceholder('這件物品叫什麼？').fill('旅行相機');
  await page.getByPlaceholder('未分類').fill('相機');
  await page.getByPlaceholder('先不用寫也可以，之後再補。').fill('測試描述');

  await editor.getByRole('button', { name: /生命旅程/ }).click();
  const lifecycleOptions = editor.locator('.olm-collapse-body').getByRole('listbox').first();
  await lifecycleOptions.getByRole('option', { name: '漸老', exact: true }).click();
  await expect(editor.locator('.olm-collapse-trigger small')).toContainText('漸老');

  await page.getByRole('button', { name: '確認收錄' }).click();
  await expect(page.locator('.rew-window')).toHaveCount(0);

  const items = await readItems(page);
  expect(items).toHaveLength(1);
  expect(items[0]).toMatchObject({
    title: '旅行相機',
    category: '相機',
    notes: '測試描述',
    lifecycleState: 'aging',
  });
  expect(items[0].startDate).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  // The canonical record carries no image field at all.
  expect(items[0].hasImageKey).toBe(false);

  expect(errors.consoleErrors).toEqual([]);
  expect(errors.pageErrors).toEqual([]);
});

test('C. a created item survives a reload from the canonical store', async ({ page }) => {
  const errors = await boot(page, '/objects');
  await clearItems(page);
  await openEditorFromObjects(page);

  await page.getByPlaceholder('這件物品叫什麼？').fill('重載相機');
  await page.getByRole('button', { name: '確認收錄' }).click();
  await expect(page.locator('.rew-window')).toHaveCount(0);

  await page.goto('/objects');
  await expect(page.getByText('重載相機')).toBeVisible();

  await page.reload();
  await prepareInteractiveApp(page);
  await expect(page.getByText('重載相機')).toBeVisible();

  const items = await readItems(page);
  expect(items.map((item) => item.title)).toContain('重載相機');

  expect(errors.consoleErrors).toEqual([]);
  expect(errors.pageErrors).toEqual([]);
});

test('D. editing an item still writes through the canonical mutation path', async ({ page }) => {
  const errors = await boot(page, '/objects');
  await clearItems(page);
  await openEditorFromObjects(page);

  await page.getByPlaceholder('這件物品叫什麼？').fill('編輯前相機');
  await page.getByRole('button', { name: '確認收錄' }).click();
  await expect(page.locator('.rew-window')).toHaveCount(0);

  const before = (await readItems(page))[0];
  expect(before.title).toBe('編輯前相機');

  await page.getByLabel('名稱').fill('編輯後相機');
  await page.getByLabel('描述').fill('編輯後描述');
  await page.getByRole('button', { name: '儲存物品' }).click();

  await expect.poll(async () => (await readItems(page))[0]?.title).toBe('編輯後相機');
  const after = (await readItems(page))[0];
  expect(after.notes).toBe('編輯後描述');
  // A canonical UpdateItemEntry bumps the revision; the store fallback would not.
  expect(after.revision ?? 0).toBeGreaterThan(before.revision ?? 0);
  expect(after.id).toBe(before.id);

  expect(errors.consoleErrors).toEqual([]);
  expect(errors.pageErrors).toEqual([]);
});

test('E. Calendar Life ＋ 加入物品 still creates a canonical item', async ({ page }) => {
  const errors = await boot(page, '/calendar');
  await clearItems(page);

  await page.getByRole('button', { name: '生活', exact: true }).click();
  const panel = page.getByTestId('calendar-utility-panel');
  await expect(panel).toBeVisible();
  await expect(panel.getByText('尚未收錄任何物品。')).toBeVisible();

  await panel.getByRole('button', { name: '＋ 加入物品' }).click();
  const editor = page.locator('.rew-window');
  await expect(editor).toBeVisible();
  await expect(editor.locator('input[type="file"]')).toHaveCount(0);

  await page.getByPlaceholder('這件物品叫什麼？').fill('潮汐相機');
  await page.getByRole('button', { name: '確認收錄' }).click();
  await expect(editor).toHaveCount(0);

  await expect(panel.locator('.compact-life-list')).toContainText('潮汐相機');
  const items = await readItems(page);
  expect(items.map((item) => item.title)).toEqual(['潮汐相機']);

  expect(errors.consoleErrors).toEqual([]);
  expect(errors.pageErrors).toEqual([]);
});

test('F. the Objects dashboard still opens ObjectMemoryEditor', async ({ page }) => {
  const errors = await boot(page, '/objects');
  const editor = await openEditorFromObjects(page);

  await expect(editor.locator('.rew-body')).toBeVisible();
  await expect(editor.locator('.rew-footer')).toBeVisible();
  await expect(page.getByPlaceholder('這件物品叫什麼？')).toBeFocused();

  await page.getByRole('button', { name: '取消' }).click();
  await expect(editor).toHaveCount(0);

  expect(errors.consoleErrors).toEqual([]);
  expect(errors.pageErrors).toEqual([]);
});
