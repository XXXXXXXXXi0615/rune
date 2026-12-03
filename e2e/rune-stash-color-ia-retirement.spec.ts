import { expect, test, type Page } from '@playwright/test';
import { collectErrors, expectClean, prepareInteractiveApp, unlockWithDefaults } from './helpers/unlock';

const ITEMS = [
  { id: 'color-1', type: 'color', title: 'Moon', value: '#AABBCC', tags: [], favorite: false, createdAt: 1, updatedAt: 1 },
  { id: 'palette-1', type: 'palette', title: 'Mist Set', value: 'Mist Set', colorIds: ['color-1'], tags: [], favorite: false, createdAt: 2, updatedAt: 2 },
  { id: 'collection-1', type: 'color_collection', title: 'Moon Board', value: 'Moon Board', note: '', tags: [], favorite: false, createdAt: 3, updatedAt: 3, swatches: [{ id: 'swatch-1', name: 'Mist', hex: '#AABBCC' }] },
  { id: 'text-1', type: 'text', title: 'Note', value: 'Tide note', tags: [], favorite: false, createdAt: 4, updatedAt: 4 },
];

async function boot(page: Page, width: number, height: number, items: unknown[] = ITEMS) {
  const errors = collectErrors(page);
  await page.addInitScript(({ records }) => {
    localStorage.setItem('lunartide-rune-stash-v1', JSON.stringify({ state: { items: records }, version: 1 }));
    window.addEventListener('unhandledrejection', (event) => console.error('__UNHANDLED_REJECTION__', event.reason));
  }, { records: items });
  await unlockWithDefaults(page);
  await page.setViewportSize({ width, height });
  await page.goto('/stash', { waitUntil: 'commit' });
  await prepareInteractiveApp(page);
  await expect(page.getByTestId('rune-stash-page')).toBeVisible();
  return errors;
}

for (const viewport of [
  { width: 360, height: 800 },
  { width: 390, height: 844 },
  { width: 430, height: 932 },
  { width: 1024, height: 768 },
  { width: 1440, height: 900 },
] as const) {
  test(`${viewport.width}: one Color IA and one importer entry`, async ({ page }) => {
    const errors = await boot(page, viewport.width, viewport.height);
    const primary = page.getByRole('tablist', { name: '素材類型' });
    await expect(primary.getByRole('tab')).toHaveText(['全部', '收藏', '色彩', '指針', '顏文字', '符號', '文字']);
    await expect(page.locator('.stash-import')).toHaveCount(0);

    const headerGeometry = await page.evaluate(() => {
      const title = document.querySelector('.stash-header h1')!.getBoundingClientRect();
      const add = document.querySelector('.stash-add')!.getBoundingClientRect();
      return {
        overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
        collision: title.right > add.left && title.left < add.right && title.bottom > add.top && title.top < add.bottom,
        addVisible: add.width >= 44 && add.height >= 44,
      };
    });
    expect(headerGeometry).toEqual({ overflow: 0, collision: false, addVisible: true });

    await primary.getByRole('tab', { name: '色彩' }).click();
    const colorTabs = page.getByRole('region', { name: '色彩工作區' }).getByRole('tablist', { name: '色彩工作區' });
    await expect(colorTabs.getByRole('tab')).toHaveText(['調色台', '所有顏色', '已存配色']);
    await colorTabs.getByRole('tab', { name: '已存配色' }).click();
    await expect(page.getByText('Mist Set', { exact: true })).toBeVisible();
    await expect(page.getByTestId('color-collection-preview')).toContainText('Moon Board');
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBe(0);

    await page.locator('.stash-add').click();
    const createMenu = page.getByRole('menu', { name: '新增素材' });
    await expect(createMenu.getByRole('menuitem')).toHaveText(['匯入指針', '新增素材', '新增顏色', '新增已存配色', '匯入已存配色']);
    await expect(page.getByText('匯入色卡集', { exact: true })).toHaveCount(0);
    await expect(page.getByText('色卡集', { exact: true })).toHaveCount(0);
    await expect(page.getByText('配色集', { exact: true })).toHaveCount(0);
    await expect(page.getByText('配色', { exact: true })).toHaveCount(0);
    expectClean(errors.pageErrors, errors.consoleErrors);
  });
}

test('empty library, empty category, search miss, and empty color workspace remain distinct', async ({ page }) => {
  let errors = await boot(page, 390, 844, []);
  await expect(page.getByRole('heading', { name: '素材庫還是空的' })).toBeVisible();
  expectClean(errors.pageErrors, errors.consoleErrors);

  errors = await boot(page, 390, 844, [ITEMS[3]]);
  await page.getByRole('tab', { name: '符號' }).click();
  await expect(page.getByRole('heading', { name: '這個分類還沒有素材' })).toBeVisible();
  await page.getByPlaceholder('搜尋內容、名稱或標籤').fill('not-present');
  await expect(page.getByRole('heading', { name: '找不到符合的素材' })).toBeVisible();
  await page.getByRole('button', { name: '清除搜尋' }).click();
  await page.getByRole('tab', { name: '色彩' }).click();
  await page.getByRole('region', { name: '色彩工作區' }).getByRole('tab', { name: '所有顏色' }).click();
  await expect(page.getByRole('heading', { name: '所有顏色還是空的' })).toBeVisible();
  expectClean(errors.pageErrors, errors.consoleErrors);
});
