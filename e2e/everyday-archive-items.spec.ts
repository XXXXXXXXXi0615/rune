import { expect, test, type Page } from '@playwright/test';
import { unlockWithDefaults } from './helpers/unlock';

const EVIDENCE = 'docs/reports/evidence/item-lifecycle';
const PAGE = '[data-testid="everyday-archive-page"]';
const DB_NAME = 'lunartide-life-ledger-v1';

type ThemeOptions = { theme?: 'light' | 'dark'; preset?: string };

async function openItems(page: Page, options: { width?: number; height?: number; legacy?: boolean } & ThemeOptions = {}) {
  await page.route(/fonts\.(googleapis|gstatic)\.com/, (route) =>
    route.fulfill({ status: 200, contentType: 'text/css', body: '' }));
  await page.setViewportSize({ width: options.width ?? 390, height: options.height ?? 844 });
  await unlockWithDefaults(page);
  await page.addInitScript((settings: ThemeOptions) => {
    localStorage.setItem('lunartide-theme-preset', JSON.stringify({ state: { presetId: settings.preset ?? 'lunar-tide' }, version: 0 }));
    if (settings.theme) {
      const raw = localStorage.getItem('lunartide_data');
      if (raw) {
        const parsed = JSON.parse(raw);
        parsed.state = { ...(parsed.state ?? {}), theme: settings.theme };
        localStorage.setItem('lunartide_data', JSON.stringify(parsed));
      }
    }
  }, options);
  if (options.legacy) await seedLegacyObjects(page);
  await page.goto('/everyday-archive?category=items');
  await page.waitForSelector(PAGE, { timeout: 20_000 });
  await waitForBoot(page);
  await expect(page.locator('#everyday-archive-section-title')).toHaveText('物品收藏');
  await expect(page.getByTestId('archive-item-summary')).toBeVisible();
}

async function waitForBoot(page: Page) {
  await page.waitForFunction(() => !document.documentElement.hasAttribute('data-boot-splash-active'), null, { timeout: 20_000 });
  await page.waitForFunction(() => !document.querySelector('#pre-splash'), null, { timeout: 20_000 });
  await page.evaluate(() => document.querySelectorAll('.update-center-backdrop').forEach((el) => el.remove()));
  await page.waitForTimeout(450);
}

async function seedLegacyObjects(page: Page) {
  await page.addInitScript(() => {
    const event = (id: string, objectId: string, to: string, from: string | undefined, at: number, reason: string) => ({
      id, objectId, to, from, action: 'transitioned', reason, emotion: 'fond', context: '日常', createdAt: at,
    });
    localStorage.setItem('lunartide_object_memory', JSON.stringify({
      state: {
        objects: [
          {
            id: 'legacy-cup', name: '舊杯子', category: '杯具', lifecycleState: 'farewell', startDate: '2024-01-01',
            usageDays: 900, notes: '陪了很久', usageLogs: [], lifecycleEvents: [
              event('legacy-e1', 'legacy-cup', 'aging', undefined, 1710000000000, '開始老化'),
              event('legacy-e2', 'legacy-cup', 'farewell', 'aging', 1720000000000, '準備告別'),
            ], createdAt: 1700000000000, updatedAt: 1720000000000,
          },
          {
            id: 'legacy-camera', name: '旅行相機', category: '電子', lifecycleState: 'active', startDate: '2026-01-15',
            usageDays: 0, notes: '第一次出國', usageLogs: [], lifecycleEvents: [], createdAt: 1730000000000, updatedAt: 1730000000000,
          },
          {
            id: 'legacy-lamp', name: '床邊小燈', category: '家具', lifecycleState: 'aging', startDate: '2025-02-01',
            usageDays: 0, notes: '', usageLogs: [], lifecycleEvents: [], createdAt: 1735000000000, updatedAt: 1735000000000,
          },
          {
            id: 'legacy-chair', name: '舊木椅', category: '家具', lifecycleState: 'retired', startDate: '2020-05-01',
            endDate: '2025-12-31', usageDays: 0, notes: '退役但留著', usageLogs: [], lifecycleEvents: [],
            createdAt: 1705000000000, updatedAt: 1735000000000,
          },
        ],
        lifecycleEvents: [],
      },
      version: 0,
    }));
  });
}

