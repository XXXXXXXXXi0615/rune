import { expect, test, type Page } from '@playwright/test';
import { prepareInteractiveApp } from './helpers/unlock';

async function bootSettings(page: Page, width = 390) {
  await page.setViewportSize({ width, height: 900 });
  await page.addInitScript(() => {
    sessionStorage.setItem('lunartide_auth_unlocked', 'true');
    sessionStorage.setItem('lunartide_session', 'true');
    localStorage.setItem('lunartide_update_seen_version_v1', '2026.06.15');
    localStorage.setItem('lunartide_data', JSON.stringify({
      state: {
        auth: { authEnabled: false }, theme: 'dark', language: 'zh-TW',
        profile: { displayName: 'Creative Tools QA' }, partner: { name: 'Rune' },
        providers: [], conversations: [], messages: [], memoryEntries: [], activityLogs: [],
        subscriptions: [], agentTools: [],
      },
      version: 2,
    }));
  });
  await page.route('**://fonts.googleapis.com/**', route => route.fulfill({ status: 200, contentType: 'text/css', body: '' }));
  await page.route('**://fonts.gstatic.com/**', route => route.fulfill({ status: 200, contentType: 'font/woff2', body: '' }));
  await page.goto('/settings#stash-tools');
  await prepareInteractiveApp(page);
  const disclosure = page.getByRole('button', { name: '素材與工具', exact: true });
  if (await disclosure.getAttribute('aria-expanded') === 'false') await disclosure.click();
  await expect(disclosure).toHaveAttribute('aria-expanded', 'true');
}

function observeTool(page: Page) {
  const errors: string[] = [];
  const unexpectedRequests: string[] = [];
  page.on('pageerror', error => errors.push(String(error)));
  page.on('request', request => {
    const url = new URL(request.url());
    if ((url.protocol === 'http:' || url.protocol === 'https:') && url.hostname !== '127.0.0.1'
      && url.hostname !== 'fonts.googleapis.com' && url.hostname !== 'fonts.gstatic.com') {
      unexpectedRequests.push(request.url());
    }
  });
  return { errors, unexpectedRequests };
}

const REMOVED_ROWS = ['鍵盤外觀工作台', '指針精靈裁切', '指針動效實驗室'] as const;

test('Settings 素材與工具 opens the in-app avatar-frame studio and hides deleted HTML tool rows', async ({ page }, testInfo) => {
  const observed = observeTool(page);
  const popups: string[] = [];
  page.on('popup', popup => popups.push(popup.url()));

  await bootSettings(page);
  const nav = page.getByRole('navigation', { name: '素材與工具' });

  await expect(nav.getByRole('heading', { name: '日常收藏' })).toBeVisible();
  await expect(nav.getByRole('heading', { name: '外觀創作' })).toBeVisible();
  await expect(nav.getByRole('heading', { name: '進階工具' })).toHaveCount(0);
  await expect(nav.locator('.settings-inset-row')).toHaveCount(5);
  await expect(nav.getByRole('button', { name: '顏文字', exact: true })).toBeVisible();
  await expect(nav.getByRole('button', { name: 'Prompt', exact: true })).toBeVisible();
  await expect(nav.getByRole('button', { name: '指針模擬器', exact: true })).toBeVisible();
  await expect(nav.getByRole('button', { name: '聊天外觀工作台', exact: true })).toBeVisible();
  await expect(nav.getByRole('button', { name: /頭像框工作台/ })).toBeVisible();

  for (const name of REMOVED_ROWS) {
    await expect(nav.getByRole('button', { name })).toHaveCount(0);
    await expect(nav.getByRole('link', { name })).toHaveCount(0);
  }
  await expect(nav.getByRole('link', { name: /頭像框工作台/ })).toHaveCount(0);
  await expect(nav.locator('a[href*="/creative-tools/"]')).toHaveCount(0);

  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
  await page.screenshot({ path: testInfo.outputPath('settings-creative-tools-390.png'), fullPage: true });
  await page.setViewportSize({ width: 1440, height: 1000 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
  await page.screenshot({ path: testInfo.outputPath('settings-creative-tools-1440.png'), fullPage: true });
  await page.setViewportSize({ width: 390, height: 900 });

  const frameRow = nav.getByRole('button', { name: /頭像框工作台/ });
  await frameRow.click();
  const sheet = page.getByRole('dialog', { name: '頭像框工作台' });
  await expect(sheet).toBeVisible();
  await expect(sheet.locator('[data-avatar-frame-studio]')).toBeVisible();
  await expect(sheet.getByRole('heading', { name: '素材', exact: true })).toBeVisible();
  await expect(sheet.getByRole('heading', { name: '開口', exact: true })).toBeVisible();
  await expect(sheet.getByRole('heading', { name: '調整', exact: true })).toBeVisible();
  await expect(sheet.getByRole('heading', { name: '匯出', exact: true })).toBeVisible();
  await expect(page).toHaveURL(/\/settings/);
  expect(popups).toEqual([]);
  expect(observed.errors).toEqual([]);
  expect(observed.unexpectedRequests).toEqual([]);

  await page.keyboard.press('Escape');
  await expect(sheet).toHaveCount(0);
  await expect(page).toHaveURL(/\/settings/);
  await expect(frameRow).toBeVisible();
});

test('聊天外觀工作台 still opens the in-app chat theme editor without leaving settings', async ({ page }) => {
  const popups: string[] = [];
  page.on('popup', popup => popups.push(popup.url()));
  await bootSettings(page);
  const nav = page.getByRole('navigation', { name: '素材與工具' });
  const chatRow = nav.getByRole('button', { name: '聊天外觀工作台', exact: true });
  await chatRow.click();
  const dialog = page.getByRole('dialog', { name: '聊天外觀編輯器', exact: true });
  await expect(dialog).toBeVisible();
  await expect(page).toHaveURL(/\/settings/);
  expect(popups).toEqual([]);
  await page.keyboard.press('Escape');
  await expect(dialog).toHaveCount(0);
  await expect(chatRow).toBeVisible();
});
