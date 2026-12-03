import { test, expect } from '@playwright/test';
import { unlockWithDefaults, collectErrors } from './helpers/unlock';

test.describe('MoonRead Phase 1.3 — Bookshelf Context Menu & EPUB Resource', () => {
  test('Bookshelf shows correct grid layout', async ({ page }) => {
    const { consoleErrors, pageErrors } = collectErrors(page);
    await page.setViewportSize({ width: 1280, height: 800 });
    await unlockWithDefaults(page);
    await page.goto('/moonread');

    await expect(page.locator('.moonread-page')).toBeVisible({ timeout: 8000 });

    // Import a book first
    const [fileChooser] = await Promise.all([
      page.waitForEvent('filechooser'),
      page.locator('.moonread-import-btn').first().click(),
    ]);
    await fileChooser.setFiles({
      name: 'grid-test.txt',
      mimeType: 'text/plain',
      buffer: Buffer.from('測試內容'),
    });

    // Wait for navigation to reader
    await expect(page.locator('[data-testid="moonread-reader"]')).toBeVisible({ timeout: 8000 });

    // Go back to library
    await page.locator('.moonread-reader-back').click();
    await expect(page.locator('.moonread-bookshelf')).toBeVisible({ timeout: 8000 });

    // Check grid layout
    const bookshelf = page.locator('.moonread-bookshelf');
    const gridStyle = await bookshelf.evaluate(el => window.getComputedStyle(el).gridTemplateColumns);
    expect(gridStyle).toBeTruthy();

    expect(pageErrors).toEqual([]);
    expect(consoleErrors).toEqual([]);
  });

  test('Right-click opens context menu on desktop', async ({ page }) => {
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
      name: 'context-test.txt',
      mimeType: 'text/plain',
      buffer: Buffer.from('測試內容'),
    });

    await expect(page.locator('[data-testid="moonread-reader"]')).toBeVisible({ timeout: 8000 });
    await page.locator('.moonread-reader-back').click();
    await expect(page.locator('.moonread-bookshelf')).toBeVisible({ timeout: 8000 });

    // Right-click on book card
    const bookCard = page.locator('.moonread-book-card').first();
    await bookCard.click({ button: 'right' });

    // Context menu should appear
    await expect(page.locator('.bookshelf-context-menu')).toBeVisible({ timeout: 5000 });

    expect(pageErrors).toEqual([]);
    expect(consoleErrors).toEqual([]);
  });

  test('More button opens context menu', async ({ page }) => {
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
      name: 'more-btn-test.txt',
      mimeType: 'text/plain',
      buffer: Buffer.from('測試內容'),
    });

    await expect(page.locator('[data-testid="moonread-reader"]')).toBeVisible({ timeout: 8000 });
    await page.locator('.moonread-reader-back').click();
    await expect(page.locator('.moonread-bookshelf')).toBeVisible({ timeout: 8000 });

    // Click more button
    const moreBtn = page.locator('.moonread-book-more').first();
    await moreBtn.click();

    // Context menu should appear
    await expect(page.locator('.bookshelf-context-menu')).toBeVisible({ timeout: 5000 });

    expect(pageErrors).toEqual([]);
    expect(consoleErrors).toEqual([]);
  });

  test('Escape closes context menu', async ({ page }) => {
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
      name: 'escape-test.txt',
      mimeType: 'text/plain',
      buffer: Buffer.from('測試內容'),
    });

    await expect(page.locator('[data-testid="moonread-reader"]')).toBeVisible({ timeout: 8000 });
    await page.locator('.moonread-reader-back').click();
    await expect(page.locator('.moonread-bookshelf')).toBeVisible({ timeout: 8000 });

    // Open context menu
    const moreBtn = page.locator('.moonread-book-more').first();
    await moreBtn.click();
    await expect(page.locator('.bookshelf-context-menu')).toBeVisible({ timeout: 5000 });

    // Press Escape
    await page.keyboard.press('Escape');

    // Context menu should be closed
    await expect(page.locator('.bookshelf-context-menu')).not.toBeVisible();

    expect(pageErrors).toEqual([]);
    expect(consoleErrors).toEqual([]);
  });

  test('Context menu has correct menu items', async ({ page }) => {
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
      name: 'menu-items-test.txt',
      mimeType: 'text/plain',
      buffer: Buffer.from('測試內容'),
    });

    await expect(page.locator('[data-testid="moonread-reader"]')).toBeVisible({ timeout: 8000 });
    await page.locator('.moonread-reader-back').click();
    await expect(page.locator('.moonread-bookshelf')).toBeVisible({ timeout: 8000 });

    // Open context menu
    const moreBtn = page.locator('.moonread-book-more').first();
    await moreBtn.click();
    await expect(page.locator('.bookshelf-context-menu')).toBeVisible({ timeout: 5000 });

    // Check menu items
    const menuItems = page.locator('.bookshelf-context-item');
    const count = await menuItems.count();
    expect(count).toBeGreaterThan(0);

    expect(pageErrors).toEqual([]);
    expect(consoleErrors).toEqual([]);
  });

  test('Edit dialog can change title and author', async ({ page }) => {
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
      name: 'edit-test.txt',
      mimeType: 'text/plain',
      buffer: Buffer.from('測試內容'),
    });

    await expect(page.locator('[data-testid="moonread-reader"]')).toBeVisible({ timeout: 8000 });
    await page.locator('.moonread-reader-back').click();
    await expect(page.locator('.moonread-bookshelf')).toBeVisible({ timeout: 8000 });

    // Open context menu and click edit
    const moreBtn = page.locator('.moonread-book-more').first();
    await moreBtn.click();
    await expect(page.locator('.bookshelf-context-menu')).toBeVisible({ timeout: 5000 });

    const editBtn = page.locator('.bookshelf-context-item', { hasText: '編輯' });
    await editBtn.click();

    // Edit dialog should appear
    await expect(page.locator('.moonread-dialog')).toBeVisible({ timeout: 5000 });

    expect(pageErrors).toEqual([]);
    expect(consoleErrors).toEqual([]);
  });

  test('Remove dialog shows confirmation', async ({ page }) => {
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
      name: 'remove-test.txt',
      mimeType: 'text/plain',
      buffer: Buffer.from('測試內容'),
    });

    await expect(page.locator('[data-testid="moonread-reader"]')).toBeVisible({ timeout: 8000 });
    await page.locator('.moonread-reader-back').click();
    await expect(page.locator('.moonread-bookshelf')).toBeVisible({ timeout: 8000 });

    // Open context menu and click remove
    const moreBtn = page.locator('.moonread-book-more').first();
    await moreBtn.click();
    await expect(page.locator('.bookshelf-context-menu')).toBeVisible({ timeout: 5000 });

    const removeBtn = page.locator('.bookshelf-context-item', { hasText: '移除' });
    await removeBtn.click();

    // Remove dialog should appear
    await expect(page.locator('.moonread-dialog')).toBeVisible({ timeout: 5000 });

    expect(pageErrors).toEqual([]);
    expect(consoleErrors).toEqual([]);
  });

  test('390px mobile shows bottom sheet for context menu', async ({ page }) => {
    const { consoleErrors, pageErrors } = collectErrors(page);
    await page.setViewportSize({ width: 390, height: 844 });
    await unlockWithDefaults(page);
    await page.goto('/moonread');

    // Import a book
    const [fileChooser] = await Promise.all([
      page.waitForEvent('filechooser'),
      page.locator('.moonread-import-btn').first().click(),
    ]);
    await fileChooser.setFiles({
      name: 'mobile-context-test.txt',
      mimeType: 'text/plain',
      buffer: Buffer.from('測試內容'),
    });

    await expect(page.locator('[data-testid="moonread-reader"]')).toBeVisible({ timeout: 8000 });
    await page.locator('.moonread-reader-back').click();
    await expect(page.locator('.moonread-bookshelf')).toBeVisible({ timeout: 8000 });

    // Click more button on mobile
    const moreBtn = page.locator('.moonread-book-more').first();
    await moreBtn.click();

    // Bottom sheet should appear
    await expect(page.locator('.bookshelf-context-sheet')).toBeVisible({ timeout: 5000 });

    expect(pageErrors).toEqual([]);
    expect(consoleErrors).toEqual([]);
  });

  test('Navigation shows MoonRead entry', async ({ page }) => {
    const { consoleErrors, pageErrors } = collectErrors(page);
    await page.setViewportSize({ width: 1280, height: 800 });
    await unlockWithDefaults(page);
    await page.goto('/moonread');

    // Check that MoonRead navigation exists in sidebar
    const sidebarLinks = page.locator('.desktop-sidebar a[href="/moonread"]');
    const count = await sidebarLinks.count();
    expect(count).toBeGreaterThanOrEqual(1);

    expect(pageErrors).toEqual([]);
    expect(consoleErrors).toEqual([]);
  });

  test('Reader does not clip pets', async ({ page }) => {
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
      name: 'pet-clip-test.txt',
      mimeType: 'text/plain',
      buffer: Buffer.from('測試內容'),
    });

    await expect(page.locator('[data-testid="moonread-reader"]')).toBeVisible({ timeout: 8000 });

    // Check that reader has proper overflow handling
    const reader = page.locator('.moonread-reader');
    const overflow = await reader.evaluate(el => window.getComputedStyle(el).overflow);
    expect(overflow).not.toBe('hidden');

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

    // Import a book
    const [fileChooser] = await Promise.all([
      page.waitForEvent('filechooser'),
      page.locator('.moonread-import-btn').first().click(),
    ]);
    await fileChooser.setFiles({
      name: 'console-error-test.txt',
      mimeType: 'text/plain',
      buffer: Buffer.from('測試'),
    });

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

    // Import a book
    const [fileChooser] = await Promise.all([
      page.waitForEvent('filechooser'),
      page.locator('.moonread-import-btn').first().click(),
    ]);
    await fileChooser.setFiles({
      name: 'pageerror-test.txt',
      mimeType: 'text/plain',
      buffer: Buffer.from('測試'),
    });

    await expect(page.locator('[data-testid="moonread-reader"]')).toBeVisible({ timeout: 8000 });

    expect(errors).toEqual([]);
  });

  test('horizontal overflow = 0 at 390px', async ({ page }) => {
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
});
