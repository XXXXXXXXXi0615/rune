import { expect, test, type Page } from '@playwright/test';
import { collectErrors, expectClean, prepareInteractiveApp } from './helpers/unlock';

async function seed(page: Page, theme: 'light' | 'dark' = 'light') {
  await page.addInitScript((selectedTheme) => {
    if (sessionStorage.getItem('calendar-phase2b-seeded')) return;
    const date = new Date().toLocaleDateString('sv-SE');
    const now = new Date().toISOString();
    sessionStorage.setItem('lunartide_auth_unlocked', 'true');
    localStorage.setItem('lunartide_update_seen_version_v1', '2026.08.09');
    localStorage.setItem('lunartide_data', JSON.stringify({ version: 0, state: {
      auth: { authEnabled: false }, theme: selectedTheme, todos: [], countdowns: [], timeEvents: [], healthRecords: [], diaryEntries: [], journalEntries: [], focusSessionLog: [], conversations: [], messages: [], providers: [], memoryEntries: [], activityLogs: [], subscriptions: [], agentTools: [], chatContacts: [], aiPrompting: { worldBookEntries: [] },
      customEvents: [{ id: 'canonical-event', type: 'event', date, title: '月潮散步', completed: false, description: '', isAllDay: false, startTime: '19:30', author: 'user', revision: 1, createdAt: now, updatedAt: now }],
      calendarNotes: [{ id: 'canonical-note', dateKey: date, author: 'lunaris', content: '沿著潮聲慢慢走。', createdAt: now, updatedAt: now }],
      calendarDayElements: [], calendarDayRevisions: [{ dateKey: date, contentRevision: 1 }], calendarDaySnapshots: [],
      calendarChanges: [], calendarPermissions: { read: true, create: false, update: false, delete: false, comment: true }, lastSeenCalendarRevision: 0,
    } }));
    sessionStorage.setItem('calendar-phase2b-seeded', '1');
    window.addEventListener('unhandledrejection', (event) => { (window as unknown as { __unhandled: string[] }).__unhandled ??= []; (window as unknown as { __unhandled: string[] }).__unhandled.push(String(event.reason)); });
  }, theme);
}

function persistedState(page: Page) {
  return page.evaluate(() => JSON.parse(localStorage.getItem('lunartide_data') || '{}').state);
}

test('canonical day canvas composes events, notes, stickers and one-commit transforms', async ({ page }) => {
  const runtimeErrors: string[] = [];
  page.on('console', (message) => { if (message.type() === 'error') runtimeErrors.push(message.text()); });
  page.on('pageerror', (error) => runtimeErrors.push(error.message));
  await page.setViewportSize({ width: 1440, height: 1100 }); await seed(page); await page.goto('/calendar'); await prepareInteractiveApp(page);
  await expect(page.locator('.calendar-day-artboard')).toHaveCount(0);
  await page.getByRole('navigation', { name: '日曆工具' }).getByRole('button', { name: '畫布' }).click();
  // Calendar C2: the rail Canvas opens the Quick Float — the only Canvas presentation.
  const workspace = page.getByTestId('canvas-quick-float');
  await expect(workspace).toBeVisible();
  await expect(workspace.locator('.calendar-canvas-event')).toContainText('月潮散步');
  await expect(workspace.locator('.calendar-canvas-note')).toContainText('沿著潮聲慢慢走。');
  await workspace.getByRole('button', { name: '貼紙' }).click();
  await page.getByRole('button', { name: '星星貼紙' }).click();
  const sticker = workspace.locator('.calendar-canvas-element.is-sticker'); await expect(sticker).toHaveCount(1);
  const before = await persistedState(page); const box = await sticker.boundingBox(); expect(box).not.toBeNull();
  await sticker.dispatchEvent('pointerdown', { pointerId: 1, clientX: box!.x + 8, clientY: box!.y + 8 });
  await workspace.locator('.calendar-day-artboard').dispatchEvent('pointermove', { pointerId: 1, clientX: box!.x + 26, clientY: box!.y + 20 });
  await workspace.locator('.calendar-day-artboard').dispatchEvent('pointerup', { pointerId: 1, clientX: box!.x + 26, clientY: box!.y + 20 });
  const after = await persistedState(page);
  expect(after.calendarDayElements[0].x).not.toBe(before.calendarDayElements[0].x);
  expect(after.calendarDayRevisions[0].contentRevision).toBe(before.calendarDayRevisions[0].contentRevision + 1);
  await page.reload(); await prepareInteractiveApp(page); const railNav = page.getByRole('navigation', { name: '日曆工具' }); if (await page.getByTestId('canvas-quick-float').count() === 0) await railNav.getByRole('button', { name: '畫布' }).click(); await expect(page.getByTestId('canvas-quick-float').locator('.calendar-canvas-element.is-sticker')).toHaveCount(1);
  await page.screenshot({ path: 'e2e/screenshots/calendar-phase2b-day-canvas.png', fullPage: true });
  expect(runtimeErrors).toEqual([]); expect(await page.evaluate(() => (window as unknown as { __unhandled?: string[] }).__unhandled || [])).toEqual([]);
});

