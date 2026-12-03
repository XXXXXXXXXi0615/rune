import { expect, test, type Page } from '@playwright/test';
import path from 'node:path';
import { collectErrors, expectClean, prepareInteractiveApp, unlockWithDefaults } from './helpers/unlock';

async function boot(page: Page, width = 430, theme: 'light' | 'dark' = 'dark') {
  await page.setViewportSize({ width, height: width <= 430 ? 932 : 900 });
  await unlockWithDefaults(page);
  await page.addInitScript(() => {
    if (!sessionStorage.getItem('moments-grid-reset')) {
      indexedDB.deleteDatabase('lunartide-moments-v1');
      sessionStorage.setItem('moments-grid-reset', '1');
    }
  });
  await page.goto('/chat/moments');
  await prepareInteractiveApp(page);
  await page.evaluate((nextTheme) => (window as Window & { __store: { getState(): { setTheme(value: string): void } } }).__store.getState().setTheme(nextTheme), theme);
}

async function seedPosts(page: Page) {
  return page.evaluate(async () => {
    const source = await (await fetch('/assets/navigation/rune-chat-moon-orb.png')).blob();
    const { savePortableAsset } = await import('/src/store/assets.ts');
    const { useMomentsStore } = await import('/src/features/moments/store.ts');
    const makeMedia = async (count: number) => Promise.all(Array.from({ length: count }, async (_, order) => ({
      id: crypto.randomUUID(),
      assetId: await savePortableAsset(source, source.type),
      order,
      width: 256,
      height: 256,
    })));
    const ids: string[] = [];
    for (const count of [0, 1, 2, 3, 4]) {
      ids[count] = await useMomentsStore.getState().publishPost({ text: `Grid ${count}`, media: await makeMedia(count), visibility: 'everyone' });
    }
    await useMomentsStore.getState().addComment(ids[4], '透明留言驗收', undefined, 'agent:current');
    return ids;
  });
}

test('0-4 media layouts, transparent comments, full viewer and persistence', async ({ page }, testInfo) => {
  const errors = collectErrors(page);
  await boot(page, 430, 'dark');
  const ids = await seedPosts(page);

  const post = (count: number) => page.locator(`[data-post-id="${ids[count]}"]`);
  await expect(post(0).locator('.moment-media-grid')).toHaveCount(0);
  await expect(post(1).locator('.moment-media-cell')).toHaveCount(1);
  await expect(post(2).locator('.moment-media-cell')).toHaveCount(2);
  await expect(post(3).locator('.moment-media-cell')).toHaveCount(3);
  await expect(post(4).locator('.moment-media-cell')).toHaveCount(4);

  const three = post(3).locator('.moment-media-grid');
  await expect(three).toHaveCSS('grid-template-columns', /.+ .+/);
  const [large, smallTop, smallBottom] = await Promise.all([0, 1, 2].map((index) => three.locator('.moment-media-cell').nth(index).boundingBox()));
  if (!large || !smallTop || !smallBottom) throw new Error('three-image collage geometry unavailable');
  expect(large.height).toBeGreaterThan(smallTop.height * 1.8);
  expect(Math.abs(smallTop.width - smallBottom.width)).toBeLessThan(2);
  expect(smallBottom.y).toBeGreaterThan(smallTop.y);

  const four = post(4);
  const interactions = four.locator('.moment-interactions');
  await expect(interactions).toBeVisible();
  await expect(interactions).toHaveCSS('background-color', 'rgba(0, 0, 0, 0)');
  await expect(four).toContainText('透明留言驗收');
  await expect(four.locator('.moment-comment-row time')).toBeVisible();
  const commentAction = four.getByRole('button', { name: '評論' });
  await expect(commentAction).not.toContainText('＋留言');
  await expect(commentAction.locator('svg')).toBeVisible();
  await expect(page.getByText('留言流空空的，說點什麼吧 ↑')).toHaveCount(0);

  await four.getByRole('button', { name: '開啟圖片 1，共 4 張' }).click();
  const viewer = page.getByRole('dialog', { name: '圖片檢視器' });
  await expect(viewer).toContainText('1 / 4');
  await page.getByRole('button', { name: '下一張圖片' }).click();
  await expect(viewer).toContainText('2 / 4');
  await page.keyboard.press('Escape');

  const evidenceDir = `docs/reports/moments-media-grid-2026-11-14`;
  await four.scrollIntoViewIfNeeded();
  await page.screenshot({ path: `${evidenceDir}/${testInfo.project.name}-dark-430-four-grid.png`, fullPage: true });

  await page.reload();
  await prepareInteractiveApp(page);
  await expect(page.locator(`[data-post-id="${ids[4]}"]`).locator('.moment-media-cell')).toHaveCount(4);
  await expect(page.locator(`[data-post-id="${ids[4]}"]`)).toContainText('透明留言驗收');
  expectClean(errors.pageErrors, errors.consoleErrors);
});

