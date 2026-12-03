import { expect, test, type Page } from '@playwright/test';
import { collectErrors, expectClean, prepareInteractiveApp, unlockWithDefaults } from './helpers/unlock';

async function boot(page: Page, path = '/chat/moments') {
  await unlockWithDefaults(page);
  await page.addInitScript(() => {
    (window as Window & { __momentsUnhandled?: string[] }).__momentsUnhandled = [];
    window.addEventListener('unhandledrejection', (event) => {
      (window as Window & { __momentsUnhandled?: string[] }).__momentsUnhandled?.push(String(event.reason));
    });
  });
  await page.goto(path, { waitUntil: 'domcontentloaded' });
  await prepareInteractiveApp(page);
  await expect(page.getByTestId('app-shell-ready')).toBeVisible();
}

async function publishText(page: Page, text: string) {
  await page.getByRole('button', { name: /發一條動態|發第一條/ }).first().click();
  await page.getByLabel('動態內容').fill(text);
  await page.getByRole('button', { name: '發佈', exact: true }).click();
  await expect(page.getByRole('dialog', { name: '發一條動態' })).toHaveCount(0);
  await expect(page.locator('.moment-post').filter({ hasText: text })).toBeVisible();
}

async function expectNoUnhandled(page: Page) {
  expect(await page.evaluate(() => (window as Window & { __momentsUnhandled?: string[] }).__momentsUnhandled ?? [])).toEqual([]);
}

test('fresh profile, text lifecycle, likes, comments, reply, detail history and deletion persist', async ({ page }) => {
  const errors = collectErrors(page);
  await boot(page);
  await expect(page.getByText('還沒有任何記錄', { exact: true })).toBeVisible();
  await expect(page.getByText('點右上角的方形筆記圖示，開始記錄今天的事', { exact: true })).toBeVisible();

  await publishText(page, '潮聲留在今天');
  const post = page.locator('.moment-post').filter({ hasText: '潮聲留在今天' });
  const postId = await post.getAttribute('data-post-id');
  expect(postId).toBeTruthy();

  await post.getByRole('button', { name: '讚', exact: true }).click();
  await expect(post.getByRole('button', { name: '取消讚' })).toHaveAttribute('aria-pressed', 'true');
  await page.reload(); await prepareInteractiveApp(page);
  await expect(page.locator(`[data-post-id="${postId}"]`).getByRole('button', { name: '取消讚' })).toBeVisible();
  await page.locator(`[data-post-id="${postId}"]`).getByRole('button', { name: '取消讚' }).click();
  // The canonical action updates presentation only after its durable save completes.
  await expect(page.locator(`[data-post-id="${postId}"]`).getByRole('button', { name: '讚', exact: true })).toHaveAttribute('aria-pressed', 'false');
  await page.reload(); await prepareInteractiveApp(page);
  await expect(page.locator(`[data-post-id="${postId}"]`).getByRole('button', { name: '讚', exact: true })).toBeVisible();

  const reloadedPost = page.locator(`[data-post-id="${postId}"]`);
  await reloadedPost.getByRole('button', { name: '評論' }).click();
  await page.getByLabel('評論內容').fill('第一層留言');
  await page.getByRole('button', { name: '送出', exact: true }).click();
  const comment = reloadedPost.locator('.moment-comment-row').filter({ hasText: '第一層留言' });
  await expect(comment).toBeVisible();
  await comment.getByRole('button', { name: '回覆' }).click();
  await page.getByLabel('回覆內容').fill('平面回覆');
  await page.getByRole('button', { name: '送出', exact: true }).click();
  await expect(reloadedPost.getByText(/回覆.*平面回覆/)).toBeVisible();

  await reloadedPost.getByRole('link', { name: /查看.*動態詳情/ }).click();
  await expect(page).toHaveURL(new RegExp(`/chat/moments/${postId}$`));
  await expect(page.getByTestId('moment-detail-page')).toBeVisible();
  await page.goBack(); await expect(page).toHaveURL(/\/chat\/moments$/);
  await page.goForward(); await expect(page).toHaveURL(new RegExp(`/chat/moments/${postId}$`));
  await page.reload(); await prepareInteractiveApp(page);
  await expect(page.getByText('潮聲留在今天', { exact: true })).toBeVisible();
  await page.locator('.moment-comment-row').filter({ hasText: '第一層留言' }).getByRole('button', { name: '刪除' }).click();
  await page.getByRole('button', { name: '刪除', exact: true }).last().click();
  await expect(page.getByText('第一層留言', { exact: true })).toHaveCount(0);
  await page.locator('.moment-post').getByRole('button', { name: '動態選項' }).click();
  await page.getByRole('menuitem', { name: '刪除動態' }).click();
  await page.getByRole('button', { name: '刪除', exact: true }).last().click();
  await expect(page).toHaveURL(/\/chat\/moments$/);
  await expect(page.getByText('還沒有任何記錄', { exact: true })).toBeVisible();

  await page.goto('/chat/moments/not-a-real-post');
  await expect(page.getByTestId('moment-detail-not-found')).toBeVisible();
  await expectNoUnhandled(page); expectClean(errors.pageErrors, errors.consoleErrors);
});

