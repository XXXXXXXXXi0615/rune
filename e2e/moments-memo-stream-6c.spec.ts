import { expect, test, type Page } from '@playwright/test';
import fs from 'node:fs';
import { unlockWithDefaults, prepareInteractiveApp } from './helpers/unlock';

const REPORT = 'docs/reports/moments-v1.1-2026-11-15';
const PIXEL = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aWQAAAABJRU5ErkJggg==';

test.use({ trace: 'off', video: 'off', screenshot: 'off' });

async function boot(page: Page, options: { theme?: 'light' | 'dark'; count?: number } = {}) {
  const { theme = 'light', count = 4 } = options;
  const errors: string[] = [];
  page.on('console', message => { if (message.type() === 'error') errors.push(`console.error: ${message.text()}`); });
  page.on('pageerror', error => errors.push(`pageerror: ${error.message}`));
  await unlockWithDefaults(page);
  await page.goto('/chat/moments');
  await prepareInteractiveApp(page);
  await page.evaluate(async ({ theme, count, pixel }) => {
    const board = (await import('/src/store/useCompanionBoardStore.ts')).useCompanionBoardStore;
    board.setState({ boardItems: [] });
    for (let index = count - 1; index >= 0; index--) {
      board.getState().addBoardItem({
        type: index === 3 ? 'mixed' : 'note',
        title: `留言者 ${index + 1}`,
        note: index === 0 ? '這是一則很長的真實留言內容。'.repeat(35) : `留言內容 ${index + 1}`,
        ...(index === 3 ? { imageUrl: pixel, mimeType: 'image/png', hasAlpha: true } : {}),
      });
    }
    const app = (window as any).__store;
    app.getState().setTheme(theme);
    app.getState().updateProfile({ displayName: 'Guestbook QA', avatarInitial: 'Q' });
  }, { theme, count, pixel: PIXEL });
  await expect(page.getByTestId('cover-memo')).toHaveAttribute('data-mode', 'guestbook');
  return () => expect(errors).toEqual([]);
}

const guestbook = (page: Page) => page.getByTestId('cover-memo');

for (const width of [360, 390, 430, 1440]) {
  for (const theme of ['light', 'dark'] as const) {
    test(`${width}px ${theme}: guestbook layout, flip, keyboard and minimal compose control`, async ({ page }, info) => {
      await page.setViewportSize({ width, height: width < 500 ? 844 : 900 });
      const clean = await boot(page, { theme });
      const cards = guestbook(page).locator('.guestbook-card');
      await expect(cards).toHaveCount(4);
      await expect(page.locator('.danmaku-strip, .cover-memo-chip')).toHaveCount(0);
      await expect(page.getByText('留言流', { exact: true })).toHaveCount(0);
      await expect(page.getByText('Ⅱ', { exact: true })).toHaveCount(0);

      const first = cards.first().locator('.guestbook-card-toggle');
      await first.click();
      await expect(cards.first()).toHaveClass(/is-flipped/);
      const faces = cards.first().locator('.guestbook-card-face');
      expect(await faces.evaluateAll(nodes => nodes.every(node => getComputedStyle(node).backfaceVisibility === 'hidden'))).toBe(true);
      await first.press('Escape');
      await expect(cards.first()).not.toHaveClass(/is-flipped/);
      await first.focus();
      await first.press('ArrowRight');
      await expect(cards.nth(1).locator('.guestbook-card-toggle')).toBeFocused();

      const rail = guestbook(page).locator('.cover-memo-area');
      const geometry = await rail.evaluate(element => ({
        width: element.getBoundingClientRect().width,
        scrollWidth: element.scrollWidth,
        overflowX: getComputedStyle(element).overflowX,
      }));
      if (width < 500) expect(geometry.scrollWidth).toBeGreaterThan(geometry.width);
      else expect(await cards.evaluateAll(nodes => nodes.slice(0, 3).every(node => node.getBoundingClientRect().width >= 200))).toBe(true);
      expect(geometry.overflowX).toBe('auto');
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);

      const publish = page.locator('.moments-compose-entry').first();
      const publishBox = await publish.boundingBox();
      expect(publishBox?.width).toBeGreaterThanOrEqual(44);
      expect(publishBox?.height).toBeGreaterThanOrEqual(44);
      expect(await publish.evaluate(element => ({
        background: getComputedStyle(element).backgroundColor,
        border: getComputedStyle(element).borderTopWidth,
        icon: element.querySelector('svg')?.getBoundingClientRect().width,
      }))).toEqual({ background: 'rgba(0, 0, 0, 0)', border: '0px', icon: 17 });

      fs.mkdirSync(REPORT, { recursive: true });
      await page.screenshot({ path: `${REPORT}/${info.project.name}-${theme}-${width}.png`, fullPage: true });
      clean();
    });
  }
}

