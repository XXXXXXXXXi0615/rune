import { expect, test, type Page } from '@playwright/test';
import { unlockWithDefaults } from './helpers/unlock';

const DATE = '2026-09-12';
const EMPTY_DATE = '2026-09-10';
const VIEWPORTS = [{ width: 360, height: 800 }, { width: 390, height: 844 }, { width: 430, height: 932 }, { width: 1440, height: 900 }];

async function canonicalSnapshot(page: Page) {
  return page.evaluate(async () => {
    const state = JSON.parse(localStorage.getItem('lunartide_data') || '{}').state;
    const financeEntries = await new Promise<unknown[]>((resolve, reject) => {
      const request = indexedDB.open('lunartide-life-ledger-v1', 2);
      request.onsuccess = () => {
        const db = request.result;
        const read = db.transaction('entries').objectStore('entries').getAll();
        read.onsuccess = () => { resolve(read.result.filter((entry) => entry.type === 'income' || entry.type === 'expense')); db.close(); };
        read.onerror = () => reject(read.error);
      };
      request.onerror = () => reject(request.error);
    });
    return { financeEntries, moonDewLedger: state.moonDewLedger };
  });
}

async function boot(page: Page, viewport: { width: number; height: number }) {
  const errors = { console: [] as string[], page: [] as string[] };
  page.on('console', (message) => { if (message.type() === 'error') errors.console.push(message.text()); });
  page.on('pageerror', (error) => errors.page.push(error.message));
  await page.setViewportSize(viewport);
  await unlockWithDefaults(page);
  await page.addInitScript(({ date }) => {
    const raw = JSON.parse(localStorage.getItem('lunartide_data') || '{}');
    raw.state = { ...raw.state, moonDewLedger: [{ id: 'dew-2b3', amount: 88, source: 'manual_adjustment', reasonCode: 'seed', title: 'Seed', idempotencyKey: 'seed-2b3', createdAt: `${date}T08:00:00+08:00` }] };
    localStorage.setItem('lunartide_data', JSON.stringify(raw));
    window.__seed2b3 = async () => {
      const db = await new Promise<IDBDatabase>((resolve, reject) => { const request = indexedDB.open('lunartide-life-ledger-v1', 2); request.onsuccess = () => resolve(request.result); request.onerror = () => reject(request.error); });
      await new Promise<void>((resolve, reject) => { const tx = db.transaction('entries', 'readwrite'); tx.objectStore('entries').put({ id: 'finance-income-2b3', type: 'income', title: '收入', occurredAt: `${date}T09:00:00+08:00`, createdAt: `${date}T09:00:00+08:00`, source: { owner: 'life-ledger', legacyId: 'finance-income-2b3', migrationVersion: 2 }, monetary: { amountMinor: 30000, currency: 'TWD', accountId: 'cash', categoryId: 'other', origin: 'manual' } }); tx.objectStore('entries').put({ id: 'finance-expense-2b3', type: 'expense', title: '支出', occurredAt: `${date}T10:00:00+08:00`, createdAt: `${date}T10:00:00+08:00`, source: { owner: 'life-ledger', legacyId: 'finance-expense-2b3', migrationVersion: 2 }, monetary: { amountMinor: 12500, currency: 'TWD', accountId: 'cash', categoryId: 'food', origin: 'manual' } }); tx.oncomplete = () => resolve(); tx.onerror = () => reject(tx.error); });
      await new Promise<void>((resolve, reject) => { const tx = db.transaction('diet_receipts', 'readwrite'); tx.objectStore('diet_receipts').put({ id: 'receipt-2b3', source: { owner: 'life-ledger', legacyId: 'receipt-2b3', migrationVersion: 2 }, date, mealEntryIds: ['meal-2b3'], totals: { calories: 520, protein: 20, carbs: 40, fat: 12, water: 200 }, viewed: false, createdAt: `${date}T12:35:00+08:00`, updatedAt: `${date}T12:35:00+08:00` }); tx.oncomplete = () => resolve(); tx.onerror = () => reject(tx.error); });
      db.close();
    };
  }, { date: DATE });
  await page.goto(`/calendar?view=life&date=${DATE}`, { waitUntil: 'commit' });
  await expect(page.locator('#pre-splash')).toHaveCount(0, { timeout: 15_000 });
  await expect(page.getByTestId('life-workspace')).toBeVisible({ timeout: 15_000 });
  await page.evaluate(() => (window as Window & { __seed2b3?: () => Promise<void> }).__seed2b3?.());
  await page.reload({ waitUntil: 'commit' });
  await expect(page.locator('#pre-splash')).toHaveCount(0, { timeout: 15_000 });
  await expect(page.getByTestId('life-workspace')).toBeVisible({ timeout: 15_000 });
  return errors;
}

