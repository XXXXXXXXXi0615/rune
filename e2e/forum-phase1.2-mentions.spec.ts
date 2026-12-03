import { test, expect } from '@playwright/test';
import { collectErrors, expectClean, prepareInteractiveApp, unlockWithDefaults } from './helpers/unlock';

test('Forum Phase 1.2 mention create, reply, keyboard, persistence and mobile clamp', async ({ page }) => {
  const errors = collectErrors(page);
  await unlockWithDefaults(page);
  await page.goto('/journal/new'); await prepareInteractiveApp(page);
  await page.locator('#forum-title-input').fill('Mention 驗收');
  const body = page.locator('#forum-composer-content');
  await body.fill('@lu');
  await expect(page.getByRole('option').filter({ hasText:'@lunaris' })).toBeVisible();
  await body.press('ArrowDown'); await body.press('Enter');
  await expect(body).toHaveValue('@lunaris ');
  await page.screenshot({ path:'e2e-screenshots/forum-phase1.2-create-mention.png', fullPage:true });
  await page.getByRole('button', { name:'發布', exact:true }).click();
  await expect(page).toHaveURL(/\/journal\/post\//);
  await expect(page.getByRole('button', { name:'@lunaris' })).toBeVisible();
  await page.screenshot({ path:'e2e-screenshots/forum-phase1.2-thread-mention.png', fullPage:true });

  const reply = page.locator('#jf-reply-textarea');
  await reply.fill('@sh');
  await expect(page.getByRole('option').filter({ hasText:'@shuri' })).toBeVisible();
  await reply.press('Escape'); await expect(page.getByRole('listbox')).toHaveCount(0);
  await reply.fill(''); await reply.fill('@sh'); await expect(page.getByRole('option').filter({ hasText:'@shuri' })).toBeVisible(); await reply.press('Enter');
  await expect(reply).toHaveValue('@shuri ');
  await page.getByRole('button', { name:'送出回覆' }).click();
  await expect(page.getByRole('button', { name:'@shuri' })).toBeVisible();
  await page.reload(); await prepareInteractiveApp(page);
  await expect(page.getByRole('button', { name:'@lunaris' })).toBeVisible();

  await page.setViewportSize({ width:390, height:844 });
  await reply.fill('@');
  const box = page.getByRole('listbox'); await expect(box).toBeVisible();
  const rect = await box.boundingBox(); expect(rect).not.toBeNull(); expect(rect!.x).toBeGreaterThanOrEqual(0); expect(rect!.x + rect!.width).toBeLessThanOrEqual(390);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);
  await page.screenshot({ path:'e2e-screenshots/forum-phase1.2-mobile-mention.png', fullPage:true });
  await page.setViewportSize({ width:1440, height:1000 }); await page.goto('/journal'); await prepareInteractiveApp(page);
  await expect(page.getByRole('complementary', { name:'瀏覽' })).toBeVisible();
  await page.screenshot({ path:'e2e-screenshots/forum-phase1.2-board.png', fullPage:true });
  expectClean(errors.pageErrors, errors.consoleErrors);
});
