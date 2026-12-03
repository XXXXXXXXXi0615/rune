import { test, expect } from '@playwright/test';
import fs from 'node:fs';
import { prepareInteractiveApp, unlockWithDefaults } from './helpers/unlock';

test.use({ trace: 'off', video: 'off', screenshot: 'off' });

test('verified native HEIC recovery retains original; ordinary edit cleanup and reload remain canonical', async ({ page }) => {
  const dir = process.env.RUNE_HEIC_PREFLIGHT_DIR;
  test.skip(!dir, 'Requires the private, verified native recovery artifacts');
  const source = fs.readFileSync(`${dir}/source.heic`).toString('base64');
  const png = fs.readFileSync(`${dir}/repair.png`).toString('base64');
  const errors: string[] = [];
  page.on('console', m => { if (m.type() === 'error' || m.text() === '__recovery_rejection__') errors.push(m.text()); });
  page.on('pageerror', e => errors.push(e.message));
  await page.addInitScript(() => addEventListener('unhandledrejection', () => console.debug('__recovery_rejection__')));
  await unlockWithDefaults(page); await page.goto('/chat/moments'); await prepareInteractiveApp(page);
  const result = await page.evaluate(async ({ source, png }) => {
    const { savePortableAsset, getAsset } = await import('/src/store/assets.ts');
    const storeUrl = performance.getEntriesByType('resource').map(e => e.name).reverse().find(name => name.includes('/src/features/moments/store.ts'));
    const { useMomentsStore } = await import(storeUrl ?? '/src/features/moments/store.ts');
    const decode = (data: string, type: string) => new Blob([Uint8Array.from(atob(data), c => c.charCodeAt(0))], { type });
    const original = await savePortableAsset(decode(source, 'image/png'), 'image/png');
    const replacement = await savePortableAsset(decode(png, 'image/png'), 'image/png');
    const id = await useMomentsStore.getState().publishPost({ text: 'Private native recovery test', visibility: 'only-me', media: [{ id: 'media-stable', assetId: original, order: 0, crop: { x: 45, y: 55, zoom: 1.2, aspect: '4:5' } }] });
    const post = useMomentsStore.getState().posts.find(p => p.id === id)!;
    const draft = { text: post.text, visibility: post.visibility, media: post.media.map(m => ({ ...m, assetId: replacement })) };
    const recovery = { originalAssetId: original, originalSha256: '1f6b592e67a3a64368546a61276a6ec3ba62f5141b2ea6b7b291c2c119e1ecfb', expectedPost: post };
    let hashRejected = false; let changedRejected = false;
    try { await useMomentsStore.getState().updatePost(id, draft, 'user:self', { ...recovery, originalSha256: 'wrong' }); } catch { hashRejected = true; }
    try { await useMomentsStore.getState().updatePost(id, { ...draft, text: 'changed' }, 'user:self', recovery); } catch { changedRejected = true; }
    if (useMomentsStore.getState().posts.find(p => p.id === id) !== post) throw Error('Rejected recovery changed post');
    await useMomentsStore.getState().updatePost(id, draft, 'user:self', recovery);
    const repaired = useMomentsStore.getState().posts.find(p => p.id === id)!;
    const kept = Boolean(await getAsset(original));
    const normalId = await useMomentsStore.getState().publishPost({ text: 'Normal cleanup', visibility: 'only-me', media: [{ id: 'normal-media', assetId: replacement, order: 0 }] });
    await useMomentsStore.getState().updatePost(normalId, { text: 'Normal cleanup', visibility: 'only-me', media: [] });
    const sharedRetained = Boolean(await getAsset(replacement));
    return { id, original, replacement, repaired, kept, hashRejected, changedRejected, sharedRetained };
  }, { source, png });
  expect(result.kept && result.hashRejected && result.changedRejected && result.sharedRetained).toBe(true);
  expect(result.repaired.media[0]).toMatchObject({ id: 'media-stable', order: 0, assetId: result.replacement, crop: { x: 45, y: 55, zoom: 1.2, aspect: '4:5' } });
  const post = page.locator('.moment-post').filter({ hasText: 'Private native recovery test' });
  await expect.poll(() => post.locator('img').last().evaluate((img: HTMLImageElement) => img.naturalWidth)).toBe(850);
  await page.reload(); await prepareInteractiveApp(page);
  await expect.poll(() => post.locator('.moment-media-cell img').evaluate((img: HTMLImageElement) => img.naturalWidth)).toBe(850);
  await post.getByRole('button', { name: '開啟圖片 1，共 1 張' }).click();
  await expect.poll(() => page.getByRole('dialog', { name: '圖片檢視器' }).locator('img').evaluate((img: HTMLImageElement) => img.naturalWidth)).toBe(850);
  await page.keyboard.press('Escape');
  await post.getByRole('button', { name: '編輯動態' }).click();
  await expect.poll(() => page.locator('.moments-compose-preview img').evaluate((img: HTMLImageElement) => img.naturalWidth)).toBe(850);
  await page.getByRole('button', { name: '取消', exact: true }).click();
  expect(errors).toEqual([]);
});
