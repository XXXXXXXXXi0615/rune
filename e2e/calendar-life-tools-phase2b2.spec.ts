import { expect, test, type Page } from '@playwright/test';
import { unlockWithDefaults } from './helpers/unlock';

const VIEWPORTS = [{ width: 360, height: 800 }, { width: 390, height: 844 }, { width: 430, height: 932 }, { width: 1440, height: 900 }];

async function boot(page: Page, viewport = VIEWPORTS[2]) {
  const consoleErrors: string[] = [];
  const pageErrors: string[] = [];
  await page.addInitScript(() => {
    (window as Window & { __life2b2Unhandled?: string[] }).__life2b2Unhandled = [];
    window.addEventListener('unhandledrejection', (event) => (window as Window & { __life2b2Unhandled?: string[] }).__life2b2Unhandled?.push(String(event.reason)));
  });
  page.on('console', (message) => { if (message.type() === 'error') consoleErrors.push(message.text()); });
  page.on('pageerror', (error) => pageErrors.push(error.message));
  await page.setViewportSize(viewport);
  await unlockWithDefaults(page);
  await page.goto('/calendar?view=life', { waitUntil: 'commit' });
  await expect(page.locator('#pre-splash')).toHaveCount(0, { timeout: 15_000 });
  await expect(page.getByTestId('life-workspace')).toBeVisible({ timeout: 15_000 });
  return { consoleErrors, pageErrors };
}

async function replaceLifeData(page: Page, mode: 'full' | 'empty' | 'no-events') {
  await page.evaluate(async (seedMode) => {
    const { lifeLedgerRepository: repository } = await import('/src/features/lifeLedger/repository.ts');
    const existingEntries = await repository.getEntriesByType('item');
    const existingEvents = await repository.getAll('item_lifecycle_events');
    for (const entry of existingEntries) await repository.deleteById('entries', entry.id);
    for (const event of existingEvents) await repository.deleteById('item_lifecycle_events', event.id);
    if (seedMode === 'empty') return;
    const source = (id: string) => ({ owner: 'life-ledger' as const, legacyId: id, migrationVersion: 2 });
    const states = ['active', 'idle', 'aging', 'farewell', 'retired'] as const;
    const entries = states.map((lifecycleState, index) => ({
      id: `2b2-item-${index}`, type: 'item' as const, title: ['耳機', '相機', '毛衣', '舊信件', '檯燈'][index],
      occurredAt: '2026-09-01', createdAt: `2026-09-0${index + 1}T08:00:00Z`, source: source(`item-${index}`),
      item: { category: '其他', lifecycleState, startDate: '2026-09-01', usageDays: index + 1 },
    }));
    await repository.put('entries', entries);
    if (seedMode === 'no-events') return;
    const events = Array.from({ length: 6 }, (_, index) => ({
      id: `2b2-event-${index}`, itemEntryId: index === 5 ? 'missing-item' : entries[index % entries.length].id,
      sequence: index + 1, source: source(`event-${index}`), from: index % 2 ? 'idle' as const : 'active' as const,
      to: states[(index + 1) % states.length], action: 'transitioned' as const, reason: '', emotion: '',
      createdAt: `2026-09-${String(index + 1).padStart(2, '0')}T09:00:00Z`,
    }));
    await repository.put('item_lifecycle_events', events);
  }, mode);
}

for (const viewport of VIEWPORTS) {
  test(`${viewport.width}x${viewport.height}: Items and Lifecycle content stays inside the frozen shell`, async ({ page }) => {
    const errors = await boot(page, viewport);
    await replaceLifeData(page, 'full');
    await page.getByRole('button', { name: '物品', exact: true }).click();
    const panel = page.getByTestId('life-utility-panel');
    await expect(panel.locator('.life-status-counts dd')).toHaveText(['1', '1', '1', '1', '1']);
    await expect(panel.locator('.life-recent li')).toHaveCount(3);
    await expect(panel).toContainText('物品記錄已移除');
    await expect(page.getByRole('link', { name: '＋ 記錄物品' })).toHaveAttribute('href', '/objects');
    await expect(page.getByRole('link', { name: '管理全部' })).toHaveAttribute('href', '/objects');

    await page.getByRole('button', { name: '生命周期', exact: true }).click();
    await expect(page.locator('#life-tool-panel-title')).toHaveText('生命週期');
    await expect(panel.locator('.life-recent li')).toHaveCount(4);
    await expect(panel).toContainText('閒置');
    await expect(page.getByRole('link', { name: '查看封存' })).toHaveAttribute('href', '/objects/archive');
    await panel.evaluate((node) => node.scrollIntoView({ block: 'end' }));
    await page.waitForTimeout(120);
    const geometry = await page.evaluate(() => {
      const panel = document.querySelector<HTMLElement>('[data-testid="life-utility-panel"]')!;
      const body = panel.querySelector<HTMLElement>('.life-tool-panel-body')!;
      const actions = panel.querySelector<HTMLElement>('.life-tool-panel-actions')!;
      const dock = document.querySelector<HTMLElement>('.mobile-tab-bar');
      const p = panel.getBoundingClientRect(); const a = actions.getBoundingClientRect(); const d = dock?.getBoundingClientRect();
      return { overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth, docTop: document.documentElement.scrollTop, panelBottom: p.bottom, dockTop: d?.top, bodyOverflow: getComputedStyle(body).overflowY, actionsBottom: a.bottom, bodyBottom: body.getBoundingClientRect().bottom };
    });
    expect(geometry.overflow).toBe(0);
    expect(geometry.docTop).toBe(0);
    expect(['auto', 'scroll']).toContain(geometry.bodyOverflow);
    expect(geometry.actionsBottom).toBeLessThanOrEqual(geometry.bodyBottom + 1);
    if (geometry.dockTop != null) expect(geometry.panelBottom).toBeLessThanOrEqual(geometry.dockTop + 1);
    const smallControls = await panel.locator('a, button').evaluateAll((nodes) => nodes.filter((node) => { const rect = node.getBoundingClientRect(); return rect.width < 44 || rect.height < 44; }).length);
    expect(smallControls).toBe(0);
    expect(errors.consoleErrors).toEqual([]);
    expect(errors.pageErrors).toEqual([]);
    expect(await page.evaluate(() => (window as Window & { __life2b2Unhandled?: string[] }).__life2b2Unhandled ?? [])).toEqual([]);
  });
}

