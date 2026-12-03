import { expect, test, type Page } from '@playwright/test';
import { collectErrors, expectClean, prepareInteractiveApp, unlockWithDefaults } from './helpers/unlock';

const seed = [
  { id: 'color-1', type: 'color', title: 'Moon', value: '#AABBCC', tags: [], favorite: false, createdAt: 1, updatedAt: 1 },
  { id: 'palette-1', type: 'palette', title: 'Mist', value: 'Mist', colorIds: ['color-1'], tags: [], favorite: false, createdAt: 2, updatedAt: 2 },
  { id: 'collection-1', type: 'color_collection', title: 'Moon Board', value: 'Moon Board', note: '', tags: [], favorite: false, createdAt: 3, updatedAt: 3, swatches: [{ id: 'swatch-1', name: 'Mist', hex: '#AABBCC' }] },
  { id: 'text-1', type: 'text', title: 'Note', value: 'Tide note', tags: [], favorite: false, createdAt: 4, updatedAt: 4 },
];

async function boot(page: Page, width: number, height: number, items: unknown[] = seed) {
  const errors = collectErrors(page);
  const unhandled: string[] = [];
  page.on('unhandledrejection', (error) => unhandled.push(String(error)));
  await unlockWithDefaults(page);
  await page.addInitScript(({ records }) => localStorage.setItem('lunartide-rune-stash-v1', JSON.stringify({ state: { items: records }, version: 1 })), { records: items });
  await page.setViewportSize({ width, height });
  await page.goto('/stash', { waitUntil: 'commit' });
  await expect(page.locator('#pre-splash')).toHaveCount(0, { timeout: 20_000 });
  await prepareInteractiveApp(page);
  await expect(page.getByTestId('rune-stash-page')).toBeVisible();
  return { errors, unhandled };
}

const expectRuntimeClean = (runtime: Awaited<ReturnType<typeof boot>>) => {
  expect(runtime.unhandled).toEqual([]);
  expectClean(runtime.errors.pageErrors, runtime.errors.consoleErrors);
};

for (const viewport of [{ width: 360, height: 800 }, { width: 390, height: 844 }, { width: 430, height: 932 }]) {
  test(`mobile ${viewport.width}: consolidated IA, color workspace and safe area`, async ({ page }) => {
    const runtime = await boot(page, viewport.width, viewport.height);
    const tabs = page.getByRole('tablist', { name: '素材類型' });
    await expect(tabs.getByRole('tab')).toHaveText(['全部', '收藏', '色彩', '顏文字', '符號', '文字']);
    await expect(page.locator('.stash-import')).toHaveCount(0);
    await expect(page.locator('.stash-add')).toBeVisible();

    await page.locator('.stash-add').click();
    await expect(page.getByRole('menu', { name: '新增素材' }).getByRole('menuitem')).toHaveText(['新增素材', '新增顏色', '新增已存配色', '匯入已存配色']);
    await page.getByRole('button', { name: '關閉新增選單' }).click();

    await tabs.getByRole('tab', { name: '色彩' }).click();
    await expect(page.getByRole('region', { name: '色彩工作區' })).toBeVisible();
    const geometry = await page.evaluate(() => {
      const rect = (selector: string) => document.querySelector<HTMLElement>(selector)!.getBoundingClientRect();
      const wheel = rect('.stash-color-wheel');
      const picker = rect('.stash-lab-picker');
      const current = rect('.stash-current-color');
      const mixer = rect('.stash-inline-mixer');
      const pageBox = rect('.stash-page');
      const dock = document.querySelector<HTMLElement>('.mobile-tab-bar')?.getBoundingClientRect();
      return {
        overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
        wheel: { left: wheel.left, right: wheel.right, width: wheel.width },
        page: { left: pageBox.left, right: pageBox.right, paddingBottom: Number.parseFloat(getComputedStyle(document.querySelector('.stash-page')!).paddingBottom) },
        order: { pickerBottom: picker.bottom, currentTop: current.top, currentBottom: current.bottom, mixerTop: mixer.top },
        dockHeight: dock?.height ?? 0,
      };
    });
    expect(geometry.overflow).toBeLessThanOrEqual(0);
    expect(geometry.wheel.left).toBeGreaterThanOrEqual(geometry.page.left);
    expect(geometry.wheel.right).toBeLessThanOrEqual(geometry.page.right);
    expect(geometry.wheel.width).toBeGreaterThanOrEqual(210);
    expect(geometry.order.currentTop).toBeGreaterThanOrEqual(geometry.order.pickerBottom - 1);
    expect(geometry.order.mixerTop).toBeGreaterThanOrEqual(geometry.order.currentBottom - 1);
    expect(geometry.page.paddingBottom).toBeGreaterThanOrEqual(geometry.dockHeight + 20);
    await page.getByRole('region', { name: '色彩工作區' }).getByRole('tab', { name: '已存配色' }).click();
    await expect(page.getByTestId('color-collection-preview')).toContainText('Moon Board');
    expectRuntimeClean(runtime);
  });
}

test('mobile empty, category-empty and search-empty states have distinct actions', async ({ page }) => {
  let runtime = await boot(page, 390, 844, []);
  await expect(page.getByRole('heading', { name: '素材庫還是空的' })).toBeVisible();
  await expect(page.getByRole('button', { name: '新增第一筆素材' })).toBeVisible();
  expectRuntimeClean(runtime);

  runtime = await boot(page, 390, 844, [seed[3]]);
  await page.getByRole('tab', { name: '符號' }).click();
  await expect(page.getByRole('heading', { name: '這個分類還沒有素材' })).toBeVisible();
  await expect(page.getByRole('button', { name: '新增素材', exact: true })).toBeVisible();
  await page.getByPlaceholder('搜尋內容、名稱或標籤').fill('not-present');
  await expect(page.getByRole('heading', { name: '找不到符合的素材' })).toBeVisible();
  await page.getByRole('button', { name: '清除搜尋' }).click();
  await expect(page.getByPlaceholder('搜尋內容、名稱或標籤')).toHaveValue('');
  expectRuntimeClean(runtime);
});

for (const viewport of [{ width: 1024, height: 768 }, { width: 1440, height: 900 }]) {
  test(`desktop ${viewport.width}: consolidated six-category IA and importer remain`, async ({ page }) => {
    const runtime = await boot(page, viewport.width, viewport.height);
    const tabs = page.getByRole('tablist', { name: '素材類型' });
    await expect(tabs.getByRole('tab')).toHaveText(['全部', '收藏', '色彩', '顏文字', '符號', '文字']);
    await expect(page.locator('.stash-import')).toHaveCount(0);
    await page.locator('.stash-add').click();
    await expect(page.getByRole('menu', { name: '新增素材' }).getByRole('menuitem')).toHaveText(['新增素材', '新增顏色', '新增已存配色', '匯入已存配色']);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
    expectRuntimeClean(runtime);
  });
}
