import { expect, test, type Page } from '@playwright/test';

const OUT = 'docs/reports/evidence/companion-board-phase1';
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64');

async function ready(page: Page, width = 1440, height = 900, legacy = true) {
  await page.setViewportSize({ width, height });
  await page.addInitScript(({ seedLegacy }) => {
    window.addEventListener('unhandledrejection', event => console.error('unhandledrejection', String(event.reason)));
    sessionStorage.setItem('lunartide_auth_unlocked', 'true');
    sessionStorage.setItem('lunartide_session', 'true');
    localStorage.setItem('lunartide_update_seen_version_v1', '2026.06.15');
    if (!localStorage.getItem('lunartide_data')) localStorage.setItem('lunartide_data', JSON.stringify({ state: { auth: { authEnabled: false, isUnlocked: true }, conversations: [], providers: [], aiRoles: {} }, version: 2 }));
    if (seedLegacy) localStorage.setItem('lunartide-photo-wall', JSON.stringify({ state: { photoEntries: [{ id: 'legacy-photo', imageData: 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', caption: '舊照片保留下來', createdAt: 1, aspectRatio: 'square' }], layoutByPhotoId: { 'legacy-photo': { x: .9, y: .8, rotation: 8, zOrder: 9 } } }, version: 0 }));
  }, { seedLegacy: legacy });
  await page.goto('/');
  await page.waitForSelector('#pre-splash', { state: 'detached' });
  await expect(page.getByTestId('companion-board')).toBeVisible();
}

function errors(page: Page) {
  const found: string[] = [];
  page.on('console', message => { if (message.type() === 'error') found.push(`console:${message.text()}`); });
  page.on('pageerror', error => found.push(`pageerror:${error.message}`));
  return found;
}

test('migrates legacy photos into canonical image BoardItems and retires old presentation', async ({ page }) => {
  const runtime = errors(page);
  await ready(page);
  await expect(page.getByText('照片牆', { exact: true })).toHaveCount(0);
  await expect(page.locator('.photo-wall-bg,.photo-wall-size-control,.polaroid-wrap')).toHaveCount(0);
  const legacy = page.locator('[data-board-item-id="legacy-photo"]');
  await expect(legacy).toBeVisible();
  await expect(legacy).toHaveAttribute('data-board-item-type', 'image');
  await expect(legacy).toContainText('舊照片保留下來');
  const persisted = await page.evaluate(() => JSON.parse(localStorage.getItem('lunartide-photo-wall') || '{}'));
  expect(persisted.state.boardItems[0]).toMatchObject({ id: 'legacy-photo', type: 'image', title: '舊照片保留下來', pinned: false, order: 0 });
  expect(persisted.state.layoutByPhotoId).toBeUndefined();
  await page.screenshot({ path: `${OUT}/after-legacy-migration.png`, fullPage: true });
  expect(runtime).toEqual([]);
});

test('creates note and mixed cards, edits, pins, reorders and deletes', async ({ page }) => {
  const runtime = errors(page);
  await ready(page, 1440, 900, false);
  const add = page.getByRole('button', { name: '新增留言板項目' });
  await add.click();
  await expect(page.getByRole('menu', { name: '新增留言板項目' })).toBeVisible();
  await page.screenshot({ path: `${OUT}/add-menu.png`, fullPage: true });
  await page.getByRole('menuitem', { name: '新增便箋' }).click();
  await page.getByLabel('標題').fill('今晚記得');
  await page.getByLabel('內容').fill('替自己留一盞燈。');
  await page.getByRole('button', { name: '加入留言板' }).click();
  const note = page.locator('[data-board-item-type="note"]');
  await expect(note).toContainText('今晚記得');

  await add.click();
  await page.getByRole('menuitem', { name: '新增圖文卡片' }).click();
  await page.getByLabel('標題').fill('潮汐記錄');
  await page.getByLabel('內容').fill('今天的天空很安靜。');
  await page.locator('.companion-board-editor input[type="file"]').setInputFiles({ name: 'memo.png', mimeType: 'image/png', buffer: PNG });
  await expect(page.locator('.companion-board-editor__preview')).toBeVisible();
  await page.getByRole('button', { name: '加入留言板' }).click();
  const mixed = page.locator('[data-board-item-type="mixed"]');
  await expect(mixed).toContainText('潮汐記錄');

  await note.getByRole('button', { name: /操作/ }).click();
  await note.getByRole('menuitem', { name: '編輯' }).click();
  await page.getByLabel('標題').fill('今晚記得帶傘');
  await page.getByRole('button', { name: '儲存變更' }).click();
  await expect(note).toContainText('今晚記得帶傘');
  await note.getByRole('button', { name: /操作/ }).click();
  await note.getByRole('menuitem', { name: '釘選' }).click();
  await expect(note).toHaveClass(/is-pinned/);
  await expect(page.locator('[data-board-item-id]').first()).toHaveAttribute('data-board-item-type', 'note');
  await page.screenshot({ path: `${OUT}/board-note-and-mixed.png`, fullPage: true });

  page.once('dialog', dialog => dialog.accept());
  await mixed.getByRole('button', { name: /操作/ }).click();
  await mixed.getByRole('menuitem', { name: '刪除' }).click();
  await expect(mixed).toHaveCount(0);
  await page.screenshot({ path: `${OUT}/after-note-edit-pin-delete.png`, fullPage: true });
  expect(runtime).toEqual([]);
});

test('fixed card geometry remains transparent, Rune-safe and Dock-safe', async ({ page }) => {
  const runtime = errors(page);
  await ready(page);
  const geometry = await page.evaluate(() => {
    const workspace = document.querySelector('.companion-board-workspace')!;
    const card = document.querySelector('.companion-board-card')!;
    const ws = workspace.getBoundingClientRect();
    const item = card.getBoundingClientRect();
    const style = getComputedStyle(workspace);
    return { ws: ws.toJSON(), item: item.toJSON(), cardHeight: getComputedStyle(card).height, background: style.backgroundColor, rightSafe: ws.right - item.right, overflow: document.documentElement.scrollWidth > innerWidth };
  });
  expect(geometry.cardHeight).toBe('222px');
  expect(geometry.rightSafe).toBeGreaterThanOrEqual(60);
  expect(geometry.background).not.toBe('rgb(205, 169, 119)');
  expect(geometry.overflow).toBe(false);
  const avatar = (await page.getByTestId('route-status-island').boundingBox())!;
  const card = (await page.locator('.companion-board-card').boundingBox())!;
  expect(avatar.x < card.x + card.width && avatar.x + avatar.width > card.x && avatar.y < card.y + card.height && avatar.y + avatar.height > card.y).toBe(false);
  await page.locator('.companion-board-card').scrollIntoViewIfNeeded();
  const dock = (await page.locator('.mobile-tab-bar').boundingBox())!;
  const visibleCard = (await page.locator('.companion-board-card').boundingBox())!;
  expect(visibleCard.y + visibleCard.height).toBeLessThanOrEqual(dock.y);
  await page.evaluate(() => document.documentElement.setAttribute('data-theme', 'dark'));
  await page.screenshot({ path: `${OUT}/dark-board.png`, fullPage: true });
  expect(runtime).toEqual([]);
});

test('390px supports the same add menu and fixed two-column board without overflow', async ({ page }) => {
  const runtime = errors(page);
  await ready(page, 390, 844);
  await expect(page.getByTestId('rune-orb-host')).toHaveCount(0);
  await page.getByRole('button', { name: '新增留言板項目' }).click();
  await expect(page.getByRole('menuitem')).toHaveCount(3);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await expect(page.locator('.companion-board-card')).toHaveCSS('height', '214px');
  await page.screenshot({ path: `${OUT}/mobile-390-board-menu.png`, fullPage: true });
  expect(runtime).toEqual([]);
});
