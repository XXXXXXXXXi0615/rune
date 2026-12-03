import { test, expect, type Page } from '@playwright/test';
import { unlockWithDefaults, collectErrors } from './helpers/unlock';

const DESKTOP = { width: 1280, height: 800 };
const MOBILE = { width: 390, height: 844 };

function seedExpiredCache(page: Page) {
  return page.evaluate(() => {
    const now = Date.now();
    // Expired AI cache
    localStorage.setItem('lunartide_ai_cache_test', JSON.stringify({
      owner: 'lunartide-cache', expiresAt: now - 100000, cacheType: 'ai_response', schemaVersion: 1, sizeBytes: 120000,
    }));
    // Expired provider metadata
    localStorage.setItem('lunartide_provider_meta_provider1', JSON.stringify({
      owner: 'lunartide-cache', expiresAt: now - 50000, cacheType: 'provider_meta', schemaVersion: 1, sizeBytes: 80000,
    }));
    // Expired temporary preview
    localStorage.setItem('lunartide_temp_preview_img1', JSON.stringify({
      owner: 'lunartide-cache', temporary: true, expiresAt: now - 20000, sizeBytes: 40000,
    }));
    // Non-expired item (should be ignored)
    localStorage.setItem('lunartide_ai_cache_fresh', JSON.stringify({
      owner: 'lunartide-cache', expiresAt: now + 100000, cacheType: 'ai_response', schemaVersion: 1, sizeBytes: 999999,
    }));
  });
}

async function getCacheWindowCount(page: Page) {
  return page.locator('[data-testid="daily-cache-window"]').count();
}

async function openCacheWindow(page: Page) {
  const btn = page.locator('button[aria-label="每日緩存"]').first();
  await btn.click();
  await expect(page.locator('[data-testid="daily-cache-window"]')).toBeVisible({ timeout: 5000 });
}

async function closeCacheWindow(page: Page) {
  const closeBtn = page.locator('[data-testid="daily-cache-window"] .dc-header-btn[aria-label="關閉"]');
  if (await closeBtn.isVisible()) {
    await closeBtn.click();
    await page.waitForTimeout(300);
    await expect(page.locator('[data-testid="daily-cache-window"]')).not.toBeVisible({ timeout: 5000 });
  }
}

function checkHorizontalOverflow(page: Page) {
  return page.evaluate(() => document.body.scrollWidth > document.body.clientWidth + 1);
}