test('existing owner: create, edit, history and reload keep canonical board records', async ({ page }) => {
  const clean = await boot(page, { count: 3 });
  const originalCount = await guestbook(page).locator('.guestbook-card').count();
  await expect(page.getByTestId('moments-board-add')).toHaveText('');
  await expect(page.getByTestId('moments-board-add').locator('svg')).toBeVisible();
  const historyAction = guestbook(page).getByRole('button', { name: '查看全部留言' });
  await expect(historyAction).toHaveText('');
  await expect(historyAction.locator('svg')).toBeVisible();
  await page.getByTestId('moments-board-add').click();
  const create = page.getByRole('dialog', { name: '新增圖文卡片' });
  await create.getByRole('textbox', { name: '標題', exact: true }).fill('新留言者');
  await create.getByRole('textbox', { name: '內容', exact: true }).fill('新增後仍由既有 Owner 保存');
  await create.getByRole('button', { name: '加入留言板' }).click();
  await expect(guestbook(page).locator('.guestbook-card')).toHaveCount(originalCount + 1);

  const created = guestbook(page).locator('.guestbook-card').filter({ hasText: '新留言者' });
  await created.locator('.guestbook-card-toggle').click();
  await created.getByRole('button', { name: /編輯留言/ }).click();
  const editor = page.getByRole('dialog', { name: '編輯留言' });
  await editor.getByRole('textbox', { name: '內容', exact: true }).fill('更新後的留言內容');
  await editor.getByRole('button', { name: '儲存變更' }).click();
  await expect(guestbook(page)).toContainText('更新後的留言內容');

  await guestbook(page).getByRole('button', { name: '查看全部留言' }).click();
  const history = page.getByRole('dialog', { name: '全部留言' });
  await expect(history.locator('article')).toHaveCount(originalCount + 1);
  await history.getByRole('button', { name: '關閉全部留言' }).click();
  await expect(guestbook(page).getByRole('button', { name: '查看全部留言' })).toBeFocused();

  await page.reload();
  await prepareInteractiveApp(page);
  await expect(guestbook(page)).toContainText('更新後的留言內容');
  const stored = await page.evaluate(() => JSON.parse(localStorage.getItem('lunartide-photo-wall') || '{}').state.boardItems);
  expect(stored).toHaveLength(originalCount + 1);
  clean();
});

test('empty state is compact and does not invent guestbook content', async ({ page }) => {
  const clean = await boot(page, { count: 0 });
  await expect(guestbook(page).locator('.guestbook-card')).toHaveCount(0);
  await expect(guestbook(page)).toContainText('還沒有留言。');
  const height = await guestbook(page).evaluate(element => element.getBoundingClientRect().height);
  expect(height).toBeLessThan(160);
  clean();
});

test('reduced motion flips immediately and route teardown leaves no persistent animation', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  const clean = await boot(page, { count: 2 });
  const card = guestbook(page).locator('.guestbook-card').first();
  expect(await card.locator('.guestbook-card-inner').evaluate(element => Number.parseFloat(getComputedStyle(element).transitionDuration) || 0)).toBe(0);
  await card.locator('.guestbook-card-toggle').click();
  await expect(card).toHaveClass(/is-flipped/);
  await page.goto('/chat');
  await prepareInteractiveApp(page);
  await expect(guestbook(page)).toHaveCount(0);
  clean();
});
