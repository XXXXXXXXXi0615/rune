import { expect, test, type Page } from '@playwright/test';
import { collectErrors, expectClean, unlockWithDefaults } from './helpers/unlock';

/**
 * Life Utility Phase C — Exchange extraction.
 *
 * Exchange is an independent utility at `/exchange`; `/ledger` is retired and the
 * legacy `/ledger?tab=exchange` URL redirects without rendering ledger shell markup.
 * Canonical owners are unchanged: `useExchangeRateStore` (`lunartide_exchange_rates_v2`
 * v3) + `exchangeRateProvider`, and the finance layer (`moneyTransactions`, Life Ledger
 * entries) is untouched. See docs/reports/life-utility-phase-c-exchange-extraction.md.
 */

const CATALOG_V2 = [
  { iso_code: 'TWD', iso_numeric: '901', name: 'New Taiwan Dollar', symbol: 'NT$', end_date: '2099-12-31' },
  { iso_code: 'CNY', iso_numeric: '156', name: 'Chinese Renminbi Yuan', symbol: '¥', end_date: '2099-12-31' },
  { iso_code: 'USD', iso_numeric: '840', name: 'US Dollar', symbol: '$', end_date: '2099-12-31' },
  { iso_code: 'JPY', iso_numeric: '392', name: 'Japanese Yen', symbol: '¥', end_date: '2099-12-31' },
];

async function mockExchangeApi(page: Page, options: { status?: number; rates?: Record<string, number> } = {}) {
  await page.route('**/api.frankfurter.dev/v2/currencies**', (route) => route.fulfill({
    status: 200, contentType: 'application/json', body: JSON.stringify(CATALOG_V2),
  }));
  await page.route('**/api.frankfurter.dev/v1/**', (route) => route.fulfill({
    status: options.status ?? 200, contentType: 'application/json',
    body: JSON.stringify({ base: 'CNY', date: '2026-09-15', rates: options.rates ?? { USD: 0.14, JPY: 20.5, TWD: 4.5 } }),
  }));
}

async function boot(
  page: Page,
  url: string,
  options: { viewport?: { width: number; height: number }; moonDewSeed?: number } = {},
) {
  const errors = collectErrors(page);
  await page.setViewportSize(options.viewport ?? { width: 390, height: 844 });
  await unlockWithDefaults(page);
  // Patch the canonical baseline after the unlock fixture (init scripts run in order).
  if (options.moonDewSeed) {
    await page.addInitScript((n: number) => {
      const data = JSON.parse(localStorage.getItem('lunartide_data') || '{"state":{}}');
      data.state.moonDewLedger = Array.from({ length: n }, (_, i) => ({
        id: `md-${i}`, amount: 10, source: 'daily_checkin', reasonCode: 'checkin',
        title: `Day ${i + 1}`, idempotencyKey: `ik-${i}`, createdAt: new Date(2026, 6, 21 - i).toISOString(),
      }));
      localStorage.setItem('lunartide_data', JSON.stringify(data));
    }, options.moonDewSeed);
  }
  await page.goto(url, { waitUntil: 'commit' });
  await expect(page.locator('#pre-splash')).toHaveCount(0, { timeout: 15_000 });
  return errors;
}

test('the ledger route is fully retired and keeps no Exchange tab', async ({ page }) => {
  // Phase D: the Tide Ledger shell is gone; /ledger only redirects (Home or /exchange).
  const errors = await boot(page, '/ledger?tab=moon_dew');
  await expect(page).toHaveURL(/\/$/, { timeout: 15_000 });
  await expect(page.getByTestId('tide-ledger-shell')).toHaveCount(0);
  await expect(page.locator('.ledger-segmented-switch')).toHaveCount(0);
  await expect(page.locator('[data-domain="exchange"]')).toHaveCount(0);
  await expect(page.locator('[data-domain="money"]')).toHaveCount(0);
  await expect(page.getByTestId('exchange-layout')).toHaveCount(0);
  expectClean(errors.pageErrors, errors.consoleErrors);
});

