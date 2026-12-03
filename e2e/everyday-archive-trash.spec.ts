import { expect, test, type Page } from '@playwright/test';
import { unlockWithDefaults } from './helpers/unlock';

/**
 * Everyday Archive — financial soft delete + trash.
 *
 * Every case starts from a real canonical write. No mocked read model, no
 * direct store manipulation for the happy path; the only direct IndexedDB
 * writes are the deliberate conflict/failure simulations.
 */

const EVIDENCE = 'docs/reports/evidence/trash-proof';
const PAGE = '[data-testid="everyday-archive-page"]';
const DB_NAME = 'lunartide-life-ledger-v1';

type SeedOptions = { theme?: 'light' | 'dark'; preset?: string };

type EntryRow = {
  id: string;
  type: string;
  title: string;
  revision: number;
  deletedAt?: string;
  monetary?: { amountMinor: number; currency: string };
};

async function openArchive(page: Page, width = 390, height = 844, options: SeedOptions = {}) {
  await page.route(/fonts\.(googleapis|gstatic)\.com/, (route) =>
    route.fulfill({ status: 200, contentType: 'text/css', body: '' }));
  await unlockWithDefaults(page);
  await page.addInitScript(({ theme, preset }) => {
    const current = JSON.parse(localStorage.getItem('lunartide_data') || '{"state":{},"version":0}');
    current.state = { ...current.state, theme: theme ?? 'light' };
    localStorage.setItem('lunartide_data', JSON.stringify(current));
    localStorage.setItem('lunartide-theme-preset', JSON.stringify({ state: { presetId: preset ?? 'lunar-tide' }, version: 0 }));
  }, { theme: options.theme, preset: options.preset });
  await page.setViewportSize({ width, height });
  await page.goto('/everyday-archive');
  await page.waitForSelector(PAGE, { timeout: 20000 });
  await page.waitForFunction(() => !document.documentElement.hasAttribute('data-boot-splash-active'), null, { timeout: 20000 });
  await page.evaluate(() => document.querySelectorAll('.update-center-backdrop').forEach((el) => el.remove()));
  await page.waitForTimeout(350);
}