test('user note persists and idle renderer publishes a fresh canonical snapshot', async ({ page, browserName }) => {
  test.skip(browserName === 'webkit', 'WebKit IDB 無法儲存 Blob 資產（已記錄限制）：canvas 快照走資產儲存');
  await page.setViewportSize({ width: 1280, height: 1000 }); await seed(page, 'dark'); await page.goto('/calendar'); await prepareInteractiveApp(page);
  await page.getByRole('navigation', { name: '日曆工具' }).getByRole('button', { name: '畫布' }).click(); const float = page.getByTestId('canvas-quick-float'); await float.getByLabel('便箋內容').fill('USER 留下的日記角落'); await float.getByRole('button', { name: '新增便箋' }).click();
  await expect(float.locator('.calendar-canvas-note.is-user')).toContainText('USER 留下的日記角落');
  await expect.poll(async () => { const state = await persistedState(page); const date = new Date().toLocaleDateString('sv-SE'); const revision = state.calendarDayRevisions.find((item: { dateKey: string }) => item.dateKey === date)?.contentRevision; return state.calendarDaySnapshots.find((item: { dateKey: string }) => item.dateKey === date)?.renderedRevision === revision; }, { timeout: 20000 }).toBe(true);
  const state = await persistedState(page); expect(JSON.stringify(state.calendarDayElements || [])).not.toContain('data:image');
  await float.getByRole('button',{name:'關閉畫布'}).click(); await page.screenshot({ path: 'e2e/screenshots/calendar-phase2b-desktop-month.png', fullPage: true });
});

test('390px day canvas has no horizontal page overflow', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 }); await seed(page); await page.goto('/calendar'); await prepareInteractiveApp(page);
  await expect(page.locator('.calendar-day-artboard')).toHaveCount(0);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);
  await expect(page.getByRole('navigation', { name: '日曆工具' }).getByRole('button', { name: '畫布' })).toBeVisible();
  await page.screenshot({ path: 'e2e/screenshots/calendar-phase2b-mobile-390.png' });
});

test('selected date is reflected in URL and month week switch is functional',async({page})=>{await page.setViewportSize({width:390,height:844});await seed(page);await page.goto('/calendar');await prepareInteractiveApp(page);const cell=page.getByRole('gridcell').filter({hasNot:page.locator('.other-month')}).nth(8);await cell.click();await expect(page).toHaveURL(/date=\d{4}-\d{2}-\d{2}/);await page.getByRole('button',{name:'週',exact:true}).click();await expect(page.locator('.cal-grid.is-week .cal-day')).toHaveCount(7);});

test('responsive reference matrix keeps one scroll owner and no horizontal overflow',async({page})=>{await seed(page);for(const viewport of [{width:1440,height:900},{width:1180,height:820},{width:820,height:1180},{width:390,height:844}]){await page.setViewportSize(viewport);await page.goto('/calendar');await prepareInteractiveApp(page);expect(await page.evaluate(()=>document.documentElement.scrollWidth<=document.documentElement.clientWidth)).toBe(true);await expect(page.locator('.timehub-calendar-card')).toBeVisible();await expect(page.getByRole('navigation', { name: '日曆工具' })).toBeVisible();}});

test('2C-A visual fixture renders scrapbook materials across desktop mobile and moonlit dark', async ({ page, browserName }) => {
  test.skip(browserName === 'webkit', 'WebKit IDB 無法儲存 Blob 資產（已記錄限制）：照片畫布元素與快照走資產儲存');
  const errors = collectErrors(page);
  await page.setViewportSize({ width: 1440, height: 1400 });
  await seed(page); await page.goto('/calendar'); await prepareInteractiveApp(page);
  await page.getByRole('navigation', { name: '日曆工具' }).getByRole('button', { name: '畫布' }).click();
  const workspace = page.getByTestId('canvas-quick-float');
  for (const content of ['今天也辛苦了。', '散步時記得看看月亮。']) {
    await workspace.getByLabel('便箋內容').fill(content);
    await workspace.getByRole('button', { name: '新增便箋' }).click();
  }
  for (const sticker of ['月牙貼紙', '星星貼紙']) {
    await workspace.getByRole('button', { name: '貼紙' }).click();
    await page.getByRole('button', { name: sticker, exact: true }).click();
  }
  const chooser = page.waitForEvent('filechooser');
  await workspace.getByRole('button', { name: '加入照片' }).click();
  await (await chooser).setFiles('public/branding/lunartide-logo-primary.png');
  await expect(workspace.locator('.calendar-canvas-note')).toHaveCount(3);
  await expect(workspace.locator('.calendar-canvas-element.is-sticker')).toHaveCount(2);
  await expect(workspace.locator('.calendar-canvas-element.is-photo')).toHaveCount(1, { timeout: 15_000 });
  await expect(workspace.locator('.calendar-tape')).toHaveCount(4);
  await expect(workspace.locator('.calendar-pin')).toHaveCount(3);
  await page.screenshot({ path: 'e2e/screenshots/calendar-2ca-day-canvas-target-state.png', fullPage: true });
  await workspace.getByRole('button', { name: '關閉畫布' }).click();
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.screenshot({ path: 'e2e/screenshots/calendar-2ca-desktop-target-state.png', fullPage: true });
  await page.evaluate(() => { const persisted = JSON.parse(localStorage.getItem('lunartide_data') || '{}'); persisted.state.theme = 'dark'; localStorage.setItem('lunartide_data', JSON.stringify(persisted)); });
  await page.reload(); await prepareInteractiveApp(page);
  await page.screenshot({ path: 'e2e/screenshots/calendar-2ca-dark-target-state.png', fullPage: true });
  await page.setViewportSize({ width: 390, height: 844 }); await page.reload(); await prepareInteractiveApp(page);
  await expect(page.locator('.calendar-day-artboard')).toHaveCount(0);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);
  await page.screenshot({ path: 'e2e/screenshots/calendar-2ca-mobile-target-state.png' });
  await expectClean(page, errors);
});
