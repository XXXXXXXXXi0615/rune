import { expect, test, type Page } from '@playwright/test';

async function unlock(page: Page) {
  await page.addInitScript(() => {
    localStorage.setItem('lunartide_data', JSON.stringify({ state: { auth: { authEnabled: true, username: '驗收', passwordHash: 'test', isUnlocked: false }, profile: { displayName: '驗收' }, partner: { name: 'LUNARIS' }, conversations: [], activeConversationId: null }, version: 0 }));
    sessionStorage.setItem('lunartide_auth_unlocked', 'true');
  });
}

test('brand mark matrix stays visible in themes and reduced motion', async ({ page }) => {
  const errors: string[] = []; const pageErrors: string[] = [];
  page.on('console', (message) => { if (message.type() === 'error') errors.push(message.text()); });
  page.on('pageerror', (error) => pageErrors.push(String(error)));
  await unlock(page);
  await page.goto('/__dev/brand-mark');
  await expect(page.locator('.brand-mark-preview figure')).toHaveCount(24);
  await expect(page.locator('.brand-mark-preview svg')).toHaveCount(27);
  await page.screenshot({ path: 'e2e-screenshots/brand-mark-matrix.png', fullPage: true });
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(overflow).toBeLessThanOrEqual(0);
  expect(errors).toEqual([]); expect(pageErrors).toEqual([]);
});

test('animated mark is fully static with reduced motion', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await unlock(page);
  await page.goto('/__dev/brand-mark');
  const styles = await page.locator('.luna-mark-animated .luna-left-outline').first().evaluate((node) => {
    const style = getComputedStyle(node); return { animation: style.animationName, offset: style.strokeDashoffset, opacity: style.opacity };
  });
  expect(styles.animation).toBe('none');
  expect(styles.offset).toBe('0px');
  expect(Number(styles.opacity)).toBeGreaterThan(0.9);
  await page.screenshot({ path: 'e2e-screenshots/brand-mark-reduced-motion.png', fullPage: true });
});
