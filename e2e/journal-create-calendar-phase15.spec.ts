import { expect, test, type Page } from '@playwright/test';

const SNAP = (name: string) => `e2e/screenshots/journal-phase15-closure-${name}.png`;

async function persistedEntryCount(page: Page) {
  return page.evaluate(() => (JSON.parse(localStorage.getItem('lunartide_data') || '{}').state.journalWorkspaceEntries || []).length);
}

async function seed(page: Page) {
  await page.addInitScript(() => {
    const today = new Date();
    const key = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`;
    const hidden = { id: 'hidden-history', kind: 'diary', author: 'user', access: 'normal', title: '隱藏但仍存在', content: '這筆不能從日期歷史消失。', createdAt: new Date().toISOString(), updatedAt: new Date().toISOString(), occurredOn: key, origin: 'user', tags: ['歷史'], attachments: [], favorite: false, pinned: false, archived: false, aiAccess: 'private', lifecycle: 'active', source: 'manual', captureMode: 'fragment', visibility: { hiddenFromOverview: true, hiddenAt: Date.now() } };
    sessionStorage.setItem('lunartide_auth_unlocked', 'true');
    sessionStorage.setItem('lunartide_session', 'true');
    localStorage.setItem('lunartide_update_seen_version_v1', '2026.06.15');
    localStorage.setItem('lunartide_data', JSON.stringify({ state: { auth: { authEnabled: false }, theme: 'light', journalSchemaVersion: 2, journalWorkspaceEntries: [hidden], memoryEntries: [], diaryEntries: [], activityLogs: [], subscriptions: [], agentTools: [], chatContacts: [], providers: [], conversations: [], messages: [], aiPrompting: { worldBookEntries: [] } }, version: 0 }));
    (window as Window & { __journalToday?: string }).__journalToday = key;
  });
}

test('shared create flow and dashboard calendar stay transactional and live', async ({ page }) => {
  const errors: string[] = [];
  page.on('console', (message) => { if (message.type() === 'error') errors.push(message.text()); });
  page.on('pageerror', (error) => errors.push(error.message));
  await page.addInitScript(() => window.addEventListener('unhandledrejection', () => { (window as Window & { __rejections?: number }).__rejections = ((window as Window & { __rejections?: number }).__rejections || 0) + 1; }));
  await seed(page);
  await page.setViewportSize({ width: 1280, height: 850 });
  await page.goto('/journal/overview');
  await expect(page.getByTestId('journal-bento-dashboard')).toBeVisible();
  const today = await page.evaluate(() => (window as Window & { __journalToday: string }).__journalToday);
  await expect(page.getByTestId('global-wallpaper')).toHaveCSS('pointer-events', 'none');
  await expect(page.getByTestId('global-wallpaper-scrim')).toHaveCSS('pointer-events', 'none');
  await page.screenshot({ path: SNAP('01-desktop-62-38'), fullPage: true });

  await page.getByRole('button', { name: '新建手記', exact: true }).first().click();
  await expect(page.getByRole('textbox', { name: '手記內容' })).toBeFocused();
  await page.getByRole('button', { name: '取消新建' }).click();
  expect(await persistedEntryCount(page)).toBe(1);

  await page.getByTestId('journal-sidebar').getByRole('button', { name: '新建手記' }).click();
  await expect(page.getByRole('textbox', { name: '手記內容' })).toBeVisible();
  await page.getByRole('button', { name: '取消新建' }).click();
  expect(await persistedEntryCount(page)).toBe(1);

  const todayCell = page.getByRole('gridcell', { name: new RegExp(`^${today}`) });
  await todayCell.click();
  await expect(page.getByTestId('journal-day-history')).toContainText('隱藏但仍存在');
  await expect(page.getByTestId('journal-day-history')).toContainText('已從總覽隱藏');
  await page.screenshot({ path: SNAP('02-selected-content'), fullPage: true });
  await page.screenshot({ path: SNAP('04-hidden-marker'), fullPage: true });

  const emptyCell = page.getByRole('gridcell', { name: /，沒有紀錄$/ }).first();
  const emptyDate = (await emptyCell.getAttribute('aria-label'))!.slice(0, 10);
  const emptyDateCell = page.getByRole('gridcell', { name: new RegExp(`^${emptyDate}，沒有紀錄$`) });
  await emptyDateCell.click();
  await expect(page.getByTestId('journal-day-history')).toContainText('這一天尚未留下紀錄');
  await page.screenshot({ path: SNAP('03-empty-date'), fullPage: true });
  await page.getByRole('button', { name: '＋ 新建這一天的手記' }).click();
  await expect(page).toHaveURL(new RegExp(`create=1&date=${emptyDate}`));
  await page.screenshot({ path: SNAP('05-dated-editor'), fullPage: true });
  await page.getByRole('button', { name: '取消新建' }).click();
  expect(await persistedEntryCount(page)).toBe(1);

  await emptyDateCell.dblclick();
  await expect(page).toHaveURL(new RegExp(`create=1&date=${emptyDate}`));
  await page.getByRole('button', { name: '取消新建' }).click();
  expect(await persistedEntryCount(page)).toBe(1);

  await emptyDateCell.click();
  await page.getByRole('button', { name: '＋ 新建這一天的手記' }).click();
  await page.getByRole('textbox', { name: '手記內容' }).fill('指定日期的新手記');
  await page.getByRole('button', { name: '收進手記' }).click();
  await expect(page).not.toHaveURL(/create=1/);
  await expect(page.getByTestId('journal-day-history')).toContainText('指定日期的新手記');
  await expect(page.getByRole('gridcell', { name: new RegExp(`^${emptyDate}，1 筆紀錄`) })).toBeVisible();
  expect(await persistedEntryCount(page)).toBe(2);

  await page.getByTestId('journal-day-history').getByRole('button', { name: '手記操作' }).click();
  await page.getByRole('menuitem', { name: '刪除' }).click();
  await page.getByRole('button', { name: '確認刪除' }).click();
  await expect(page.getByRole('gridcell', { name: new RegExp(`^${emptyDate}，沒有紀錄`) })).toBeVisible();
  expect(await persistedEntryCount(page)).toBe(1);

  await page.getByRole('gridcell', { selected: true }).focus();
  await page.keyboard.press('Enter');
  await expect(page.getByRole('gridcell', { selected: true })).toBeFocused();
  await page.keyboard.press('Space');
  await expect(page.getByRole('gridcell', { selected: true })).toBeFocused();
  const beforeArrow = await page.getByRole('gridcell', { selected: true }).getAttribute('aria-label');
  await page.keyboard.press('ArrowRight');
  await expect(page.getByRole('gridcell', { selected: true })).not.toHaveAttribute('aria-label', beforeArrow!);
  const beforePageDown = await page.getByRole('gridcell', { selected: true }).getAttribute('aria-label');
  await page.keyboard.press('PageDown');
  await expect(page.getByRole('gridcell', { selected: true })).not.toHaveAttribute('aria-label', beforePageDown!);
  const afterPageDown = await page.getByRole('gridcell', { selected: true }).getAttribute('aria-label');
  await page.keyboard.press('PageUp');
  await expect(page.getByRole('gridcell', { selected: true })).not.toHaveAttribute('aria-label', afterPageDown!);
  await page.setViewportSize({ width: 390, height: 844 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
  await page.screenshot({ path: SNAP('06-mobile-390'), fullPage: true });
  expect(errors).toEqual([]);
  expect(await page.evaluate(() => (window as Window & { __rejections?: number }).__rejections || 0)).toBe(0);
});