test('image and multi-image posts survive reload without data URLs in canonical post records', async ({ page }) => {
  const errors = collectErrors(page);
  await boot(page);
  const pngPath = 'public/assets/navigation/rune-chat-moon-orb.png';
  await page.getByRole('button', { name: /發一條動態|發第一條/ }).first().click();
  await page.getByLabel('動態內容').fill('單圖');
  await page.locator('input[type=file][multiple]').setInputFiles(pngPath);
  await page.getByRole('button', { name: '發佈', exact: true }).click();
  await expect(page.locator('.moment-post').filter({ hasText: '單圖' }).locator('img[alt="動態圖片 1"]')).toBeVisible();

  await page.getByRole('button', { name: '發一條動態' }).click();
  await page.getByLabel('動態內容').fill('九宮格');
  await page.locator('input[type=file][multiple]').setInputFiles(Array.from({ length: 5 }, () => pngPath));
  await page.getByRole('button', { name: '發佈', exact: true }).click();
  await expect(page.locator('.moment-post').filter({ hasText: '九宮格' }).locator('.moment-media-cell')).toHaveCount(5);
  await page.reload(); await prepareInteractiveApp(page);
  await expect(page.locator('.moment-post').filter({ hasText: '單圖' }).locator('img')).toBeVisible();
  await expect(page.locator('.moment-post').filter({ hasText: '九宮格' }).locator('img')).toHaveCount(5);
  const stored = await page.evaluate(async () => {
    const db = await new Promise<IDBDatabase>((resolve, reject) => { const request = indexedDB.open('lunartide-moments-v1'); request.onsuccess = () => resolve(request.result); request.onerror = () => reject(request.error); });
    const posts = await new Promise<unknown[]>((resolve, reject) => { const request = db.transaction('posts').objectStore('posts').getAll(); request.onsuccess = () => resolve(request.result); request.onerror = () => reject(request.error); });
    db.close(); return JSON.stringify(posts);
  });
  expect(stored).not.toContain('data:image');
  await expectNoUnhandled(page); expectClean(errors.pageErrors, errors.consoleErrors);
});

test('feed removes duplicate title and compose/comment dialogs are viewport-centered', async ({ page }) => {
  const errors = collectErrors(page);
  await page.setViewportSize({ width: 390, height: 844 });
  await boot(page);
  await expect(page.locator('.moments-feed-toolbar').getByText('朋友圈', { exact: true })).toHaveCount(0);
  await expect(page.getByRole('link', { name: '朋友圈' })).toHaveAttribute('aria-current', 'page');

  await page.getByRole('button', { name: /發一條動態|發第一條/ }).first().click();
  await expect(page.locator('.moments-overlay')).toHaveAttribute('data-mobile-overlay-layer', 'dialog');
  const composerOffset = await page.locator('.moments-compose-sheet').evaluate((node) => {
    const box = node.getBoundingClientRect();
    return Math.abs((box.top + box.height / 2) - innerHeight / 2);
  });
  expect(composerOffset).toBeLessThanOrEqual(1);
  await page.getByLabel('動態內容').fill('置中視窗驗收');
  await page.getByRole('button', { name: '發佈', exact: true }).click();

  await page.locator('.moment-post').filter({ hasText: '置中視窗驗收' }).getByRole('button', { name: '評論' }).click();
  await expect(page.locator('.moments-overlay')).toHaveAttribute('data-mobile-overlay-layer', 'dialog');
  const commentOffset = await page.locator('.moment-comment-sheet').evaluate((node) => {
    const box = node.getBoundingClientRect();
    return Math.abs((box.top + box.height / 2) - innerHeight / 2);
  });
  expect(commentOffset).toBeLessThanOrEqual(1);
  await page.getByRole('button', { name: '取消' }).click();
  await expectNoUnhandled(page); expectClean(errors.pageErrors, errors.consoleErrors);
});

for (const viewport of [{ width: 360, height: 800 }, { width: 390, height: 844 }, { width: 430, height: 932 }]) {
  test(`${viewport.width}x${viewport.height}: Dock, scroll owner, overflow and pet-safe controls`, async ({ page }) => {
    const errors = collectErrors(page);
    await page.setViewportSize(viewport);
    await boot(page);
    await publishText(page, '幾何驗收 '.repeat(80));
    const result = await page.evaluate(() => {
      const main = document.querySelector<HTMLElement>('.app-main')!;
      const controls = [...document.querySelectorAll<HTMLElement>('[data-pet-safe-region="interactive"], .moments-overlay')].filter((node) => node.offsetParent !== null);
      const pet = document.querySelector<HTMLElement>('[data-companion-pet-host], .companion-pet-host, .companion-pet');
      const petRect = pet && getComputedStyle(pet).visibility !== 'hidden' ? pet.getBoundingClientRect() : undefined;
      const intersections = petRect ? controls.filter((node) => { const box = node.getBoundingClientRect(); return box.left < petRect.right && box.right > petRect.left && box.top < petRect.bottom && box.bottom > petRect.top; }).length : 0;
      const nested = [...document.querySelectorAll<HTMLElement>('.chat-landing-page, .moments-feed, .moments-post-list')].filter((node) => ['auto', 'scroll'].includes(getComputedStyle(node).overflowY)).map((node) => node.className);
      return { overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth, mainOverflow: getComputedStyle(main).overflowY, nested, intersections };
    });
    expect(result.overflow).toBeLessThanOrEqual(0);
    expect(result.mainOverflow).toBe('auto');
    expect(result.nested).toEqual([]);
    expect(result.intersections).toBe(0);
    await expect(page.locator('[data-tab-id="chat"]')).toHaveAttribute('aria-current', 'page');
    await expect(page.locator('.mobile-tab-bar')).toBeVisible();
    await expectNoUnhandled(page); expectClean(errors.pageErrors, errors.consoleErrors);
  });
}