/* ── Desktop ── */
test.describe('Daily Cache — Desktop', () => {
  test.beforeEach(async ({ page }) => {
    await unlockWithDefaults(page);
    await page.setViewportSize(DESKTOP);
    await page.goto('/');
    await page.waitForLoadState('networkidle');
    await page.waitForTimeout(500);
  });

  test('entry button visible in Desktop Sidebar', async ({ page }) => {
    const btn = page.locator('.desktop-sidebar').getByRole('button', { name: '每日緩存' });
    await expect(btn).toBeVisible({ timeout: 5000 });
  });

  test('opens window with exactly one instance', async ({ page }) => {
    await openCacheWindow(page);
    expect(await getCacheWindowCount(page)).toBe(1);
    const dialog = page.locator('[data-testid="daily-cache-window"]');
    await expect(dialog).toHaveAttribute('role', 'dialog');
  });

  test('closes with Esc key', async ({ page }) => {
    await openCacheWindow(page);
    await page.keyboard.press('Escape');
    await expect(page.locator('[data-testid="daily-cache-window"]')).not.toBeVisible({ timeout: 3000 });
  });

  test('closes with X button', async ({ page }) => {
    await openCacheWindow(page);
    await closeCacheWindow(page);
    expect(await getCacheWindowCount(page)).toBe(0);
  });

  test('shows scanning then empty (no stale data)', async ({ page }) => {
    await openCacheWindow(page);
    await expect(page.locator('.dc-progress-text')).toBeVisible({ timeout: 3000 });
    await expect(page.locator('.dc-result-title', { hasText: '今天已經很乾淨' })).toBeVisible({ timeout: 5000 });
  });

  test('shows ready with categories when stale data exists', async ({ page }) => {
    seedExpiredCache(page);
    await openCacheWindow(page);
    await expect(page.locator('.dc-progress-text')).toBeVisible({ timeout: 3000 });
    await expect(page.locator('.dc-summary-value')).toBeVisible({ timeout: 5000 });
    await expect(page.locator('.dc-summary-tag')).toHaveText(/可安全釋放|估計可釋放/);
    const rows = page.locator('.dc-cat-row');
    await expect(rows).toHaveCount(2); // caches API empty in test env, only localStorage providers find data
    await expect(rows.nth(0).locator('.dc-cat-label')).toContainText('過期 metadata');
    await expect(rows.nth(1).locator('.dc-cat-label')).toContainText('臨時預覽');
  });

  test('shows success after clean', async ({ page }) => {
    seedExpiredCache(page);
    await openCacheWindow(page);
    await expect(page.locator('.dc-summary-value')).toBeVisible({ timeout: 5000 });
    await page.locator('.dc-footer-btn').click();
    await expect(page.locator('.dc-result-title', { hasText: '整理完成' })).toBeVisible({ timeout: 5000 });
    await expect(page.locator('.dc-result-sub', { hasText: '已釋放' })).toBeVisible();
  });

  test('safety text always visible in footer', async ({ page }) => {
    await openCacheWindow(page);
    const safety = page.locator('.dc-footer-safety-text');
    await expect(safety).toBeVisible({ timeout: 5000 });
    await expect(safety).toHaveText('不會刪除聊天、記憶、手記、原始圖片或音訊');
  });

  test('traffic light close button exists', async ({ page }) => {
    await openCacheWindow(page);
    const closeBtn = page.locator('.dc-traffic-btn--close');
    await expect(closeBtn).toBeVisible();
    await expect(closeBtn).toHaveAttribute('aria-label', '關閉');
    await expect(closeBtn).toHaveAttribute('tabIndex', '0');
  });

  test('no minimize or maximize buttons', async ({ page }) => {
    await openCacheWindow(page);
    await expect(page.locator('.dc-traffic-btn--minimize')).toHaveCount(0);
    await expect(page.locator('.dc-traffic-btn--maximize')).toHaveCount(0);
  });

  test('footer button text changes with state', async ({ page }) => {
    seedExpiredCache(page);
    await openCacheWindow(page);
    await expect(page.locator('.dc-footer-btn')).toHaveText('立即整理', { timeout: 5000 });
    await page.locator('.dc-footer-btn').click();
    await expect(page.locator('.dc-footer-btn')).toHaveText('完成', { timeout: 5000 });
  });

  test('dark theme switch works', async ({ page }) => {
    await openCacheWindow(page);
    const themeBtn = page.locator('.home-theme-toggle').first();
    if (await themeBtn.isVisible()) {
      await themeBtn.click();
      await page.waitForTimeout(300);
    }
    await expect(page.locator('[data-testid="daily-cache-window"]')).toBeVisible();
    await closeCacheWindow(page);
  });

  test('no horizontal overflow', async ({ page }) => {
    await openCacheWindow(page);
    expect(await checkHorizontalOverflow(page)).toBe(false);
  });

  test('only one window instance on route change', async ({ page }) => {
    await openCacheWindow(page);
    expect(await getCacheWindowCount(page)).toBe(1);
    await page.goto('/chat');
    await page.waitForLoadState('networkidle');
    expect(await getCacheWindowCount(page)).toBe(0);
  });

  test('invalid stored position falls back to safe position', async ({ page }) => {
    await page.evaluate(() => {
      localStorage.setItem('lunartide_daily_cache_window', JSON.stringify({ layoutVersion: 'daily_cache_win_v3', x: -9999, y: -9999, width: 380, height: 500, isMaximized: false }));
    });
    await page.reload();
    await page.waitForLoadState('networkidle');
    await page.waitForTimeout(500);
    await openCacheWindow(page);
    const box = await page.locator('[data-testid="daily-cache-window"]').boundingBox();
    expect(box).not.toBeNull();
    if (box) {
      expect(box.x).toBeGreaterThanOrEqual(0);
      expect(box.y).toBeGreaterThanOrEqual(0);
    }
  });
});

