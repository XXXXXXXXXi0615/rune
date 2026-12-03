import { test, expect, type Page } from '@playwright/test';
import { unlockWithDefaults, collectErrors } from './helpers/unlock';

/**
 * Exchange utility runtime closure (ex-Tide Ledger Phase 2, tests 8–16).
 *
 * Phase C moved Exchange to the standalone `/exchange` utility and Phase D retired the
 * Tide Ledger shell, so this suite keeps only the exchange runtime contract. The helper
 * and locator contracts are unchanged from the Phase C rewrite (canonical v2 catalog,
 * `lunartide_exchange_rates_v2` v3). See docs/reports/life-utility-phase-c-exchange-extraction.md
 * and docs/reports/life-utility-phase-d-moondew-rehome.md.
 */

/* ── Exchange utility (Phase C: standalone /exchange route) ──
   The catalog endpoint is the v2 array shape and the canonical persistence key is
   `lunartide_exchange_rates_v2` (v3) — the old v1 mocks/keys no longer describe the tool. */

const EXCHANGE_CATALOG_V2 = [
  { iso_code: 'TWD', iso_numeric: '901', name: 'New Taiwan Dollar', symbol: 'NT$', end_date: '2099-12-31' },
  { iso_code: 'CNY', iso_numeric: '156', name: 'Chinese Renminbi Yuan', symbol: '¥', end_date: '2099-12-31' },
  { iso_code: 'USD', iso_numeric: '840', name: 'US Dollar', symbol: '$', end_date: '2099-12-31' },
  { iso_code: 'EUR', iso_numeric: '978', name: 'Euro', symbol: '€', end_date: '2099-12-31' },
  { iso_code: 'JPY', iso_numeric: '392', name: 'Japanese Yen', symbol: '¥', end_date: '2099-12-31' },
];

async function mockExchangeApi(page: Page, options: { rates?: Record<string, number>; status?: number } = {}) {
  await page.route('**/api.frankfurter.dev/v2/currencies**', (route) => route.fulfill({
    status: 200, contentType: 'application/json', body: JSON.stringify(EXCHANGE_CATALOG_V2),
  }));
  await page.route('**/api.frankfurter.dev/v1/**', (route) => route.fulfill({
    status: options.status ?? 200, contentType: 'application/json',
    body: JSON.stringify({ base: 'CNY', date: '2026-09-15', rates: options.rates ?? { USD: 0.14, EUR: 0.13, JPY: 20.5, TWD: 4.5 } }),
  }));
}

async function openExchange(page: Page) {
  await page.goto('/exchange', { waitUntil: 'commit' });
  await expect(page.getByTestId('exchange-layout')).toBeVisible({ timeout: 15_000 });
}