test('empty and no-event states do not render fabricated metrics or events', async ({ page }) => {
  await boot(page);
  await replaceLifeData(page, 'empty');
  await page.getByRole('button', { name: '物品', exact: true }).click();
  const panel = page.getByTestId('life-utility-panel');
  await expect(panel).toContainText('還沒有留下任何物品。');
  await expect(panel.locator('.life-status-counts')).toHaveCount(0);
  await page.getByRole('button', { name: '生命周期', exact: true }).click();
  await expect(panel).toContainText('先記錄一件物品，生命週期會從那裡開始。');
  await replaceLifeData(page, 'no-events');
  await expect(panel).toContainText('還沒有生命週期變化。');
  await expect(panel.locator('.life-recent li')).toHaveCount(0);
});

test('canonical change event refreshes an open panel without replacing its shell', async ({ page }) => {
  await boot(page);
  await replaceLifeData(page, 'no-events');
  await page.getByRole('button', { name: '物品', exact: true }).click();
  const panel = page.getByTestId('life-utility-panel');
  await panel.evaluate((node) => { node.dataset.instanceProof = 'same'; });
  await expect(panel.locator('[data-state="active"] dd')).toHaveText('1');
  await page.evaluate(async () => {
    const { lifeLedgerRepository: repository } = await import('/src/features/lifeLedger/repository.ts');
    await repository.put('entries', [{ id: '2b2-live', type: 'item', title: '新物品', occurredAt: '2026-09-11', createdAt: '2026-09-11T10:00:00Z', source: { owner: 'life-ledger', legacyId: 'live', migrationVersion: 2 }, item: { category: '其他', lifecycleState: 'active', startDate: '2026-09-11', usageDays: 0 } }]);
  });
  await expect(panel.locator('[data-state="active"] dd')).toHaveText('2');
  await expect(panel).toHaveAttribute('data-instance-proof', 'same');

  await page.getByRole('link', { name: '管理全部' }).click();
  await expect(page).toHaveURL(/\/objects$/);
  await page.evaluate(async () => {
    const { lifeLedgerRepository: repository } = await import('/src/features/lifeLedger/repository.ts');
    await repository.put('entries', [{ id: '2b2-return', type: 'item', title: '返回後可見', occurredAt: '2026-09-11', createdAt: '2026-09-11T11:00:00Z', source: { owner: 'life-ledger', legacyId: 'return', migrationVersion: 2 }, item: { category: '其他', lifecycleState: 'active', startDate: '2026-09-11', usageDays: 0 } }]);
  });
  await page.goBack({ waitUntil: 'commit' });
  await expect(page.getByTestId('life-utility-panel')).toBeVisible();
  await expect(page.locator('[data-state="active"] dd')).toHaveText('3');
});

test('open, switch, scroll and close produce zero canonical writes', async ({ page }) => {
  await boot(page);
  await replaceLifeData(page, 'full');
  const snapshot = () => page.evaluate(async () => {
    const { lifeLedgerRepository: repository } = await import('/src/features/lifeLedger/repository.ts');
    return JSON.stringify({ items: await repository.getEntriesByType('item'), events: await repository.getAll('item_lifecycle_events') });
  });
  const before = await snapshot();
  await page.getByRole('button', { name: '物品', exact: true }).click();
  await page.getByTestId('life-utility-panel').locator('.life-tool-panel-body').evaluate((node) => { node.scrollTop = node.scrollHeight; });
  await page.getByRole('button', { name: '生命周期', exact: true }).click();
  await page.getByRole('button', { name: '关闭生命周期面板' }).click();
  expect(await snapshot()).toBe(before);
});