/* ── Mobile ── */
test.describe('Daily Cache — Mobile 390px', () => {
  test.beforeEach(async ({ page }) => {
    await unlockWithDefaults(page);
    await page.setViewportSize(MOBILE);
    await page.goto('/');
    await page.waitForLoadState('networkidle');
    await page.waitForTimeout(500);
  });

  test('mobile toolbar entry visible', async ({ page }) => {
    const toolbar = page.locator('.home-mobile-toolbar');
    await expect(toolbar).toBeVisible({ timeout: 5000 });
    const btn = toolbar.locator('button[aria-label="每日緩存"]');
    await expect(btn).toBeVisible();
  });

  test('opens bottom sheet', async ({ page }) => {
    const btn = page.locator('.home-mobile-toolbar button[aria-label="每日緩存"]');
    await btn.click();
    const dialog = page.locator('[data-testid="daily-cache-window"]');
    await expect(dialog).toBeVisible({ timeout: 5000 });
    await expect(dialog).toHaveClass(/dc-window--mobile/);
    await expect(dialog.locator('.dc-traffic')).not.toBeVisible();
  });

  test('bottom sheet closes with X', async ({ page }) => {
    const btn = page.locator('.home-mobile-toolbar button[aria-label="每日緩存"]');
    await btn.click();
    await expect(page.locator('[data-testid="daily-cache-window"]')).toBeVisible({ timeout: 5000 });
    await closeCacheWindow(page);
  });

  test('no horizontal overflow on mobile', async ({ page }) => {
    const btn = page.locator('.home-mobile-toolbar button[aria-label="每日緩存"]');
    await btn.click();
    await expect(page.locator('[data-testid="daily-cache-window"]')).toBeVisible({ timeout: 5000 });
    expect(await checkHorizontalOverflow(page)).toBe(false);
  });

  test('empty state on mobile when no stale data', async ({ page }) => {
    const btn = page.locator('.home-mobile-toolbar button[aria-label="每日緩存"]');
    await btn.click();
    await expect(page.locator('[data-testid="daily-cache-window"]')).toBeVisible({ timeout: 5000 });
    await expect(page.locator('.dc-result-title', { hasText: '今天已經很乾淨' })).toBeVisible({ timeout: 5000 });
  });

  test('ready state with seed data on mobile', async ({ page }) => {
    seedExpiredCache(page);
    const btn = page.locator('.home-mobile-toolbar button[aria-label="每日緩存"]');
    await btn.click();
    await expect(page.locator('[data-testid="daily-cache-window"]')).toBeVisible({ timeout: 5000 });
    await expect(page.locator('.dc-summary-value')).toBeVisible({ timeout: 5000 });
  });
});

/* ── Error Budget ── */
test.describe('Daily Cache — Error Budget', () => {
  test('zero console.error and pageerror during full flow', async ({ page }) => {
    const { consoleErrors, pageErrors } = collectErrors(page);
    await unlockWithDefaults(page);
    await page.setViewportSize(DESKTOP);
    await page.goto('/');
    await page.waitForLoadState('networkidle');
    await page.waitForTimeout(500);

    // Open with seed data
    seedExpiredCache(page);
    await openCacheWindow(page);
    await expect(page.locator('.dc-summary-value').or(page.locator('.dc-progress-text'))).toBeVisible({ timeout: 5000 });

    await closeCacheWindow(page);

    // Mobile
    await page.setViewportSize(MOBILE);
    await page.goto('/');
    await page.waitForLoadState('networkidle');
    await page.waitForTimeout(500);
    const mobileBtn = page.locator('.home-mobile-toolbar button[aria-label="每日緩存"]');
    if (await mobileBtn.isVisible()) {
      await mobileBtn.click();
      await expect(page.locator('[data-testid="daily-cache-window"]')).toBeVisible({ timeout: 5000 });
      await closeCacheWindow(page);
    }

    expect(consoleErrors).toEqual([]);
    expect(pageErrors).toEqual([]);
  });
});