for (const width of [360, 390, 430, 1440]) {
  test(`${width}px keeps the collage readable and above the Dock`, async ({ page }, testInfo) => {
    const errors = collectErrors(page);
    await boot(page, width, width === 390 ? 'light' : 'dark');
    const ids = await seedPosts(page);
    const post = page.locator(`[data-post-id="${ids[4]}"]`);
    await post.scrollIntoViewIfNeeded();
    await expect(post.locator('.moment-media-cell')).toHaveCount(4);
    await page.waitForTimeout(900);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBe(0);
    const action = await post.getByRole('button', { name: '評論' }).boundingBox();
    const dock = await page.getByRole('navigation', { name: '主要導航' }).boundingBox();
    if (!action || !dock) throw new Error('Dock clearance geometry unavailable');
    expect(action.y + action.height).toBeLessThanOrEqual(dock.y + 2);
    await page.screenshot({ path: `docs/reports/moments-media-grid-2026-11-14/${testInfo.project.name}-${width}px.png`, fullPage: true });
    expectClean(errors.pageErrors, errors.consoleErrors);
  });
}

test('reduced motion reveals every image immediately', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await boot(page, 390, 'light');
  const ids = await seedPosts(page);
  const cells = page.locator(`[data-post-id="${ids[4]}"] .moment-media-cell`);
  await expect(cells).toHaveCount(4);
  for (const cell of await cells.all()) {
    await expect(cell).toHaveCSS('animation-name', 'none');
    await expect(cell).toHaveCSS('opacity', '1');
  }
});

test('custom wallpaper remains visible behind the local Moments glass', async ({ page }, testInfo) => {
  test.skip(testInfo.project.name === 'webkit', 'WebKit cannot persist the existing Blob-backed custom wallpaper asset in this test environment.');
  await page.setViewportSize({ width: 390, height: 844 });
  await unlockWithDefaults(page);
  await page.goto('/settings/appearance/wallpaper');
  await prepareInteractiveApp(page);
  await page.locator('input[type=file]').setInputFiles(path.resolve('public/icons/icon-512.png'));
  await page.getByRole('button', { name: '套用', exact: true }).click();
  await page.goto('/chat/moments');
  await prepareInteractiveApp(page);
  const ids = await seedPosts(page);
  const post = page.locator(`[data-post-id="${ids[4]}"]`);
  await post.scrollIntoViewIfNeeded();
  await page.waitForTimeout(900);
  await expect(page.getByTestId('global-wallpaper-layer')).toHaveCount(1);
  const surface = await post.evaluate((node) => {
    const color = getComputedStyle(node).backgroundColor;
    const alpha = Number(color.match(/rgba?\([^,]+,[^,]+,[^,]+(?:,\s*([\d.]+))?\)/)?.[1] ?? 1);
    return { color, alpha, backdrop: getComputedStyle(node).backdropFilter || getComputedStyle(node).webkitBackdropFilter };
  });
  expect(surface.alpha).toBeLessThan(1);
  expect(surface.backdrop).not.toBe('none');
  await page.screenshot({ path: `docs/reports/moments-media-grid-2026-11-14/${testInfo.project.name}-custom-wallpaper-390.png`, fullPage: true });
});

