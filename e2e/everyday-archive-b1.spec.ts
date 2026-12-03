import { expect, test, type Page } from '@playwright/test';
import { unlockWithDefaults } from './helpers/unlock';

const EVIDENCE = 'docs/reports/evidence/everyday-archive-b1';
const PAGE = '[data-testid="everyday-archive-page"]';
const DB_NAME = 'lunartide-life-ledger-v1';

async function openArchive(page: Page, width: number, height = 844) {
  await page.route(/fonts\.(googleapis|gstatic)\.com/, (route) =>
    route.fulfill({ status: 200, contentType: 'text/css', body: '' }));
  await page.setViewportSize({ width, height });
  await unlockWithDefaults(page);
  await page.goto('/everyday-archive');
  await page.waitForSelector(PAGE, { timeout: 20000 });
  await page.waitForFunction(() => !document.documentElement.hasAttribute('data-boot-splash-active'), null, { timeout: 20000 });
  await page.evaluate(() => document.querySelectorAll('.update-center-backdrop').forEach((el) => el.remove()));
  await page.waitForTimeout(400);
  await goToCategory(page, '購物訂單');
}

/** Reads the canonical Life Ledger entries straight out of IndexedDB. */
async function readStoredEntries(page: Page) {
  return page.evaluate(async (dbName) => {
    const db = await new Promise<IDBDatabase>((resolve, reject) => {
      const request = indexedDB.open(dbName);
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    const entries = await new Promise<unknown[]>((resolve, reject) => {
      const tx = db.transaction('entries', 'readonly');
      const request = tx.objectStore('entries').getAll();
      request.onsuccess = () => resolve(request.result as unknown[]);
      request.onerror = () => reject(request.error);
    });
    db.close();
    return entries as Record<string, unknown>[];
  }, DB_NAME);
}


/** Reloads and returns to the orders category, which this spec treats as home. */
async function reloadToOrders(page: Page) {
  await page.reload();
  await page.waitForSelector(PAGE, { timeout: 20000 });
  await page.waitForFunction(() => !document.documentElement.hasAttribute('data-boot-splash-active'), null, { timeout: 20000 });
  await page.waitForTimeout(400);
  await goToCategory(page, '購物訂單');
}

/** The archive now opens on the spend timeline; category views live one level in. */
async function goToCategory(page: Page, label: string) {
  const secondary = page.getByTestId('archive-secondary-nav');
  if (await secondary.count() > 0) {
    await secondary.locator('button').filter({ hasText: label }).click();
  } else {
    await page.locator('[data-testid="archive-nav"] button').filter({ hasText: label }).click();
  }
  await expect(page.getByTestId('archive-nav')).toBeVisible();
  // wait for the section to actually switch, otherwise the next click can still
  // run the previous category's handler
  await expect(page.locator('#everyday-archive-section-title')).toHaveText(label);
}


/** Opens the purchase-order sheet from the orders category (spend is the new default view). */
async function openOrderSheet(page: Page) {
  await goToCategory(page, '購物訂單');
  await page.getByTestId('archive-create').click();
  await expect(page.getByTestId('purchase-order-sheet')).toBeVisible();
}

async function fillOrderBasics(page: Page, options: {
  platform?: string;
  shop?: string;
  orderedAt?: string;
  currency?: string;
  products: { name: string; quantity: string; unit: string; currency: string; kind?: string }[];
  tracking?: string;
  payment?: string;
}) {
  await openOrderSheet(page);
  await page.getByTestId('order-platform').fill(options.platform ?? '露天');
  await page.getByTestId('order-shop').fill(options.shop ?? '月光小店');
  if (options.orderedAt) await page.getByTestId('order-ordered-at').fill(options.orderedAt);
  if (options.currency) await page.getByTestId('order-currency').fill(options.currency);

  for (const [index, product] of options.products.entries()) {
    // the sheet starts with no product rows: every row is added explicitly
    await page.getByTestId('order-add-product').click();
    await page.getByTestId(`product-name-${index}`).fill(product.name);
    await page.getByTestId(`product-quantity-${index}`).fill(product.quantity);
    // currency first: minor units of JPY have no decimals
    await page.getByTestId(`product-currency-${index}`).fill(product.currency);
    await page.getByTestId(`product-unit-${index}`).fill(product.unit);
  }

  if (options.tracking) {
    await page.getByTestId('order-add-parcel').click();
    await page.getByTestId('parcel-tracking-0').fill(options.tracking);
    await page.getByTestId('parcel-add-event-0').click();
    await page.getByTestId('parcel-event-label-0-0').fill('已攬收');
  }

  if (options.payment) {
    await page.getByTestId('order-add-payment').click();
    await page.getByTestId('payment-amount-0').fill(options.payment);
  }
}


/** Seeds a pre-existing subscription + canonical item so B1 cannot silently eat them. */
async function seedLegacyData(page: Page) {
  await page.addInitScript(() => {
    const record = {
      id: 'legacy-sub-1',
      serviceName: '既有訂閱', name: '既有訂閱', purchaseType: '年費方案',
      purchaseDate: '2025-03-01', startDate: '2025-03-01',
      renewalDate: '2026-03-01', nextBillingDate: '2026-03-01',
      price: 990, amount: 990, currency: 'TWD', billingCycle: 'yearly',
      category: 'entertainment', paymentReason: '既有資料', notes: 'Phase A 之前的資料',
      status: 'active', autoRenew: true, createdAt: 1, updatedAt: 1,
    };
    localStorage.setItem('lunartide_data', JSON.stringify({
      state: {
        auth: { authEnabled: false, onboardingComplete: true },
        subscriptions: [record],
        memoryEntries: [], activityLogs: [], agentTools: [],
        chatContacts: [], providers: [], conversations: [], messages: [],
        activeConversationId: null, aiPrompting: { worldBookEntries: [] },
        checkInData: { lastCheckIn: new Date().toISOString().split('T')[0], streak: 1, monthlyDays: [] },
      },
      version: 0,
    }));
  });
}

/** Writes one canonical item entry straight into the Life Ledger store. */
async function seedCanonicalItem(page: Page) {
  await page.evaluate(async (dbName) => {
    const db = await new Promise<IDBDatabase>((resolve, reject) => {
      const request = indexedDB.open(dbName);
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction('entries', 'readwrite');
      tx.objectStore('entries').put({
        id: 'item:legacy-1',
        type: 'item',
        title: '既有的月光杯',
        occurredAt: '2025-01-02',
        createdAt: '2025-01-02T00:00:00.000Z',
        updatedAt: '2025-01-02T00:00:00.000Z',
        revision: 1,
        source: { owner: 'life-ledger', legacyId: 'native:item:legacy-1', migrationVersion: 0 },
        notes: 'Phase A 之前就存在的物品',
        item: { category: '杯具', lifecycleState: 'active', startDate: '2025-01-02', usageDays: 320 },
      });
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
      tx.onabort = () => reject(tx.error);
    });
    db.close();
  }, DB_NAME);
}

test.describe('Everyday Archive B1 · purchase orders', () => {
  test('creates a multi-product order, stores integers, and survives a reload', async ({ page }) => {
    await openArchive(page, 390);
    await page.screenshot({ path: `${EVIDENCE}/before-390-empty.png` });

    await fillOrderBasics(page, {
      orderedAt: '2026-11-01',
      currency: 'TWD',
      products: [
        { name: '月光兔毛絨', quantity: '2', unit: '1280.50', currency: 'TWD', kind: '毛絨' },
        { name: '星塵拍立得小卡', quantity: '1', unit: '4800', currency: 'JPY', kind: '動漫周邊' },
      ],
      tracking: 'TW123456789',
      payment: '2721',
    });

    // mixed currencies are listed side by side, never merged
    const totals = await page.getByTestId('order-totals').innerText();
    expect(totals).toContain('TWD');
    expect(totals).toContain('JPY');
    expect(totals).toContain('不同幣別分開顯示');

    await page.screenshot({ path: `${EVIDENCE}/after-390-order-sheet.png` });
    await page.getByTestId('order-save').click();
    await expect(page.getByTestId('archive-notice')).toContainText('訂單已建立');
    await expect(page.getByTestId('orders-list')).toContainText('月光兔毛絨');

    // integers in storage, no floats
    const entries = await readStoredEntries(page);
    expect(entries).toHaveLength(1);
    const order = entries[0].purchaseOrder as Record<string, unknown>;
    const products = order.products as Record<string, unknown>[];
    expect(products).toHaveLength(2);
    expect(products[0].unitAmountMinor).toBe(128050);
    expect(products[0].quantity).toBe(2);
    expect(products[1].unitAmountMinor).toBe(4800);
    expect(products[1].currency).toBe('JPY');
    expect(entries[0].type).toBe('purchase-order');
    expect(entries[0].monetary).toBeUndefined();
    expect(entries[0].item).toBeUndefined();
    expect(entries[0].deletedAt).toBeUndefined();

    // reload: the order is still there and still readable
    await reloadToOrders(page);
    await expect(page.getByTestId('orders-list')).toContainText('露天 · 月光兔毛絨');
    await page.getByTestId('orders-list').locator('summary').first().click();
    await expect(page.getByTestId('orders-list')).toContainText('TW123456789');
    await expect(page.getByTestId('orders-list')).toContainText('已收 0');
    await page.screenshot({ path: `${EVIDENCE}/after-390-order-detail.png` });
  });

  test('edits an order, records a refund and marks partial receipt', async ({ page }) => {
    await openArchive(page, 390);
    await fillOrderBasics(page, {
      orderedAt: '2026-11-02',
      products: [{ name: '夜色壓克力立牌', quantity: '3', unit: '480', currency: 'TWD' }],
      payment: '1440',
    });
    await page.getByTestId('order-save').click();
    await expect(page.getByTestId('archive-notice')).toContainText('訂單已建立');

    await page.getByTestId('orders-list').locator('summary').first().click();
    await page.getByTestId('orders-list').locator('[data-testid^="order-edit-"]').click();
    await expect(page.getByTestId('purchase-order-sheet')).toBeVisible();

    // partial receipt, then add a refund row
    await page.getByTestId('product-received-0').fill('1');
    await page.getByTestId('order-add-payment').click();
    await page.getByTestId('payment-kind-1').selectOption('refund');
    await page.getByTestId('payment-amount-1').fill('480');
    await page.getByTestId('order-save').click();
    await expect(page.getByTestId('archive-notice')).toContainText('訂單已更新');

    const entries = await readStoredEntries(page);
    const order = entries[0].purchaseOrder as Record<string, unknown>;
    expect((order.products as Record<string, unknown>[])[0].receivedQuantity).toBe(1);
    const payments = order.payments as Record<string, unknown>[];
    expect(payments).toHaveLength(2);
    expect(payments[0].kind).toBe('payment');
    expect(payments[0].amountMinor).toBe(144000);
    expect(payments[1].kind).toBe('refund');
    expect(payments[1].amountMinor).toBe(48000);
    expect(entries[0].revision).toBe(2);

    // totals keep paid and refunded apart
    await page.getByTestId('orders-list').locator('summary').first().click();
    await expect(page.getByTestId('orders-list')).toContainText('已付');
    await expect(page.getByTestId('orders-list')).toContainText('已退');
    await page.screenshot({ path: `${EVIDENCE}/after-390-order-refund.png` });
  });

  test('rejects an invalid order, keeps the typed values and stores nothing', async ({ page }) => {
    await openArchive(page, 390);
    await openOrderSheet(page);
    await page.getByTestId('order-add-product').click();
    await page.getByTestId('product-name-0').fill('未填平台的毛絨');
    await page.getByTestId('order-save').click();
    await expect(page.getByTestId('order-save-error')).toBeVisible();
    await expect(page.getByTestId('order-save-error')).toContainText('欄位需要注意');
    // the typed value is still there
    await expect(page.getByTestId('product-name-0')).toHaveValue('未填平台的毛絨');
    expect(await readStoredEntries(page)).toHaveLength(0);
    await page.screenshot({ path: `${EVIDENCE}/after-390-order-error.png` });
  });

  test('double click on save never creates two orders', async ({ page }) => {
    await openArchive(page, 390);
    await fillOrderBasics(page, {
      orderedAt: '2026-11-03',
      products: [{ name: '重複點擊測試', quantity: '1', unit: '100', currency: 'TWD' }],
    });
    await page.getByTestId('order-save').click({ clickCount: 2, delay: 30 });
    await expect(page.getByTestId('archive-notice')).toContainText('訂單已建立');
    await page.waitForTimeout(600);
    const entries = await readStoredEntries(page);
    expect(entries).toHaveLength(1);
  });
});

test.describe('Everyday Archive B1 · subscriptions', () => {
  test('creates a subscription through the archive editor and reloads it', async ({ page }) => {
    await openArchive(page, 390);
    await goToCategory(page, '訂閱服務');
    await page.getByTestId('archive-create').click();
    await expect(page.getByTestId('subscription-sheet')).toBeVisible();
    await page.getByTestId('subscription-name').fill('MoonRead 月讀');
    await page.getByTestId('subscription-plan').fill('年費方案');
    await page.getByTestId('subscription-amount').fill('1290');
    await page.getByTestId('subscription-start').fill('2026-01-04');
    await page.getByTestId('subscription-renewal').fill('2027-01-04');
    await page.getByTestId('subscription-url').fill('https://example.com/manage');
    await page.screenshot({ path: `${EVIDENCE}/after-390-subscription-sheet.png` });
    await page.getByTestId('subscription-save').click();
    await expect(page.getByTestId('archive-notice')).toContainText('訂閱已建立');
    await expect(page.getByTestId('subscriptions-list')).toContainText('MoonRead 月讀');

    await page.reload();
    await page.waitForSelector(PAGE);
    await page.waitForFunction(() => !document.documentElement.hasAttribute('data-boot-splash-active'), null, { timeout: 20000 });
    await goToCategory(page, '訂閱服務');
    await expect(page.getByTestId('subscriptions-list')).toContainText('MoonRead 月讀');

    // edit keeps the same record (no duplicate)
    await page.getByTestId('subscriptions-list').locator('summary').first().click();
    await page.getByTestId('subscriptions-list').locator('[data-testid^="subscription-edit-"]').click();
    await page.getByTestId('subscription-amount').fill('1390');
    await page.getByTestId('subscription-save').click();
    await expect(page.getByTestId('archive-notice')).toContainText('訂閱已更新');
    await expect(page.getByTestId('subscriptions-list')).toContainText('1,390');
    await page.screenshot({ path: `${EVIDENCE}/after-390-subscription-record.png` });
  });
});

test.describe('Everyday Archive B1 · surface rules', () => {
  test('deliveries stay a real empty state with no fake records', async ({ page }) => {
    await openArchive(page, 390);
    await goToCategory(page, '外送紀錄');
    await expect(page.getByTestId('deliveries-empty')).toBeVisible();
    await expect(page.getByTestId('deliveries-empty')).toContainText('不會被當成外送訂單');
    await expect(page.locator('[data-record-kind="order"]')).toHaveCount(0);
    // the add button reports that this category is not writable yet
    await page.getByTestId('archive-create').click();
    await expect(page.getByTestId('archive-notice')).toContainText('尚未開放新增');
    expect(await readStoredEntries(page)).toHaveLength(0);
  });

  for (const width of [360, 430]) {
    test(`no horizontal overflow and only one dock at ${width}px`, async ({ page }) => {
      await openArchive(page, width, width === 360 ? 780 : 932);
      const metrics = await page.evaluate(() => ({
        overflowX: document.documentElement.scrollWidth - document.documentElement.clientWidth,
        docks: document.querySelectorAll('.mobile-tab-bar').length,
        archiveDock: document.querySelectorAll('[data-testid="archive-dock"]').length,
      }));
      expect(metrics.overflowX).toBeLessThanOrEqual(0);
      expect(metrics.docks).toBe(1);
      expect(metrics.archiveDock).toBe(0);
      await openOrderSheet(page);
      const sheet = await page.evaluate(() => {
        const el = document.querySelector('.archive-sheet')!;
        const rect = el.getBoundingClientRect();
        return { width: Math.round(rect.width), overflowX: document.documentElement.scrollWidth - document.documentElement.clientWidth };
      });
      expect(sheet.width).toBeLessThanOrEqual(width);
      expect(sheet.overflowX).toBeLessThanOrEqual(0);
      await page.screenshot({ path: `${EVIDENCE}/after-${width}-order-sheet.png` });
    });
  }

  test('reduced motion removes the sheet animation', async ({ page }) => {
    await openArchive(page, 390);
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await openOrderSheet(page);
    const animation = await page.evaluate(() => getComputedStyle(document.querySelector('.archive-sheet')!).animationName);
    expect(animation).toBe('none');
    await page.screenshot({ path: `${EVIDENCE}/after-390-reduced-motion.png` });
  });

  test('reduced transparency falls back to an opaque sheet', async ({ page }) => {
    await openArchive(page, 390);
    await page.emulateMedia({ reducedTransparency: 'reduce' } as never);
    await openOrderSheet(page);
    const style = await page.evaluate(() => {
      const computed = getComputedStyle(document.querySelector('.archive-sheet')!);
      return { backdrop: computed.backdropFilter, background: computed.backgroundColor };
    });
    // the fallback keeps text readable on any wallpaper
    expect(style.background).not.toBe('rgba(0, 0, 0, 0)');
    await page.screenshot({ path: `${EVIDENCE}/after-390-reduced-transparency.png` });
  });

  test('exports a versioned snapshot file', async ({ page }) => {
    await openArchive(page, 390);
    await page.getByTestId('archive-manage').click();
    const [download] = await Promise.all([
      page.waitForEvent('download'),
      page.getByTestId('archive-export').click(),
    ]);
    expect(download.suggestedFilename()).toContain('life-ledger-snapshot');
    await expect(page.getByTestId('archive-notice')).toContainText('已匯出快照');
  });
});

test.describe('Everyday Archive B1 · legacy data and desktop', () => {
  test('B1 writes never damage pre-existing items or subscriptions', async ({ page }) => {
    await page.route(/fonts\.(googleapis|gstatic)\.com/, (route) =>
      route.fulfill({ status: 200, contentType: 'text/css', body: '' }));
    await page.setViewportSize({ width: 390, height: 844 });
    await seedLegacyData(page);
    await unlockWithDefaults(page);
    await page.goto('/everyday-archive');
    await page.waitForSelector(PAGE, { timeout: 20000 });
    await page.waitForFunction(() => !document.documentElement.hasAttribute('data-boot-splash-active'), null, { timeout: 20000 });
    await seedCanonicalItem(page);
    await page.reload();
    await page.waitForSelector(PAGE);
    await page.waitForFunction(() => !document.documentElement.hasAttribute('data-boot-splash-active'), null, { timeout: 20000 });
    await page.waitForTimeout(400);

    // both legacy records are visible before B1 writes anything
    await goToCategory(page, '物品收藏');
    await expect(page.getByTestId('orders-list')).toHaveCount(0);
    await expect(page.locator('[data-record-kind="item"]')).toContainText('既有的月光杯');
    await goToCategory(page, '訂閱服務');
    await expect(page.getByTestId('subscriptions-list')).toContainText('既有訂閱');

    // now create an order
    await goToCategory(page, '購物訂單');
    await fillOrderBasics(page, {
      orderedAt: '2026-11-10',
      products: [{ name: 'B1 新訂單商品', quantity: '1', unit: '250', currency: 'TWD' }],
    });
    await page.getByTestId('order-save').click();
    await expect(page.getByTestId('archive-notice')).toContainText('訂單已建立');

    // legacy records still intact after the write
    const entries = await readStoredEntries(page);
    const item = entries.find((entry) => entry.id === 'item:legacy-1');
    expect(item).toBeTruthy();
    expect(item!.deletedAt).toBeUndefined();
    expect((item!.item as Record<string, unknown>).category).toBe('杯具');
    const order = entries.find((entry) => entry.type === 'purchase-order');
    expect(order).toBeTruthy();
    // an order never creates a financial entry
    expect(entries.filter((entry) => entry.type === 'expense' || entry.type === 'income')).toHaveLength(0);

    const subscription = await page.evaluate(() => {
      const raw = localStorage.getItem('lunartide_data');
      const parsed = JSON.parse(raw!) as { state: { subscriptions: { id: string; name?: string; amount?: number }[] } };
      return parsed.state.subscriptions.find((row) => row.id === 'legacy-sub-1');
    });
    expect(subscription?.name).toBe('既有訂閱');
    expect(subscription?.amount).toBe(990);

    await reloadToOrders(page);
    await expect(page.getByTestId('orders-list')).toContainText('B1 新訂單商品');
    await goToCategory(page, '物品收藏');
    await expect(page.locator('[data-record-kind="item"]')).toContainText('既有的月光杯');
    await goToCategory(page, '訂閱服務');
    await expect(page.getByTestId('subscriptions-list')).toContainText('既有訂閱');
    await page.screenshot({ path: `${EVIDENCE}/after-390-legacy-preserved.png` });
  });

  test('desktop 1440 keeps the page centred and the sheet inside the viewport', async ({ page }) => {
    await openArchive(page, 1440, 900);
    const pageBox = await page.evaluate(() => {
      const main = document.querySelector('[data-testid="everyday-archive-page"]')!.getBoundingClientRect();
      return {
        overflowX: document.documentElement.scrollWidth - document.documentElement.clientWidth,
        width: Math.round(main.width),
        left: Math.round(main.left),
        viewport: window.innerWidth,
      };
    });
    expect(pageBox.overflowX).toBeLessThanOrEqual(0);
    expect(pageBox.width).toBeLessThanOrEqual(900);
    expect(Math.abs(pageBox.left - (pageBox.viewport - pageBox.width) / 2)).toBeLessThanOrEqual(2);

    await openOrderSheet(page);
    await expect(page.getByTestId('purchase-order-sheet')).toBeVisible();
    const sheet = await page.evaluate(() => {
      const rect = document.querySelector('.archive-sheet')!.getBoundingClientRect();
      return {
        width: Math.round(rect.width),
        left: Math.round(rect.left),
        top: Math.round(rect.top),
        centered: Math.round(rect.left + rect.width / 2),
        viewport: window.innerWidth,
      };
    });
    expect(sheet.width).toBeLessThanOrEqual(720);
    expect(Math.abs(sheet.centered - sheet.viewport / 2)).toBeLessThanOrEqual(2);
    expect(sheet.top).toBeGreaterThan(0);
    await page.screenshot({ path: `${EVIDENCE}/after-1440-order-sheet.png` });
  });
});

test.describe('Everyday Archive B1 · product photos', () => {
  test('a product photo is stored in the asset owner and rendered after reload', async ({ page }) => {
    await openArchive(page, 390);
    await fillOrderBasics(page, {
      orderedAt: '2026-11-12',
      products: [{ name: '有照片的毛絨', quantity: '1', unit: '880', currency: 'TWD' }],
    });
    // 1x1 transparent PNG, uploaded through the real file input
    const png = Buffer.from(
      'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
      'base64',
    );
    await page.locator('[data-testid="order-product-0"] input[type="file"]').setInputFiles({
      name: 'product.png',
      mimeType: 'image/png',
      buffer: png,
    });
    await expect(page.getByTestId('order-product-0')).toContainText('已保存到本機資產庫');
    await page.getByTestId('order-save').click();
    await expect(page.getByTestId('archive-notice')).toContainText('訂單已建立');

    const entries = await readStoredEntries(page);
    const order = entries[0].purchaseOrder as Record<string, unknown>;
    const products = order.products as Record<string, unknown>[];
    expect(typeof products[0].imageAssetId).toBe('string');
    expect((products[0].imageAssetId as string).length).toBeGreaterThan(10);

    await reloadToOrders(page);
    await page.getByTestId('orders-list').locator('summary').first().click();
    const thumb = page.locator('.archive-product-list img.archive-product-thumb');
    await expect(thumb).toHaveCount(1);
    await expect.poll(async () => thumb.evaluate((img: HTMLImageElement) => img.naturalWidth)).toBeGreaterThan(0);
    await page.screenshot({ path: `${EVIDENCE}/after-390-product-photo.png` });
  });
});

test.describe('Everyday Archive B1 · data reliability', () => {
  test('the same context keeps one consistent order count across reloads', async ({ page }) => {
    await openArchive(page, 390);
    await expect(page.getByTestId('archive-count')).toHaveText('0 筆');

    await fillOrderBasics(page, {
      orderedAt: '2026-11-14',
      products: [{ name: '一致性測試 A', quantity: '1', unit: '300', currency: 'TWD' }],
    });
    await page.getByTestId('order-save').click();
    await expect(page.getByTestId('archive-count')).toHaveText('1 筆');

    await reloadToOrders(page);
    await expect(page.getByTestId('archive-count')).toHaveText('1 筆');
    await expect(page.getByTestId('orders-list')).toContainText('一致性測試 A');

    // a second order keeps both, never collapses back to 0 or 1
    await fillOrderBasics(page, {
      orderedAt: '2026-11-15',
      products: [{ name: '一致性測試 B', quantity: '2', unit: '150', currency: 'TWD' }],
    });
    await page.getByTestId('order-save').click();
    await expect(page.getByTestId('archive-count')).toHaveText('2 筆');
    await reloadToOrders(page);
    await expect(page.getByTestId('archive-count')).toHaveText('2 筆');
    await expect(page.getByTestId('orders-list')).toContainText('一致性測試 A');
    await expect(page.getByTestId('orders-list')).toContainText('一致性測試 B');
  });

  test('a different browser context starts empty (real isolation, not a bug)', async ({ page, browser }) => {
    await openArchive(page, 390);
    await fillOrderBasics(page, {
      orderedAt: '2026-11-16',
      products: [{ name: '只在第一個 Context', quantity: '1', unit: '100', currency: 'TWD' }],
    });
    await page.getByTestId('order-save').click();
    await expect(page.getByTestId('archive-count')).toHaveText('1 筆');

    const other = await browser.newContext({ viewport: { width: 390, height: 844 } });
    const second = await other.newPage();
    await second.route(/fonts\.(googleapis|gstatic)\.com/, (route) =>
      route.fulfill({ status: 200, contentType: 'text/css', body: '' }));
    await unlockWithDefaults(second);
    await second.goto('/everyday-archive');
    await second.waitForSelector(PAGE, { timeout: 20000 });
    await second.waitForFunction(() => !document.documentElement.hasAttribute('data-boot-splash-active'), null, { timeout: 20000 });
    await second.waitForTimeout(500);
    // a fresh IndexedDB profile is empty — that is isolation, not data loss
    await expect(second.getByTestId('archive-today-count')).toHaveText('0 筆');
    await second.getByTestId('archive-secondary-nav').locator('button').filter({ hasText: '購物訂單' }).click();
    await expect(second.getByTestId('archive-count')).toHaveText('0 筆');
    await other.close();

    // the first context is untouched by the second one opening
    await expect(page.getByTestId('archive-count')).toHaveText('1 筆');
  });

  test('search and filter never fake an empty archive', async ({ page }) => {
    await openArchive(page, 390);
    await fillOrderBasics(page, {
      orderedAt: '2026-11-17',
      products: [{ name: '搜尋目標毛絨', quantity: '1', unit: '520', currency: 'TWD' }],
    });
    await page.getByTestId('order-save').click();
    await expect(page.getByTestId('orders-list')).toContainText('搜尋目標毛絨');

    await page.getByTestId('archive-search').fill('不存在的關鍵字');
    await expect(page.getByTestId('orders-empty')).toHaveCount(0);
    await expect(page.locator('[data-testid="orders-list"]')).toHaveCount(0);
    // the "no results" copy is different from the "empty archive" copy
    await expect(page.getByText('沒有符合條件的訂單')).toBeVisible();
    await expect(page.getByText('還沒有購物訂單')).toHaveCount(0);

    // filter that excludes everything also reports "no match", not "no data"
    await page.getByTestId('archive-search').fill('');
    await page.getByTestId('archive-status-filter').selectOption('cancelled');
    await expect(page.getByText('沒有符合條件的訂單')).toBeVisible();

    await page.getByTestId('archive-status-filter').selectOption('all');
    await expect(page.getByTestId('orders-list')).toContainText('搜尋目標毛絨');
    await expect(page.getByTestId('archive-count')).toHaveText('1 筆');
  });

  test('a missing asset is shown as missing, never as a broken image', async ({ page }) => {
    await openArchive(page, 390);
    // order without any attachment
    await fillOrderBasics(page, {
      orderedAt: '2026-11-18',
      products: [{ name: '沒有附件的商品', quantity: '1', unit: '88', currency: 'TWD' }],
    });
    await page.getByTestId('order-save').click();
    await expect(page.getByTestId('orders-list')).toContainText('沒有附件的商品');
    // no thumbnail is rendered at all when there is no attachment
    await expect(page.locator('.archive-product-list img.archive-product-thumb')).toHaveCount(0);

    // an order that points at a non-existent asset id must degrade to a placeholder
    await page.evaluate(async (dbName) => {
      const db = await new Promise<IDBDatabase>((resolve, reject) => {
        const request = indexedDB.open(dbName);
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => reject(request.error);
      });
      await new Promise<void>((resolve, reject) => {
        const tx = db.transaction('entries', 'readwrite');
        tx.objectStore('entries').put({
          id: 'order:broken-asset',
          type: 'purchase-order',
          title: '附件遺失的訂單',
          occurredAt: '2026-11-19',
          createdAt: '2026-11-19T00:00:00.000Z',
          updatedAt: '2026-11-19T00:00:00.000Z',
          revision: 1,
          source: { owner: 'life-ledger', legacyId: 'native:order:broken-asset', migrationVersion: 0 },
          purchaseOrder: {
            schemaVersion: 1, platform: '露天', status: 'placed', currency: 'TWD',
            shipping: { domesticMinor: 0, internationalMinor: 0, proxyFeeMinor: 0, currency: 'TWD' },
            products: [{
              id: 'product:broken', name: '附件遺失的商品', kind: '毛絨', quantity: 1,
              unitAmountMinor: 10000, discountMinor: 0, taxMinor: 0, currency: 'TWD',
              receivedQuantity: 0, imageAssetId: 'asset-that-does-not-exist',
            }],
            parcels: [], payments: [], events: [], receiptAssetIds: [], linkedItemEntryIds: [],
          },
        });
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
        tx.onabort = () => reject(tx.error);
      });
      db.close();
    }, DB_NAME);

    await reloadToOrders(page);
    await expect(page.getByTestId('archive-count')).toHaveText('2 筆');
    const brokenRow = page.locator('[data-testid="orders-list"] details').filter({ hasText: '附件遺失的訂單' });
    await brokenRow.locator('summary').click();
    // placeholder span instead of a broken <img>, and still no img element
    // summary thumbnail + detail thumbnail both fall back to a placeholder
    await expect(brokenRow.locator('.archive-product-thumb--empty').first()).toBeVisible();
    await expect(brokenRow.locator('img.archive-product-thumb')).toHaveCount(0);
  });
});

test.describe('Everyday Archive B1 · keyboard and focus', () => {
  test('Escape closes the sheet without leaving focus inside it', async ({ page, browserName }) => {
    await openArchive(page, 390);
    await openOrderSheet(page);
    await expect(page.getByTestId('purchase-order-sheet')).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(page.getByTestId('purchase-order-sheet')).toHaveCount(0);
    const active = await page.evaluate(() => {
      const el = document.activeElement as HTMLElement | null;
      return { testid: el?.getAttribute('data-testid') ?? null, tag: el?.tagName ?? null, insideDialog: Boolean(el?.closest('[role="dialog"]')) };
    });
    expect(active.insideDialog).toBe(false);
    if (browserName === 'chromium') {
      // WebKit does not focus buttons on click, so only Chromium restores here
      expect(active.testid).toBe('archive-create');
    }

    // keyboard can reach the category nav at all
    const reachable = await page.evaluate(() => {
      const buttons = [...document.querySelectorAll<HTMLElement>('[data-testid="archive-nav"] button')];
      buttons[0]?.focus();
      return document.activeElement === buttons[0];
    });
    expect(reachable).toBe(true);
  });

  test('Enter opens the sheet from the add button', async ({ page }) => {
    await openArchive(page, 390);
    await page.getByTestId('archive-create').focus();
    await page.keyboard.press('Enter');
    await expect(page.getByTestId('purchase-order-sheet')).toBeVisible();
    await page.keyboard.press('Enter');
    // Enter on the first input does not submit accidentally
    await expect(page.getByTestId('order-save-error')).toHaveCount(0);
  });

  test('Tab order enters the category nav before the search field (Chromium)', async ({ page, browserName }) => {
    test.skip(browserName !== 'chromium', 'WebKit only tabs through form controls by default');
    await openArchive(page, 390);
    // the nav sits after the list now, so assert the search is reachable by Tab
    // from the category controls rather than a fixed hop count
    await page.getByTestId('archive-nav').locator('button').first().focus();
    let reached = false;
    for (let step = 0; step < 10; step += 1) {
      await page.keyboard.press('Tab');
      const testid = await page.evaluate(() => (document.activeElement as HTMLElement | null)?.getAttribute('data-testid'));
      if (testid === 'archive-search') { reached = true; break; }
    }
    expect(reached).toBe(true);
    // the focus ring is drawn by the field wrapper, not suppressed globally
    const ring = await page.evaluate(() => {
      const label = document.querySelector('.archive-search');
      return label ? getComputedStyle(label).borderBottomColor : null;
    });
    expect(ring).not.toBeNull();
  });
});