for (const viewport of VIEWPORTS) {
  test(`${viewport.width}x${viewport.height}: Ledger and Receipts project canonical data and empty dates`, async ({ page }, testInfo) => {
    const errors = await boot(page, viewport);
    const canonicalBefore = await canonicalSnapshot(page);
    const ledger = page.getByRole('button', { name: '潮汐账本', exact: true });
    await ledger.click();
    const panel = page.getByTestId('life-utility-panel');
    await panel.evaluate((node) => { node.dataset.instanceProof = 'phase-2b3'; });
    await expect(page.getByTestId('life-ledger-summary')).toContainText('$300.00');
    await expect(page.getByTestId('life-ledger-summary')).toContainText('$125.00');
    // Phase D: the reward currency is presented as 月印 (canonical moonDewLedger unchanged).
    await expect(panel).toContainText('月印餘額 88');
    // Phase B: cashflow retired — the canonical finance summary stays, the retired
    // money surface link is gone, and the surviving ledger actions remain.
    await expect(panel.getByRole('link', { name: '完整帳本' })).toHaveCount(0);
    // Phase D: the Tide Ledger is retired — the reward entry points at Home.
    await expect(page.getByRole('link', { name: '月印' })).toHaveAttribute('href', '/');
    // Phase C: the Life panel is the temporary entry point to the standalone utility.
    await expect(page.getByRole('link', { name: '換匯' })).toHaveAttribute('href', `/exchange?returnTo=${encodeURIComponent('/calendar?view=life')}`);
    await page.getByRole('button', { name: '收据', exact: true }).click();
    await expect(panel).toHaveAttribute('data-instance-proof', 'phase-2b3');
    await expect(page.getByTestId('life-receipt-summary')).toContainText('生活收據');
    await expect(page.getByTestId('life-receipt-summary').locator('li')).toHaveCount(1);
    await panel.evaluate((node) => node.scrollIntoView({ block: 'end' }));
    await page.waitForTimeout(320);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBe(0);
    const panelBox = await panel.boundingBox();
    const dock = page.locator('.mobile-tab-bar');
    if (await dock.isVisible()) {
      const dockBox = await dock.boundingBox();
      expect(panelBox).not.toBeNull();
      expect(dockBox).not.toBeNull();
      expect(panelBox!.y + panelBox!.height).toBeLessThanOrEqual(dockBox!.y + 1);
    }
    await page.screenshot({ path: `e2e/screenshots/calendar-life-2b3-${viewport.width}-${testInfo.project.name}.png` });

    await page.goto(`/calendar?view=life&date=${EMPTY_DATE}&sub=ledger`, { waitUntil: 'commit' });
    await expect(page.getByTestId('life-utility-panel')).toContainText('這一天沒有帳務紀錄。');
    await page.getByRole('button', { name: '收据', exact: true }).click();
    await expect(page.getByTestId('life-utility-panel')).toContainText('這一天沒有收據。');
    await page.waitForTimeout(320);
    const controls = await page.locator('.life-tools button:visible, .life-tools a:visible').evaluateAll((nodes) => nodes.map((node) => { const box = node.getBoundingClientRect(); return [box.width, box.height]; }));
    expect(controls.every(([width, height]) => width >= 44 && height >= 44)).toBe(true);
    expect(await canonicalSnapshot(page)).toEqual(canonicalBefore);
    expect(errors.console).toEqual([]);
    expect(errors.page).toEqual([]);
  });
}
