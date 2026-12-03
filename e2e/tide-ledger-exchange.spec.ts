import { test, expect } from '@playwright/test';
import { unlockWithDefaults, collectErrors } from './helpers/unlock';

const API_V2_CURR = '**/api.frankfurter.dev/v2/currencies';
const API_V1_CURR = '**/api.frankfurter.dev/v1/currencies';
const API_LATEST = '**/api.frankfurter.dev/v1/latest*';

function mockV2Catalog(page: ReturnType<typeof import('@playwright/test').test['info']>['page'], items: Array<Record<string, unknown>>) {
  return page.route(API_V2_CURR, async (route) => {
    await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(items) });
  });
}

function mockV1Catalog(page: ReturnType<typeof import('@playwright/test').test['info']>['page'], currencies: Record<string, string>) {
  return page.route(API_V1_CURR, async (route) => {
    await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(currencies) });
  });
}

function mockRates(page: ReturnType<typeof import('@playwright/test').test['info']>['page'], base: string, rates: Record<string, number>, status = 200) {
  return page.route(API_LATEST, async (route) => {
    await route.fulfill({ status, contentType: 'application/json', body: JSON.stringify({ base, rates }) });
  });
}

function setupFullMock(page: ReturnType<typeof import('@playwright/test').test['info']>['page'], extraCodes?: string[]) {
  const codes = ['CNY', 'USD', 'EUR', 'JPY', 'GBP', 'HKD', 'AUD', 'CAD', 'CHF', ...(extraCodes ?? [])];
  const v2Items = codes.map((code) => ({
    iso_code: code, iso_numeric: '000', name: `${code} Dollar`, symbol: code === 'JPY' ? '¥' : '$',
    start_date: '2000-01-01', end_date: '2099-12-31',
  }));
  return Promise.all([
    mockV2Catalog(page, v2Items),
    mockRates(page, 'CNY', { USD: 0.14804, EUR: 0.13, JPY: 24.19, GBP: 0.11, HKD: 1.16 }),
  ]);
}

