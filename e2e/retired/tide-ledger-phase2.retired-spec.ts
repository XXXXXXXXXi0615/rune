import { test, expect, type Page } from '@playwright/test';
import { unlockWithDefaults, collectErrors } from './helpers/unlock';

/** The ledger shell is a lazy route: wait for the geometry contract, not a fixed sleep. */
async function waitForLedgerShell(page: Page) {
  const shell = page.locator('[data-testid="tide-ledger-shell"]');
  await expect(shell).toBeVisible({ timeout: 15_000 });
  await expect.poll(() => shell.evaluate((el) => getComputedStyle(el).overflow), { timeout: 15_000 }).toBe('hidden');
}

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

test.describe('Tide Ledger — Scroll Ownership & Exchange Runtime Closure', () => {

  /* ── Scroll tests ── */
  test('1. Desktop Moon Dew scrollHeight > clientHeight', async ({ page }) => {
    const { consoleErrors, pageErrors } = collectErrors(page);
    await page.setViewportSize({ width: 1440, height: 900 });
    await unlockWithDefaults(page);
    const now = new Date();
    await page.addInitScript(() => {
      const data = { state: { auth: { authEnabled: false }, moonDewLedger: [] as any[] } };
      for (let i = 0; i < 30; i++) {
        const d = new Date(2026, 6, 21 - i);
        data.state.moonDewLedger.push({
          id: `md-${i}`, amount: 10, source: 'daily_checkin', reasonCode: 'checkin',
          title: `Day ${i + 1}`, idempotencyKey: `ik-${i}`, createdAt: d.toISOString(),
        });
      }
      localStorage.setItem('lunartide_data', JSON.stringify({ state: data.state, version: 0 }));
    });
    await page.goto('/ledger?tab=moon_dew&view=history');
    await waitForLedgerShell(page);

    const scroll = page.locator('[data-testid="tide-ledger-scroll"]');
    await expect(scroll).toBeVisible({ timeout: 5000 });

    const hasRoom = await scroll.evaluate((el) => el.scrollHeight > el.clientHeight);
    expect(hasRoom).toBe(true);

    expect(pageErrors).toEqual([]);
    expect(consoleErrors).toEqual([]);
  });

  test('2. wheel scrollTop increases', async ({ page }) => {
    const { consoleErrors, pageErrors } = collectErrors(page);
    await page.setViewportSize({ width: 1440, height: 900 });
    await unlockWithDefaults(page);
    await page.addInitScript(() => {
      const data = JSON.parse(localStorage.getItem('lunartide_data') || '{"state":{}}');
      data.state.moonDewLedger = Array.from({ length: 30 }, (_, i) => ({
        id: `md-${i}`, amount: 10, source: 'daily_checkin', reasonCode: 'checkin',
        title: `Day ${i + 1}`, idempotencyKey: `ik-${i}`, createdAt: new Date(2026, 6, 21 - i).toISOString(),
      }));
      localStorage.setItem('lunartide_data', JSON.stringify(data));
    });
    await page.goto('/ledger?tab=moon_dew');
    await waitForLedgerShell(page);

    const scroll = page.locator('[data-testid="tide-ledger-scroll"]');
    const before = await scroll.evaluate((el) => el.scrollTop);
    expect(before).toBe(0);

    await scroll.evaluate((el) => el.scrollTo({ top: 300, behavior: 'instant' }));
    await page.waitForTimeout(100);
    const after = await scroll.evaluate((el) => el.scrollTop);
    expect(after).toBeGreaterThan(before);

    expect(pageErrors).toEqual([]);
    expect(consoleErrors).toEqual([]);
  });

  test('3. End key scrolls to bottom', async ({ page }) => {
    const { consoleErrors, pageErrors } = collectErrors(page);
    await page.setViewportSize({ width: 1440, height: 900 });
    await unlockWithDefaults(page);
    await page.addInitScript(() => {
      const data = JSON.parse(localStorage.getItem('lunartide_data') || '{"state":{}}');
      data.state.moonDewLedger = Array.from({ length: 30 }, (_, i) => ({
        id: `md-${i}`, amount: 10, source: 'daily_checkin', reasonCode: 'checkin',
        title: `Day ${i + 1}`, idempotencyKey: `ik-${i}`, createdAt: new Date(2026, 6, 21 - i).toISOString(),
      }));
      localStorage.setItem('lunartide_data', JSON.stringify(data));
    });
    await page.goto('/ledger?tab=moon_dew');
    await waitForLedgerShell(page);

    const scroll = page.locator('[data-testid="tide-ledger-scroll"]');
    await scroll.focus();
    await page.keyboard.press('End');
    await page.waitForTimeout(200);

    const scrollTop = await scroll.evaluate((el) => el.scrollTop);
    expect(scrollTop).toBeGreaterThan(0);

    expect(pageErrors).toEqual([]);
    expect(consoleErrors).toEqual([]);
  });

  test('4. 390px touch scroll can reach bottom', async ({ page }) => {
    const { consoleErrors, pageErrors } = collectErrors(page);
    await page.setViewportSize({ width: 390, height: 844 });
    await unlockWithDefaults(page);
    await page.addInitScript(() => {
      const data = JSON.parse(localStorage.getItem('lunartide_data') || '{"state":{}}');
      data.state.moonDewLedger = Array.from({ length: 30 }, (_, i) => ({
        id: `md-${i}`, amount: 10, source: 'daily_checkin', reasonCode: 'checkin',
        title: `Day ${i + 1}`, idempotencyKey: `ik-${i}`, createdAt: new Date(2026, 6, 21 - i).toISOString(),
      }));
      localStorage.setItem('lunartide_data', JSON.stringify(data));
    });
    await page.goto('/ledger?tab=moon_dew');
    await waitForLedgerShell(page);

    const scroll = page.locator('[data-testid="tide-ledger-scroll"]');
    const maxScroll = await scroll.evaluate((el) => el.scrollHeight - el.clientHeight);

    await scroll.evaluate((el, ms) => { el.scrollTo({ top: ms, behavior: 'instant' }); }, maxScroll);
    await page.waitForTimeout(100);

    const scrollTop = await scroll.evaluate((el) => el.scrollTop);
    expect(Math.abs(scrollTop - maxScroll)).toBeLessThanOrEqual(5);

    expect(pageErrors).toEqual([]);
    expect(consoleErrors).toEqual([]);
  });

  test('5. Mobile Dock does not cover last item (safe-area padding)', async ({ page }) => {
    const { consoleErrors, pageErrors } = collectErrors(page);
    await page.setViewportSize({ width: 390, height: 844 });
    await unlockWithDefaults(page);
    await page.addInitScript(() => {
      const data = JSON.parse(localStorage.getItem('lunartide_data') || '{"state":{}}');
      data.state.moonDewLedger = Array.from({ length: 30 }, (_, i) => ({
        id: `md-${i}`, amount: 10, source: 'daily_checkin', reasonCode: 'checkin',
        title: `Day ${i + 1}`, idempotencyKey: `ik-${i}`, createdAt: new Date(2026, 6, 21 - i).toISOString(),
      }));
      localStorage.setItem('lunartide_data', JSON.stringify(data));
    });
    await page.goto('/ledger?tab=moon_dew');
    await waitForLedgerShell(page);

    const scroll = page.locator('[data-testid="tide-ledger-scroll"]');
    const paddingBottom = await scroll.evaluate((el) => parseFloat(getComputedStyle(el).paddingBottom));
    expect(paddingBottom).toBeGreaterThanOrEqual(32);

    expect(pageErrors).toEqual([]);
    expect(consoleErrors).toEqual([]);
  });

  // Phase B retired cashflow; Phase C extracted Exchange to /exchange, so the ledger
  // keeps a single surface (Moon Dew) and the segment control is gone.
  test('6. Moon Dew is the only ledger surface and stays scrollable', async ({ page }) => {
    const { consoleErrors, pageErrors } = collectErrors(page);
    await page.setViewportSize({ width: 1440, height: 900 });
    await unlockWithDefaults(page);
    await page.addInitScript(() => {
      const data = JSON.parse(localStorage.getItem('lunartide_data') || '{"state":{}}');
      data.state.moonDewLedger = Array.from({ length: 30 }, (_, i) => ({
        id: `md-${i}`, amount: 10, source: 'daily_checkin', reasonCode: 'checkin',
        title: `Day ${i + 1}`, idempotencyKey: `ik-${i}`, createdAt: new Date(2026, 6, 21 - i).toISOString(),
      }));
      localStorage.setItem('lunartide_data', JSON.stringify(data));
    });

    // Moon Dew surface
    await page.goto('/ledger?tab=moon_dew');
    await waitForLedgerShell(page);
    const scroll = page.locator('[data-testid="tide-ledger-scroll"]');
    await expect(scroll).toBeVisible();
    const dewSH = await scroll.evaluate((el) => el.scrollHeight);
    expect(dewSH).toBeGreaterThan(0);
    await expect(page.locator('.ledger-segmented-switch')).toHaveCount(0);

    // Exchange: its own utility route (legacy ledger URL redirects out of the shell).
    await page.goto('/ledger?tab=exchange');
    await expect(page.getByTestId('exchange-layout')).toBeVisible({ timeout: 15_000 });
    await expect(page).toHaveURL(/\/exchange$/);
    await expect(page.locator('[data-testid="tide-ledger-scroll"]')).toHaveCount(0);

    expect(pageErrors).toEqual([]);
    expect(consoleErrors).toEqual([]);
  });

  test('7. No dual main scroll containers', async ({ page }) => {
    const { consoleErrors, pageErrors } = collectErrors(page);
    await page.setViewportSize({ width: 1440, height: 900 });
    await unlockWithDefaults(page);
    await page.addInitScript(() => {
      const data = JSON.parse(localStorage.getItem('lunartide_data') || '{"state":{}}');
      data.state.moonDewLedger = Array.from({ length: 30 }, (_, i) => ({
        id: `md-${i}`, amount: 10, source: 'daily_checkin', reasonCode: 'checkin',
        title: `Day ${i + 1}`, idempotencyKey: `ik-${i}`, createdAt: new Date(2026, 6, 21 - i).toISOString(),
      }));
      localStorage.setItem('lunartide_data', JSON.stringify(data));
    });
    await page.goto('/ledger?tab=moon_dew');
    await waitForLedgerShell(page);

    const scrollCount = await page.locator('[data-testid="tide-ledger-scroll"]').count();
    expect(scrollCount).toBe(1);

    // Shell has overflow:hidden
    const shellOverflow = await page.locator('[data-testid="tide-ledger-shell"]').evaluate((el) => getComputedStyle(el).overflow);
    expect(shellOverflow).toBe('hidden');

    // Scroll has overflow-y: auto
    const scrollOverflowY = await page.locator('[data-testid="tide-ledger-scroll"]').evaluate((el) => getComputedStyle(el).overflowY);
    expect(scrollOverflowY).toBe('auto');

    expect(pageErrors).toEqual([]);
    expect(consoleErrors).toEqual([]);
  });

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

  test('17. Moon Dew navigation has no duplicate quick actions', async ({ page }) => {
    const { consoleErrors, pageErrors } = collectErrors(page);
    await page.setViewportSize({ width: 1440, height: 900 });
    await unlockWithDefaults(page);
    await page.addInitScript(() => {
      const data = JSON.parse(localStorage.getItem('lunartide_data') || '{"state":{}}');
      data.state.moonDewLedger = Array.from({ length: 5 }, (_, i) => ({
        id: `md-${i}`, amount: 10, source: 'daily_checkin', reasonCode: 'checkin',
        title: `Day ${i + 1}`, idempotencyKey: `ik-${i}`, createdAt: new Date(2026, 6, 21 - i).toISOString(),
      }));
      localStorage.setItem('lunartide_data', JSON.stringify(data));
    });
    await page.goto('/ledger?tab=moon_dew');
    await waitForLedgerShell(page);

    // The view tabs should show: 總覽, 明細, 潮階, 成就, 規則 (5 tabs)
    const viewTabs = page.locator('.ledger-view-tab');
    const tabCount = await viewTabs.count();
    expect(tabCount).toBe(5);

    // Phase B: the cashflow quick actions retired with the money segment — the marker
    // must not exist anywhere (structural absence, not a hidden element).
    const quickActions = page.locator('.ledger-quick-actions');
    const qaCount = await quickActions.count();
    expect(qaCount).toBe(0);

    expect(pageErrors).toEqual([]);
    expect(consoleErrors).toEqual([]);
  });

  test('18. main sidebar nav items stay clickable after release', async ({ page }) => {
    const { consoleErrors, pageErrors } = collectErrors(page);
    await page.setViewportSize({ width: 1440, height: 900 });
    await unlockWithDefaults(page);
    await page.goto('/');

    // Sidebar nav items should be clickable
    const firstNav = page.locator('.desktop-nav .desktop-nav-item').first();
    await expect(firstNav).toBeVisible();
    await firstNav.click();
    await page.waitForTimeout(300);

    expect(pageErrors).toEqual([]);
    expect(consoleErrors).toEqual([]);
  });

  test('19. 390px horizontal overflow = 0', async ({ page }) => {
    const { consoleErrors, pageErrors } = collectErrors(page);
    await page.setViewportSize({ width: 390, height: 844 });
    await unlockWithDefaults(page);
    await page.addInitScript(() => {
      const data = JSON.parse(localStorage.getItem('lunartide_data') || '{"state":{}}');
      data.state.moonDewLedger = Array.from({ length: 10 }, (_, i) => ({
        id: `md-${i}`, amount: 10, source: 'daily_checkin', reasonCode: 'checkin',
        title: `Day ${i + 1}`, idempotencyKey: `ik-${i}`, createdAt: new Date(2026, 6, 21 - i).toISOString(),
      }));
      localStorage.setItem('lunartide_data', JSON.stringify(data));
    });
    await page.goto('/ledger?tab=moon_dew');
    await waitForLedgerShell(page);

    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(overflow).toBeLessThanOrEqual(0);

    expect(pageErrors).toEqual([]);
    expect(consoleErrors).toEqual([]);
  });

  test('20. Desktop horizontal overflow = 0', async ({ page }) => {
    const { consoleErrors, pageErrors } = collectErrors(page);
    await page.setViewportSize({ width: 1440, height: 900 });
    await unlockWithDefaults(page);
    await page.addInitScript(() => {
      const data = JSON.parse(localStorage.getItem('lunartide_data') || '{"state":{}}');
      data.state.moonDewLedger = Array.from({ length: 10 }, (_, i) => ({
        id: `md-${i}`, amount: 10, source: 'daily_checkin', reasonCode: 'checkin',
        title: `Day ${i + 1}`, idempotencyKey: `ik-${i}`, createdAt: new Date(2026, 6, 21 - i).toISOString(),
      }));
      localStorage.setItem('lunartide_data', JSON.stringify(data));
    });
    await page.goto('/ledger?tab=moon_dew');
    await waitForLedgerShell(page);

    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(overflow).toBeLessThanOrEqual(0);

    expect(pageErrors).toEqual([]);
    expect(consoleErrors).toEqual([]);
  });

  /* ── Screenshots ── */
  test('21. Screenshots: scroll, exchange, CLAWD avoidance', async ({ page }) => {
    const { consoleErrors, pageErrors } = collectErrors(page);
    await page.setViewportSize({ width: 1440, height: 900 });
    await unlockWithDefaults(page);

    // Seed data
    await page.addInitScript(() => {
      const data = JSON.parse(localStorage.getItem('lunartide_data') || '{"state":{}}');
      data.state.moonDewLedger = Array.from({ length: 20 }, (_, i) => ({
        id: `md-${i}`, amount: 10, source: 'daily_checkin', reasonCode: 'checkin',
        title: `Day ${i + 1}`, idempotencyKey: `ik-${i}`, createdAt: new Date(2026, 6, 21 - i).toISOString(),
      }));
      data.state.moneyTransactions = Array.from({ length: 10 }, (_, i) => ({
        id: `mt-${i}`, type: 'expense' as const, amountMinor: 1000, currency: 'CNY',
        accountId: 'default', categoryId: '生活', source: 'manual' as const,
        title: `Item ${i}`, occurredAt: new Date(2026, 6, 21 - i).toISOString(), createdAt: new Date(2026, 6, 21 - i).toISOString(),
      }));
      localStorage.setItem('lunartide_data', JSON.stringify(data));
    });

    // Desktop Moon Dew first screen
    await page.goto('/ledger?tab=moon_dew&view=overview');
    await page.waitForTimeout(800);
    await page.screenshot({ path: 'e2e/screenshots/tide-ledger-moondew-top.png' });

    // Scroll down
    const scroll = page.locator('[data-testid="tide-ledger-scroll"]');
    const maxScroll = await scroll.evaluate((el) => el.scrollHeight - el.clientHeight);
    await scroll.evaluate((el, ms) => { el.scrollTo({ top: ms, behavior: 'instant' }); }, maxScroll);
    await page.waitForTimeout(200);
    await page.screenshot({ path: 'e2e/screenshots/tide-ledger-moondew-bottom.png' });

    // Exchange utility (Phase C: standalone route, canonical v2 catalog)
    await mockExchangeApi(page);
    await openExchange(page);
    await expect(page.locator('.ex-result-card__value')).not.toHaveText('—', { timeout: 10_000 });
    await page.screenshot({ path: 'e2e/screenshots/exchange-utility-ready.png' });

    // CLAWD sidebar avoidance (pet system)
    await page.addInitScript(() => {
      localStorage.setItem('lunartide-desktop-pet-v1', JSON.stringify({
        state: { enabled: true, visibilityMode: 'global' }, version: 1,
      }));
      localStorage.setItem('lunartide-tidebound-pet', JSON.stringify({
        state: { selectedPetId: 'clawd', placementMode: 'desktop-only', desktopScale: 1, animationEnabled: true, enabled: true,
          interactionPreferences: { emotionMode: 'auto-interaction', aiControlEnabled: false, clickReactions: true, allowGrab: true, struggleIntensity: 'light', repeatTapReaction: true, haptics: true, reduceMotion: false, allowInteractionAwareness: false, allowSidebarOverlap: true },
        },
        version: 6,
      }));
    });
    await page.goto('/');
    await page.waitForTimeout(800);
    await page.screenshot({ path: 'e2e/screenshots/tide-ledger-clawd-sidebar.png' });

    expect(pageErrors).toEqual([]);
    expect(consoleErrors).toEqual([]);
  });
});
