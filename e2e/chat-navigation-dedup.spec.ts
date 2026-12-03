import { expect, test } from '@playwright/test';
import { collectErrors, expectClean, prepareInteractiveApp, unlockWithDefaults } from './helpers/unlock';

test('Home launcher omits Chat while the Dock keeps its canonical Chat entry', async ({ page }) => {
  const errors = collectErrors(page);
  await page.setViewportSize({ width: 390, height: 844 });
  await unlockWithDefaults(page);
  await page.goto('/');
  await prepareInteractiveApp(page);

  await expect(page.locator('.home-app-launcher')).toHaveCount(0);
  await expect(page.locator('.mobile-tab-bar__item[data-tab-id="chat"]')).toBeVisible();
  expectClean(errors.pageErrors, errors.consoleErrors);
});

test('Chat landing keeps its context eyebrow and tabs without the duplicate title', async ({ page }) => {
  const errors = collectErrors(page);
  await page.setViewportSize({ width: 390, height: 844 });
  await unlockWithDefaults(page);
  await page.goto('/chat');
  await prepareInteractiveApp(page);

  await expect(page.locator('.chat-inbox-eyebrow')).toBeVisible();
  await expect(page.locator('.chat-inbox-heading h1')).toHaveCount(0);
  await expect(page.getByRole('link', { name: '訊息' })).toBeVisible();
  await expect(page.getByRole('link', { name: '朋友圈' })).toBeVisible();
  expectClean(errors.pageErrors, errors.consoleErrors);
});