async function readCanonical(page: Page) {
  return page.evaluate(async (dbName) => {
    const db = await new Promise<IDBDatabase>((resolve, reject) => {
      const request = indexedDB.open(dbName);
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    const read = <T,>(store: string) => new Promise<T[]>((resolve, reject) => {
      const tx = db.transaction(store, 'readonly');
      const request = tx.objectStore(store).getAll();
      request.onsuccess = () => resolve(request.result as T[]);
      request.onerror = () => reject(request.error);
    });
    const items = (await read<Record<string, unknown>>('entries')).filter((entry) => entry.type === 'item');
    const events = await read<Record<string, unknown>>('item_lifecycle_events');
    db.close();
    return { items, events };
  }, DB_NAME);
}

async function createItem(page: Page, name: string, state: 'active' | 'aging' | 'farewell' | 'retired' = 'active', startDate = '2026-01-01') {
  await page.getByTestId('archive-create').click();
  await expect(page.getByTestId('item-sheet')).toBeVisible();
  await page.getByTestId('item-name').fill(name);
  await page.getByTestId('item-category').fill('杯具');
  await page.getByTestId('item-start-date').fill(startDate);
  await page.getByTestId(`item-status-${state}`).check();
  if (state === 'retired') await page.getByTestId('item-end-date').fill('2026-11-19');
  await page.getByTestId('item-save').click();
  await expect(page.getByTestId('item-sheet')).toHaveCount(0, { timeout: 10_000 });
}

test.describe('Everyday Archive · Item collection', () => {
  test('legacy Object Memory counts, dates and lifecycle events survive the move', async ({ page }) => {
    await openItems(page, { legacy: true });

    await page.goto('/objects');
    await page.waitForSelector('#objects-root', { timeout: 20_000 });
    await waitForBoot(page);
    await expect(page.locator('.olm-dash-card-num')).toHaveText(['1', '1', '1']);
    await expect(page.locator('.olm-dash-card-label')).toHaveText(['告別期', '使用中', '漸老']);
    await expect(page.locator('body')).toContainText('已退役 1 件 · 共 4 件物品被記住');
    await page.screenshot({ path: `${EVIDENCE}/legacy-dashboard-390.png` });

    await page.goto('/everyday-archive?category=items');
    await page.waitForSelector(PAGE, { timeout: 20_000 });
    await waitForBoot(page);
    await expect(page.getByTestId('item-summary-active')).toContainText('1');
    await expect(page.getByTestId('item-summary-aging')).toContainText('1');
    await expect(page.getByTestId('item-summary-farewell')).toContainText('1');
    await expect(page.getByTestId('item-summary-retired')).toContainText('1');
    await expect(page.getByTestId('archive-items-list')).toContainText('旅行相機');
    await expect(page.getByTestId('archive-items-list')).toContainText('床邊小燈');
    await expect(page.getByTestId('archive-items-list')).toContainText('舊杯子');
    await expect(page.getByTestId('archive-items-list')).toContainText('舊木椅');
    await page.screenshot({ path: `${EVIDENCE}/archive-legacy-390.png` });

    const cup = page.locator('[data-record-kind="item"]').filter({ hasText: '舊杯子' });
    await cup.click();
    await expect(page.getByTestId('item-sheet')).toBeVisible();
    await page.waitForTimeout(280);
    await expect(page.getByTestId('item-history')).toContainText('漸老 → 告別期');
    await expect(page.getByTestId('item-history')).toContainText('開始老化');
    await page.screenshot({ path: `${EVIDENCE}/legacy-item-history-390.png` });
    await page.getByTestId('item-status').scrollIntoViewIfNeeded();
    await page.waitForTimeout(200);
    await page.screenshot({ path: `${EVIDENCE}/item-status-390.png` });
    await page.keyboard.press('Escape');
    await expect(page.getByTestId('item-sheet')).toHaveCount(0);

    const canonical = await readCanonical(page);
    expect(canonical.items).toHaveLength(4);
    expect(canonical.events).toHaveLength(2);
    expect(canonical.items.find((entry) => entry.title === '舊杯子')).toMatchObject({
      item: { lifecycleState: 'farewell', startDate: '2024-01-01' },
    });
  });

  test('create, edit and reload keep the canonical item and append lifecycle history', async ({ page }) => {
    await openItems(page);
    await expect(page.getByTestId('archive-items-list')).toHaveCount(0);

    await createItem(page, '月光杯', 'aging', '2025-11-19');
    await expect(page.getByTestId('archive-items-list')).toContainText('月光杯');
    await expect(page.getByTestId('item-summary-aging')).toContainText('1');

    await page.reload();
    await page.waitForSelector(PAGE, { timeout: 20_000 });
    await waitForBoot(page);
    await expect(page.getByTestId('archive-items-list')).toContainText('月光杯');
    await expect(page.getByTestId('archive-items-list')).toContainText('365 天');

    const row = page.locator('[data-record-kind="item"]').filter({ hasText: '月光杯' });
    await row.click();
    await expect(page.getByTestId('item-sheet')).toBeVisible();
    await page.getByTestId('item-status-retired').check();
    await page.getByTestId('item-end-date').fill('2026-11-19');
    await page.getByTestId('item-save').click();
    await expect(page.getByTestId('item-sheet')).toHaveCount(0, { timeout: 10_000 });

    await expect(page.getByTestId('item-summary-aging')).toContainText('0');
    await expect(page.getByTestId('item-summary-retired')).toContainText('1');
    await row.click();
    await expect(page.getByTestId('item-history')).toContainText('漸老 → 已退役');
    await page.keyboard.press('Escape');

    const canonical = await readCanonical(page);
    const item = canonical.items.find((entry) => entry.title === '月光杯');
    expect(item).toMatchObject({ item: { lifecycleState: 'retired', endDate: '2026-11-19' } });
    expect(canonical.events.filter((event) => event.itemEntryId === item?.id)).toHaveLength(1);
  });

  test('photo asset persists through reload and stays inside the item row', async ({ page }) => {
    await openItems(page);
    await page.getByTestId('archive-create').click();
    await page.getByTestId('item-name').fill('有照片的杯子');
    await page.getByTestId('item-start-date').fill('2026-01-01');
    await page.getByTestId('item-photo').setInputFiles({
      name: 'cup.png',
      mimeType: 'image/png',
      buffer: Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAusB9Y9Zl9sAAAAASUVORK5CYII=', 'base64'),
    });
    await expect(page.getByTestId('item-photo-pick')).toBeVisible();
    await page.getByTestId('item-save').click();
    await expect(page.getByTestId('item-sheet')).toHaveCount(0, { timeout: 10_000 });
    await expect(page.locator('[data-record-kind="item"] img')).toHaveCount(1);

    await page.reload();
    await page.waitForSelector(PAGE, { timeout: 20_000 });
    await waitForBoot(page);
    await expect(page.locator('[data-record-kind="item"] img')).toHaveCount(1);
    await page.screenshot({ path: `${EVIDENCE}/item-photo-390.png` });
  });

  test('correcting a legacy item state appends history and never rewrites old events', async ({ page }) => {
    await openItems(page, { legacy: true });
    const cup = page.locator('[data-record-kind="item"]').filter({ hasText: '舊杯子' });
    await cup.click();
    await expect(page.getByTestId('item-history')).toContainText('漸老 → 告別期');
    await page.getByTestId('item-status-active').check();
    await page.getByTestId('item-save').click();
    await expect(page.getByTestId('item-sheet')).toHaveCount(0, { timeout: 10_000 });

    const canonicalAfter = await readCanonical(page);
    const item = canonicalAfter.items.find((entry) => entry.title === '舊杯子');
    expect(item).toMatchObject({ item: { lifecycleState: 'active' } });
    const events = canonicalAfter.events
      .filter((event) => event.itemEntryId === item?.id)
      .sort((a, b) => Number(a.sequence) - Number(b.sequence));
    expect(events).toHaveLength(3);
    expect(events.map((event) => event.reason)).toEqual(['開始老化', '準備告別', '手動更正生命狀態']);

    await cup.click();
    await expect(page.getByTestId('item-history')).toContainText('開始老化');
    await expect(page.getByTestId('item-history')).toContainText('準備告別');
    await expect(page.getByTestId('item-history')).toContainText('告別期 → 使用中');
    await page.keyboard.press('Escape');
  });

  test('status summary filters the list and the four states stay consistent', async ({ page }) => {
    await openItems(page, { legacy: true });
    await page.getByTestId('item-summary-farewell').click();
    await expect(page.getByTestId('archive-items-list')).toContainText('舊杯子');
    await expect(page.getByTestId('archive-items-list')).not.toContainText('旅行相機');
    await page.getByTestId('item-summary-retired').click();
    await expect(page.getByTestId('archive-items-list')).toContainText('舊木椅');
    await expect(page.getByTestId('archive-items-list')).not.toContainText('舊杯子');
    await page.getByTestId('item-summary-active').click();
    await expect(page.getByTestId('archive-items-list')).toContainText('旅行相機');
    await expect(page.getByTestId('archive-items-list')).not.toContainText('舊木椅');
  });

  test('360, 430 and desktop surfaces do not overflow horizontally', async ({ page }) => {
    await openItems(page, { legacy: true });
    for (const width of [360, 430, 1440]) {
      await page.setViewportSize({ width, height: 900 });
      await page.goto('/everyday-archive?category=items');
      await page.waitForSelector(PAGE, { timeout: 20_000 });
      await waitForBoot(page);
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
      expect(overflow).toBeLessThanOrEqual(1);
      await page.screenshot({ path: `${EVIDENCE}/surface-${width}.png` });
    }
  });

  for (const [name, theme, preset] of [['dark', 'dark', 'lunar-tide'], ['pearl', 'light', 'rosy-mist']] as const) {
    test(`${name} theme keeps the item collection readable`, async ({ page }) => {
      await openItems(page, { legacy: true, theme, preset });
      await page.screenshot({ path: `${EVIDENCE}/theme-${name}-390.png` });
      const color = await page.locator('[data-record-kind="item"] strong').first().evaluate((el) => getComputedStyle(el).color);
      expect(color).not.toBe('rgb(0, 0, 0)');
    });
  }

  test('keyboard and reduced motion keep the editor usable', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await openItems(page);
    await page.getByTestId('archive-create').click();
    await expect(page.getByTestId('item-sheet')).toBeVisible();
    const animationName = await page.getByTestId('item-sheet').evaluate((el) => getComputedStyle(el).animationName);
    expect(animationName).toBe('none');

    await page.getByTestId('item-name').focus();
    await page.keyboard.press('Tab');
    await expect(page.getByTestId('item-name')).not.toBeFocused();
    await page.getByTestId('item-status-active').focus();
    await page.keyboard.press('ArrowRight');
    await expect(page.getByTestId('item-status-aging')).toBeChecked();
    await page.keyboard.press('Escape');
    await expect(page.getByTestId('item-sheet')).toHaveCount(0);
  });
});
