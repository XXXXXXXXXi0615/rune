import { expect, test, type Page } from '@playwright/test';
import { collectErrors, expectClean, prepareInteractiveApp, unlockWithDefaults } from './helpers/unlock';

const imagePath = 'public/assets/navigation/rune-chat-moon-orb.png';

async function boot(page: Page, width = 430) {
  await page.setViewportSize({ width, height: width === 390 ? 844 : 932 });
  await unlockWithDefaults(page);
  await page.addInitScript(() => {
    if (!sessionStorage.getItem('moments-media-test-reset')) { indexedDB.deleteDatabase('lunartide-moments-v1'); sessionStorage.setItem('moments-media-test-reset', '1'); }
    (window as Window & { __momentsMediaUnhandled?: string[] }).__momentsMediaUnhandled = [];
    window.addEventListener('unhandledrejection', (event) => (window as Window & { __momentsMediaUnhandled?: string[] }).__momentsMediaUnhandled?.push(String(event.reason)));
  });
  await page.goto('/chat/moments', { waitUntil: 'domcontentloaded' });
  await prepareInteractiveApp(page);
  await expect(page.getByTestId('app-shell-ready')).toBeVisible();
}

async function openComposer(page: Page) { await page.getByRole('button', { name: /發一條動態|發第一條/ }).first().click(); }

test('single image stays compact and opens the original-image viewer', async ({ page }) => {
  const errors = collectErrors(page); await boot(page, 390); await openComposer(page);
  await expect(page.locator('.moments-compose-add')).toBeVisible();
  await page.getByLabel('動態內容').fill('單圖基線'); await page.locator('input[type=file][multiple]').setInputFiles(imagePath);
  await expect(page.locator('.moments-compose-preview')).toHaveCount(1); await page.getByRole('button', { name: '發佈', exact: true }).click();
  const post = page.locator('.moment-post').filter({ hasText: '單圖基線' }); const gallery = post.locator('.moment-media-grid');
  await expect(gallery).toHaveAttribute('data-media-count', '1'); expect((await gallery.boundingBox())!.width).toBeLessThanOrEqual(320.5);
  await post.getByRole('button', { name: '開啟圖片 1，共 1 張' }).click(); await expect(page.getByRole('dialog', { name: '圖片檢視器' })).toBeVisible();
  await expect(page.getByRole('dialog', { name: '圖片檢視器' }).locator('img')).toHaveCSS('object-fit', 'contain'); await page.keyboard.press('Escape');
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true); expect(await page.evaluate(() => (window as Window & { __momentsMediaUnhandled?: string[] }).__momentsMediaUnhandled)).toEqual([]); expectClean(errors.pageErrors, errors.consoleErrors);
});

test('nine-grid reorder, crop, viewer swipe, edit and reload preserve ordered media', async ({ page }) => {
  const errors = collectErrors(page); await boot(page); await openComposer(page); await page.getByLabel('動態內容').fill('九宮格基線');
  await page.locator('input[type=file][multiple]').setInputFiles(Array.from({ length: 9 }, () => imagePath));
  await expect(page.locator('.moments-compose-preview')).toHaveCount(9); await expect(page.locator('.moments-compose-add')).toHaveCount(0);
  const footerBox = await page.locator('.moments-compose-tools').boundingBox(); if (!footerBox) throw new Error('composer footer missing'); expect(footerBox.y + footerBox.height).toBeLessThanOrEqual(932);
  await page.locator('.moments-compose-preview').first().dragTo(page.locator('.moments-compose-preview').nth(2));
  await page.getByRole('button', { name: '將圖片 2 前移' }).click();
  await page.getByRole('button', { name: '調整圖片 1' }).click(); const adjust = page.getByRole('dialog', { name: '圖片編輯器' });
  await adjust.getByRole('button', { name: '4:5' }).click(); await adjust.getByText('缩放').locator('input').fill('1.5');
  const preview = adjust.locator('.mie-workspace'); const box = await preview.boundingBox(); if (!box) throw new Error('adjust preview missing'); await page.mouse.move(box.x + box.width * .7, box.y + box.height * .3); await page.mouse.down(); await page.mouse.up();
  await adjust.getByRole('button', { name: '完成' }).click(); await page.getByRole('button', { name: '發佈', exact: true }).click();
  const post = page.locator('.moment-post').filter({ hasText: '九宮格基線' }); await expect(post.locator('.moment-media-cell')).toHaveCount(9);
  expectClean(errors.pageErrors, errors.consoleErrors);
  const gridBox = await post.locator('.moment-media-grid').boundingBox(); if (!gridBox) throw new Error('grid missing'); expect(gridBox.width).toBeLessThanOrEqual(430); expect(Math.abs(gridBox.width / 3 - (await post.locator('.moment-media-cell').first().boundingBox())!.width)).toBeLessThan(5);

  await post.getByRole('button', { name: '開啟圖片 1，共 9 張' }).click(); const viewer = page.getByRole('dialog', { name: '圖片檢視器' }); await expect(viewer).toContainText('1 / 9');
  await viewer.dispatchEvent('touchstart', { touches: [{ identifier: 1, clientX: 320, clientY: 300 }] }); await viewer.dispatchEvent('touchend', { changedTouches: [{ identifier: 1, clientX: 120, clientY: 300 }] }); await expect(viewer).toContainText('2 / 9'); await page.keyboard.press('Escape');
  expectClean(errors.pageErrors, errors.consoleErrors);

  await post.getByRole('button', { name: '編輯動態' }).click(); await expect(page.getByLabel('動態內容')).toHaveValue('九宮格基線'); await expect(page.locator('.moments-compose-preview')).toHaveCount(9);
  await page.getByRole('button', { name: '移除圖片 9' }).click(); await expect(page.locator('.moments-compose-add')).toBeVisible(); await page.locator('input[type=file][multiple]').setInputFiles(imagePath); await page.getByRole('button', { name: '儲存', exact: true }).click();
  await expect(post.locator('.moment-media-cell img')).toHaveCount(9); await post.locator('.moment-media-cell img').evaluateAll(async (images) => { await Promise.all(images.map((image) => (image as HTMLImageElement).decode().catch(() => undefined))); });
  await page.reload(); await prepareInteractiveApp(page); const restored = page.locator('.moment-post').filter({ hasText: '九宮格基線' }); await expect(restored.locator('.moment-media-cell')).toHaveCount(9);
  const stored = await page.evaluate(async () => { const db = await new Promise<IDBDatabase>((resolve, reject) => { const request = indexedDB.open('lunartide-moments-v1'); request.onsuccess = () => resolve(request.result); request.onerror = () => reject(request.error); }); const posts = await new Promise<Array<{ text: string; media: Array<{ order: number; width: number; height: number }> }>>((resolve, reject) => { const request = db.transaction('posts').objectStore('posts').getAll(); request.onsuccess = () => resolve(request.result); request.onerror = () => reject(request.error); }); db.close(); return posts.find((item) => item.text === '九宮格基線'); });
  expect(stored?.media.map((item) => item.order)).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8]); expect(stored?.media[0].width / stored!.media[0].height).toBeCloseTo(.8, 1);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true); expect(await page.evaluate(() => (window as Window & { __momentsMediaUnhandled?: string[] }).__momentsMediaUnhandled)).toEqual([]); expectClean(errors.pageErrors, errors.consoleErrors);
});
