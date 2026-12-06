import { expect, test, type Page } from '@playwright/test';
import { collectErrors, prepareInteractiveApp, unlockWithDefaults } from './helpers/unlock';

async function prepare(page: Page) {
  await unlockWithDefaults(page);
  await page.addInitScript(() => {
    if (sessionStorage.getItem('celestial-clock-fixture-ready')) return;
    localStorage.setItem('lunartide_data', JSON.stringify({
      state: {
        auth: {
          authEnabled: false,
          localIdentity: {
            version: 1,
            profileId: 'profile-celestial-fixture',
            accountId: 'account-celestial-fixture',
            verifierScheme: 'sha256-legacy',
            credentialVerifier: 'fixture',
            credentialSalt: '',
            createdAt: '2026-01-01T00:00:00.000Z',
          },
        },
        memoryEntries: [], activityLogs: [], subscriptions: [], agentTools: [],
        chatContacts: [], providers: [], conversations: [], messages: [], activeConversationId: null,
        aiPrompting: { worldBookEntries: [] },
      },
      version: 0,
    }));
    localStorage.removeItem('lunartide-celestial-profile-v1');
    sessionStorage.setItem('celestial-clock-fixture-ready', 'true');
  });
}

test('public calendar, natal lifecycle and daily transit remain local and explicit', async ({ page }) => {
  await prepare(page);
  const errors = collectErrors(page);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/');
  await prepareInteractiveApp(page);

  await expect(page.getByTestId('flow-day-lunar-date')).toHaveText(/^農曆.+ · [甲乙丙丁戊己庚辛壬癸][子丑寅卯辰巳午未申酉戌亥]年$/);
  await expect(page.getByTestId('daily-transit-entry')).toHaveText('今日天象');
  await page.getByRole('button', { name: '開啟詳細曆法' }).click();
  const sheet = page.getByTestId('celestial-clock-sheet');
  await expect(sheet).toBeVisible();
  await expect(sheet.getByText('尚未建立本命命盤')).toBeVisible();
  await expect(sheet.getByText(/下一節氣/)).toBeVisible();
  await expect(sheet.getByText(/不構成健康、財務、感情或未來事件/)).toBeVisible();

  await sheet.getByRole('button', { name: '建立本命命盤' }).click();
  await expect(page).toHaveURL(/\/settings\/profile\/natal$/);
  await expect(page.getByTestId('natal-profile-settings')).toBeVisible();
  await expect(page.getByRole('switch', { name: 'AI 延伸解讀' })).toHaveAttribute('aria-checked', 'false');
  await page.getByRole('button', { name: '簡易模式' }).click();
  await page.getByLabel('本命日主').selectOption('辛');
  await page.getByRole('button', { name: '建立本命資料' }).click();
  await expect(page.getByText('本命資料已保存在這台裝置。')).toBeVisible();

  await page.goto('/');
  await prepareInteractiveApp(page);
  await expect(page.getByTestId('daily-transit-entry')).toHaveText(/^今日 · /);
  await page.reload();
  await prepareInteractiveApp(page);
  await expect(page.getByTestId('daily-transit-entry')).toHaveText(/^今日 · /);

  await page.goto('/settings/profile/natal');
  await prepareInteractiveApp(page);
  await page.getByRole('button', { name: '準備刪除' }).click();
  await page.getByRole('button', { name: '確認刪除' }).click();
  await expect(page.getByText('本命資料已刪除。')).toBeVisible();
  await page.goto('/');
  await prepareInteractiveApp(page);
  await expect(page.getByTestId('daily-transit-entry')).toHaveText('今日天象');

  for (const theme of ['light', 'dark'] as const) {
    await page.evaluate((value) => document.documentElement.setAttribute('data-theme', value), theme);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
    await expect(page.getByTestId('moon-glass-clock')).toBeVisible();
  }
  expect(errors.consoleErrors).toEqual([]);
  expect(errors.pageErrors).toEqual([]);
});
