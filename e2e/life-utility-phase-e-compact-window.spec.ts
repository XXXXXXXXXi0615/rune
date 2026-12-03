import { expect, test, type Page } from '@playwright/test';
import { collectErrors, prepareInteractiveApp, unlockWithDefaults } from './helpers/unlock';

const VIEWPORTS = [
  { width: 390, height: 844 },
  { width: 430, height: 932 },
  { width: 1440, height: 900 },
];

async function boot(page: Page, viewport: { width: number; height: number }) {
  const errors = collectErrors(page);
  await page.addInitScript(() => {
    (window as Window & { __lifePhaseEUnhandled?: string[] }).__lifePhaseEUnhandled = [];
    window.addEventListener('unhandledrejection', (event) => {
      (window as Window & { __lifePhaseEUnhandled?: string[] }).__lifePhaseEUnhandled!.push(String(event.reason));
    });
  });
  await page.setViewportSize(viewport);
  await unlockWithDefaults(page);
  await page.goto('/calendar');
  await prepareInteractiveApp(page);
  return errors;
}

async function replaceItems(page: Page, populated: boolean) {
  await page.evaluate(async (hasItems) => {
    const { lifeLedgerRepository: repository } = await import('/src/features/lifeLedger/repository.ts');
    for (const entry of await repository.getEntriesByType('item')) await repository.deleteById('entries', entry.id);
    for (const event of await repository.getAll('item_lifecycle_events')) await repository.deleteById('item_lifecycle_events', event.id);
    if (!hasItems) return;
    const source = (id: string) => ({ owner: 'object-memory' as const, legacyId: `object-memory:${id}`, migrationVersion: 2 });
    await repository.put('entries', [
      { id: 'phase-e-airpods', type: 'item', title: 'AirPods Pro', occurredAt: '2026-05-14', createdAt: '2026-05-14T08:00:00Z', updatedAt: '2026-09-16T08:00:00Z', source: source('airpods'), item: { category: '耳機', lifecycleState: 'active', startDate: '2026-05-14', usageDays: 126 } },
      { id: 'phase-e-keyboard', type: 'item', title: '鍵盤', occurredAt: '2024-05-28', createdAt: '2024-05-28T08:00:00Z', updatedAt: '2026-09-15T08:00:00Z', source: source('keyboard'), item: { category: '工具', lifecycleState: 'aging', startDate: '2024-05-28', usageDays: 843 } },
      { id: 'phase-e-camera', type: 'item', title: '相機', occurredAt: '2026-08-05', createdAt: '2026-08-05T08:00:00Z', updatedAt: '2026-09-14T08:00:00Z', source: source('camera'), item: { category: '相機', lifecycleState: 'active', startDate: '2026-08-05', usageDays: 42 } },
      { id: 'phase-e-farewell', type: 'item', title: '舊檯燈', occurredAt: '2020-01-01', createdAt: '2020-01-01T08:00:00Z', updatedAt: '2026-09-13T08:00:00Z', source: source('lamp'), item: { category: '家具', lifecycleState: 'farewell', startDate: '2020-01-01', usageDays: 2449 } },
      { id: 'phase-e-retired', type: 'item', title: '舊手機', occurredAt: '2019-01-01', createdAt: '2019-01-01T08:00:00Z', updatedAt: '2026-09-12T08:00:00Z', source: source('phone'), item: { category: '手機', lifecycleState: 'retired', startDate: '2019-01-01', usageDays: 2815 } },
      { id: 'phase-e-sixth', type: 'item', title: '不應顯示的第六筆', occurredAt: '2018-01-01', createdAt: '2018-01-01T08:00:00Z', updatedAt: '2026-09-11T08:00:00Z', source: source('sixth'), item: { category: '其他', lifecycleState: 'active', startDate: '2018-01-01', usageDays: 3179 } },
    ]);
  }, populated);
}

async function openLife(page: Page) {
  const trigger = page.getByRole('button', { name: '生活', exact: true });
  await trigger.click();
  const panel = page.getByTestId('calendar-utility-panel');
  await expect(panel).toBeVisible();
  await expect(panel).toHaveAttribute('data-utility', 'life');
  await expect(panel.getByRole('heading', { name: '生活', exact: true })).toBeVisible();
  return { trigger, panel };
}

