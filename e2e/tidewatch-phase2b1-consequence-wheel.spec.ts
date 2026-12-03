import { expect, test, type Page } from '@playwright/test';
import { collectErrors, unlockWithDefaults } from './helpers/unlock';

async function seedOverdueQuest(page: Page, id: string) {
  const now = new Date(); const key = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`; const created = now.toISOString(); const due = new Date(now.getTime() - 60 * 60_000).toISOString();
  await page.addInitScript(({ id: questId, key: dateKey, createdAt, dueAt }) => localStorage.setItem('lunartide-quests', JSON.stringify({ version: 1, state: { questMigrationVersion: 1, mainQuestByDate: { [dateKey]: questId }, quests: [{ id: questId, title: 'Phase 2B.1 逾期任務', priority: 'high', status: 'claimed', dueAt, estimatedMinutes: 25, subtasks: [], focusedMinutes: 0, linkedFocusSessionIds: [], rewardTier: 'large', source: 'manual', claimedAt: createdAt, createdAt, updatedAt: createdAt }] } })), { id, key, createdAt: created, dueAt: due });
}

async function open(page: Page) {
  await page.route('**/*', (route) => {
    const url = route.request().url();
    if (url.includes('fonts.googleapis.com') || url.includes('fonts.gstatic.com')) return route.abort();
    return route.continue();
  });
  await page.addInitScript(() => { (window as Window & { __twUnhandled?: string[] }).__twUnhandled = []; window.addEventListener('unhandledrejection', (event) => (window as Window & { __twUnhandled?: string[] }).__twUnhandled!.push(String(event.reason))); });
  await unlockWithDefaults(page); await page.goto('/tidewatch', { waitUntil: 'commit' }); await expect(page.locator('#pre-splash')).toHaveCount(0, { timeout: 20_000 }); await expect(page.getByRole('dialog', { name: '任務未完成' })).toBeVisible();
}

async function setOneStarAndSpin(page: Page) {
  await page.getByRole('button', { name: '編輯後果清單' }).click(); await page.getByRole('slider', { name: '後果強度' }).fill('1'); await expect(page.getByRole('status', { name: '後果強度' })).toHaveText('1 星'); await page.getByRole('button', { name: '返回轉盤' }).click(); await page.getByRole('button', { name: '開始抽取' }).click(); await expect(page.getByText('你抽中了：')).toBeVisible();
}

test.describe('TIDEWATCH Phase 2B.1 Consequence Wheel', () => {
  test('failure → reveal once → reload stable → accept → fulfill，且沒有重抽', async ({ page }) => {
    const errors = collectErrors(page); await seedOverdueQuest(page, 'wheel-lifecycle'); await open(page); await setOneStarAndSpin(page);
    const result = (await page.locator('.tw-wheel-result strong').textContent())?.trim(); expect(result).toBe('整理桌面 10 分鐘'); await expect(page.getByRole('button', { name: /重抽/ })).toHaveCount(0);
    await page.reload({ waitUntil: 'commit' }); await expect(page.locator('#pre-splash')).toHaveCount(0, { timeout: 20_000 }); await expect(page.locator('.tw-wheel-result strong')).toHaveText(result!); await expect(page.getByRole('button', { name: /重抽/ })).toHaveCount(0);
    await page.getByRole('button', { name: '接受後果' }).click(); const card = page.getByTestId('tidewatch-consequence-foundation'); await expect(card).toContainText('ACTIVE'); await expect(card).toContainText(result!); await card.getByRole('button', { name: '標記已完成' }).click(); await expect(card).toHaveCount(0);
    const stored = await page.evaluate(async () => { const request = indexedDB.open('lunartide-tidewatch-v1', 2); const db = await new Promise<IDBDatabase>((resolve, reject) => { request.onsuccess = () => resolve(request.result); request.onerror = () => reject(request.error); }); const rows = await new Promise<any[]>((resolve, reject) => { const query = db.transaction('consequences').objectStore('consequences').getAll(); query.onsuccess = () => resolve(query.result); query.onerror = () => reject(query.error); }); db.close(); return rows; });
    expect(stored).toHaveLength(1); expect(stored[0]).toMatchObject({ lifecycle: 'fulfilled', selectedItemSnapshot: { title: result } }); expect(errors.consoleErrors).toEqual([]); expect(errors.pageErrors).toEqual([]); expect(await page.evaluate(() => (window as Window & { __twUnhandled?: string[] }).__twUnhandled ?? [])).toEqual([]);
  });

  for (const viewport of [{ width: 390, height: 844 }, { width: 430, height: 900 }, { width: 1440, height: 900 }]) test(`${viewport.width} Light / Dark wheel visual closure`, async ({ page }) => {
    await page.setViewportSize(viewport); const errors = collectErrors(page); await seedOverdueQuest(page, `wheel-${viewport.width}`); await open(page);
    for (const theme of ['light', 'dark']) { await page.evaluate((value) => document.documentElement.setAttribute('data-theme', value), theme); const dialog = page.getByRole('dialog', { name: '任務未完成' }); const box = await dialog.boundingBox(); expect(box).not.toBeNull(); expect(box!.x).toBeGreaterThanOrEqual(0); expect(box!.x + box!.width).toBeLessThanOrEqual(viewport.width); expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBe(0); await page.screenshot({ path: `e2e/screenshots/tidewatch-phase2b1-${viewport.width}-${theme}.png`, fullPage: false }); }
    expect(errors.consoleErrors).toEqual([]); expect(errors.pageErrors).toEqual([]); expect(await page.evaluate(() => (window as Window & { __twUnhandled?: string[] }).__twUnhandled ?? [])).toEqual([]);
  });
});