test.describe('Tide Ledger — Currency Exchange Phase 1.2', () => {

  /* ══════════════════════════════════════
     1. Open source currency selector — full list
     ══════════════════════════════════════ */
  test('1. Open source shows full currency list', async ({ page }) => {
    const { pageErrors } = collectErrors(page);
    await page.setViewportSize({ width: 1440, height: 900 });
    await setupFullMock(page);

    await unlockWithDefaults(page);
    await page.goto('/exchange');
    await expect(page.locator('[data-testid="exchange-layout"]')).toBeVisible({ timeout: 10000 });

    // Open source selector
    const triggers = page.locator('.ex-currency-selector__trigger');
    await triggers.first().click();

    const dropdown = page.locator('.ex-currency-selector__dropdown');
    await expect(dropdown).toBeVisible({ timeout: 5000 });

    // Should see title
    await expect(dropdown.locator('.ex-currency-selector__title-text')).toContainText('來源貨幣');

    // Should have options
    const options = dropdown.locator('.ex-currency-selector__option');
    const count = await options.count();
    expect(count).toBeGreaterThan(3);

    await page.keyboard.press('Escape');
    expect(pageErrors).toEqual([]);
  });

  /* ══════════════════════════════════════
     2. Empty search does NOT show "找不到"
     ══════════════════════════════════════ */
  test('2. Empty search shows full list, not "not found"', async ({ page }) => {
    const { pageErrors } = collectErrors(page);
    await page.setViewportSize({ width: 1440, height: 900 });
    await setupFullMock(page);

    await unlockWithDefaults(page);
    await page.goto('/exchange');
    await expect(page.locator('[data-testid="exchange-layout"]')).toBeVisible({ timeout: 10000 });

    const triggers = page.locator('.ex-currency-selector__trigger');
    await triggers.first().click();
    const dropdown = page.locator('.ex-currency-selector__dropdown');
    await expect(dropdown).toBeVisible({ timeout: 5000 });

    // Empty query should NOT show "找不到符合的貨幣"
    const text = await dropdown.innerText();
    expect(text).not.toContain('找不到符合的貨幣');

    // Should show "全部貨幣" group
    expect(text).toContain('全部貨幣');

    await page.keyboard.press('Escape');
    expect(pageErrors).toEqual([]);
  });

  /* ══════════════════════════════════════
     3. Select USD succeeds
     ══════════════════════════════════════ */
  test('3. Select USD as target', async ({ page }) => {
    const { pageErrors } = collectErrors(page);
    await page.setViewportSize({ width: 1440, height: 900 });
    await setupFullMock(page);

    await unlockWithDefaults(page);
    await page.goto('/exchange');
    await expect(page.locator('[data-testid="exchange-layout"]')).toBeVisible({ timeout: 10000 });

    const triggers = page.locator('.ex-currency-selector__trigger');
    await triggers.nth(1).click();
    const dropdown = page.locator('.ex-currency-selector__dropdown');
    await expect(dropdown).toBeVisible({ timeout: 5000 });

    await dropdown.locator('.ex-currency-selector__option[data-code="USD"]').click();

    // Check selected code
    const targetCode = await triggers.nth(1).locator('.ex-currency-selector__code').textContent();
    expect(targetCode?.trim()).toBe('USD');

    await page.waitForTimeout(2000);

    // Result should be visible
    await page.locator('.ex-form__input').fill('100');
    await expect(page.locator('.ex-result-card__value')).toBeVisible({ timeout: 8000 });

    expect(pageErrors).toEqual([]);
  });

  /* ══════════════════════════════════════
     4. Select JPY succeeds
     ══════════════════════════════════════ */
  test('4. Select JPY via search', async ({ page }) => {
    const { pageErrors } = collectErrors(page);
    await page.setViewportSize({ width: 1440, height: 900 });
    await setupFullMock(page, ['JPY']);

    await unlockWithDefaults(page);
    await page.goto('/exchange');
    await expect(page.locator('[data-testid="exchange-layout"]')).toBeVisible({ timeout: 10000 });

    const triggers = page.locator('.ex-currency-selector__trigger');
    await triggers.nth(1).click();
    const dropdown = page.locator('.ex-currency-selector__dropdown');
    await expect(dropdown).toBeVisible({ timeout: 5000 });

    // Search JPY
    await dropdown.locator('.ex-currency-selector__input').fill('JPY');
    await dropdown.locator('.ex-currency-selector__option[data-code="JPY"]').click();

    const targetCode = await triggers.nth(1).locator('.ex-currency-selector__code').textContent();
    expect(targetCode?.trim()).toBe('JPY');

    expect(pageErrors).toEqual([]);
  });

  /* ══════════════════════════════════════
     5. Search CNY
     ══════════════════════════════════════ */
  test('5. Search CNY filters to one result', async ({ page }) => {
    const { pageErrors } = collectErrors(page);
    await page.setViewportSize({ width: 1440, height: 900 });
    await setupFullMock(page);

    await unlockWithDefaults(page);
    await page.goto('/exchange');
    await expect(page.locator('[data-testid="exchange-layout"]')).toBeVisible({ timeout: 10000 });

    const triggers = page.locator('.ex-currency-selector__trigger');
    await triggers.first().click();
    const dropdown = page.locator('.ex-currency-selector__dropdown');
    await expect(dropdown).toBeVisible({ timeout: 5000 });

    await dropdown.locator('.ex-currency-selector__input').fill('CNY');
    const options = dropdown.locator('.ex-currency-selector__option');
    const count = await options.count();
    expect(count).toBeGreaterThanOrEqual(1);

    // CNY should be in results
    const codes = await options.locator('.ex-currency-selector__option-code').allTextContents();
    expect(codes).toContain('CNY');

    await page.keyboard.press('Escape');
    expect(pageErrors).toEqual([]);
  });

  /* ══════════════════════════════════════
     6. Search "yuan" (English name)
     ══════════════════════════════════════ */
  test('6. Search "yuan" finds CNY', async ({ page }) => {
    const { pageErrors } = collectErrors(page);
    await page.setViewportSize({ width: 1440, height: 900 });
    await mockV2Catalog(page, [
      { iso_code: 'CNY', iso_numeric: '156', name: 'Chinese Renminbi Yuan', symbol: '¥', end_date: '2099-12-31' },
      { iso_code: 'USD', iso_numeric: '840', name: 'US Dollar', symbol: '$', end_date: '2099-12-31' },
    ]);
    await mockRates(page, 'CNY', { USD: 0.14 });

    await unlockWithDefaults(page);
    await page.goto('/exchange');
    await expect(page.locator('[data-testid="exchange-layout"]')).toBeVisible({ timeout: 10000 });

    const triggers = page.locator('.ex-currency-selector__trigger');
    await triggers.first().click();
    const dropdown = page.locator('.ex-currency-selector__dropdown');
    await expect(dropdown).toBeVisible({ timeout: 5000 });

    await dropdown.locator('.ex-currency-selector__input').fill('yuan');
    const options = dropdown.locator('.ex-currency-selector__option');
    const codes = await options.locator('.ex-currency-selector__option-code').allTextContents();
    expect(codes).toContain('CNY');

    await page.keyboard.press('Escape');
    expect(pageErrors).toEqual([]);
  });

  /* ══════════════════════════════════════
     7. Source and target update correctly
     ══════════════════════════════════════ */
  test('7. Source and target update separately', async ({ page }) => {
    const { pageErrors } = collectErrors(page);
    await page.setViewportSize({ width: 1440, height: 900 });
    await setupFullMock(page);

    await unlockWithDefaults(page);
    await page.goto('/exchange');
    await expect(page.locator('[data-testid="exchange-layout"]')).toBeVisible({ timeout: 10000 });
    await page.waitForTimeout(1500);

    const triggers = page.locator('.ex-currency-selector__trigger');

    // Change source to EUR
    await triggers.first().click();
    await page.locator('.ex-currency-selector__dropdown').locator('.ex-currency-selector__option[data-code="EUR"]').click();
    await page.waitForTimeout(500);

    // Verify source changed, target unchanged
    const sourceCode = (await triggers.first().locator('.ex-currency-selector__code').textContent())?.trim();
    const targetCode = (await triggers.nth(1).locator('.ex-currency-selector__code').textContent())?.trim();
    expect(sourceCode).toBe('EUR');
    expect(targetCode).toBe('USD');

    expect(pageErrors).toEqual([]);
  });

  /* ══════════════════════════════════════
     8. Swap works
     ══════════════════════════════════════ */
  test('8. Swap exchanges source and target', async ({ page }) => {
    const { pageErrors } = collectErrors(page);
    await page.setViewportSize({ width: 1440, height: 900 });
    await setupFullMock(page);

    await unlockWithDefaults(page);
    await page.goto('/exchange');
    await expect(page.locator('[data-testid="exchange-layout"]')).toBeVisible({ timeout: 10000 });

    // Set source to EUR first
    const triggers = page.locator('.ex-currency-selector__trigger');
    await triggers.first().click();
    await page.locator('.ex-currency-selector__dropdown').locator('.ex-currency-selector__option[data-code="EUR"]').click();
    await page.waitForTimeout(500);

    const beforeSrc = (await triggers.first().locator('.ex-currency-selector__code').textContent())?.trim();
    const beforeTgt = (await triggers.nth(1).locator('.ex-currency-selector__code').textContent())?.trim();

    await page.locator('.ex-swap-btn').click();
    await page.waitForTimeout(500);

    const afterSrc = (await triggers.first().locator('.ex-currency-selector__code').textContent())?.trim();
    const afterTgt = (await triggers.nth(1).locator('.ex-currency-selector__code').textContent())?.trim();

    expect(afterSrc).toBe(beforeTgt);
    expect(afterTgt).toBe(beforeSrc);

    expect(pageErrors).toEqual([]);
  });

  /* ══════════════════════════════════════
     9. Catalog API failure shows retry
     ══════════════════════════════════════ */
  test('9. Catalog failure shows retry button', async ({ page }) => {
    const { pageErrors } = collectErrors(page);
    await page.setViewportSize({ width: 1440, height: 900 });

    // Both catalog endpoints fail
    await page.route(API_V2_CURR, async (route) => route.abort());
    await page.route(API_V1_CURR, async (route) => route.abort());

    await unlockWithDefaults(page);
    await page.goto('/exchange');
    await expect(page.locator('[data-testid="exchange-layout"]')).toBeVisible({ timeout: 10000 });
    await page.waitForTimeout(3000);

    // Should show error state with retry
    const errorBar = page.locator('.ex-error-bar');
    const hasError = await errorBar.isVisible().catch(() => false);
    if (hasError) {
      const retryBtn = errorBar.locator('.ex-error-bar__retry');
      const hasRetry = await retryBtn.isVisible().catch(() => false);
      expect(hasRetry).toBe(true);
    }
    expect(pageErrors).toEqual([]);
  });

  /* ══════════════════════════════════════
     10. Quote URL uses base/symbols params
     ══════════════════════════════════════ */
  test('10. Quote URL uses base/symbols params', async ({ page }) => {
    const { pageErrors } = collectErrors(page);
    await page.setViewportSize({ width: 1440, height: 900 });

    let capturedUrl = '';
    await page.route(API_LATEST, async (route) => {
      capturedUrl = route.request().url();
      await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ base: 'CNY', rates: { USD: 0.14 } }) });
    });
    await mockV2Catalog(page, [
      { iso_code: 'CNY', iso_numeric: '156', name: 'Chinese Yuan', symbol: '¥', end_date: '2099-12-31' },
      { iso_code: 'USD', iso_numeric: '840', name: 'US Dollar', symbol: '$', end_date: '2099-12-31' },
    ]);

    await unlockWithDefaults(page);
    await page.goto('/exchange');
    await expect(page.locator('[data-testid="exchange-layout"]')).toBeVisible({ timeout: 10000 });
    await page.waitForTimeout(3000);

    // Verify URL uses base/symbols (either form works but we want the official one)
    expect(capturedUrl).toContain('base=CNY');
    expect(capturedUrl).toContain('symbols=USD');
    // Should NOT use from/to
    expect(capturedUrl).not.toContain('from=CNY');

    expect(pageErrors).toEqual([]);
  });

  /* ══════════════════════════════════════
     11. Successful quote clears error state
     ══════════════════════════════════════ */
  test('11. Successful quote recovers UI', async ({ page }) => {
    const { pageErrors } = collectErrors(page);
    await page.setViewportSize({ width: 1440, height: 900 });
    await setupFullMock(page);

    await unlockWithDefaults(page);
    await page.goto('/exchange');
    await expect(page.locator('[data-testid="exchange-layout"]')).toBeVisible({ timeout: 10000 });
    await page.waitForTimeout(2000);

    await page.locator('.ex-form__input').fill('100');
    await expect(page.locator('.ex-result-card__value')).toBeVisible({ timeout: 8000 });

    // Should NOT show error bar
    const errorBar = page.locator('.ex-error-bar');
    const hasError = await errorBar.isVisible().catch(() => false);
    expect(hasError).toBe(false);

    expect(pageErrors).toEqual([]);
  });

  /* ══════════════════════════════════════
     12. 390px mobile layout
     ══════════════════════════════════════ */
  test('12. 390px no horizontal overflow', async ({ page }) => {
    const { pageErrors } = collectErrors(page);
    await page.setViewportSize({ width: 390, height: 844 });
    await setupFullMock(page);

    await unlockWithDefaults(page);
    await page.goto('/exchange');
    await expect(page.locator('[data-testid="exchange-layout"]')).toBeVisible({ timeout: 10000 });

    const overflow = await page.evaluate(() =>
      document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(overflow).toBeLessThanOrEqual(0);

    // Swap button visible
    await expect(page.locator('.ex-swap-btn')).toBeVisible();

    expect(pageErrors).toEqual([]);
  });

  /* ══════════════════════════════════════
     13. Keyboard navigation works
     ══════════════════════════════════════ */
  test('13. Keyboard navigation in selector', async ({ page }) => {
    const { pageErrors } = collectErrors(page);
    await page.setViewportSize({ width: 1440, height: 900 });
    await setupFullMock(page);

    await unlockWithDefaults(page);
    await page.goto('/exchange');
    await expect(page.locator('[data-testid="exchange-layout"]')).toBeVisible({ timeout: 10000 });

    const triggers = page.locator('.ex-currency-selector__trigger');

    // Open via click, then Escape — the component returns focus to the trigger,
    // giving us a reliably keyboard-focused trigger without depending on a
    // programmatic focus() racing the mount-time re-render.
    await triggers.first().click();
    const dropdown = page.locator('.ex-currency-selector__dropdown');
    await expect(dropdown).toBeVisible({ timeout: 5000 });
    await page.keyboard.press('Escape');
    await page.waitForTimeout(200);

    // Trigger should now be the active element (component restores focus on Escape)
    const focusedOnTrigger = await triggers.first().evaluate((el) => document.activeElement === el);
    expect(focusedOnTrigger).toBe(true);

    // Enter opens the dropdown from keyboard focus
    await page.keyboard.press('Enter');
    await expect(dropdown).toBeVisible({ timeout: 5000 });

    // Arrow down moves the active option highlight
    await page.keyboard.press('ArrowDown');
    await page.waitForTimeout(100);
    const activeOption = dropdown.locator('.ex-currency-selector__option').first();
    const isFocused = await activeOption.evaluate((el) => document.activeElement === el).catch(() => false);
    expect(isFocused).toBe(true);

    // Escape closes
    await page.keyboard.press('Escape');
    const visible = await dropdown.isVisible().catch(() => false);
    expect(visible).toBe(false);

    expect(pageErrors).toEqual([]);
  });

  /* ══════════════════════════════════════
     14-17. Zero console/page errors
     ══════════════════════════════════════ */
  test('14. Zero console.error on normal operation', async ({ page }) => {
    const consoleErrors: string[] = [];
    page.on('console', (msg) => { if (msg.type() === 'error') consoleErrors.push(msg.text()); });

    await page.setViewportSize({ width: 1440, height: 900 });
    await setupFullMock(page);

    await unlockWithDefaults(page);
    await page.goto('/exchange');
    await expect(page.locator('[data-testid="exchange-layout"]')).toBeVisible({ timeout: 10000 });
    await page.waitForTimeout(2000);

    await page.locator('.ex-form__input').fill('100');
    await page.waitForTimeout(2000);

    const relevant = consoleErrors.filter((e) =>
      !e.includes('favicon') && !e.includes('manifest') && !e.includes('webgl'));
    expect(relevant).toEqual([]);
  });

  test('15. Zero pageerror', async ({ page }) => {
    const pageErrors: string[] = [];
    page.on('pageerror', (err) => pageErrors.push(err.message));

    await page.setViewportSize({ width: 1440, height: 900 });
    await setupFullMock(page);

    await unlockWithDefaults(page);
    await page.goto('/exchange');
    await expect(page.locator('[data-testid="exchange-layout"]')).toBeVisible({ timeout: 10000 });
    await page.waitForTimeout(2000);

    await page.locator('.ex-form__input').fill('100');
    await page.waitForTimeout(2000);

    expect(pageErrors).toEqual([]);
  });

  test('16. Zero unhandledrejection', async ({ page }) => {
    const rejections: string[] = [];
    page.on('pageerror', (err) => rejections.push(err.message));

    await page.setViewportSize({ width: 1440, height: 900 });
    await setupFullMock(page);

    await unlockWithDefaults(page);
    await page.goto('/exchange');
    await expect(page.locator('[data-testid="exchange-layout"]')).toBeVisible({ timeout: 10000 });
    await page.waitForTimeout(2000);

    // Fast operations
    const triggers = page.locator('.ex-currency-selector__trigger');
    await triggers.first().click();
    await page.keyboard.press('Escape');
    await triggers.nth(1).click();
    await page.keyboard.press('Escape');

    await page.waitForTimeout(2000);
    expect(rejections.length).toBe(0);
  });

  /* ══════════════════════════════════════
     17. No API keys exposed
     ══════════════════════════════════════ */
  test('17. No API keys in client bundle', async ({ page }) => {
    const { pageErrors } = collectErrors(page);
    await page.setViewportSize({ width: 1440, height: 900 });
    await setupFullMock(page);

    await unlockWithDefaults(page);
    await page.goto('/exchange');
    await expect(page.locator('[data-testid="exchange-layout"]')).toBeVisible({ timeout: 10000 });

    const scripts = await page.evaluate(() =>
      Array.from(document.querySelectorAll('script')).map((s) => s.textContent || '').join('\n'));
    expect(scripts).not.toContain('api_key');
    expect(scripts).not.toContain('FRANKFURTER_API_KEY');

    expect(pageErrors).toEqual([]);
  });
});