for (const viewport of VIEWPORTS) {
  test(`${viewport.width}x${viewport.height} compact lifecycle projection`, async ({ page }, testInfo) => {
    const errors = await boot(page, viewport);
    await replaceItems(page, false);
    const { trigger, panel } = await openLife(page);

    await expect(panel.getByText('尚未收錄任何物品。')).toBeVisible();
    await expect(panel.getByText('拍下第一件想記住的物品。')).toBeVisible();
    await expect(panel.getByRole('button', { name: '＋ 加入物品' })).toHaveCount(1);
    await expect(panel.getByRole('link', { name: '查看全部收藏' })).toHaveCount(0);
    for (const legacy of ['物品', '潮汐帳本', '潮汐账本', '收據', '收据', 'Moon Dew', '月露', 'Cashflow']) {
      await expect(panel.getByText(legacy, { exact: true })).toHaveCount(0);
    }

    const emptyGeometry = await page.evaluate(() => {
      const panel = document.querySelector<HTMLElement>('[data-testid="calendar-utility-panel"]')!;
      const header = panel.querySelector<HTMLElement>(':scope > header')!;
      const headerCopy = header.querySelector<HTMLElement>('div')!;
      const body = panel.querySelector<HTMLElement>('.calendar-utility-panel__body')!;
      const summary = panel.querySelector<HTMLElement>('.compact-life-summary')!;
      const summaryRows = [...summary.children].map((node) => Math.round((node as HTMLElement).getBoundingClientRect().top));
      const cta = panel.querySelector<HTMLElement>('.compact-life-actions .is-primary')!;
      const rect = panel.getBoundingClientRect();
      const copyRect = headerCopy.getBoundingClientRect();
      const ctaRect = cta.getBoundingClientRect();
      const style = getComputedStyle(panel);
      return {
        left: rect.left,
        right: rect.right,
        width: rect.width,
        height: rect.height,
        copyLeft: copyRect.left,
        copyRight: copyRect.right,
        bodyPaddingLeft: parseFloat(getComputedStyle(body).paddingLeft),
        summaryRows: [...new Set(summaryRows)],
        ctaWidth: ctaRect.width,
        ctaHeight: ctaRect.height,
        backdropFilter: style.backdropFilter || (style as CSSStyleDeclaration & { webkitBackdropFilter: string }).webkitBackdropFilter,
      };
    });
    // Phase 3A-1: phone frames present the inspector as a full-width bottom sheet;
    // ≥1024 frames dock it as a right-hand workspace pane.
    const sheet = viewport.width < 900;
    if (sheet) {
      expect(Math.abs(emptyGeometry.left)).toBeLessThanOrEqual(1);
      expect(emptyGeometry.right).toBeGreaterThanOrEqual(viewport.width - 1);
    } else {
      expect(emptyGeometry.left).toBeGreaterThanOrEqual(12);
      expect(emptyGeometry.right).toBeLessThanOrEqual(viewport.width - 12);
    }
    expect(emptyGeometry.copyLeft).toBeGreaterThanOrEqual(12);
    expect(emptyGeometry.copyRight).toBeLessThanOrEqual(viewport.width - 12);
    expect(emptyGeometry.height).toBeLessThanOrEqual(viewport.height * .65);
    expect(emptyGeometry.bodyPaddingLeft).toBeGreaterThanOrEqual(18);
    expect(emptyGeometry.summaryRows).toHaveLength(1);
    expect(emptyGeometry.ctaWidth).toBeLessThan(emptyGeometry.width * .5);
    expect(emptyGeometry.ctaHeight).toBeGreaterThanOrEqual(44);
    expect(emptyGeometry.backdropFilter).toContain('blur(34px)');
    await page.screenshot({ path: `e2e/screenshots/life-phase-e1-empty-${viewport.width}-${testInfo.project.name}.png`, fullPage: true });

    await replaceItems(page, true);
    await expect(panel.locator('.compact-life-summary dd')).toHaveText(['3', '1', '1']);
    await expect(panel.locator('.compact-life-list li')).toHaveCount(3);
    await expect(panel.locator('.compact-life-list')).toContainText('AirPods Pro');
    await expect(panel.locator('.compact-life-list')).toContainText('使用中 · 126 天');
    await expect(panel.getByRole('link', { name: '查看全部收藏' })).toHaveAttribute('href', '/everyday-archive?category=items');

    const geometry = await page.evaluate(() => {
      const panel = document.querySelector<HTMLElement>('[data-testid="calendar-utility-panel"]')!;
      const dock = document.querySelector<HTMLElement>('.mobile-tab-bar');
      const rune = document.querySelector<HTMLElement>('.companion-pet');
      const rect = panel.getBoundingClientRect();
      const overlaps = (a: DOMRect, b?: DOMRect) => Boolean(b && a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top);
      const scrollOwners = [...panel.querySelectorAll<HTMLElement>('*')].filter((node) => {
        const style = getComputedStyle(node);
        return /auto|scroll/.test(style.overflowY);
      });
      const dockVisible = Boolean(dock && getComputedStyle(dock).visibility !== 'hidden' && getComputedStyle(dock).display !== 'none');
      return {
        width: rect.width,
        height: rect.height,
        overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
        dockVisible,
        dockCollision: overlaps(rect, dock?.getBoundingClientRect()),
        runeCollision: overlaps(rect, rune?.getBoundingClientRect()),
        scrollOwners: scrollOwners.map((node) => node.className),
      };
    });
    if (sheet) expect(Math.abs(geometry.width - viewport.width)).toBeLessThanOrEqual(1);
    else { expect(geometry.width).toBeGreaterThanOrEqual(360); expect(geometry.width).toBeLessThanOrEqual(440); }
    expect(geometry.height).toBeLessThanOrEqual(Math.min(viewport.height * .78, 660) + 1);
    expect(geometry.overflow).toBe(0);
    // A sheet hides the dock (MobileShellOverlay contract); a docked pane must clear it.
    if (geometry.dockVisible) expect(geometry.dockCollision).toBe(false);
    else expect(sheet).toBe(true);
    expect(geometry.scrollOwners).toEqual(['calendar-utility-panel__body']);
    await expect.poll(() => page.evaluate(() => {
      const panel = document.querySelector<HTMLElement>('[data-testid="calendar-utility-panel"]')?.getBoundingClientRect();
      const rune = document.querySelector<HTMLElement>('.companion-pet')?.getBoundingClientRect();
      return Boolean(panel && rune && panel.left < rune.right && panel.right > rune.left && panel.top < rune.bottom && panel.bottom > rune.top);
    })).toBe(false);

    await page.screenshot({ path: `e2e/screenshots/life-phase-e-${viewport.width}-${testInfo.project.name}.png`, fullPage: true });

    await expect(page).not.toHaveURL(/sub=/);
    if (sheet) {
      await panel.getByRole('button', { name: '關閉生活面板' }).click();
      await expect(panel).toHaveCount(0);
      await expect(trigger).toBeFocused();
      await trigger.click();
      await expect(page.getByTestId('calendar-utility-panel')).toBeVisible();
      await page.keyboard.press('Escape');
      await expect(page.getByTestId('calendar-utility-panel')).toHaveCount(0);
      await expect(trigger).toBeFocused();
    } else {
      // Docked pane: persistent workspace column — no dismiss control, Escape keeps it.
      await expect(panel.getByRole('button', { name: '關閉生活面板' })).toHaveCount(0);
      await page.keyboard.press('Escape');
      await expect(panel).toBeVisible();
    }

    expect(errors.consoleErrors).toEqual([]);
    expect(errors.pageErrors).toEqual([]);
    expect(await page.evaluate(() => (window as Window & { __lifePhaseEUnhandled?: string[] }).__lifePhaseEUnhandled ?? [])).toEqual([]);
  });
}

