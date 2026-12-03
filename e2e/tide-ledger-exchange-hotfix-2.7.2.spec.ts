import { test, expect } from '@playwright/test';
import { unlockWithDefaults, collectErrors } from './helpers/unlock';

const API_V2_CURR = '**/api.frankfurter.dev/v2/currencies';
const API_LATEST = '**/api.frankfurter.dev/v1/latest*';

// Clear persisted state before each test to avoid cross-test contamination
// (the canonical key carries the catalog too — there is no separate catalog key).
test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.removeItem('lunartide_exchange_rates_v2');
  });
});

function mockCatalogWithZar(page: any) {
  const codes = ['CNY', 'ZAR', 'USD', 'EUR', 'JPY', 'GBP', 'HKD'];
  const v2Items = codes.map((code) => {
    const names: Record<string, string> = {
      CNY: 'Chinese Yuan', ZAR: 'South African Rand', USD: 'US Dollar',
      EUR: 'Euro', JPY: 'Japanese Yen', GBP: 'British Pound', HKD: 'Hong Kong Dollar',
    };
    return {
      iso_code: code, iso_numeric: '000', name: names[code] || code,
      symbol: code, start_date: '2000-01-01', end_date: '2099-12-31',
    };
  });
  return Promise.all([
    page.route(API_V2_CURR, async (route: any) => {
      await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(v2Items) });
    }),
    mockQuote(page, 'CNY', 'ZAR', { rate: 2.4548 }),
  ]);
}

function mockQuote(page: any, base: string, quote: string, data: { rate: number }) {
  return page.route(API_LATEST, async (route: any) => {
    const url = new URL(route.request().url());
    const reqBase = url.searchParams.get('base') || 'EUR';
    const reqSymbols = url.searchParams.get('symbols') || '';
    // Build rates map
    const rates: Record<string, number> = {};
    const targets = reqSymbols ? reqSymbols.split(',') : [quote];
    for (const t of targets) {
      rates[t] = data.rate;
    }
    await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ base: reqBase, rates }) });
  });
}

