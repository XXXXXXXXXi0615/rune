import { test, expect } from '@playwright/test';
import { unlockWithDefaults, prepareInteractiveApp } from './helpers/unlock';

test.use({ trace: 'off', video: 'off', screenshot: 'off' });
const plain = ['plain alphabetic text', '普通中文正文', '111111111111111', '文字 abc 123456', '（文字123），不是連結。', 'www.example.com 123-456-7890', 'javascript:alert(1)'];
async function boot(page: import('@playwright/test').Page) {
  const errors: string[] = [];
  page.on('console', m => { if (m.type() === 'error') errors.push('console.error'); if (m.text() === '__moments_rejection__') errors.push('unhandledrejection'); });
  page.on('pageerror', () => errors.push('pageerror'));
  await unlockWithDefaults(page);
  await page.addInitScript(() => addEventListener('unhandledrejection', () => console.debug('__moments_rejection__')));
  await page.goto('/chat/moments'); await prepareInteractiveApp(page);
  await expect(page.getByTestId('moments-feed')).toHaveAttribute('aria-busy', 'false');
  return async () => { expect(errors).toEqual([]); await test.info().attach('runtime-counters', { body: JSON.stringify({ consoleError: 0, pageerror: 0, unhandledrejection: 0 }), contentType: 'application/json' }); };
}
for (const width of [360, 390, 430, 1440]) for (const theme of ['light', 'dark']) {
  test(`${width} ${theme}: text semantics, intentional URLs and persistence`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 }); const clean = await boot(page);
    await page.evaluate(theme => document.documentElement.dataset.theme = theme, theme);
    // Publish the reported numeric case through the real composer.
    await page.getByRole('button', { name: /發一條動態|發第一條/ }).first().click();
    await page.getByLabel('動態內容').fill(plain[2]); await page.getByRole('button', { name: '發佈', exact: true }).click();
    await page.evaluate(async texts => {
      const { useMomentsStore } = await import(performance.getEntriesByType('resource').map(e => e.name).reverse().find(name => name.includes('/src/features/moments/store.ts')) ?? '/src/features/moments/store.ts');
      for (const text of texts) await useMomentsStore.getState().publishPost({ text, media: [], visibility: 'only-me' });
    }, [...plain.filter((_, i) => i !== 2), '網址（http://example.com/test），以及 https://example.com/test.']);
    for (const text of plain) {
      const body = page.locator('.moment-post-body').filter({ hasText: text });
      await expect(body.locator('a,button,[tabindex]')).toHaveCount(0);
      await expect(body.locator('p')).toHaveText(text);
      expect(await body.locator('p').evaluate(el => ({ anchor: !!el.closest('a'), decoration: getComputedStyle(el).textDecorationLine }))).toEqual({ anchor: false, decoration: 'none' });
      const url = page.url(); await body.locator('p').click(); expect(page.url()).toBe(url);
      await body.locator('p').evaluate(el => (el as HTMLElement).focus());
      expect(await body.locator('p').evaluate(el => document.activeElement === el)).toBe(false);
    }
    const links = page.locator('.moment-post-body a'); await expect(links).toHaveCount(2);
    await expect(links.nth(0)).toHaveAttribute('href', 'http://example.com/test');
    await expect(links.nth(1)).toHaveAttribute('href', 'https://example.com/test');
    for (const protocol of ['http', 'https']) await page.route(`${protocol}://example.com/test`, route => route.fulfill({ contentType: 'text/html', body: '<p>URL navigation reached</p>' }));
    for (const protocol of ['http', 'https']) {
      const link = page.locator(`.moment-post-body a[href="${protocol}://example.com/test"]`);
      await link.focus(); await expect(link).toBeFocused(); await link.press('Enter');
      await expect(page).toHaveURL(`${protocol}://example.com/test`); await expect(page.getByText('URL navigation reached')).toBeVisible();
      await page.goBack(); await prepareInteractiveApp(page);
    }
    const numeric = page.locator('.moment-post').filter({ hasText: plain[2] });
    await numeric.getByRole('button', { name: '編輯動態' }).click();
    await page.getByLabel('動態內容').fill('修訂普通文字 654321'); await page.getByRole('button', { name: '儲存', exact: true }).click();
    await expect(page.locator('.moment-post-body p').filter({ hasText: '修訂普通文字 654321' })).toHaveText('修訂普通文字 654321');
    await page.reload(); await prepareInteractiveApp(page);
    const edited = page.locator('.moment-post').filter({ hasText: '修訂普通文字 654321' });
    await expect(edited.locator('.moment-post-body p')).toHaveText('修訂普通文字 654321');
    await expect(edited.locator('.moment-post-body a')).toHaveCount(0);
    await edited.getByRole('link', { name: /查看.*動態詳情/ }).click();
    await expect(page.getByTestId('moment-detail-page')).toBeVisible();
    await expect(page.locator('.moment-post-body p')).toHaveText('修訂普通文字 654321');
    await expect(page.locator('.moment-post-body a')).toHaveCount(0);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    await clean();
  });
}
test('image attachment survives plain body edit/reload and viewer interaction', async ({ page }) => {
  const clean = await boot(page); await page.getByRole('button', { name: /發一條動態|發第一條/ }).first().click();
  await page.getByLabel('動態內容').fill('圖片正文 111111111111111');
  await page.locator('input[type=file][multiple]').setInputFiles('public/assets/navigation/rune-chat-moon-orb.png');
  await page.getByRole('button', { name: '發佈', exact: true }).click();
  const post = page.locator('.moment-post').filter({ hasText: '圖片正文' });
  await expect(post.locator('.moment-post-body a')).toHaveCount(0);
  await post.getByRole('button', { name: '開啟圖片 1，共 1 張' }).click();
  await expect(page.getByRole('dialog', { name: '圖片檢視器' })).toBeVisible(); await page.keyboard.press('Escape');
  const id = await post.getAttribute('data-post-id');
  await post.getByRole('button', { name: '編輯動態' }).click(); await page.getByLabel('動態內容').fill('圖片正文已修訂 222');
  await page.getByRole('button', { name: '儲存', exact: true }).click(); await page.reload(); await prepareInteractiveApp(page);
  const restored = page.locator(`[data-post-id="${id}"]`); await expect(restored.locator('.moment-media-cell img')).toHaveCount(1);
  await expect(restored.locator('.moment-post-body p')).toHaveText('圖片正文已修訂 222'); await clean();
});
