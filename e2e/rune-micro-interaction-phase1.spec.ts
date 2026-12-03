import { expect, test, type Page } from '@playwright/test';
import { collectErrors, unlockWithDefaults } from './helpers/unlock';

async function boot(page: Page, path: string, viewport = { width: 1440, height: 900 }) {
  await page.setViewportSize(viewport);
  await unlockWithDefaults(page);
  await page.addInitScript(() => {
    (window as Window & { __runeUnhandled?: string[] }).__runeUnhandled = [];
    window.addEventListener('unhandledrejection', (event) => (window as Window & { __runeUnhandled?: string[] }).__runeUnhandled!.push(String(event.reason)));
  });
  await page.goto(path, { waitUntil: 'commit' });
  await expect(page.locator('#pre-splash')).toHaveCount(0, { timeout: 20_000 });
}

async function seedStash(page: Page) {
  await page.addInitScript(() => {
    const now = Date.now();
    localStorage.setItem('lunartide-rune-stash-v1', JSON.stringify({ version: 1, state: { items: [
      { id: 'keep', type: 'text', title: '保留', value: '不要刪除', tags: [], favorite: false, createdAt: now, updatedAt: now },
      { id: 'delete', type: 'symbol', title: '待刪除', value: '✦', tags: [], favorite: false, createdAt: now, updatedAt: now },
    ] } }));
  });
}

async function openDelete(page: Page) {
  const card = page.locator('[data-stash-id="delete"]');
  await card.hover();
  await card.getByRole('button', { name: '更多操作' }).click();
  const trigger = page.getByRole('menuitem', { name: '刪除' });
  await trigger.click();
  return page.getByRole('group', { name: '刪除確認' });
}

test.describe('Rune micro-interaction Phase 1', () => {
  test('Stash inline delete supports cancel, Escape, keyboard and one canonical commit', async ({ page }) => {
    const errors = collectErrors(page);
    await seedStash(page);
    await boot(page, '/stash');
    let confirm = await openDelete(page);
    await page.screenshot({ path: 'docs/reports/evidence/rune-microinteraction-phase1/after-stash-inline-delete.png', fullPage: true });
    await confirm.getByRole('button', { name: '取消' }).click();
    await expect(page.locator('[data-stash-id="delete"]')).toHaveCount(1);

    confirm = await openDelete(page);
    await expect(confirm.getByRole('button', { name: '確認' })).toBeFocused();
    await page.keyboard.press('Escape');
    await expect(page.locator('[data-stash-id="delete"]')).toHaveCount(1);

    confirm = await openDelete(page);
    await confirm.getByRole('button', { name: '確認' }).press('Enter');
    await expect(page.locator('[data-stash-id="delete"]')).toHaveCount(0);
    const storedIds = await page.evaluate(() => JSON.parse(localStorage.getItem('lunartide-rune-stash-v1') || '{}').state.items.map((item: { id: string }) => item.id));
    expect(storedIds).toEqual(['keep']);
    expect(errors.consoleErrors).toEqual([]);
    expect(errors.pageErrors).toEqual([]);
    expect(await page.evaluate(() => (window as Window & { __runeUnhandled?: string[] }).__runeUnhandled ?? [])).toEqual([]);
  });

  test('reduced motion keeps inline confirmation immediate and functional', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await seedStash(page);
    await boot(page, '/stash');
    const confirm = await openDelete(page);
    expect(await confirm.evaluate((element) => getComputedStyle(element).animationName)).toBe('none');
    await confirm.getByRole('button', { name: '確認' }).press('Enter');
    await expect(page.locator('[data-stash-id="delete"]')).toHaveCount(0);
  });

  for (const width of [390, 430]) test(`${width}px Rulebook does not render the section rail`, async ({ page }) => {
    await boot(page, '/tidewatch', { width, height: 900 });
    await page.getByRole('button', { name: '查看規則簿' }).click();
    await expect(page.getByRole('navigation', { name: '規則簿章節捷徑' })).toHaveCount(0);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(1);
  });

  test('desktop Rulebook rail tracks canonical sections with pointer and keyboard navigation', async ({ page }) => {
    const errors = collectErrors(page);
    await boot(page, '/tidewatch');
    await page.getByRole('button', { name: '查看規則簿' }).click();
    const rail = page.getByRole('navigation', { name: '規則簿章節捷徑' });
    await expect(rail).toBeVisible();
    await expect(rail.getByRole('button')).toHaveCount(3);
    await expect(rail.getByRole('button', { name: '前往規則' })).toHaveAttribute('aria-current', 'location');
    await page.getByRole('dialog', { name: '規則簿' }).screenshot({ path: 'docs/reports/evidence/rune-microinteraction-phase1/after-rulebook-rail.png' });
    await rail.getByRole('button', { name: '前往審核紀錄' }).click();
    await expect(page.getByTestId('tidewatch-rulebook-review-history')).toBeVisible();
    await expect(rail.getByRole('button', { name: '前往審核紀錄' })).toHaveAttribute('aria-current', 'location');
    await rail.getByRole('button', { name: '前往審核紀錄' }).press('ArrowDown');
    await expect(page.getByTestId('tidewatch-consequence-ledger')).toBeVisible();
    await expect(rail.getByRole('button', { name: '前往後果帳簿' })).toBeFocused();
    expect(errors.consoleErrors).toEqual([]);
    expect(errors.pageErrors).toEqual([]);
  });

  test('reduced motion rail has no proximity transition and still selects sections', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await boot(page, '/tidewatch');
    await page.getByRole('button', { name: '查看規則簿' }).click();
    const rail = page.getByRole('navigation', { name: '規則簿章節捷徑' });
    const dash = rail.getByRole('button', { name: '前往審核紀錄' }).locator('span').first();
    expect(await dash.evaluate((element) => parseFloat(getComputedStyle(element).transitionDuration))).toBeLessThanOrEqual(.001);
    await rail.getByRole('button', { name: '前往審核紀錄' }).click();
    await expect(page.getByTestId('tidewatch-rulebook-review-history')).toBeVisible();
  });
});