test('add item reuses the canonical editor and archive remains the deeper surface', async ({ page }) => {
  const errors = await boot(page, VIEWPORTS[0]);
  await replaceItems(page, false);
  const protectedBefore = await page.evaluate(async () => {
    const { lifeLedgerRepository: repository } = await import('/src/features/lifeLedger/repository.ts');
    const { useAppStore } = await import('/src/store/useAppStore.ts');
    const source = { owner: 'life-ledger' as const, legacyId: 'phase-e-protected', migrationVersion: 2 };
    await repository.put('entries', [{ id: 'phase-e-finance', type: 'expense', title: '保留交易', occurredAt: '2026-09-17T08:00:00Z', createdAt: '2026-09-17T08:00:00Z', source, monetary: { amountMinor: 100, currency: 'TWD', accountId: 'cash', categoryId: 'life', origin: 'manual' } }]);
    await repository.put('diet_receipts', [{ id: 'phase-e-receipt', source, date: '2026-09-17', mealEntryIds: [], totals: { calories: 0, protein: 0, carbs: 0, fat: 0, water: 0 }, viewed: false, createdAt: '2026-09-17T08:00:00Z', updatedAt: '2026-09-17T08:00:00Z' }]);
    useAppStore.setState({ moneyTransactions: [{ id: 'phase-e-money', type: 'expense', amountMinor: 100, currency: 'TWD', accountId: 'cash', categoryId: '生活', source: 'manual', occurredAt: '2026-09-17T08:00:00Z', createdAt: '2026-09-17T08:00:00Z' }] });
    return JSON.stringify({ finance: await repository.getEntryById('phase-e-finance'), receipts: await repository.getDietReceipts(), money: useAppStore.getState().moneyTransactions });
  });
  const { panel } = await openLife(page);
  await panel.getByRole('button', { name: '＋ 加入物品' }).click();
  await expect(page.locator('.rew-title')).toHaveText('加入物品');
  await page.getByPlaceholder('這件物品叫什麼？').fill('旅行相機');
  await page.getByRole('button', { name: '確認收錄' }).click();
  await expect(page.locator('.rew-title')).toHaveCount(0);
  await expect(panel.locator('.compact-life-list')).toContainText('旅行相機');
  await expect(panel.getByRole('link', { name: '查看全部收藏' })).toHaveAttribute('href', '/everyday-archive?category=items');
  const protectedAfter = await page.evaluate(async () => {
    const { lifeLedgerRepository: repository } = await import('/src/features/lifeLedger/repository.ts');
    const { useAppStore } = await import('/src/store/useAppStore.ts');
    return JSON.stringify({ finance: await repository.getEntryById('phase-e-finance'), receipts: await repository.getDietReceipts(), money: useAppStore.getState().moneyTransactions });
  });
  expect(protectedAfter).toBe(protectedBefore);
  expect(errors.consoleErrors).toEqual([]);
  expect(errors.pageErrors).toEqual([]);
});
