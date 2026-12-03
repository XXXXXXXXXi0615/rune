import { expect, test, type Page } from '@playwright/test';
import { collectErrors, prepareInteractiveApp, unlockWithDefaults } from './helpers/unlock';

/**
 * Object Memory Detail — cover capture contract closure.
 *
 * The detail hero's cover upload was retired: it wrote `object.image` only into the
 * local ObjectMemory mirror, while the canonical Life Ledger item payload has no
 * image field, so a chosen cover could never survive a canonical write + resync.
 * The hero is now a neutral item header. Item rendering, canonical edit, delete,
 * lifecycle transitions, usage info and reload behaviour are unchanged.
 *
 * Reads use `lifeLedgerRepository` only (stateless IndexedDB accessor).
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

/** Create one canonical item through the canonical editor; lands on its detail page. */
async function createItemAndOpenDetail(page: Page, name: string, category: string, notes: string) {
  await page.getByRole('button', { name: '＋ 加入物品' }).first().click();
  const editor = page.locator('.rew-window');
  await expect(editor).toBeVisible();
  await page.getByPlaceholder('這件物品叫什麼？').fill(name);
  await page.getByPlaceholder('未分類').fill(category);
  await page.getByPlaceholder('先不用寫也可以，之後再補。').fill(notes);
  await page.getByRole('button', { name: '確認收錄' }).click();
  await expect(page.locator('.rew-window')).toHaveCount(0);
  await expect(page.locator('.olm-detail-hero')).toBeVisible();
}

test('A. the detail page renders no cover capture affordance', async ({ page }) => {
  const errors = await boot(page, '/objects');
  await clearItems(page);
  await createItemAndOpenDetail(page, '封面契約相機', '相機', '封面契約描述');

  await expect(page.locator('.olm-detail-cover')).toHaveCount(0);
  await expect(page.locator('.olm-detail-cover-empty')).toHaveCount(0);
  await expect(page.locator('.olm-detail-hero-img')).toHaveCount(0);
  await expect(page.locator('input[type="file"]')).toHaveCount(0);
  for (const retired of ['點擊上傳封面', '即將推出', '上傳封面', '更換封面']) {
    await expect(page.getByText(retired, { exact: true })).toHaveCount(0);
  }

  expect(errors.consoleErrors).toEqual([]);
  expect(errors.pageErrors).toEqual([]);
});

test('B. an existing item detail still renders its full neutral header', async ({ page }) => {
  const errors = await boot(page, '/objects');
  await clearItems(page);
  await createItemAndOpenDetail(page, '封面契約相機', '相機', '封面契約描述');

  await expect(page.getByRole('heading', { name: '封面契約相機' })).toBeVisible();
  await expect(page.locator('.olm-archive-card-cat')).toHaveText('相機');
  await expect(page.locator('.olm-state-badge')).toHaveText('使用中');
  await expect(page.locator('.olm-detail-cat-row')).toContainText('天');
  await expect(page.locator('.olm-detail-notes')).toHaveText('封面契約描述');
  // Existing surfaces stay reachable.
  await expect(page.getByRole('button', { name: '儲存物品' })).toBeVisible();
  await expect(page.getByRole('button', { name: '＋ 加入記錄' })).toBeVisible();
  await expect(page.getByRole('button', { name: '刪除' })).toBeVisible();
  await expect(page.getByRole('button', { name: '確認變更' })).toBeVisible();

  expect(errors.consoleErrors).toEqual([]);
  expect(errors.pageErrors).toEqual([]);
});

test('C. canonical edit on the detail page still persists', async ({ page }) => {
  const errors = await boot(page, '/objects');
  await clearItems(page);
  await createItemAndOpenDetail(page, '封面契約相機', '相機', '封面契約描述');

  const before = (await readItems(page))[0];
  expect(before.title).toBe('封面契約相機');

  await page.getByLabel('名稱').fill('封面契約相機改');
  await page.getByLabel('分類').fill('鏡頭');
  await page.getByLabel('描述').fill('更新後描述');
  await page.getByRole('button', { name: '儲存物品' }).click();

  await expect.poll(async () => (await readItems(page))[0]?.title).toBe('封面契約相機改');
  const after = (await readItems(page))[0];
  expect(after.category).toBe('鏡頭');
  expect(after.notes).toBe('更新後描述');
  expect(after.revision ?? 0).toBeGreaterThan(before.revision ?? 0);
  expect(after.id).toBe(before.id);

  expect(errors.consoleErrors).toEqual([]);
  expect(errors.pageErrors).toEqual([]);
});

test('D. lifecycle transition on the detail page still persists canonically', async ({ page }) => {
  const errors = await boot(page, '/objects');
  await clearItems(page);
  await createItemAndOpenDetail(page, '封面契約相機', '相機', '封面契約描述');

  const before = (await readItems(page))[0];
  expect(before.lifecycleState).toBe('active');

  // The stage track is overlaid by its range control; drive the range directly.
  const range = page.getByLabel('調整生命週期');
  await range.focus();
  await range.press('ArrowRight');
  await expect(page.locator('.olm-progression-dirty')).toBeVisible();
  await page.getByRole('button', { name: '確認變更' }).click();

  await expect.poll(async () => (await readItems(page))[0]?.lifecycleState).toBe('aging');
  const after = (await readItems(page))[0];
  expect(after.revision ?? 0).toBeGreaterThan(before.revision ?? 0);

  expect(errors.consoleErrors).toEqual([]);
  expect(errors.pageErrors).toEqual([]);
});

test('E. the detail page survives a reload with its data intact', async ({ page }) => {
  const errors = await boot(page, '/objects');
  await clearItems(page);
  await createItemAndOpenDetail(page, '封面契約相機', '相機', '封面契約描述');

  expect(page.url()).toContain('/objects/');
  await page.reload();
  await prepareInteractiveApp(page);

  await expect(page.locator('.olm-detail-hero')).toBeVisible();
  await expect(page.getByRole('heading', { name: '封面契約相機' })).toBeVisible();
  await expect(page.locator('.olm-archive-card-cat')).toHaveText('相機');
  await expect(page.locator('input[type="file"]')).toHaveCount(0);
  await expect(page.getByText('點擊上傳封面', { exact: true })).toHaveCount(0);

  const items = await readItems(page);
  expect(items.map((item) => item.title)).toContain('封面契約相機');
  expect(items.every((item) => item.hasImageKey)).toBe(false);

  expect(errors.consoleErrors).toEqual([]);
  expect(errors.pageErrors).toEqual([]);
});
