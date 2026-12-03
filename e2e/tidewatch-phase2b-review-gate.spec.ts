import { expect, test, type Page } from '@playwright/test';
import { collectErrors, unlockWithDefaults } from './helpers/unlock';

async function seedActiveQuest(page: Page, id = 'phase2b-q', dueHours = 2) {
  const now = new Date(); const dateKey = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`; const dueAt = new Date(now.getTime() + dueHours * 60 * 60_000).toISOString(); const createdAt = now.toISOString();
  await page.addInitScript(({ questId, key, due, created }) => {
    localStorage.setItem('lunartide-quests', JSON.stringify({ version: 1, state: { questMigrationVersion: 1, mainQuestByDate: { [key]: questId }, quests: [{ id: questId, title: '完成 Phase 2B 驗收', priority: 'high', status: 'claimed', dueAt: due, estimatedMinutes: 40, subtasks: [], focusedMinutes: 0, linkedFocusSessionIds: [], rewardTier: 'large', source: 'manual', claimedAt: created, createdAt: created, updatedAt: created }] } }));
  }, { questId: id, key: dateKey, due: dueAt, created: createdAt });
}

async function open(page: Page) {
  await page.addInitScript(() => { (window as Window & { __twUnhandled?: string[] }).__twUnhandled = []; window.addEventListener('unhandledrejection', (event) => (window as Window & { __twUnhandled?: string[] }).__twUnhandled!.push(String(event.reason))); });
  await unlockWithDefaults(page); await page.goto('/tidewatch', { waitUntil: 'commit' });
  await expect(page.locator('#pre-splash')).toHaveCount(0, { timeout: 20_000 }); await expect(page.getByTestId('tidewatch-today-quest')).toBeVisible();
}

async function selectOneStar(page: Page) { await page.getByLabel('本類難度').selectOption('1'); }

/** Review history now lives inside the Rulebook (審核紀錄). */
async function openReviewHistory(page: Page) {
  await page.getByRole('button', { name: '查看規則簿' }).click();
  const dialog = page.getByRole('dialog', { name: '規則簿' });
  await dialog.locator('.tw-rulebook-tabs').getByRole('button', { name: '審核紀錄', exact: true }).click();
  return page.getByTestId('tidewatch-rulebook-review-history');
}

test.describe('TIDEWATCH Phase 2B Rune Review Gate', () => {
  test('rejected 不改 Quest；approved defer 經 canonical transition 且不產生 consequence', async ({ page }) => {
    const errors = collectErrors(page); await seedActiveQuest(page); await open(page);
    await page.getByRole('button', { name: '申請稍後' }).click(); const gate = page.getByTestId('rune-review-gate'); await expect(gate).toBeVisible(); await selectOneStar(page);
    await page.getByLabel(/理由/).fill('太短'); await page.getByRole('button', { name: '送出審核' }).click(); await expect(gate).toContainText('未通過');
    expect(await page.evaluate(() => JSON.parse(localStorage.getItem('lunartide-quests') || '{}').state.quests[0].status)).toBe('claimed');
    await page.getByLabel(/理由/).fill('今天臨時增加必要家務，我會在晚餐後重新處理這項任務。'); await page.getByRole('button', { name: '送出審核' }).click(); await expect(gate).toContainText('審核通過');
    expect(await page.evaluate(() => JSON.parse(localStorage.getItem('lunartide-quests') || '{}').state.quests[0].dueAt)).toBeTruthy();
    expect(await page.evaluate(async () => { const request = indexedDB.open('lunartide-tidewatch-v1', 2); const db = await new Promise<IDBDatabase>((resolve, reject) => { request.onsuccess = () => resolve(request.result); request.onerror = () => reject(request.error); }); const count = await new Promise<number>((resolve, reject) => { const query = db.transaction('consequences').objectStore('consequences').count(); query.onsuccess = () => resolve(query.result); query.onerror = () => reject(query.error); }); db.close(); return count; })).toBe(0);
    await page.getByRole('button', { name: '取消' }).click();
    const history = await openReviewHistory(page);
    await expect(history).toContainText('1 星');
    await expect(history).toContainText('通過');
    await page.reload({ waitUntil: 'commit' }); await expect(page.locator('#pre-splash')).toHaveCount(0, { timeout: 20_000 });
    const reloaded = await openReviewHistory(page);
    await expect(reloaded.locator('article')).toHaveCount(2);
    expect(errors.consoleErrors).toEqual([]); expect(errors.pageErrors).toEqual([]);
  });

  test('conditional abandon 只有接受條件後才變更 canonical Quest', async ({ page }) => {
    await seedActiveQuest(page); await open(page); await page.getByRole('button', { name: '申請放棄' }).click(); await selectOneStar(page);
    await page.getByLabel(/理由/).fill('這項任務已失去實際價值，我決定停止並重新整理主線。'); await page.getByRole('button', { name: '送出審核' }).click(); await expect(page.getByTestId('rune-review-gate')).toContainText('有條件通過');
    expect(await page.evaluate(() => JSON.parse(localStorage.getItem('lunartide-quests') || '{}').state.quests[0].status)).toBe('claimed');
    await page.getByRole('button', { name: '接受條件並執行' }).click(); await expect(page.getByTestId('rune-review-gate')).toHaveCount(0);
    expect(await page.evaluate(() => JSON.parse(localStorage.getItem('lunartide-quests') || '{}').state.quests[0].status)).toBe('abandoned');
    await expect(page.getByTestId('tidewatch-consequence-foundation')).toBeVisible();
  });

  test('真正逾期只建立一個 consequence，reload 冪等且 safety override 留下 audit', async ({ page }) => {
    await seedActiveQuest(page, 'overdue-q', -2); await open(page); const foundation = page.getByTestId('tidewatch-consequence-foundation'); await expect(foundation).toBeVisible(); await expect(foundation).toContainText('PENDING');
    await page.reload({ waitUntil: 'commit' }); await expect(page.locator('#pre-splash')).toHaveCount(0, { timeout: 20_000 }); await expect(foundation).toContainText('PENDING');
    expect(await page.evaluate(async () => { const request = indexedDB.open('lunartide-tidewatch-v1', 2); const db = await new Promise<IDBDatabase>((resolve, reject) => { request.onsuccess = () => resolve(request.result); request.onerror = () => reject(request.error); }); const count = await new Promise<number>((resolve, reject) => { const query = db.transaction('consequences').objectStore('consequences').count(); query.onsuccess = () => resolve(query.result); query.onerror = () => reject(query.error); }); db.close(); return count; })).toBe(1);
    await page.getByRole('button', { name: '關閉後果轉盤' }).click(); await foundation.getByLabel('規則例外').selectOption('health'); await foundation.getByRole('button', { name: '套用規則例外' }).click(); await expect(foundation).toHaveCount(0);
    const history = await openReviewHistory(page);
    await expect(history).toContainText('安全例外：健康因素');
  });
  for (const viewport of [{ width: 390, height: 844 }, { width: 430, height: 900 }, { width: 1440, height: 900 }]) test(`${viewport.width} review gate light/dark 可完整操作`, async ({ page }) => {
    await page.setViewportSize(viewport); const errors = collectErrors(page); await seedActiveQuest(page, `responsive-${viewport.width}`); await open(page); await page.getByRole('button', { name: '申請稍後' }).click();
    for (const theme of ['light', 'dark']) { await page.evaluate((value) => document.documentElement.setAttribute('data-theme', value), theme); expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBe(0); const sheet = page.locator('.tw-review-sheet'); const box = await sheet.boundingBox(); expect(box).not.toBeNull(); expect(box!.x).toBeGreaterThanOrEqual(0); expect(box!.x + box!.width).toBeLessThanOrEqual(viewport.width); await page.getByRole('button', { name: '送出審核' }).scrollIntoViewIfNeeded(); await expect(page.getByRole('button', { name: '送出審核' })).toBeVisible(); await page.screenshot({ path: `e2e/screenshots/tidewatch-phase2b-${viewport.width}-${theme}.png`, fullPage: false }); }
    expect(errors.consoleErrors).toEqual([]); expect(errors.pageErrors).toEqual([]);
    expect(await page.evaluate(() => (window as Window & { __twUnhandled?: string[] }).__twUnhandled ?? [])).toEqual([]);
  });
});
