import { expect, test, type Page } from '@playwright/test';
import { unlockWithDefaults } from './helpers/unlock';

const EVIDENCE = 'docs/reports/evidence/quick-record-proof';
const PAGE = '[data-testid="everyday-archive-page"]';
const DB_NAME = 'lunartide-life-ledger-v1';

async function openArchive(page: Page, width = 390, height = 844) {
  await page.route(/fonts\.(googleapis|gstatic)\.com/, (route) =>
    route.fulfill({ status: 200, contentType: 'text/css', body: '' }));
  await page.setViewportSize({ width, height });
  await unlockWithDefaults(page);
  await page.goto('/everyday-archive');
  await page.waitForSelector(PAGE, { timeout: 20000 });
  await page.waitForFunction(() => !document.documentElement.hasAttribute('data-boot-splash-active'), null, { timeout: 20000 });
  await page.evaluate(() => document.querySelectorAll('.update-center-backdrop').forEach((el) => el.remove()));
  await page.waitForTimeout(400);
}

async function readSpendEntries(page: Page) {
  return page.evaluate(async (dbName) => {
    const db = await new Promise<IDBDatabase>((resolve, reject) => {
      const request = indexedDB.open(dbName);
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    const rows = await new Promise<Record<string, unknown>[]>((resolve, reject) => {
      const tx = db.transaction('entries', 'readonly');
      const request = tx.objectStore('entries').getAll();
      request.onsuccess = () => resolve(request.result as Record<string, unknown>[]);
      request.onerror = () => reject(request.error);
    });
    db.close();
    return rows;
  }, DB_NAME);
}

async function fillQuick(page: Page, amount: string, title: string, options: { date?: string } = {}) {
  await page.getByTestId('archive-quick-record').click();
  await expect(page.getByTestId('quick-record-sheet')).toBeVisible();
  await page.getByTestId('quick-amount').fill(amount);
  await page.getByTestId('quick-title').fill(title);
  if (options.date) await page.getByTestId('quick-date').fill(options.date);
}

test.describe('Quick Record · minimal input', () => {
  test('three fields are enough, and the record survives a reload', async ({ page }) => {
    await openArchive(page);
    await expect(page.getByTestId('archive-today-count')).toHaveText('0 筆');
    await page.screenshot({ path: `${EVIDENCE}/after-390-home-empty.png` });

    await fillQuick(page, '135', '燕麥拿鐵');
    await page.getByTestId('quick-save').click();

    // the saved receipt opens only after a committed write
    await expect(page.getByTestId('receipt-sheet')).toBeVisible();
    await expect(page.getByTestId('receipt-paper')).toContainText('燕麥拿鐵');
    await expect(page.getByTestId('receipt-paper')).toContainText('135');
    await expect(page.getByTestId('receipt-sheet')).toHaveAttribute('data-receipt-draft', 'false');
    await page.screenshot({ path: `${EVIDENCE}/after-390-receipt-saved.png` });

    const entries = await readSpendEntries(page);
    expect(entries).toHaveLength(1);
    expect(entries[0].type).toBe('expense');
    // a spend must be negative; a positive amount would become income
    expect((entries[0].monetary as Record<string, number>).amountMinor).toBe(-13500);
    expect(entries[0].title).toBe('燕麥拿鐵');

    await page.reload();
    await page.waitForSelector(PAGE);
    await page.waitForFunction(() => !document.documentElement.hasAttribute('data-boot-splash-active'), null, { timeout: 20000 });
    await page.waitForTimeout(400);
    // the boot-time legacy migration must not re-import the cached transaction
    const afterReload = await readSpendEntries(page);
    expect(afterReload).toHaveLength(1);
    await expect(page.getByTestId('archive-today-count')).toHaveText('1 筆');
    await expect(page.getByTestId('archive-today-total')).toContainText('135');
    await expect(page.getByTestId('spend-list')).toContainText('燕麥拿鐵');
    await page.screenshot({ path: `${EVIDENCE}/after-390-home-with-record.png` });
  });

  test('an ordinary spend never needs a purchase-order category first', async ({ page }) => {
    await openArchive(page);
    // the create surface is reachable from the landing view without entering 購物訂單
    await fillQuick(page, '80', '手搖飲');
    await page.getByTestId('quick-save').click();
    await expect(page.getByTestId('receipt-sheet')).toBeVisible();
    await page.getByTitle('關閉').click().catch(() => page.locator('.receipt-sheet__close').click());

    const entries = await readSpendEntries(page);
    expect(entries).toHaveLength(1);
    expect((entries[0].monetary as Record<string, string>).categoryId).toBe('其他');
    // no purchase order was created as a side effect
    expect(entries.filter((entry) => entry.type === 'purchase-order')).toHaveLength(0);
  });

  test('the draft preview never writes anything', async ({ page }) => {
    await openArchive(page);
    await fillQuick(page, '42', '測試草稿');
    await page.getByTestId('quick-preview').click();
    await expect(page.getByTestId('receipt-sheet')).toHaveAttribute('data-receipt-draft', 'true');
    await expect(page.getByTestId('receipt-sheet')).toContainText('尚未保存');
    expect(await readSpendEntries(page)).toHaveLength(0);
    await page.screenshot({ path: `${EVIDENCE}/after-390-receipt-draft.png` });

    // back to the form keeps the typed values
    await page.getByTestId('receipt-back-to-edit').click();
    await expect(page.getByTestId('quick-amount')).toHaveValue('42');
    await expect(page.getByTestId('quick-title')).toHaveValue('測試草稿');
  });

  test('a failed save keeps the draft and writes nothing', async ({ page }) => {
    await openArchive(page);
    await page.getByTestId('archive-quick-record').click();
    await page.getByTestId('quick-amount').fill('0');
    await page.getByTestId('quick-title').fill('沒有金額');
    await page.getByTestId('quick-save').click();
    await expect(page.getByTestId('quick-issues')).toBeVisible();
    await expect(page.getByTestId('quick-title')).toHaveValue('沒有金額');
    expect(await readSpendEntries(page)).toHaveLength(0);
    await page.screenshot({ path: `${EVIDENCE}/after-390-quick-validation.png` });
  });

  test('closing a dirty sheet asks first and keeps the input', async ({ page }) => {
    await openArchive(page);
    await page.getByTestId('archive-quick-record').click();
    await page.getByTestId('quick-title').fill('還沒存');
    let dialogText = '';
    page.once('dialog', async (dialog) => {
      dialogText = dialog.message();
      await dialog.dismiss();
    });
    await page.getByTestId('quick-record-sheet').locator('.receipt-sheet__close').click();
    await expect(page.getByTestId('quick-record-sheet')).toBeVisible();
    expect(dialogText).toContain('還沒有保存');
    await expect(page.getByTestId('quick-title')).toHaveValue('還沒存');
  });

  test('double clicking save creates exactly one record', async ({ page }) => {
    await openArchive(page);
    await fillQuick(page, '199', '重複點擊');
    await page.getByTestId('quick-save').click({ clickCount: 2, delay: 25 });
    await expect(page.getByTestId('receipt-sheet')).toBeVisible();
    await page.waitForTimeout(600);
    expect(await readSpendEntries(page)).toHaveLength(1);
  });
});

test.describe('Quick Record · receipt', () => {
  test('history re-opens the same receipt and PNG export works', async ({ page }) => {
    await openArchive(page);
    await fillQuick(page, '1280.5', '長名稱測試：月光限定版毛絨玩偶含運費');
    await page.getByTestId('quick-save').click();
    await expect(page.getByTestId('receipt-sheet')).toBeVisible();
    await page.locator('.receipt-sheet__close').click();
    await expect(page.getByTestId('receipt-sheet')).toHaveCount(0);

    // reopen from the timeline
    await page.getByTestId('spend-list').locator('.spend-row').first().click();
    await expect(page.getByTestId('receipt-paper')).toContainText('長名稱測試');
    await expect(page.getByTestId('receipt-paper')).toContainText('1,280.50');

    const [download] = await Promise.all([
      page.waitForEvent('download'),
      page.getByTestId('receipt-download').click(),
    ]);
    expect(download.suggestedFilename()).toMatch(/^receipt-.*\.png$/);
    const stream = await download.createReadStream();
    let bytes = 0;
    for await (const chunk of stream) bytes += (chunk as Buffer).length;
    // a real PNG, not an empty blob
    expect(bytes).toBeGreaterThan(8000);
    await expect(page.getByTestId('receipt-message')).toContainText('已匯出');
    await page.screenshot({ path: `${EVIDENCE}/after-390-receipt-export.png` });
  });

  test('the receipt total always equals the stored amount', async ({ page }) => {
    await openArchive(page);
    await fillQuick(page, '99.99', '對帳測試');
    await page.getByTestId('quick-save').click();
    await expect(page.getByTestId('receipt-paper')).toBeVisible();
    const entries = await readSpendEntries(page);
    const stored = Math.abs((entries[0].monetary as Record<string, number>).amountMinor);
    expect(stored).toBe(9999);
    await expect(page.getByTestId('receipt-paper')).toContainText('99.99');
    await expect(page.getByTestId('receipt-paper')).toContainText('TWD 99.99');
  });
});

test.describe('Quick Record · surfaces', () => {
  for (const width of [360, 430]) {
    test(`no overflow and a single dock at ${width}px`, async ({ page }) => {
      await openArchive(page, width, width === 360 ? 780 : 932);
      const metrics = await page.evaluate(() => ({
        overflowX: document.documentElement.scrollWidth - document.documentElement.clientWidth,
        docks: document.querySelectorAll('.mobile-tab-bar').length,
      }));
      expect(metrics.overflowX).toBeLessThanOrEqual(0);
      expect(metrics.docks).toBe(1);
      await page.getByTestId('archive-quick-record').click();
      const sheet = await page.evaluate(() => {
        const el = document.querySelector('.quick-record')!;
        const rect = el.getBoundingClientRect();
        return { width: Math.round(rect.width), left: Math.round(rect.left), overflowX: document.documentElement.scrollWidth - document.documentElement.clientWidth };
      });
      expect(sheet.width).toBeLessThanOrEqual(width);
      expect(sheet.left).toBeGreaterThanOrEqual(0);
      expect(sheet.overflowX).toBeLessThanOrEqual(0);
      await page.screenshot({ path: `${EVIDENCE}/after-${width}-quick-sheet.png` });
    });
  }

  test('reduced motion removes the receipt pop animation', async ({ page }) => {
    await openArchive(page);
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await fillQuick(page, '10', '動效測試');
    await page.getByTestId('quick-save').click();
    await expect(page.getByTestId('receipt-sheet')).toBeVisible();
    const animation = await page.evaluate(() => getComputedStyle(document.querySelector('.receipt-sheet')!).animationName);
    expect(animation).toBe('none');
  });

  test('scan entry is present but explicitly not available', async ({ page }) => {
    await openArchive(page);
    await expect(page.getByTestId('archive-scan')).toBeDisabled();
    await expect(page.getByTestId('archive-scan-note')).toContainText('尚未開放');
    // and it never fabricates a scanning result
    expect(await readSpendEntries(page)).toHaveLength(0);
  });
});
