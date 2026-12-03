import { expect, test } from '@playwright/test';
import { unlockWithDefaults, prepareInteractiveApp } from './helpers/unlock';

test.use({ video: 'on', trace: 'off', screenshot: 'off' });

test('guestbook card flip and horizontal keyboard navigation', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await unlockWithDefaults(page);
  await page.goto('/chat/moments');
  await prepareInteractiveApp(page);
  await page.evaluate(async () => {
    const board = (await import('/src/store/useCompanionBoardStore.ts')).useCompanionBoardStore;
    board.setState({ boardItems: [] });
    ['月光下的第一句留言', '第二張卡片保留完整內容', '第三張卡片'].reverse().forEach((note, index) => {
      board.getState().addBoardItem({ type: 'note', title: `訪客 ${3 - index}`, note });
    });
  });
  const cards = page.locator('.guestbook-card');
  await expect(cards).toHaveCount(3);
  const first = cards.first().locator('.guestbook-card-toggle');
  await first.click();
  await page.waitForTimeout(500);
  await first.press('Escape');
  await page.waitForTimeout(250);
  await first.focus();
  await first.press('ArrowRight');
  await cards.nth(1).locator('.guestbook-card-toggle').click();
  await page.waitForTimeout(500);
});
