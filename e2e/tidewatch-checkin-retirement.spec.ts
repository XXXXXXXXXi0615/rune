import { expect, test, type Page } from '@playwright/test';
import { collectErrors, unlockWithDefaults } from './helpers/unlock';

/**
 * TIDEWATCH check-in retirement — ownership + Home regression.
 *
 * Home remains the only active check-in presentation, owned by `useCheckInStore`
 * (`lunartide-check-in`). TIDEWATCH keeps no check-in UI, writes no check-in state,
 * awards no moon dew, and does not own task state (TIDEQUEST stays canonical).
 */

const CHECK_IN_KEY = 'lunartide-check-in';
const APP_KEY = 'lunartide_data';
const QUEST_KEY = 'lunartide-quests';

async function boot(page: Page, path: string) {
  const errors = collectErrors(page);
  await page.route('http://127.0.0.1:47832/events',r=>r.fulfill({contentType:'text/event-stream',headers:{'Access-Control-Allow-Origin':'*'},body:': no activity\n\n'}));
  await unlockWithDefaults(page);
  await page.goto(path, { waitUntil: 'commit' });
  await expect(page.locator('#pre-splash')).toHaveCount(0, { timeout: 20_000 });
  await expect(page.locator('html')).toHaveAttribute('data-shell-ready', 'true', { timeout: 20_000 });
  if(path==='/tidewatch')await page.locator('.tw-quest-disclosure summary').click();
  return errors;
}

function snapshot(page: Page) {
  return page.evaluate((keys) => keys.map((key) => localStorage.getItem(key)), [CHECK_IN_KEY, APP_KEY, QUEST_KEY]);
}

test.describe('TIDEWATCH check-in retirement', () => {
  test('TIDEWATCH writes no canonical check-in, no 月印 and no quest state', async ({ page }) => {
    const errors = await boot(page, '/tidewatch');
    await expect(page.getByTestId('tidewatch-rulebook-summary')).toBeVisible();
    const before = await snapshot(page);

    // Exercise every remaining TIDEWATCH surface that used to touch check-in state.
    await page.getByRole('button', { name: '查看規則簿' }).click();
    await expect(page.getByRole('dialog', { name: '規則簿' })).toBeVisible();
    await page.getByRole('dialog', { name: '規則簿' }).getByRole('button', { name: '收起規則簿' }).click();
    await expect(page.getByRole('dialog', { name: '規則簿' })).toHaveCount(0);

    const after = await snapshot(page);
    expect(after).toEqual(before);
    expect(before[0]).toBeNull();

    const appState = await page.evaluate((key) => JSON.parse(localStorage.getItem(key) || '{}').state, APP_KEY);
    expect(appState?.moonDewLedger ?? []).toHaveLength(0);

    expect(errors.consoleErrors).toEqual([]);
    expect(errors.pageErrors).toEqual([]);
  });

  test('Home remains the only check-in surface — no TIDEWATCH check-in persistence key', async ({ page }) => {
    const errors = await boot(page, '/');
    await expect(page.locator('.app-main')).toBeVisible();

    const keys = await page.evaluate(() => Object.keys(localStorage));
    expect(keys.some((key) => /tidewatch/i.test(key))).toBe(false);
    expect(keys.filter((key) => key === 'lunartide-check-in')).toEqual([]);

    // Deep Home 報備 / streak / 月印 behaviour stays covered by
    // life-utility-phase-d-moondew-rehome.spec.ts and the home-daily-checkin specs.
    expect(errors.consoleErrors).toEqual([]);
    expect(errors.pageErrors).toEqual([]);
  });

  test('retired TIDEWATCH copy is absent at every viewport with no overflow', async ({ page }) => {
    for (const viewport of [{ width: 360, height: 800 }, { width: 390, height: 844 }, { width: 430, height: 932 }, { width: 1440, height: 900 }]) {
      await page.setViewportSize(viewport);
      const errors = await boot(page, '/tidewatch');
      const userView = page.getByTestId('tidewatch-user-view');
      for (const copy of ['今日報備', '去打卡', '規律摘要', 'Rune Review 紀錄', '尚無審核紀錄']) {
        await expect(userView.getByText(copy, { exact: true })).toHaveCount(0);
      }
      await expect(page.getByTestId('tidewatch-rulebook-summary')).toBeVisible();
      expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth), `@${viewport.width}`).toBe(0);
      expect(errors.consoleErrors).toEqual([]);
      expect(errors.pageErrors).toEqual([]);
    }
  });
});
