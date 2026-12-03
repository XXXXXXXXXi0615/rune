import type { Page } from '@playwright/test';

export async function openGroupBuilder(page: Page) {
  const menu = page.getByRole('button', { name: '開啟聊天導航' });
  const desktopEntry = page.getByRole('navigation', { name: '聊天內容' }).getByRole('button', { name: '建立群聊' });
  await menu.or(desktopEntry).first().waitFor();
  if (await menu.isVisible()) {
    await menu.click();
    await page.getByRole('dialog', { name: '聊天導航' }).getByRole('button', { name: '建立群聊' }).click();
    return;
  }
  await desktopEntry.click();
}
