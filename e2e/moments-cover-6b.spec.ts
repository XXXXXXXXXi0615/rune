import { momentsControlGeometry } from './helpers/momentsControlGeometry';
import { test, expect, type Page } from '@playwright/test';
import { unlockWithDefaults, prepareInteractiveApp } from './helpers/unlock';
import fs from 'node:fs';
const image = 'public/assets/navigation/rune-chat-moon-orb.png';
test.use({ trace: 'off', video: 'off', screenshot: 'off' });
async function boot(page: Page, theme = 'light') {
  const errors: string[] = [];
  page.on('console', m => { if (m.type() === 'error') errors.push('console.error'); if (m.text() === '__cover_rejection__') errors.push('unhandledrejection'); });
  page.on('pageerror', () => errors.push('pageerror'));
  await unlockWithDefaults(page); await page.addInitScript(() => addEventListener('unhandledrejection', () => console.debug('__cover_rejection__')));
  await page.goto('/chat/moments'); await prepareInteractiveApp(page);
  await page.evaluate(async theme => {
    const app = (window as any).__store; app.getState().updateProfile({ displayName: '封面使用者', avatarInitial: 'Q', coverAssetId: undefined }); app.getState().setTheme(theme);
    const { useCompanionBoardStore } = await import('/src/store/useCompanionBoardStore.ts'); useCompanionBoardStore.getState().addBoardItem({ type: 'note', title: '保留的 Memo', note: '既有留言內容' });
    const { useMomentsStore } = await import(performance.getEntriesByType('resource').map(e => e.name).reverse().find(name => name.includes('/src/features/moments/store.ts')) ?? '/src/features/moments/store.ts'); await useMomentsStore.getState().publishPost({ text: '保留的 post 123 https://example.com', media: [], visibility: 'only-me' });
  }, theme);
  return () => expect(errors).toEqual([]);
}
const cover = (page: Page) => page.getByTestId('moments-cover');
async function id(page: Page) { return page.evaluate(() => (window as any).__store.getState().profile.coverAssetId); }
async function upload(page: Page, file: Parameters<ReturnType<Page['locator']>['setInputFiles']>[0] = image) { await cover(page).locator('input[type=file]').setInputFiles(file); await expect(cover(page)).toHaveAttribute('aria-busy', 'false'); }
async function records(page: Page) { return page.evaluate(async () => { const { useMomentsStore } = await import(performance.getEntriesByType('resource').map(e => e.name).reverse().find(name => name.includes('/src/features/moments/store.ts')) ?? '/src/features/moments/store.ts'); return JSON.stringify({ posts: useMomentsStore.getState().posts, memo: JSON.parse(localStorage.getItem('lunartide-photo-wall')!).state.boardItems }); }); }
for (const width of [360, 390, 430, 1024, 1440]) for (const theme of ['light', 'dark']) {
  test(`${width} ${theme}: default/upload/replace/remove persist without altering records`, async ({ page }) => {
    await page.setViewportSize({ width, height: width < 500 ? 844 : 900 }); const clean = await boot(page, theme); const before = await records(page);
    await expect(cover(page).locator('.moments-cover-image')).toHaveCount(0);
    await expect(page.getByTestId('moments-cover-identity').locator('.capsule-avatar__initial')).toHaveText('Q');
    for (const button of await cover(page).getByRole('button').all()) { const box = (await button.boundingBox())!; expect(box.width >= 44 && box.height >= 44).toBe(true); }
    await cover(page).getByRole('button', { name: '更換封面' }).focus(); expect(await cover(page).getByRole('button', { name: '更換封面' }).evaluate(el => getComputedStyle(el).outlineWidth)).toBe('2px');
    await upload(page); await expect(cover(page).locator('.moments-cover-image')).toBeVisible(); const first = await id(page); expect(first).toBeTruthy();
    expect(await cover(page).locator('.moments-cover-image').evaluate(el => ({ fit: getComputedStyle(el).objectFit, position: getComputedStyle(el).objectPosition }))).toEqual({ fit: 'cover', position: '50% 50%' });
    await page.reload(); await prepareInteractiveApp(page); await expect(cover(page).locator('.moments-cover-image')).toBeVisible(); expect(await id(page)).toBe(first);
    await upload(page); const second = await id(page); expect(second).not.toBe(first);
    await page.reload(); await prepareInteractiveApp(page); await expect(cover(page).locator('.moments-cover-image')).toBeVisible(); expect(await id(page)).toBe(second);
    if (width === 390) { fs.mkdirSync('docs/reports/moments-cover-6b', { recursive: true }); await page.screenshot({ path: `docs/reports/moments-cover-6b/${test.info().project.name}-${theme}-390.png` }); }
    await cover(page).getByRole('button', { name: '移除封面' }).click(); await expect(cover(page).locator('.moments-cover-image')).toHaveCount(0);
    await page.reload(); await prepareInteractiveApp(page); expect(await id(page)).toBeUndefined(); await expect(cover(page).locator('.moments-cover-image')).toHaveCount(0);
    expect(await records(page)).toBe(before); await expect(page.getByTestId('cover-memo')).toBeVisible(); await expect(page.getByTestId('moments-board-add')).toBeVisible();
    await expect(page.locator('.moment-post-body a')).toHaveAttribute('href', 'https://example.com');
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    const c = (await cover(page).boundingBox())!, memo = (await page.getByTestId('moments-feed').boundingBox())!; expect(memo.y).toBeGreaterThanOrEqual(c.y + c.height);
    clean();
  });
}
test('invalid/decode/oversize/save/profile failures retain previous cover; missing/invalid asset uses default', async ({ page }) => {
  const clean = await boot(page); await upload(page); const previous = await id(page);
  for (const file of [ { name: 'bad.gif', mimeType: 'image/gif', buffer: Buffer.from('bad') }, { name: 'bad.png', mimeType: 'image/png', buffer: Buffer.from('not an image') }, { name: 'large.png', mimeType: 'image/png', buffer: Buffer.alloc(12 * 1024 * 1024 + 1) } ]) {
    await upload(page, file); await expect(cover(page).getByRole('alert')).toBeVisible(); expect(await id(page)).toBe(previous); await expect(cover(page).locator('.moments-cover-image')).toBeVisible();
  }
  await page.evaluate(() => { const add = IDBObjectStore.prototype.add; (window as any).__coverAdd = add; IDBObjectStore.prototype.add = function(...args: Parameters<typeof add>) { if (this.name === 'assets') throw new Error('controlled storage failure'); return add.apply(this, args); }; });
  await upload(page); expect(await id(page)).toBe(previous); await expect(cover(page).getByRole('alert')).toBeVisible();
  await page.evaluate(() => { IDBObjectStore.prototype.add = (window as any).__coverAdd; const s = (window as any).__store; (window as any).__coverUpdate = s.getState().updateProfile; s.setState({ updateProfile: () => { throw new Error('controlled profile failure'); } }); });
  await upload(page); expect(await id(page)).toBe(previous); await expect(cover(page).getByRole('alert')).toBeVisible();
  await page.evaluate(() => { const s = (window as any).__store; s.setState({ updateProfile: (window as any).__coverUpdate }); s.getState().updateProfile({ coverAssetId: 'missing-cover' }); });
  await expect(cover(page).locator('.moments-cover-image')).toHaveCount(0); expect(await id(page)).toBe('missing-cover');
  await page.evaluate(async () => { const { savePortableAsset } = await import('/src/store/assets.ts'); const key = await savePortableAsset(new Blob(['invalid'], { type: 'image/png' }), 'image/png'); (window as any).__store.getState().updateProfile({ coverAssetId: key }); });
  await expect(cover(page).locator('.moments-cover-image')).toHaveCount(0); await page.reload(); await prepareInteractiveApp(page); await expect(cover(page).locator('.moments-cover-image')).toHaveCount(0);
  clean();
});
test('canonical avatar / fallback matches header and post; existing Memo editor remains reachable', async ({ page }) => {
  const clean = await boot(page);
  await expect(page.getByTestId('moments-cover-identity').locator('.capsule-avatar__initial')).toHaveText('Q');
  await expect(page.locator('.moment-post-header > .capsule-avatar .capsule-avatar__initial')).toHaveText('Q');
  await page.evaluate(async bytes => {
    const { savePetImage } = await import('/src/store/petImages.ts');
    const blob = new Blob([new Uint8Array(bytes)], { type: 'image/png' }); await savePetImage('cover-qa-avatar', blob);
    (window as any).__store.getState().updateProfile({ avatarImage: { storage: 'indexeddb', key: 'cover-qa-avatar', name: 'avatar.png', type: 'image/png', size: blob.size, updatedAt: Date.now() } });
  }, [...fs.readFileSync(image)]);
  await expect(page.getByTestId('moments-cover-identity').locator('img')).toBeVisible();
  await expect(page.locator('.moment-post-header > .capsule-avatar img')).toBeVisible();
  await page.reload(); await prepareInteractiveApp(page);
  await expect(page.getByTestId('moments-cover-identity').locator('img')).toBeVisible();
  await expect(page.locator('.moment-post-header > .capsule-avatar img')).toBeVisible();
  await page.getByTestId('moments-board-add').click(); await expect(page.getByRole('dialog', { name: '新增圖文卡片' })).toBeVisible();
  await page.getByLabel('標題', { exact: true }).fill('新增 Memo'); await page.getByLabel('內容', { exact: true }).fill('保留原本編輯器');
  await page.getByRole('button', { name: '加入留言板' }).click(); await expect(page.getByTestId('cover-memo')).toContainText('保留原本編輯器');
  const createdCard = page.locator('.guestbook-card').filter({ hasText: '新增 Memo' });
  await createdCard.locator('.guestbook-card-toggle').click();
  await createdCard.getByRole('button', { name: '編輯留言：新增 Memo', exact: true }).click();
  await expect(page.getByRole('dialog', { name: '編輯留言' })).toBeVisible(); await page.getByRole('dialog', { name: '編輯留言' }).getByRole('textbox', { name: '內容', exact: true }).fill('修改既有留言'); await page.getByRole('button', { name: '儲存變更' }).click();
  await page.reload(); await prepareInteractiveApp(page); await expect(page.getByTestId('cover-memo')).toContainText('修改既有留言'); await expect(page.getByTestId('cover-memo')).toContainText('修改既有留言'); clean();
});

