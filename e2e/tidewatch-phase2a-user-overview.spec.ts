import { expect, test, type Page } from '@playwright/test';
import { collectErrors, unlockWithDefaults } from './helpers/unlock';

async function boot(page: Page) {
  await unlockWithDefaults(page);
  await page.addInitScript(() => { (window as Window & { __twUnhandled?: string[] }).__twUnhandled = []; window.addEventListener('unhandledrejection', (event) => (window as Window & { __twUnhandled?: string[] }).__twUnhandled!.push(String(event.reason))); });
  await page.goto('/tidewatch', { waitUntil: 'commit' });
  await expect(page.locator('#pre-splash')).toHaveCount(0, { timeout: 15_000 });
}

async function open(page: Page) {
  await page.goto('/tidewatch', { waitUntil: 'commit' });
  await expect(page.locator('#pre-splash')).toHaveCount(0, { timeout: 15_000 });
  await expect(page.getByTestId('tidewatch-rulebook-summary')).toBeVisible();
}

test.describe('TIDEWATCH USER overview', () => {
  test.beforeEach(async ({ page }) => { await boot(page); });

  test('報備與統計 surfaces 已退休，只保留觀測卡與規則簿入口', async ({ page }) => {
    const errors = collectErrors(page);
    await open(page);

    for (const retired of ['tidewatch-today-report', 'tidewatch-current-status', 'tidewatch-rule-summary', 'tidewatch-review-history']) {
      await expect(page.getByTestId(retired)).toHaveCount(0);
    }
    const userView = page.getByTestId('tidewatch-user-view');
    for (const copy of ['今日報備', '去打卡', '稍後', '跳過', '規律摘要', '連續報備', 'Rune Review 紀錄', '審核基礎難度', '目前模式', '本週失敗']) {
      await expect(userView.getByText(copy, { exact: true })).toHaveCount(0);
    }
    await expect(page.getByTestId('tidewatch-rulebook-summary')).toBeVisible();
    await expect(page.getByTestId('tidewatch-today-quest')).toBeVisible();

    expect(errors.consoleErrors).toEqual([]);
    expect(errors.pageErrors).toEqual([]);
  });

  test('Quest summary 導航至 canonical 任務且不領取或建立副本', async ({ page }) => {
    await page.evaluate(() => {
      const today = new Date(); const key = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`;
      const due = new Date(); due.setHours(23, 59, 0, 0);
      localStorage.setItem('lunartide-quests', JSON.stringify({ version: 1, state: { questMigrationVersion: 1, mainQuestByDate: { [key]: 'phase2a-q' }, quests: [{ id: 'phase2a-q', title: '每日專注訓練', priority: 'medium', status: 'available', dueAt: due.toISOString(), estimatedMinutes: 25, subtasks: [], focusedMinutes: 0, linkedFocusSessionIds: [], rewardTier: 'normal', source: 'manual', createdAt: new Date().toISOString(), updatedAt: new Date().toISOString() }] } }));
    });
    await open(page);
    const card = page.getByTestId('tidewatch-today-quest');
    await expect(card).toContainText('每日專注訓練');
    await expect(card.getByRole('button', { name: '前往 TIDEQUEST' })).toBeVisible();
    await card.getByRole('button', { name: '前往 TIDEQUEST' }).click();
    await expect(page).toHaveURL(/\/quests$/);
    const stored = await page.evaluate(() => JSON.parse(localStorage.getItem('lunartide-quests') || '{}'));
    expect(stored.state.quests).toHaveLength(1);
    expect(stored.state.quests[0].status).toBe('available');

  });

  test('規則簿入口 compact，且規則簿三個章節仍可用', async ({ page }) => {
    const errors = collectErrors(page);
    await open(page);

    const entry = page.getByTestId('tidewatch-rulebook-summary');
    await expect(entry).toContainText('RULEBOOK');
    await expect(entry).toContainText('規則簿');
    const entryStats = await entry.locator('div').count();
    expect(entryStats).toBeLessThanOrEqual(1);

    await entry.getByRole('button', { name: '查看規則簿' }).click();
    const dialog = page.getByRole('dialog', { name: '規則簿' });
    await expect(dialog).toBeVisible();
    const tabs = dialog.locator('.tw-rulebook-tabs');
    for (const section of ['規則', '審核紀錄', '後果帳簿']) {
      await expect(tabs.getByRole('button', { name: section, exact: true })).toBeVisible();
    }
    await tabs.getByRole('button', { name: '審核紀錄', exact: true }).click();
    await expect(page.getByTestId('tidewatch-rulebook-review-history')).toBeVisible();
    await tabs.getByRole('button', { name: '後果帳簿', exact: true }).click();
    await expect(page.getByTestId('tidewatch-consequence-ledger')).toBeVisible();
    await dialog.getByRole('button', { name: '收起規則簿' }).click();
    await expect(page.getByRole('dialog', { name: '規則簿' })).toHaveCount(0);

    expect(errors.consoleErrors).toEqual([]);
    expect(errors.pageErrors).toEqual([]);
  });

  for (const viewport of [{ width: 390, height: 844 }, { width: 430, height: 900 }, { width: 1440, height: 900 }]) test(`${viewport.width}×${viewport.height} light/dark 安全`, async ({ page }) => {
    await page.setViewportSize(viewport); const errors = collectErrors(page); await open(page);
    for (const theme of ['light', 'dark']) {
      await page.evaluate((value) => document.documentElement.setAttribute('data-theme', value), theme);
      expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBe(0);
      await page.screenshot({ path: `e2e/screenshots/tidewatch-home-simplified-${viewport.width}-${theme}.png`, fullPage: true });
    }
    const geometry = await page.evaluate(() => {
      const rect = (selector: string) => document.querySelector<HTMLElement>(selector)!.getBoundingClientRect();
      return { quest: rect('.tw-quest-card'), rulebook: rect('.tw-rulebook-summary'), segment: rect('.tw-view-switch') };
    });
    if (viewport.width <= 430) {
      expect(geometry.quest.bottom).toBeLessThanOrEqual(geometry.rulebook.top);
      expect(Math.abs(geometry.quest.width - geometry.rulebook.width)).toBeLessThan(2);
    }
    expect(geometry.segment.height).toBeGreaterThanOrEqual(48);
    expect(geometry.segment.height).toBeLessThanOrEqual(60);
    // No empty gap left by the retired cards.
    await page.getByTestId('tidewatch-rulebook-summary').scrollIntoViewIfNeeded();
    expect(await page.evaluate(() => { const card = document.querySelector<HTMLElement>('.tw-rulebook-summary')!.getBoundingClientRect(); const dock = document.querySelector<HTMLElement>('.mobile-tab-bar')?.getBoundingClientRect(); return dock ? dock.top - card.bottom : 28; })).toBeGreaterThanOrEqual(20);
    expect(errors.consoleErrors).toEqual([]); expect(errors.pageErrors).toEqual([]);
    expect(await page.evaluate(() => (window as Window & { __twUnhandled?: string[] }).__twUnhandled ?? [])).toEqual([]);
  });
});
