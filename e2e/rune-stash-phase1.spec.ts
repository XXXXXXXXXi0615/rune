import { expect, test, type Page } from '@playwright/test';

const runtimeErrors = new WeakMap<Page, string[]>();
test.beforeEach(({ page }) => {
  const errors: string[] = [];
  runtimeErrors.set(page, errors);
  page.on('console', (message) => { if (message.type() === 'error' && !/ERR_(FAILED|CONNECTION_CLOSED)/.test(message.text())) errors.push(`console.error: ${message.text()}`); });
  page.on('pageerror', (error) => errors.push(`pageerror: ${error.message}`));
});
test.afterEach(({ page }) => expect(runtimeErrors.get(page) || []).toEqual([]));

async function boot(page: Page, width = 1280, height = 900) {
  await page.addInitScript(() => {
    sessionStorage.setItem('lunartide_auth_unlocked', 'true');
    sessionStorage.setItem('lunartide_session', 'true');
    localStorage.setItem('lunartide_update_seen_version_v1', '2026.06.15');
    localStorage.setItem('lunartide_data', JSON.stringify({ state: { auth: { authEnabled: false, isUnlocked: true }, conversations: [], providers: [], aiRoles: {} }, version: 2 }));
    if (!sessionStorage.getItem('rune_stash_test_booted')) {
      localStorage.removeItem('lunartide-rune-stash-v1');
      sessionStorage.setItem('rune_stash_test_booted', 'true');
    }
  });
  await page.setViewportSize({ width, height });
  await page.goto('/stash');
  await page.waitForSelector('#pre-splash', { state: 'detached' });
  await expect(page.getByTestId('rune-stash-page')).toBeVisible();
}

async function add(page: Page, content: string, type: string, name = '', tags = '') {
  await page.getByRole('button', { name: '新增', exact: true }).click();
  await page.getByRole('menuitem', { name: '新增素材', exact: true }).click();
  await page.getByRole('dialog').getByLabel('內容').fill(content);
  await page.getByRole('dialog').getByLabel('類型').selectOption(type);
  if (name || tags) await page.getByRole('dialog').getByRole('button', { name: '更多詳細資料' }).click();
  if (name) await page.getByRole('dialog').getByLabel(/^名稱/).fill(name);
  if (tags) await page.getByRole('dialog').getByLabel(/^標籤/).fill(tags);
  await page.getByRole('dialog').getByRole('button', { name: '儲存' }).click();
}

async function addColor(page: Page, hex: string, name = '', tags = '') {
  await page.getByRole('tab', { name: '色彩' }).click();
  await page.getByLabel('HEX').fill(hex);
  if (name) await page.getByLabel('名稱').fill(name);
  if (tags) await page.getByLabel('標籤').fill(tags);
  await page.getByRole('button', { name: '儲存顏色' }).click();
  await page.getByRole('tab', { name: '全部' }).click();
}