async function readEntries(page: Page): Promise<EntryRow[]> {
  return page.evaluate(async (dbName) => {
    const db = await new Promise<IDBDatabase>((resolve, reject) => {
      const request = indexedDB.open(dbName);
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    const rows = await new Promise<EntryRow[]>((resolve, reject) => {
      const tx = db.transaction('entries', 'readonly');
      const request = tx.objectStore('entries').getAll();
      request.onsuccess = () => resolve(request.result as EntryRow[]);
      request.onerror = () => reject(request.error);
    });
    db.close();
    return rows;
  }, DB_NAME);
}

async function fillQuick(page: Page, amount: string, title: string, currency?: string) {
  await page.getByTestId('archive-quick-record').click();
  await expect(page.getByTestId('quick-record-sheet')).toBeVisible();
  await page.getByTestId('quick-amount').fill(amount);
  await page.getByTestId('quick-title').fill(title);
  if (currency) await page.getByTestId('quick-currency').fill(currency);
}

async function saveQuick(page: Page) {
  await page.getByTestId('quick-save').click();
  await expect(page.getByTestId('receipt-sheet')).toBeVisible();
  await page.locator('.receipt-sheet__close').click();
  await expect(page.getByTestId('receipt-sheet')).toBeHidden();
}

async function createSpend(page: Page, amount: string, title: string, currency?: string) {
  await fillQuick(page, amount, title, currency);
  await saveQuick(page);
  const entries = await readEntries(page);
  const created = entries.find((entry) => entry.title === title);
  expect(created, `canonical entry for ${title}`).toBeTruthy();
  return created!;
}

async function openTrash(page: Page) {
  await page.getByTestId('archive-trash-open').click();
  await expect(page.getByTestId('trash-sheet')).toBeVisible();
  // the sheet fades/rises in; screenshots and geometry should see the settled state
  await page.waitForTimeout(260);
}

test.describe('Archive trash · soft delete', () => {
  test('deleting a spend hides it, keeps the canonical row, and shows it in the trash', async ({ page }) => {
    await openArchive(page);
    const keep = await createSpend(page, '80', '月光紅茶');
    const remove = await createSpend(page, '135', '燕麥拿鐵');
    await expect(page.getByTestId('spend-list')).toContainText('燕麥拿鐵');
    await expect(page.getByTestId('archive-today-count')).toHaveText('2 筆');
    await expect(page.getByTestId('archive-today-total')).toContainText('215');

    await page.getByTestId(`spend-delete-${remove.id}`).click();
    await expect(page.getByTestId('archive-today-count')).toHaveText('1 筆');
    await expect(page.getByTestId('archive-today-total')).toContainText('80');
    await expect(page.getByTestId('archive-today-total')).not.toContainText('135');
    await expect(page.getByTestId('spend-list')).not.toContainText('燕麥拿鐵');
    await expect(page.getByTestId('spend-list')).toContainText('月光紅茶');
    await expect(page.getByTestId('archive-notice')).toContainText('垃圾桶');

    const entries = await readEntries(page);
    const deleted = entries.find((entry) => entry.id === remove.id)!;
    expect(deleted.deletedAt).toBeTruthy();
    expect(deleted.revision).toBe(2);
    expect(entries.find((entry) => entry.id === keep.id)!.deletedAt).toBeUndefined();
    expect(entries).toHaveLength(2);

    await openTrash(page);
    await expect(page.getByTestId(`trash-row-${remove.id}`)).toBeVisible();
    await expect(page.getByTestId(`trash-row-${remove.id}`)).toContainText('燕麥拿鐵');
    await expect(page.getByTestId(`trash-row-${remove.id}`)).toContainText('135');
    await expect(page.getByTestId(`trash-row-${remove.id}`)).toContainText('刪除於');
    // the trash never opens a receipt or a print surface
    await expect(page.getByTestId('receipt-sheet')).toHaveCount(0);
    await page.screenshot({ path: `${EVIDENCE}/trash-390-light.png` });
  });

  test('trash survives a reload and restore puts the record back into the live list', async ({ page }) => {
    await openArchive(page);
    const remove = await createSpend(page, '260', '月見糰子');
    await page.getByTestId(`spend-delete-${remove.id}`).click();
    await expect(page.getByTestId(`spend-row-${remove.id}`)).toHaveCount(0);

    await page.reload();
    await page.waitForSelector(PAGE);
    await page.waitForFunction(() => !document.documentElement.hasAttribute('data-boot-splash-active'), null, { timeout: 20000 });
    await page.waitForTimeout(350);
    await expect(page.getByTestId(`spend-row-${remove.id}`)).toHaveCount(0);
    await openTrash(page);
    await expect(page.getByTestId(`trash-row-${remove.id}`)).toBeVisible();

    await page.getByTestId(`trash-restore-${remove.id}`).click();
    await expect(page.getByTestId('trash-sheet')).toBeVisible();
    await expect(page.getByTestId(`trash-row-${remove.id}`)).toHaveCount(0);
    await expect(page.getByTestId('spend-list')).toContainText('月見糰子');
    await expect(page.getByTestId('archive-today-count')).toHaveText('1 筆');
    await expect(page.getByTestId('archive-today-total')).toContainText('260');
    await expect(page.getByTestId('archive-notice')).toContainText('復原');

    const entries = await readEntries(page);
    const restored = entries.find((entry) => entry.id === remove.id)!;
    expect(restored.deletedAt).toBeUndefined();
    expect(restored.revision).toBe(3);
    await page.screenshot({ path: `${EVIDENCE}/restored-390-light.png` });
  });

  test('permanent deletion needs a second confirmation and cancelling keeps the record', async ({ page }) => {
    await openArchive(page);
    const remove = await createSpend(page, '64', '深夜布丁');
    await page.getByTestId(`spend-delete-${remove.id}`).click();
    await expect(page.getByTestId(`spend-row-${remove.id}`)).toHaveCount(0);

    await openTrash(page);
    const row = page.getByTestId(`trash-row-${remove.id}`);
    await row.getByRole('button', { name: '永久刪除' }).click();
    await expect(row.getByRole('button', { name: '確定永久刪除' })).toBeVisible();
    await page.waitForTimeout(220);
    await page.screenshot({ path: `${EVIDENCE}/trash-confirm-390.png` });
    await row.getByRole('button', { name: '取消' }).click();
    await expect(row).toBeVisible();
    expect((await readEntries(page)).find((entry) => entry.id === remove.id)).toBeTruthy();

    await row.getByRole('button', { name: '永久刪除' }).click();
    await row.getByRole('button', { name: '確定永久刪除' }).click();
    await expect(page.getByTestId(`trash-row-${remove.id}`)).toHaveCount(0);
    await expect(page.getByTestId('trash-sheet')).toContainText('垃圾桶是空的');
    expect((await readEntries(page)).find((entry) => entry.id === remove.id)).toBeUndefined();
  });

  test('double clicking delete never removes two records or writes twice', async ({ page }) => {
    await openArchive(page);
    const first = await createSpend(page, '10', '第一筆');
    const second = await createSpend(page, '20', '第二筆');

    const button = page.getByTestId(`spend-delete-${first.id}`);
    await button.click();
    await button.click({ force: true }).catch(() => {});
    await expect(page.getByTestId(`spend-row-${first.id}`)).toHaveCount(0);
    await expect(page.getByTestId(`spend-row-${second.id}`)).toBeVisible();

    const entries = await readEntries(page);
    expect(entries).toHaveLength(2);
    expect(entries.find((entry) => entry.id === first.id)!.deletedAt).toBeTruthy();
    expect(entries.find((entry) => entry.id === second.id)!.deletedAt).toBeUndefined();
  });
});

test.describe('Archive trash · failure and concurrency', () => {
  test('a failed soft delete keeps the record live and never fills the trash', async ({ page }) => {
    await page.addInitScript(() => {
      const put = IDBObjectStore.prototype.put;
      IDBObjectStore.prototype.put = function patched(this: IDBObjectStore, ...args: Parameters<IDBObjectStore['put']>) {
        const record = args[0] as { deletedAt?: string } | undefined;
        if (this.name === 'entries' && record?.deletedAt) {
          throw new DOMException('blocked for the failure case', 'DataError');
        }
        return put.apply(this, args);
      };
    });
    await openArchive(page);
    const row = await createSpend(page, '48', '失敗測試');
    await page.getByTestId(`spend-delete-${row.id}`).click();
    await expect(page.getByTestId('archive-notice')).toContainText('刪除失敗');
    await expect(page.getByTestId(`spend-row-${row.id}`)).toBeVisible();

    await openTrash(page);
    await expect(page.getByTestId('trash-sheet')).toContainText('垃圾桶是空的');
    const stored = (await readEntries(page)).find((entry) => entry.id === row.id)!;
    expect(stored.deletedAt).toBeUndefined();
  });

  test('a stale revision from another surface reports a conflict and leaves the record in the trash', async ({ page }) => {
    await openArchive(page);
    const row = await createSpend(page, '99', '版本衝突');
    await page.getByTestId(`spend-delete-${row.id}`).click();
    await openTrash(page);

    await page.evaluate(async ({ dbName, id }) => {
      const db = await new Promise<IDBDatabase>((resolve, reject) => {
        const request = indexedDB.open(dbName);
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => reject(request.error);
      });
      const current = await new Promise<Record<string, unknown>>((resolve, reject) => {
        const tx = db.transaction('entries', 'readonly');
        const request = tx.objectStore('entries').get(id);
        request.onsuccess = () => resolve(request.result as Record<string, unknown>);
        request.onerror = () => reject(request.error);
      });
      await new Promise<void>((resolve, reject) => {
        const tx = db.transaction('entries', 'readwrite');
        tx.objectStore('entries').put({ ...current, revision: (current.revision as number) + 1, title: '版本衝突（另一頁修改）' });
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
      });
      db.close();
    }, { dbName: DB_NAME, id: row.id });

    await page.getByTestId(`trash-restore-${row.id}`).click();
    await expect(page.getByTestId('trash-error')).toContainText('已被修改');
    expect((await readEntries(page)).find((entry) => entry.id === row.id)!.deletedAt).toBeTruthy();
  });
});

test.describe('Archive trash · multi-currency and surfaces', () => {
  test('a USD record keeps its own minor-unit amount in the trash', async ({ page }) => {
    await openArchive(page);
    const row = await createSpend(page, '12.34', 'Overseas tea', 'USD');
    await page.getByTestId(`spend-delete-${row.id}`).click();
    await openTrash(page);
    await expect(page.getByTestId(`trash-row-${row.id}`)).toContainText('12.34');
    await expect(page.getByTestId('trash-sheet')).not.toContainText('123.40');
    await page.screenshot({ path: `${EVIDENCE}/trash-usd-390.png` });
  });

  for (const width of [360, 430]) {
    test(`trash has no horizontal overflow at ${width}px`, async ({ page }) => {
      await openArchive(page, width, 844);
      const row = await createSpend(page, '135', '這是一個很長的商家名稱用來測試垃圾桶換行是否會撐破版面');
      await page.getByTestId(`spend-delete-${row.id}`).click();
      await openTrash(page);
      const metrics = await page.evaluate(() => {
        const sheet = document.querySelector('[data-testid="trash-sheet"]')!.getBoundingClientRect();
        const list = document.querySelector('.trash-list')?.getBoundingClientRect();
        return {
          sheet: { left: sheet.left, right: sheet.right },
          list: list ? { left: list.left, right: list.right } : null,
          scrollWidth: document.documentElement.scrollWidth,
          viewport: window.innerWidth,
        };
      });
      expect(metrics.sheet.left).toBeGreaterThanOrEqual(0);
      expect(metrics.sheet.right).toBeLessThanOrEqual(metrics.viewport);
      expect(metrics.scrollWidth).toBeLessThanOrEqual(metrics.viewport);
      if (metrics.list) {
        expect(metrics.list.left).toBeGreaterThanOrEqual(0);
        expect(metrics.list.right).toBeLessThanOrEqual(metrics.viewport);
      }
      await page.screenshot({ path: `${EVIDENCE}/trash-${width}.png` });
    });
  }

  for (const name of ['dark', 'pearl'] as const) {
    test(`${name} theme keeps the trash readable`, async ({ page }) => {
      await openArchive(page, 390, 844, { theme: name === 'dark' ? 'dark' : 'light', preset: name === 'pearl' ? 'pearl' : 'lunar-tide' });
      const row = await createSpend(page, '135', '月光茶屋');
      await page.getByTestId(`spend-delete-${row.id}`).click();
      await openTrash(page);
      const colors = await page.evaluate(() => {
        const sheet = document.querySelector('[data-testid="trash-sheet"]')!;
        const title = document.querySelector('.trash-row__main strong')!;
        return {
          sheet: getComputedStyle(sheet).backgroundColor,
          title: getComputedStyle(title).color,
        };
      });
      expect(colors.sheet).not.toBe('rgba(0, 0, 0, 0)');
      expect(colors.title).not.toBe('rgba(0, 0, 0, 0)');
      await page.screenshot({ path: `${EVIDENCE}/trash-${name}-390.png` });
    });
  }

  test('desktop keeps the trash sheet centred and usable', async ({ page }) => {
    await openArchive(page, 1440, 900);
    const row = await createSpend(page, '135', '桌面測試');
    await page.getByTestId(`spend-delete-${row.id}`).click();
    await openTrash(page);
    const box = await page.getByTestId('trash-sheet').boundingBox();
    expect(box).toBeTruthy();
    const leftGap = box!.x;
    const rightGap = 1440 - (box!.x + box!.width);
    expect(Math.abs(leftGap - rightGap)).toBeLessThan(4);
    await page.screenshot({ path: `${EVIDENCE}/trash-desktop-1440.png` });
  });
});