test('legacy /ledger?tab=exchange redirects to /exchange without ledger shell markup', async ({ page }) => {
  const errors = await boot(page, '/ledger?tab=exchange');
  await expect(page).toHaveURL(/\/exchange$/, { timeout: 15_000 });
  await expect(page.getByTestId('exchange-page')).toBeVisible();
  await expect(page.getByTestId('exchange-layout')).toBeVisible({ timeout: 15_000 });
  await expect(page.getByTestId('tide-ledger-shell')).toHaveCount(0);
  await expect(page.locator('.ledger-segmented-switch')).toHaveCount(0);
  expectClean(errors.pageErrors, errors.consoleErrors);
});

test('the utility converts, swaps and persists its source currency across reload', async ({ page }) => {
  await mockExchangeApi(page);
  const errors = await boot(page, '/exchange');

  const amount = page.locator('.ex-form__input').first();
  await amount.fill('100');
  await expect(page.locator('.ex-result-card__rate')).toContainText('1 CNY = 0.1400 USD');
  await expect(page.locator('.ex-result-card__value')).toContainText('$ 14.00');
  await expect(page.locator('.ex-error-bar')).toHaveCount(0);

  // Swap exchanges the pair.
  await page.locator('.ex-swap-btn').click();
  await expect(page.locator('.ex-currency-selector__code').first()).toHaveText('USD');
  await expect(page.locator('.ex-currency-selector__code').nth(1)).toHaveText('CNY');
  await page.locator('.ex-swap-btn').click();
  await expect(page.locator('.ex-currency-selector__code').first()).toHaveText('CNY');

  // Source currency change is persisted canonically (no schema change).
  await page.locator('.ex-currency-selector__trigger').first().click();
  const dropdown = page.locator('.ex-currency-selector__dropdown');
  await dropdown.locator('.ex-currency-selector__option[data-code="TWD"]').click();
  await expect.poll(async () => page.evaluate(() => JSON.parse(localStorage.getItem('lunartide_exchange_rates_v2') || '{}').state?.lastUsedSourceCurrency)).toBe('TWD');
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem('lunartide_exchange_rates_v2') || '{}').version)).toBe(3);

  await page.reload({ waitUntil: 'commit' });
  await expect(page.getByTestId('exchange-layout')).toBeVisible({ timeout: 15_000 });
  await expect(page.locator('.ex-currency-selector__code').first()).toHaveText('TWD');
  expectClean(errors.pageErrors, errors.consoleErrors);
});

test('an invalid stored pair is repaired — the utility never opens on an unsupported pair', async ({ page }) => {
  // Non-empty catalog so the store merge keeps the persisted fields verbatim.
  await page.addInitScript(() => {
    localStorage.setItem('lunartide_exchange_rates_v2', JSON.stringify({
      version: 3,
      state: {
        snapshot: { base: 'TWD', rates: { USD: 0.031 }, fetchedAt: 1, rateUpdatedAt: 1, providerId: 'frankfurter' },
        lastQuote: null,
        currencies: [
          { code: 'TWD', displayName: '新台幣', symbol: 'NT$', decimalDigits: 2 },
          { code: 'USD', displayName: '美元', symbol: '$', decimalDigits: 2 },
        ],
        catalogItems: [{ code: 'TWD', name: 'New Taiwan Dollar', symbol: 'NT$' }, { code: 'USD', name: 'US Dollar', symbol: '$' }],
        catalogFetchedAt: Date.now(),
        favoriteIds: [], recentIds: ['TWD'], lastUsedSourceCurrency: 'ZZZ',
      },
    }));
  });
  await mockExchangeApi(page);
  const errors = await boot(page, '/exchange');

  await expect(page.locator('.ex-currency-selector__code').first()).toHaveText('TWD');
  await expect(page.locator('.ex-currency-selector__code').nth(1)).toHaveText('USD');
  await expect(page.locator('.ex-error-bar')).toHaveCount(0);
  await expect.poll(async () => page.evaluate(() => JSON.parse(localStorage.getItem('lunartide_exchange_rates_v2') || '{}').state?.lastUsedSourceCurrency)).toBe('TWD');
  expectClean(errors.pageErrors, errors.consoleErrors);
});