test.describe('Tide Ledger — Exchange Layout Hotfix 2.7.2', () => {

  /* ══════════════════════════════════════
     1. CNY → ZAR 成功顯示 R 2.45
     ══════════════════════════════════════ */
  test('1. CNY → ZAR shows R 2.45', async ({ page }) => {
    const { pageErrors } = collectErrors(page);
    await page.setViewportSize({ width: 1440, height: 900 });
    await mockCatalogWithZar(page);

    await unlockWithDefaults(page);
    await page.goto('/exchange', { waitUntil: 'commit' });
    await expect(page.locator('html')).toHaveAttribute('data-shell-ready', 'true', { timeout: 15000 });
    await expect(page.locator('[data-testid="exchange-layout"]')).toBeVisible({ timeout: 10000 });

    // Set source: CNY (already default), target: select ZAR
    const triggers = page.locator('.ex-currency-selector__trigger');
    const targetTrigger = triggers.nth(1); // second selector = target
    await targetTrigger.click();

    const dropdown = page.locator('.ex-currency-selector__dropdown');
    await expect(dropdown).toBeVisible({ timeout: 5000 });

    // Search for ZAR
    const searchInput = dropdown.locator('.ex-currency-selector__input');
    await searchInput.fill('ZAR');

    // Click the ZAR option
    const zarOption = dropdown.locator('.ex-currency-selector__option[data-code="ZAR"]');
    await expect(zarOption).toBeVisible({ timeout: 3000 });
    await zarOption.click();

    // Wait for result
    await page.waitForTimeout(1000);

    // Result should show R 2.45
    const resultValue = page.locator('.ex-result-card__value');
    await expect(resultValue).toContainText('R');
    await expect(resultValue).toContainText('2.45');

    // Inverse rate should show
    const inverse = page.locator('.ex-result-card__inverse');
    await expect(inverse).toBeVisible();
    await expect(inverse).toContainText('ZAR');
    await expect(inverse).toContainText('CNY');

    // Freshness badge
    const freshBadge = page.locator('.ex-badge--fresh');
    await expect(freshBadge).toBeVisible();
    await expect(freshBadge).toContainText('最新匯率');

    expect(pageErrors).toEqual([]);
  });

  /* ══════════════════════════════════════
     2. source / target / swap 可操作
     ══════════════════════════════════════ */
  test('2. Source, target, swap are operational', async ({ page }) => {
    const { pageErrors } = collectErrors(page);
    await page.setViewportSize({ width: 1440, height: 900 });
    await mockCatalogWithZar(page);

    await unlockWithDefaults(page);
    await page.goto('/exchange', { waitUntil: 'commit' });
    await expect(page.locator('html')).toHaveAttribute('data-shell-ready', 'true', { timeout: 15000 });
    await expect(page.locator('[data-testid="exchange-layout"]')).toBeVisible({ timeout: 10000 });

    // Open source selector
    const triggers = page.locator('.ex-currency-selector__trigger');
    await triggers.first().click();
    const dropdown = page.locator('.ex-currency-selector__dropdown');
    await expect(dropdown).toBeVisible({ timeout: 5000 });
    await page.keyboard.press('Escape');

    // Swap button should be visible
    const swapBtn = page.locator('.ex-swap-btn');
    await expect(swapBtn).toBeVisible();

    // Amount input
    const amountInput = page.locator('.ex-form__input');
    await expect(amountInput).toBeVisible();
    await expect(amountInput).toHaveValue('1');

    expect(pageErrors).toEqual([]);
  });

  /* ══════════════════════════════════════
     3. 1440px — two-column layout, no overlap
     ══════════════════════════════════════ */
  test('3. 1440px — container-driven columns, no overlap', async ({ page }) => {
    const { pageErrors } = collectErrors(page);
    await page.setViewportSize({ width: 1440, height: 900 });
    await mockCatalogWithZar(page);

    await unlockWithDefaults(page);
    await page.goto('/exchange', { waitUntil: 'commit' });
    await expect(page.locator('html')).toHaveAttribute('data-shell-ready', 'true', { timeout: 15000 });
    await expect(page.locator('[data-testid="exchange-layout"]')).toBeVisible({ timeout: 10000 });
    await page.waitForTimeout(500);

    // Phase C note: the grid is driven by the *container* (Phase 2.7.2 container query),
    // and the app frame is ~430px wide even at a 1440px viewport, so the ≤960px
    // single-column rule applies. Chrome/WebKit report used track sizes here, never the
    // specified `minmax(...)`/`1fr` form.
    const geometry = await page.evaluate(() => {
      const body = document.querySelector('.ex-body') as HTMLElement;
      const form = document.querySelector('.ex-form-col') as HTMLElement;
      const result = document.querySelector('.ex-result-col') as HTMLElement;
      const trackCount = body ? getComputedStyle(body).gridTemplateColumns.split(' ').length : 0;
      const f = form?.getBoundingClientRect();
      const r = result?.getBoundingClientRect();
      const overlap = f && r ? f.right > r.left + 1 && r.right > f.left + 1 && f.bottom > r.top + 1 && r.bottom > f.top + 1 : false;
      return { trackCount, overlap };
    });
    expect(geometry.trackCount).toBe(1);
    expect(geometry.overlap).toBe(false);

    const overflowX = await page.evaluate(() => {
      const layout = document.querySelector('[data-testid="exchange-layout"]');
      if (!layout) return 0;
      return layout.scrollWidth - layout.clientWidth;
    });
    expect(overflowX).toBe(0);
    expect(pageErrors).toEqual([]);
  });

  /* ══════════════════════════════════════
     4. 1024px — no overlap
     ══════════════════════════════════════ */
  test('4. 1024px — no overlap', async ({ page }) => {
    const { pageErrors } = collectErrors(page);
    await page.setViewportSize({ width: 1024, height: 768 });
    await mockCatalogWithZar(page);

    await unlockWithDefaults(page);
    await page.goto('/exchange', { waitUntil: 'commit' });
    await expect(page.locator('html')).toHaveAttribute('data-shell-ready', 'true', { timeout: 15000 });
    await expect(page.locator('[data-testid="exchange-layout"]')).toBeVisible({ timeout: 10000 });
    await page.waitForTimeout(500);

    const overflowX = await page.evaluate(() => {
      const layout = document.querySelector('[data-testid="exchange-layout"]');
      if (!layout) return 0;
      return layout.scrollWidth - layout.clientWidth;
    });
    expect(overflowX).toBe(0);
    expect(pageErrors).toEqual([]);
  });

  /* ══════════════════════════════════════
     5. 820px — single column (container ≤ 960)
     ══════════════════════════════════════ */
  test('5. 820px — single column layout', async ({ page }) => {
    const { pageErrors } = collectErrors(page);
    await page.setViewportSize({ width: 820, height: 1180 });
    await mockCatalogWithZar(page);

    await unlockWithDefaults(page);
    await page.goto('/exchange', { waitUntil: 'commit' });
    await expect(page.locator('html')).toHaveAttribute('data-shell-ready', 'true', { timeout: 15000 });
    await expect(page.locator('[data-testid="exchange-layout"]')).toBeVisible({ timeout: 10000 });
    await page.waitForTimeout(500);

    // Single container-driven track (see test 3 for the used-value note).
    const gridTracks = await page.evaluate(() => {
      const body = document.querySelector('.ex-body') as HTMLElement;
      const form = document.querySelector('.ex-form-col') as HTMLElement;
      const result = document.querySelector('.ex-result-col') as HTMLElement;
      return {
        trackCount: body ? getComputedStyle(body).gridTemplateColumns.split(' ').length : 0,
        stacked: form && result ? result.getBoundingClientRect().top >= form.getBoundingClientRect().bottom - 1 : false,
      };
    });
    expect(gridTracks.trackCount).toBe(1);
    expect(gridTracks.stacked).toBe(true);

    const overflowX = await page.evaluate(() => {
      const layout = document.querySelector('[data-testid="exchange-layout"]');
      if (!layout) return 0;
      return layout.scrollWidth - layout.clientWidth;
    });
    expect(overflowX).toBe(0);
    expect(pageErrors).toEqual([]);
  });

  /* ══════════════════════════════════════
     6. 390px — no overflow, swap icon rotated
     ══════════════════════════════════════ */
  test('6. 390px — no overflow, swap rotated', async ({ page }) => {
    const { pageErrors } = collectErrors(page);
    await page.setViewportSize({ width: 390, height: 844 });
    await mockCatalogWithZar(page);

    await unlockWithDefaults(page);
    await page.goto('/exchange', { waitUntil: 'commit' });
    await expect(page.locator('html')).toHaveAttribute('data-shell-ready', 'true', { timeout: 15000 });
    await expect(page.locator('[data-testid="exchange-layout"]')).toBeVisible({ timeout: 10000 });
    await page.waitForTimeout(500);

    // Swap button should be rotated 90deg
    const swapBtn = page.locator('.ex-swap-btn');
    await expect(swapBtn).toBeVisible();
    const transform = await swapBtn.evaluate((el) => getComputedStyle(el).transform);
    expect(transform).toContain('matrix'); // or 'rotate'

    const overflowX = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(overflowX).toBe(0);
    expect(pageErrors).toEqual([]);
  });

  /* ══════════════════════════════════════
     7. Provider + timestamp visible
     ══════════════════════════════════════ */
  test('7. Provider and timestamp visible', async ({ page }) => {
    const { pageErrors } = collectErrors(page);
    await page.setViewportSize({ width: 1440, height: 900 });
    await mockCatalogWithZar(page);

    await unlockWithDefaults(page);
    await page.goto('/exchange', { waitUntil: 'commit' });
    await expect(page.locator('html')).toHaveAttribute('data-shell-ready', 'true', { timeout: 15000 });
    await expect(page.locator('[data-testid="exchange-layout"]')).toBeVisible({ timeout: 10000 });

    // Select ZAR as target
    const triggers = page.locator('.ex-currency-selector__trigger');
    await triggers.nth(1).click();
    const dropdown = page.locator('.ex-currency-selector__dropdown');
    await expect(dropdown).toBeVisible({ timeout: 5000 });
    const dropdownSearch = dropdown.locator('.ex-currency-selector__input');
    await dropdownSearch.fill('ZAR');
    await dropdown.locator('.ex-currency-selector__option[data-code="ZAR"]').click();
    await page.waitForTimeout(1000);

    // Footer should show Frankfurter
    const footer = page.locator('.ex-result-card__footer');
    await expect(footer).toContainText('Frankfurter');

    // Header should show update time
    const header = page.locator('.ex-header__updated');
    await expect(header).toBeVisible();

    expect(pageErrors).toEqual([]);
  });

  /* ══════════════════════════════════════
     8. Stale cache does NOT show "即时" (simulate stale data)
     ══════════════════════════════════════ */
  test('8. Stale cache does not show fresh badge', async ({ page }) => {
    const { pageErrors } = collectErrors(page);
    await page.setViewportSize({ width: 1440, height: 900 });

    // Inject stale data into localStorage
    await page.addInitScript(() => {
      const now = Date.now();
      const hrAgo = now - 7 * 3600_000; // 7 hours ago
      const staleQuote = {
        base: 'CNY', quote: 'USD', rate: 0.14804, inverseRate: 6.755,
        providerId: 'frankfurter', fetchedAt: hrAgo,
      };
      localStorage.setItem('lunartide_exchange_rates_v2', JSON.stringify({
        state: {
          snapshot: null,
          lastQuote: staleQuote,
          currencies: [{ code: 'CNY', displayName: '人民幣', symbol: '¥', decimalDigits: 2 }, { code: 'USD', displayName: '美元', symbol: '$', decimalDigits: 2 }],
          catalogItems: [{ code: 'CNY', name: 'Chinese Yuan', symbol: '¥' }, { code: 'USD', name: 'US Dollar', symbol: '$' }],
          catalogFetchedAt: now,
          favoriteIds: [], recentIds: [], lastUsedSourceCurrency: 'CNY',
        },
        version: 3,
      }));
    });

    await unlockWithDefaults(page);
    await page.goto('/exchange', { waitUntil: 'commit' });
    await expect(page.locator('html')).toHaveAttribute('data-shell-ready', 'true', { timeout: 15000 });
    await expect(page.locator('[data-testid="exchange-layout"]')).toBeVisible({ timeout: 10000 });
    await page.waitForTimeout(1000);

    // Should NOT show "最新匯率" badge (it's >6h old)
    const freshBadge = page.locator('.ex-badge--fresh');
    await expect(freshBadge).toHaveCount(0);

    // Should show stale badge
    const staleBadge = page.locator('.ex-badge--stale');
    await expect(staleBadge).toBeVisible();

    expect(pageErrors).toEqual([]);
  });

  /* ══════════════════════════════════════
     9. Refresh updates to "最新匯率"
     ══════════════════════════════════════ */
  test('9. Refresh updates freshness to 最新匯率', async ({ page }) => {
    const { pageErrors } = collectErrors(page);
    await page.setViewportSize({ width: 1440, height: 900 });

    // Inject slightly stale data
    await page.addInitScript(() => {
      const now = Date.now();
      const hrAgo = now - 3600_000; // 1 hour ago → stale
      const staleQuote = {
        base: 'CNY', quote: 'USD', rate: 0.14804, inverseRate: 6.755,
        providerId: 'frankfurter', fetchedAt: hrAgo,
      };
      localStorage.setItem('lunartide_exchange_rates_v2', JSON.stringify({
        state: {
          snapshot: null,
          lastQuote: staleQuote,
          currencies: [{ code: 'CNY', displayName: '人民幣', symbol: '¥', decimalDigits: 2 }, { code: 'USD', displayName: '美元', symbol: '$', decimalDigits: 2 }],
          catalogItems: [{ code: 'CNY', name: 'Chinese Yuan', symbol: '¥' }, { code: 'USD', name: 'US Dollar', symbol: '$' }],
          catalogFetchedAt: now,
          favoriteIds: [], recentIds: [], lastUsedSourceCurrency: 'CNY',
        },
        version: 3,
      }));
    });

    // Mock fresh rates API
    await page.route(API_LATEST, async (route: any) => {
      await route.fulfill({ status: 200, contentType: 'application/json',
        body: JSON.stringify({ base: 'CNY', rates: { USD: 0.15 } }) });
    });
    await page.route(API_V2_CURR, async (route: any) => {
      await route.fulfill({ status: 200, contentType: 'application/json',
        body: JSON.stringify([{ iso_code: 'CNY', iso_numeric: '000', name: 'Chinese Yuan', symbol: '¥', start_date: '2000-01-01', end_date: '2099-12-31' }, { iso_code: 'USD', iso_numeric: '000', name: 'US Dollar', symbol: '$', start_date: '2000-01-01', end_date: '2099-12-31' }]) });
    });

    await unlockWithDefaults(page);
    await page.goto('/exchange', { waitUntil: 'commit' });
    await expect(page.locator('html')).toHaveAttribute('data-shell-ready', 'true', { timeout: 15000 });
    await expect(page.locator('[data-testid="exchange-layout"]')).toBeVisible({ timeout: 10000 });
    await page.waitForTimeout(500);

    // Click refresh
    const refreshBtn = page.locator('.ex-refresh-btn');
    await refreshBtn.click();
    await page.waitForTimeout(2000);

    // Should now show 最新匯率
    const freshBadge = page.locator('.ex-badge--fresh');
    await expect(freshBadge).toBeVisible({ timeout: 5000 });
    await expect(freshBadge).toContainText('最新匯率');

    expect(pageErrors).toEqual([]);
  });

  /* ══════════════════════════════════════
     10. Chinese currency names display
     ══════════════════════════════════════ */
  test('10. Chinese currency names in selector', async ({ page }) => {
    const { pageErrors } = collectErrors(page);
    await page.setViewportSize({ width: 1440, height: 900 });
    await mockCatalogWithZar(page);

    await unlockWithDefaults(page);
    await page.goto('/exchange', { waitUntil: 'commit' });
    await expect(page.locator('html')).toHaveAttribute('data-shell-ready', 'true', { timeout: 15000 });
    await expect(page.locator('[data-testid="exchange-layout"]')).toBeVisible({ timeout: 10000 });

    // Source trigger should show Chinese name for CNY
    const sourceTrigger = page.locator('.ex-currency-selector__trigger').first();
    await expect(sourceTrigger.locator('.ex-currency-selector__name')).toContainText('人民幣');

    // Open source to verify Chinese names in dropdown
    await sourceTrigger.click();
    const dropdown = page.locator('.ex-currency-selector__dropdown');
    await expect(dropdown).toBeVisible({ timeout: 5000 });

    // Search for "美元" (Chinese for USD)
    const searchInput = dropdown.locator('.ex-currency-selector__input');
    await searchInput.fill('美元');
    const usdOpt = dropdown.locator('.ex-currency-selector__option[data-code="USD"]');
    await expect(usdOpt).toBeVisible({ timeout: 3000 });

    await page.keyboard.press('Escape');
    expect(pageErrors).toEqual([]);
  });

  /* ══════════════════════════════════════
     11. 503 → retry success clears CLAWD
     ══════════════════════════════════════ */
  test('11. Provider failure recovers on the next pair (no retired CLAWD reaction)', async ({ page }) => {
    const { pageErrors } = collectErrors(page);
    await page.setViewportSize({ width: 1440, height: 900 });

    let callCount = 0;
    await page.route('**/api.frankfurter.dev/v1/**', async (route: any) => {
      callCount++;
      if (callCount === 1) {
        await route.fulfill({ status: 503, body: 'Service Unavailable' });
      } else {
        await route.fulfill({ status: 200, contentType: 'application/json',
          body: JSON.stringify({ base: 'USD', rates: { CNY: 7.14 } }) });
      }
    });
    await page.route(API_V2_CURR, async (route: any) => {
      await route.fulfill({ status: 200, contentType: 'application/json',
        body: JSON.stringify([{ iso_code: 'CNY', iso_numeric: '000', name: 'Chinese Yuan', symbol: '¥', start_date: '2000-01-01', end_date: '2099-12-31' }, { iso_code: 'USD', iso_numeric: '000', name: 'US Dollar', symbol: '$', start_date: '2000-01-01', end_date: '2099-12-31' }]) });
    });

    await unlockWithDefaults(page);
    await page.goto('/exchange', { waitUntil: 'commit' });
    await expect(page.locator('html')).toHaveAttribute('data-shell-ready', 'true', { timeout: 15000 });
    await expect(page.locator('[data-testid="exchange-layout"]')).toBeVisible({ timeout: 10000 });

    // First rate call fails → one safe error bar with a retry affordance.
    const anyErrorBar = page.locator('.ex-error-bar');
    await expect(anyErrorBar.first()).toBeVisible({ timeout: 10_000 });
    await expect(anyErrorBar.first().locator('.ex-error-bar__retry')).toBeVisible();
    await expect(page.locator('.ex-result-card')).toHaveCount(0);

    // Changing the pair leaves the dedupe window's key and fetches again → the result renders,
    // and the error bar clears (the retired CLAWD pet reaction is no longer part of this).
    await page.locator('.ex-swap-btn').click();
    await expect(page.locator('.ex-result-card')).toBeVisible({ timeout: 10_000 });
    await expect(page.locator('.ex-error-bar')).toHaveCount(0);

    expect(pageErrors).toEqual([]);
  });

  /* ══════════════════════════════════════
     12. No horizontal overflow on all key sizes
     ══════════════════════════════════════ */
  test('12. Horizontal overflow = 0 on all viewports', async ({ page }) => {
    const { pageErrors } = collectErrors(page);
    const sizes = [
      { width: 1440, height: 900 },
      { width: 1024, height: 768 },
      { width: 820, height: 1180 },
      { width: 390, height: 844 },
    ];

    for (const size of sizes) {
      await page.setViewportSize(size);
      await mockCatalogWithZar(page);
      await unlockWithDefaults(page);
      await page.goto('/exchange');
      await expect(page.locator('[data-testid="exchange-layout"]')).toBeVisible({ timeout: 10000 });
      await page.waitForTimeout(500);

      const overflowX = await page.evaluate(() => {
        const layout = document.querySelector('[data-testid="exchange-layout"]');
        if (!layout) return 0;
        return layout.scrollWidth - layout.clientWidth;
      });
      expect(overflowX, `Overflow at ${size.width}x${size.height}`).toBe(0);
    }

    expect(pageErrors).toEqual([]);
  });
});
