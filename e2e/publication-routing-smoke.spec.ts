import { expect, test, type Page } from '@playwright/test';
import { collectErrors, unlockWithDefaults } from './helpers/unlock';

async function verifyHomeAndNavigation(page: Page, entryUrl: string, expectedChatPath: string) {
  const { consoleErrors, pageErrors } = collectErrors(page);
  const failedAssets: string[] = [];
  page.on('response', (response) => {
    if (response.status() >= 400) failedAssets.push(`${response.status()} ${response.url()}`);
  });

  await unlockWithDefaults(page);
  await page.goto(entryUrl, { waitUntil: 'domcontentloaded' });
  await expect(page.locator('#pre-splash')).toHaveCount(0, { timeout: 15_000 });
  await expect(page.locator('.desktop-sidebar')).toBeVisible();
  await page.locator('.desktop-nav-item').filter({ hasText: '聊天' }).click();
  await expect(page).toHaveURL(new RegExp(`${expectedChatPath.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?:[?#].*)?$`));
  await expect(page.locator('#pre-splash')).toHaveCount(0);

  expect(pageErrors).toEqual([]);
  expect(consoleErrors).toEqual([]);
  expect(failedAssets).toEqual([]);
}

test('localhost root keeps home, router navigation and assets healthy', async ({ page }) => {
  await verifyHomeAndNavigation(page, 'http://127.0.0.1:5173/', '/chat');
});

test('Pages preview uses only the /lunartide/ production prefix', async ({ page }) => {
  await verifyHomeAndNavigation(page, 'http://127.0.0.1:4173/lunartide/', '/lunartide/chat');
});