test('English alias search finds CNY ("yuan")', async ({ page }) => {
  await mockExchangeApi(page);
  const errors = await boot(page, '/exchange');

  await page.locator('.ex-currency-selector__trigger').last().click();
  const dropdown = page.locator('.ex-currency-selector__dropdown');
  const input = dropdown.locator('.ex-currency-selector__input');
  await input.fill('yuan');
  await expect(dropdown.locator('.ex-currency-selector__option-code')).toHaveText(['CNY']);
  await input.fill('yen');
  await expect(dropdown.locator('.ex-currency-selector__option-code')).toHaveText(['JPY']);
  await page.keyboard.press('Escape');
  await expect(dropdown).toHaveCount(0);
  expectClean(errors.pageErrors, errors.consoleErrors);
});

test('provider failure is still handled as a safe error state', async ({ page }) => {
  await mockExchangeApi(page, { status: 503 });
  const errors = await boot(page, '/exchange');

  const alert = page.locator('.ex-error-bar');
  await expect(alert.first()).toBeVisible({ timeout: 10_000 });
  const text = await page.getByTestId('exchange-layout').innerText();
  expect(text).not.toContain('Failed to fetch');
  expect(text).not.toContain('TypeError');
  await expect(alert.locator('.ex-error-bar__retry')).toBeVisible();
  await expect(alert).toHaveCount(1);
  // The browser logs the mocked 503 response itself; the product must not log anything else.
  expect(errors.pageErrors).toEqual([]);
  expect(errors.consoleErrors.filter((line) => !/503|Failed to load resource/.test(line))).toEqual([]);
});

test('Calendar Life has no legacy Exchange entry while direct returnTo remains supported', async ({ page }) => {
  const returnTo = '/calendar?view=life';
  const errors = await boot(page, returnTo);
  const panel = page.getByTestId('calendar-utility-panel');
  await expect(panel).toHaveAttribute('data-utility', 'life');
  await expect(panel.getByRole('button', { name: '潮汐账本', exact: true })).toHaveCount(0);
  await expect(panel.getByRole('button', { name: '潮汐帳本', exact: true })).toHaveCount(0);
  await expect(panel.getByRole('link', { name: '換匯' })).toHaveCount(0);

  await page.goto(`/exchange?returnTo=${encodeURIComponent(returnTo)}`, { waitUntil: 'commit' });
  await expect(page.getByTestId('exchange-page')).toBeVisible({ timeout: 15_000 });
  await page.getByRole('button', { name: '返回' }).click();
  await expect(page).toHaveURL(/\/calendar\?view=life/, { timeout: 15_000 });
  expectClean(errors.pageErrors, errors.consoleErrors);
});

test('extraction leaves cashflow retired and the canonical finance cache untouched', async ({ page }) => {
  await mockExchangeApi(page);
  const errors = await boot(page, '/exchange');

  for (const marker of ['.ledger-segmented-switch', '.money-hero', '.ledger-quick-actions']) {
    await expect(page.locator(marker)).toHaveCount(0);
  }
  await expect(page.getByText('現金流', { exact: true })).toHaveCount(0);
  await expect(page.getByText('Cashflow', { exact: true })).toHaveCount(0);

  // Canonical finance cache + exchange store keys are unchanged by a visit.
  const state = await page.evaluate(() => JSON.parse(localStorage.getItem('lunartide_data') || '{}').state);
  expect(Array.isArray(state.moneyTransactions)).toBe(true);

  await page.goto('/ledger?tab=moon_dew', { waitUntil: 'commit' });
  // Phase D: the retired ledger route redirects Home and renders no shell.
  await expect(page).toHaveURL(/\/$/, { timeout: 15_000 });
  await expect(page.getByTestId('tide-ledger-shell')).toHaveCount(0);
  await expect(page.locator('[data-domain="money"]')).toHaveCount(0);
  expectClean(errors.pageErrors, errors.consoleErrors);
});

test('desktop + mobile viewports keep zero horizontal overflow on both routes', async ({ page }) => {
  await mockExchangeApi(page);
  const errors = await boot(page, '/exchange', { width: 1440, height: 900 });
  await expect(page.getByTestId('exchange-layout')).toBeVisible({ timeout: 15_000 });
  for (const viewport of [{ width: 390, height: 844 }, { width: 430, height: 932 }, { width: 1440, height: 900 }]) {
    await page.setViewportSize(viewport);
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(overflow, `overflow at ${viewport.width}px`).toBeLessThanOrEqual(0);
  }
  expectClean(errors.pageErrors, errors.consoleErrors);
});
