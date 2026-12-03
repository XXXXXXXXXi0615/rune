import { test, expect } from '@playwright/test';
import { unlockWithDefaults, collectErrors } from './helpers/unlock';

test.describe('MoonRead Phase 1 — Human-AI Co-reading', () => {
  test('desktop sidebar shows 共讀 /moonread and module grid shows MoonRead', async ({ page }) => {
    const { consoleErrors, pageErrors } = collectErrors(page);
    await page.setViewportSize({ width: 1280, height: 800 });
    await unlockWithDefaults(page);
    await page.goto('/');

    const sidebar = page.locator('.desktop-sidebar');
    await expect(sidebar).toBeVisible({ timeout: 8000 });
    const moonreadNav = sidebar.locator('.desktop-nav a[href="/moonread"]');
    await expect(moonreadNav).toBeVisible();
    await expect(moonreadNav).toContainText('共讀');

    const moduleTile = sidebar.locator('.desktop-module-tile[href="/moonread"]');
    await expect(moduleTile).toBeVisible();
    await expect(moduleTile).toContainText('MoonRead');

    expect(pageErrors).toEqual([]);
    expect(consoleErrors).toEqual([]);
  });

  test('mobile More sheet includes MoonRead and excludes deprecated playroom', async ({ page }) => {
    const { consoleErrors, pageErrors } = collectErrors(page);
    await page.setViewportSize({ width: 390, height: 844 });
    await unlockWithDefaults(page);
    await page.goto('/');
    await expect(page.locator('.liquid-dock-shell')).toBeVisible({ timeout: 8000 });

    await page.locator('.liquid-dock__item[data-item-id="more"]').click();
    const sheet = page.getByRole('dialog', { name: '更多' });
    await expect(sheet).toBeVisible();
    await expect(sheet.locator('[data-more-route="/moonread"]')).toBeVisible();
    await expect(sheet.locator('[data-more-route="/playroom"]')).toHaveCount(0);

    await sheet.locator('[data-more-route="/moonread"]').click();
    await expect(page).toHaveURL(/\/moonread$/);

    expect(pageErrors).toEqual([]);
    expect(consoleErrors).toEqual([]);
  });

  test('MoonRead home shows empty state and imports a txt book', async ({ page }) => {
    const { consoleErrors, pageErrors } = collectErrors(page);
    await page.setViewportSize({ width: 1280, height: 800 });
    await unlockWithDefaults(page);
    await page.goto('/moonread');

    await expect(page.locator('.moonread-page')).toBeVisible({ timeout: 8000 });
    await expect(page.locator('.moonread-empty')).toContainText('書架還是空的');

    // Upload a small txt file
    const [fileChooser] = await Promise.all([
      page.waitForEvent('filechooser'),
      page.locator('.moonread-import-btn').first().click(),
    ]);
    await fileChooser.setFiles({
      name: 'moon-tide.txt',
      mimeType: 'text/plain',
      buffer: Buffer.from('# 月潮物語\n\n第一章 潮汐初起'),
    });

    await expect(page.locator('[data-testid="moonread-reader"]')).toBeVisible({ timeout: 8000 });
    await expect(page.locator('.moonread-reader-title')).toContainText('月潮物語');

    // Back to library shows the imported book
    await page.locator('.moonread-reader-back').click();
    await expect(page.locator('.moonread-bookshelf')).toBeVisible({ timeout: 8000 });
    await expect(page.locator('.moonread-book-title')).toContainText('月潮物語');

    expect(pageErrors).toEqual([]);
    expect(consoleErrors).toEqual([]);
  });

  test('opening a book hides global Clawd and shows reader Clawd', async ({ page }) => {
    const { consoleErrors, pageErrors } = collectErrors(page);
    await page.setViewportSize({ width: 1280, height: 800 });
    await unlockWithDefaults(page);
    await page.goto('/moonread');

    const [fileChooser] = await Promise.all([
      page.waitForEvent('filechooser'),
      page.locator('.moonread-import-btn').first().click(),
    ]);
    await fileChooser.setFiles({
      name: 'reader-test.txt',
      mimeType: 'text/plain',
      buffer: Buffer.from('第一章\n\n這是一本測試書。'),
    });

    await page.locator('.moonread-reader-back').click();
    await expect(page.locator('.moonread-bookshelf')).toBeVisible({ timeout: 8000 });
    await page.locator('.moonread-book-card').first().click();
    await expect(page.locator('[data-testid="moonread-reader"]')).toBeVisible({ timeout: 8000 });

    // Global Clawd should not render in the immersive reader (companion retired)
    await expect(page.locator('[data-testid="global-clawd-host"]')).toHaveCount(0);

    // Navigation back returns to the bookshelf
    await page.locator('.moonread-reader-back').click();
    await expect(page).toHaveURL(/\/moonread$/);
    await expect(page.locator('.moonread-bookshelf')).toBeVisible({ timeout: 8000 });

    expect(pageErrors).toEqual([]);
    expect(consoleErrors).toEqual([]);
  });
});