test.describe('Exchange utility — runtime closure', () => {
  /* ── Exchange tests (Phase C: standalone /exchange utility) ── */
  test('8. Exchange makes a real fetch request (success)', async ({ page }) => {
    const { consoleErrors, pageErrors } = collectErrors(page);
    await page.setViewportSize({ width: 1440, height: 900 });
    await unlockWithDefaults(page);
    await mockExchangeApi(page);

    await openExchange(page);
    await expect(page.locator('.ex-result-card__value')).not.toHaveText('—', { timeout: 10_000 });
    await expect(page.locator('.ex-error-bar')).toHaveCount(0);
    await expect(page.locator('.ex-result-card__rate')).toContainText('1 CNY = 0.1400 USD');

    expect(pageErrors).toEqual([]);
    expect(consoleErrors).toEqual([]);
  });

  test('9. Expired cache still renders with a safe offline hint', async ({ page }) => {
    const { consoleErrors, pageErrors } = collectErrors(page);
    await page.setViewportSize({ width: 1440, height: 900 });
    await unlockWithDefaults(page);

    // Canonical cache key (v2, version 3) with an expired snapshot (older than the 24h window).
    await page.addInitScript(() => {
      localStorage.setItem('lunartide_exchange_rates_v2', JSON.stringify({
        version: 3,
        state: {
          snapshot: { base: 'CNY', rates: { USD: 0.14 }, fetchedAt: Date.now() - 30 * 3600_000, rateUpdatedAt: Date.now() - 30 * 3600_000, providerId: 'frankfurter' },
          lastQuote: null,
          currencies: [
            { code: 'CNY', displayName: '人民幣', symbol: '¥', decimalDigits: 2 },
            { code: 'USD', displayName: '美元', symbol: '$', decimalDigits: 2 },
          ],
          catalogItems: [{ code: 'CNY', name: 'Chinese Renminbi Yuan', symbol: '¥' }, { code: 'USD', name: 'US Dollar', symbol: '$' }],
          catalogFetchedAt: Date.now(),
          favoriteIds: [], recentIds: [], lastUsedSourceCurrency: 'CNY',
        },
      }));
    });
    await page.route('**/api.frankfurter.dev/**', (route) => route.abort());

    await openExchange(page);
    // The cached rate still renders (no blank utility) …
    await expect(page.locator('.ex-result-card__value')).not.toHaveText('—', { timeout: 10_000 });
    // … alongside exactly one safe error bar that names the cache, never raw fetch text.
    const alert = page.locator('.ex-error-bar');
    await expect(alert).toHaveCount(1);
    await expect(alert.locator('.ex-error-bar__stale')).toContainText('快取');
    const text = await page.getByTestId('exchange-layout').innerText();
    expect(text).not.toContain('Failed to fetch');
    expect(text).not.toContain('TypeError');

    expect(pageErrors).toEqual([]);
    expect(consoleErrors.filter((line) => !/ERR_(FAILED|CONNECTION_CLOSED|RESET|REFUSED)|Failed to load resource/.test(line))).toEqual([]);
  });

  test('10. Offline/no-cache shows clean error (not raw fetch text)', async ({ page }) => {
    const { pageErrors } = collectErrors(page);
    await page.setViewportSize({ width: 1440, height: 900 });
    await unlockWithDefaults(page);

    await page.addInitScript(() => { localStorage.removeItem('lunartide_exchange_rates_v2'); });
    // Block every provider call.
    await page.route('**/api.frankfurter.dev/**', (route) => route.abort());

    await openExchange(page);
    const alert = page.locator('.ex-error-bar');
    await expect(alert.first()).toBeVisible({ timeout: 10_000 });
    const text = await page.getByTestId('exchange-layout').innerText();
    expect(text).not.toContain('Failed to fetch');
    expect(text).not.toContain('TypeError');
    expect(text).toContain('無法載入貨幣清單');

    expect(pageErrors).toEqual([]);
  });

  test('11. Exchange stays usable even without API (currency editing)', async ({ page }) => {
    const { pageErrors } = collectErrors(page);
    await page.setViewportSize({ width: 1440, height: 900 });
    await unlockWithDefaults(page);

    await page.addInitScript(() => { localStorage.removeItem('lunartide_exchange_rates_v2'); });
    await page.route('**/api.frankfurter.dev/**', (route) => route.abort());

    await openExchange(page);

    // Currency selectors should still be usable (even without rates)
    const triggers = page.locator('.ex-currency-selector__trigger');
    await expect(triggers.first()).toBeVisible();

    // Amount input should be usable
    const amountInput = page.locator('.ex-form__input').first();
    await expect(amountInput).toBeVisible();
    await amountInput.fill('100');

    expect(pageErrors).toEqual([]);
  });

  test('12. Error count never exceeds 1', async ({ page }) => {
    const { pageErrors } = collectErrors(page);
    await page.setViewportSize({ width: 1440, height: 900 });
    await unlockWithDefaults(page);

    await page.addInitScript(() => { localStorage.removeItem('lunartide_exchange_rates_v2'); });
    await page.route('**/api.frankfurter.dev/**', (route) => route.abort());

    await openExchange(page);
    await expect(page.locator('.ex-error-bar').first()).toBeVisible({ timeout: 10_000 });

    // Error banners should NOT be duplicated
    const count = await page.locator('.ex-error-bar').count();
    expect(count).toBeLessThanOrEqual(1);

    expect(pageErrors).toEqual([]);
  });

  test('13. Refresh button always visible', async ({ page }) => {
    const { pageErrors } = collectErrors(page);
    await page.setViewportSize({ width: 1440, height: 900 });
    await unlockWithDefaults(page);

    await page.addInitScript(() => { localStorage.removeItem('lunartide_exchange_rates_v2'); });
    await page.route('**/api.frankfurter.dev/**', (route) => route.abort());

    await openExchange(page);

    const refreshBtn = page.locator('button[aria-label="重新整理匯率"]');
    await expect(refreshBtn).toBeVisible();

    expect(pageErrors).toEqual([]);
  });

  test('14. Amount input has no native spinner', async ({ page }) => {
    const { consoleErrors, pageErrors } = collectErrors(page);
    await page.setViewportSize({ width: 1440, height: 900 });
    await unlockWithDefaults(page);
    await mockExchangeApi(page);

    await openExchange(page);

    const input = page.locator('.ex-form__input').first();
    const type = await input.getAttribute('type');
    expect(type).toBe('text'); // Not 'number'

    // Verify inputMode=decimal
    const inputMode = await input.getAttribute('inputMode');
    expect(inputMode).toBe('decimal');

    expect(pageErrors).toEqual([]);
    expect(consoleErrors).toEqual([]);
  });

  test('15. Swap exchanges source and target', async ({ page }) => {
    const { consoleErrors, pageErrors } = collectErrors(page);
    await page.setViewportSize({ width: 1440, height: 900 });
    await unlockWithDefaults(page);
    await mockExchangeApi(page);

    await openExchange(page);

    const codes = page.locator('.ex-currency-selector__code');
    const beforeSource = (await codes.first().textContent())?.trim();
    const beforeTarget = (await codes.nth(1).textContent())?.trim();

    await page.locator('.ex-swap-btn').click();
    await expect.poll(async () => (await codes.first().textContent())?.trim()).toBe(beforeTarget);
    expect((await codes.nth(1).textContent())?.trim()).toBe(beforeSource);

    expect(pageErrors).toEqual([]);
    expect(consoleErrors).toEqual([]);
  });

  test('16. Currency picker search works (alias aware)', async ({ page }) => {
    const { pageErrors } = collectErrors(page);
    await page.setViewportSize({ width: 1440, height: 900 });
    await unlockWithDefaults(page);
    await mockExchangeApi(page);

    await openExchange(page);

    const triggers = page.locator('.ex-currency-selector__trigger');
    expect(await triggers.count()).toBeGreaterThanOrEqual(1);

    // Open target currency selector
    await triggers.last().click();
    const dropdown = page.locator('.ex-currency-selector__dropdown');
    await expect(dropdown).toBeVisible({ timeout: 5000 });

    const input = dropdown.locator('.ex-currency-selector__input');
    await input.fill('JPY');
    const filtered = dropdown.locator('.ex-currency-selector__option');
    expect(await filtered.count()).toBeGreaterThanOrEqual(1);
    expect(await filtered.locator('.ex-currency-selector__option-code').allTextContents()).toContain('JPY');

    // Phase C fix: the English alias map is keyed by lowercase code.
    await input.fill('yuan');
    await expect.poll(async () => filtered.locator('.ex-currency-selector__option-code').allTextContents()).toContain('CNY');

    expect(pageErrors).toEqual([]);
  });
});