test.afterEach(async ({ page }, info) => {
  await info.attach('moments-control-geometry', {
    body: Buffer.from(JSON.stringify(await momentsControlGeometry(page))), contentType: 'application/json',
  });
});

// Keep a deferred font stylesheet pending: WebKit must still apply shell geometry.
test('Cover and Memo controls remain 44px while the deferred font stylesheet is pending', async ({ page }) => {
  let release!: () => void;
  const gate = new Promise<void>(resolve => { release = resolve; });
  let requested = false;
  await page.route('https://fonts.googleapis.com/**', async route => {
    requested = true; await gate; await route.fulfill({ contentType: 'text/css', body: '' });
  });
  try {
    const clean = await boot(page);
    await expect.poll(() => requested).toBe(true);
    await expect(cover(page)).toBeVisible();
    for (const button of await cover(page).getByRole('button').all()) {
      const box = (await button.boundingBox())!;
      expect(box.width).toBeGreaterThanOrEqual(44); expect(box.height).toBeGreaterThanOrEqual(44);
    }
    await cover(page).getByRole('button', { name: '更換封面' }).focus();
    await expect(cover(page).getByRole('button', { name: '更換封面' })).toBeFocused();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    release(); await page.unrouteAll({ behavior: 'wait' }); clean();
  } finally { release(); }
});