test('create, copy, favorite, search, edit, delete and persistence', async ({ page, context, browserName }) => {
  if (browserName === 'chromium') await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  await boot(page);
  await add(page, '( ˶ˆᗜˆ˵ )', 'kaomoji', 'Soft smile', 'Happy');
  await add(page, '✦', 'symbol');
  await addColor(page, '#F4E9DC', 'Moonmilk', 'blue');
  await add(page, 'Keep the tide close', 'text', 'Reminder', 'blue');

  const smile = page.locator('.stash-item--kaomoji');
  await smile.click();
  await expect(smile).toContainText('✓ 已複製');
  if (browserName === 'chromium') expect(await page.evaluate(() => navigator.clipboard.readText())).toBe('( ˶ˆᗜˆ˵ )');

  await smile.hover();
  await smile.getByRole('button', { name: '更多操作' }).click();
  await page.getByRole('menuitem', { name: '加入收藏' }).click();
  await page.getByRole('tab', { name: '收藏' }).click();
  await expect(page.locator('.stash-item')).toHaveCount(1);

  await page.getByRole('tab', { name: '全部' }).click();
  await page.getByPlaceholder('搜尋內容、名稱或標籤').fill('blue');
  await expect(page.locator('.stash-item')).toHaveCount(2);
  await page.getByPlaceholder('搜尋內容、名稱或標籤').fill('');

  const text = page.locator('.stash-item--text');
  await text.hover();
  await text.getByRole('button', { name: '更多操作' }).click();
  await page.getByRole('menuitem', { name: '編輯' }).click();
  await page.getByRole('dialog').getByLabel('內容').fill('Keep the moon close');
  await page.getByRole('dialog').getByRole('button', { name: '儲存' }).click();
  await expect(text).toContainText('Keep the moon close');

  const symbol = page.locator('.stash-item--symbol');
  await symbol.hover();
  await symbol.getByRole('button', { name: '更多操作' }).click();
  await page.getByRole('menuitem', { name: '刪除' }).click();
  await page.getByRole('button', { name: '確認' }).click();
  await expect(symbol).toHaveCount(0);
  await page.reload();
  await page.waitForSelector('#pre-splash', { state: 'detached' });
  await expect(page.locator('.stash-item--text')).toContainText('Keep the moon close');
  await page.screenshot({ path: 'docs/reports/evidence/rune-stash-phase1-desktop.png', fullPage: true, animations: 'disabled' });
});

test('palette and mixer are real local data flows', async ({ page, context, browserName }) => {
  if (browserName === 'chromium') await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  await boot(page);
  await addColor(page, '#000000', 'Night');
  await addColor(page, '#FFFFFF', 'Milk');
  await page.getByRole('button', { name: '新增', exact: true }).click();
  await page.getByRole('menuitem', { name: '新增素材', exact: true }).click();
  await page.getByRole('dialog').getByLabel('類型').selectOption('palette');
  await page.getByRole('dialog').getByLabel('名稱').fill('Monochrome');
  for (const checkbox of await page.getByRole('dialog').getByRole('checkbox').all()) await checkbox.check();
  await page.getByRole('dialog').getByRole('button', { name: '儲存' }).click();
  await expect(page.locator('.stash-palette-card')).toContainText('Monochrome');
  await page.getByRole('button', { name: '複製 HEX 清單' }).click();
  if (browserName === 'chromium') expect(await page.evaluate(() => navigator.clipboard.readText())).toContain('#000000');

  await page.getByRole('tab', { name: '色彩' }).click();
  await page.getByLabel('混色比例').fill('50');
  await expect(page.locator('.stash-mix-result')).toContainText('#808080');
  await page.getByRole('button', { name: '使用結果' }).click();
  await page.getByRole('button', { name: '儲存顏色' }).click();
  await page.getByRole('tab', { name: '所有顏色' }).click();
  await expect(page.locator('.stash-color-card')).toHaveCount(3);
});

for (const width of [390, 430]) test(`responsive ${width}px has no page overflow`, async ({ page }) => {
  await boot(page, width, 844);
  await addColor(page, '#8DB8D8', 'Icy blue');
  await add(page, '(｡•̀ᴗ-)✧', 'kaomoji', '', 'Happy');
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(overflow).toBeLessThanOrEqual(1);
  await expect(page.locator('.stash-item--color')).toHaveCSS('width', /.+/);
  await page.screenshot({ path: `docs/reports/evidence/rune-stash-phase1-${width}.png`, fullPage: true, animations: 'disabled' });
});

test('Top Rune Launcher fixed slot 2 opens Stash and legacy MoonRead deep links retire safely', async ({ page }) => {
  await boot(page, 1280, 900);
  await page.getByTestId('route-status-island').click();
  const slot = page.locator('.rune-launcher-action[data-orbit-slot="2"]');
  await expect(slot).toHaveAttribute('aria-label', '打開素材庫');
  await slot.focus();
  await slot.press('Enter');
  await expect(page).toHaveURL(/\/stash$/);
  await page.goto('/moonread/read/legacy-book');
  await expect(page).toHaveURL(/\/stash$/);
});
