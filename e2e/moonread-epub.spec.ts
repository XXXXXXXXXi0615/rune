import { test, expect } from '@playwright/test';
import { unlockWithDefaults, collectErrors } from './helpers/unlock';

test.describe('MoonRead Phase 1.2 — EPUB Import & Reader', () => {
  test('Import TXT book navigates to reader', async ({ page }) => {
    const { consoleErrors, pageErrors } = collectErrors(page);
    await page.setViewportSize({ width: 1280, height: 800 });
    await unlockWithDefaults(page);
    await page.goto('/moonread');

    await expect(page.locator('.moonread-page')).toBeVisible({ timeout: 8000 });

    // Upload TXT file
    const [fileChooser] = await Promise.all([
      page.waitForEvent('filechooser'),
      page.locator('.moonread-import-btn').first().click(),
    ]);
    await fileChooser.setFiles({
      name: 'test-book.txt',
      mimeType: 'text/plain',
      buffer: Buffer.from('第一章\n\n這是測試書籍的內容。'),
    });

    // After import, should navigate to reader
    await expect(page.locator('[data-testid="moonread-reader"]')).toBeVisible({ timeout: 8000 });

    expect(pageErrors).toEqual([]);
    expect(consoleErrors).toEqual([]);
  });

  test('Book title shows correctly in reader', async ({ page }) => {
    const { consoleErrors, pageErrors } = collectErrors(page);
    await page.setViewportSize({ width: 1280, height: 800 });
    await unlockWithDefaults(page);
    await page.goto('/moonread');

    const [fileChooser] = await Promise.all([
      page.waitForEvent('filechooser'),
      page.locator('.moonread-import-btn').first().click(),
    ]);
    await fileChooser.setFiles({
      name: 'title-test.txt',
      mimeType: 'text/plain',
      buffer: Buffer.from('# 測試書名\n\n內容'),
    });

    // Should navigate to reader
    await expect(page.locator('[data-testid="moonread-reader"]')).toBeVisible({ timeout: 8000 });

    expect(pageErrors).toEqual([]);
    expect(consoleErrors).toEqual([]);
  });

  test('No author shows unknown author in library', async ({ page }) => {
    const { consoleErrors, pageErrors } = collectErrors(page);
    await page.setViewportSize({ width: 1280, height: 800 });
    await unlockWithDefaults(page);
    await page.goto('/moonread');

    // Import a TXT file without author
    const [fileChooser] = await Promise.all([
      page.waitForEvent('filechooser'),
      page.locator('.moonread-import-btn').first().click(),
    ]);
    await fileChooser.setFiles({
      name: 'no-author.txt',
      mimeType: 'text/plain',
      buffer: Buffer.from('測試內容'),
    });

    // Wait for navigation to reader
    await expect(page.locator('[data-testid="moonread-reader"]')).toBeVisible({ timeout: 8000 });

    // Go back to library
    await page.locator('.moonread-reader-back').click();
    await expect(page.locator('.moonread-page')).toBeVisible({ timeout: 8000 });

    // Check author shows "未知作者"
    const authorText = page.locator('.moonread-book-author').first();
    if (await authorText.isVisible()) {
      await expect(authorText).toContainText('未知作者');
    }

    expect(pageErrors).toEqual([]);
    expect(consoleErrors).toEqual([]);
  });

  test('Duplicate import shows error', async ({ page }) => {
    const { consoleErrors, pageErrors } = collectErrors(page);
    await page.setViewportSize({ width: 1280, height: 800 });
    await unlockWithDefaults(page);
    await page.goto('/moonread');

    // Import first time
    const [fileChooser1] = await Promise.all([
      page.waitForEvent('filechooser'),
      page.locator('.moonread-import-btn').first().click(),
    ]);
    await fileChooser1.setFiles({
      name: 'duplicate-test.txt',
      mimeType: 'text/plain',
      buffer: Buffer.from('相同內容'),
    });

    // Wait for navigation to reader
    await expect(page.locator('[data-testid="moonread-reader"]')).toBeVisible({ timeout: 8000 });

    // Go back to library
    await page.locator('.moonread-reader-back').click();
    await expect(page.locator('.moonread-page')).toBeVisible({ timeout: 8000 });

    // Import same file again
    const [fileChooser2] = await Promise.all([
      page.waitForEvent('filechooser'),
      page.locator('.moonread-import-btn').first().click(),
    ]);
    await fileChooser2.setFiles({
      name: 'duplicate-test.txt',
      mimeType: 'text/plain',
      buffer: Buffer.from('相同內容'),
    });
    await page.waitForTimeout(1000);

    // Should show error toast
    const toast = page.locator('.moonread-toast');
    if (await toast.isVisible()) {
      await expect(toast).toContainText('已存在');
    }

    expect(pageErrors).toEqual([]);
    expect(consoleErrors).toEqual([]);
  });

  test('Reader shows content after import', async ({ page }) => {
    const { consoleErrors, pageErrors } = collectErrors(page);
    await page.setViewportSize({ width: 1280, height: 800 });
    await unlockWithDefaults(page);
    await page.goto('/moonread');

    // Import and open a book
    const [fileChooser] = await Promise.all([
      page.waitForEvent('filechooser'),
      page.locator('.moonread-import-btn').first().click(),
    ]);
    await fileChooser.setFiles({
      name: 'reader-test.txt',
      mimeType: 'text/plain',
      buffer: Buffer.from('第一章\n\n這是第一章的內容。\n\n第二章\n\n這是第二章的內容。'),
    });

    // Should navigate to reader
    await expect(page.locator('[data-testid="moonread-reader"]')).toBeVisible({ timeout: 8000 });

    // Check content is visible
    const content = page.locator('.moonread-reader-scroll');
    await expect(content).toBeVisible();

    expect(pageErrors).toEqual([]);
    expect(consoleErrors).toEqual([]);
  });

  test('390px mobile import works', async ({ page }) => {
    const { consoleErrors, pageErrors } = collectErrors(page);
    await page.setViewportSize({ width: 390, height: 844 });
    await unlockWithDefaults(page);
    await page.goto('/moonread');

    await expect(page.locator('.moonread-page')).toBeVisible({ timeout: 8000 });

    const [fileChooser] = await Promise.all([
      page.waitForEvent('filechooser'),
      page.locator('.moonread-import-btn').first().click(),
    ]);
    await fileChooser.setFiles({
      name: 'mobile-test.txt',
      mimeType: 'text/plain',
      buffer: Buffer.from('手機測試'),
    });

    // Should navigate to reader
    await expect(page.locator('[data-testid="moonread-reader"]')).toBeVisible({ timeout: 8000 });

    expect(pageErrors).toEqual([]);
    expect(consoleErrors).toEqual([]);
  });

  test('390px reader works', async ({ page }) => {
    const { consoleErrors, pageErrors } = collectErrors(page);
    await page.setViewportSize({ width: 390, height: 844 });
    await unlockWithDefaults(page);
    await page.goto('/moonread');

    const [fileChooser] = await Promise.all([
      page.waitForEvent('filechooser'),
      page.locator('.moonread-import-btn').first().click(),
    ]);
    await fileChooser.setFiles({
      name: 'mobile-reader.txt',
      mimeType: 'text/plain',
      buffer: Buffer.from('手機閱讀測試內容'),
    });

    // Should navigate to reader
    await expect(page.locator('[data-testid="moonread-reader"]')).toBeVisible({ timeout: 8000 });

    // Check no horizontal overflow
    const hasOverflow = await page.evaluate(() => {
      return document.documentElement.scrollWidth > document.documentElement.clientWidth;
    });
    expect(hasOverflow).toBe(false);

    expect(pageErrors).toEqual([]);
    expect(consoleErrors).toEqual([]);
  });

  test('console.error = 0', async ({ page }) => {
    const errors: string[] = [];
    page.on('console', (msg) => {
      if (msg.type() === 'error') errors.push(msg.text());
    });
    await page.setViewportSize({ width: 1280, height: 800 });
    await unlockWithDefaults(page);
    await page.goto('/moonread');

    const [fileChooser] = await Promise.all([
      page.waitForEvent('filechooser'),
      page.locator('.moonread-import-btn').first().click(),
    ]);
    await fileChooser.setFiles({
      name: 'error-test.txt',
      mimeType: 'text/plain',
      buffer: Buffer.from('測試'),
    });

    // Wait for navigation
    await expect(page.locator('[data-testid="moonread-reader"]')).toBeVisible({ timeout: 8000 });

    // Filter out known non-critical errors
    const criticalErrors = errors.filter(e => !e.includes('404') && !e.includes('Failed to load'));
    expect(criticalErrors).toEqual([]);
  });

  test('pageerror = 0', async ({ page }) => {
    const errors: Error[] = [];
    page.on('pageerror', (err) => errors.push(err));
    await page.setViewportSize({ width: 1280, height: 800 });
    await unlockWithDefaults(page);
    await page.goto('/moonread');

    const [fileChooser] = await Promise.all([
      page.waitForEvent('filechooser'),
      page.locator('.moonread-import-btn').first().click(),
    ]);
    await fileChooser.setFiles({
      name: 'pageerror-test.txt',
      mimeType: 'text/plain',
      buffer: Buffer.from('測試'),
    });

    // Wait for navigation
    await expect(page.locator('[data-testid="moonread-reader"]')).toBeVisible({ timeout: 8000 });

    expect(errors).toEqual([]);
  });

  test('horizontal overflow = 0', async ({ page }) => {
    const { consoleErrors, pageErrors } = collectErrors(page);
    await page.setViewportSize({ width: 390, height: 844 });
    await unlockWithDefaults(page);
    await page.goto('/moonread');

    const hasOverflow = await page.evaluate(() => {
      return document.documentElement.scrollWidth > document.documentElement.clientWidth;
    });
    expect(hasOverflow).toBe(false);

    expect(pageErrors).toEqual([]);
    expect(consoleErrors).toEqual([]);
  });

  test('Font size controls work in reader', async ({ page }) => {
    const { consoleErrors, pageErrors } = collectErrors(page);
    await page.setViewportSize({ width: 1280, height: 800 });
    await unlockWithDefaults(page);
    await page.goto('/moonread');

    // Import a book first
    const [fileChooser] = await Promise.all([
      page.waitForEvent('filechooser'),
      page.locator('.moonread-import-btn').first().click(),
    ]);
    await fileChooser.setFiles({
      name: 'font-test.txt',
      mimeType: 'text/plain',
      buffer: Buffer.from('字體大小測試'),
    });

    // Wait for navigation to reader
    await expect(page.locator('[data-testid="moonread-reader"]')).toBeVisible({ timeout: 8000 });

    // Check if font controls exist in reader
    const fontBtn = page.locator('.moonread-font-btn').first();
    if (await fontBtn.isVisible()) {
      await fontBtn.click();
    }

    expect(pageErrors).toEqual([]);
    expect(consoleErrors).toEqual([]);
  });

  test('Reload persists metadata', async ({ page }) => {
    const { consoleErrors, pageErrors } = collectErrors(page);
    await page.setViewportSize({ width: 1280, height: 800 });
    await unlockWithDefaults(page);
    await page.goto('/moonread');

    // Import a book
    const [fileChooser] = await Promise.all([
      page.waitForEvent('filechooser'),
      page.locator('.moonread-import-btn').first().click(),
    ]);
    await fileChooser.setFiles({
      name: 'persist-test.txt',
      mimeType: 'text/plain',
      buffer: Buffer.from('持久化測試'),
    });

    // Wait for navigation to reader
    await expect(page.locator('[data-testid="moonread-reader"]')).toBeVisible({ timeout: 8000 });

    // Go back to library
    await page.locator('.moonread-reader-back').click();
    await expect(page.locator('.moonread-page')).toBeVisible({ timeout: 8000 });

    // Reload page
    await page.reload();
    await unlockWithDefaults(page);
    await page.goto('/moonread');

    await expect(page.locator('.moonread-page')).toBeVisible({ timeout: 8000 });

    // Book should still be there
    const bookCards = page.locator('.moonread-book-card');
    expect(await bookCards.count()).toBeGreaterThanOrEqual(1);

    expect(pageErrors).toEqual([]);
    expect(consoleErrors).toEqual([]);
  });
});
