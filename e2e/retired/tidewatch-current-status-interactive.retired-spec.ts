import { expect, test, type Page } from '@playwright/test';
import { collectErrors, unlockWithDefaults } from './helpers/unlock';

async function boot(page: Page) {
  // Block external Google Fonts: dev HMR font latency stalls page.screenshot
  // (waits document.fonts.ready) in network-restricted environments.
  await page.route('**/*', (route) => {
    const url = route.request().url();
    if (url.includes('fonts.googleapis.com') || url.includes('fonts.gstatic.com')) return route.abort();
    return route.continue();
  });
  await unlockWithDefaults(page);
  await page.addInitScript(() => {
    (window as Window & { __twUnhandled?: string[] }).__twUnhandled = [];
    window.addEventListener('unhandledrejection', (event) => (window as Window & { __twUnhandled?: string[] }).__twUnhandled!.push(String(event.reason)));
  });
  await page.goto('/', { waitUntil: 'commit' });
  await expect(page.locator('#pre-splash')).toHaveCount(0, { timeout: 15_000 });
  await page.evaluate(() => new Promise<void>((resolve, reject) => {
    const request = indexedDB.deleteDatabase('lunartide-tidewatch-v1');
    request.onsuccess = () => resolve(); request.onerror = () => reject(request.error); request.onblocked = () => resolve();
  }));
  await page.goto('/tidewatch', { waitUntil: 'commit' });
  await expect(page.locator('#pre-splash')).toHaveCount(0, { timeout: 15_000 });
  await expect(page.getByTestId('tidewatch-current-status')).toBeVisible();
}

async function records(page: Page) {
  return page.evaluate(async () => {
    const db = await new Promise<IDBDatabase>((resolve, reject) => { const request = indexedDB.open('lunartide-tidewatch-v1'); request.onsuccess = () => resolve(request.result); request.onerror = () => reject(request.error); });
    const rows = await new Promise<Record<string, unknown>[]>((resolve, reject) => { const request = db.transaction('checkins').objectStore('checkins').getAll(); request.onsuccess = () => resolve(request.result); request.onerror = () => reject(request.error); });
    db.close(); return rows;
  });
}

const metric = (page: Page, label: string) => page.getByTestId('tidewatch-current-status').getByRole('button', { name: new RegExp(label) }).first();

test.describe('TIDEWATCH Current Status Interactive Selection', () => {
  test.beforeEach(async ({ page }) => { await boot(page); });

  test('不選狀態仍可一鍵簽到', async ({ page }) => {
    await page.getByTestId('tidewatch-today-report').getByRole('button', { name: '去打卡' }).click();
    await expect(page.getByTestId('tidewatch-current-status')).toHaveAttribute('data-freshness', 'fresh');
    const saved = await records(page);
    expect(saved).toHaveLength(1); expect(saved[0].mood).toBeUndefined(); expect(saved[0].energy).toBeUndefined(); expect(saved[0].focus).toBeUndefined();
  });

  test('簽到前選一項只存在 local draft，簽到時才 canonical write', async ({ page }) => {
    await metric(page, '心情').click();
    await page.getByRole('option', { name: '不錯' }).click();
    await expect(metric(page, '心情')).toContainText('不錯');
    expect(await records(page)).toHaveLength(0);
    await page.getByTestId('tidewatch-today-report').getByRole('button', { name: '去打卡' }).click();
    const saved = await records(page);
    expect(saved).toHaveLength(1); expect(saved[0].mood).toBe(4);
  });

  test('三項 draft 一次帶入既有 Quick Check-in', async ({ page }) => {
    await metric(page, '心情').click(); await page.getByRole('option', { name: '很好' }).click();
    await metric(page, '能量').click(); await page.getByRole('option', { name: '中', exact: true }).click();
    await metric(page, '專注').click(); await page.getByRole('option', { name: '深度' }).click();
    expect(await records(page)).toHaveLength(0);
    await page.getByTestId('tidewatch-today-report').getByRole('button', { name: '去打卡' }).click();
    const saved = await records(page);
    expect(saved).toHaveLength(1); expect(saved[0]).toMatchObject({ mood: 5, energy: 3, focus: 4 });
  });

  test('已簽到後直接更新同日 record，reload 後仍無 duplicate', async ({ page }) => {
    await page.getByTestId('tidewatch-today-report').getByRole('button', { name: '去打卡' }).click();
    const first = await records(page); expect(first).toHaveLength(1);
    await metric(page, '心情').click(); await page.getByRole('option', { name: '偏低' }).click();
    await expect(page.getByRole('status', { name: '' }).filter({ hasText: '已更新今日狀態' })).toBeVisible();
    const updated = await records(page); expect(updated).toHaveLength(1); expect(updated[0].id).toBe(first[0].id); expect(updated[0].mood).toBe(2);
    await page.reload({ waitUntil: 'commit' }); await expect(page.locator('#pre-splash')).toHaveCount(0, { timeout: 15_000 });
    await expect(metric(page, '心情')).toContainText('偏低');
    const reloaded = await records(page); expect(reloaded).toHaveLength(1); expect(reloaded[0].id).toBe(first[0].id);
  });

  test('鍵盤開啟、方向鍵選項與 Escape 關閉', async ({ page }) => {
    const mood = metric(page, '心情'); await mood.focus(); await page.keyboard.press('Enter');
    await expect(page.getByRole('listbox', { name: '選擇心情' })).toBeVisible();
    await expect(page.getByRole('option', { name: '很差' })).toBeFocused();
    await page.keyboard.press('ArrowRight'); await page.keyboard.press('Enter');
    await expect(mood).toContainText('偏低'); await expect(mood).toBeFocused();
    await page.keyboard.press('Space'); await expect(page.getByRole('option', { name: '偏低' })).toBeFocused(); await page.keyboard.press('Escape');
    await expect(page.getByRole('listbox', { name: '選擇心情' })).toHaveCount(0); await expect(mood).toBeFocused();
  });

  for (const viewport of [{ width: 390, height: 844 }, { width: 430, height: 900 }, { width: 1440, height: 900 }]) test(`${viewport.width}px light/dark 無溢出且 selector 保持 compact`, async ({ page }) => {
    await page.setViewportSize(viewport); const errors = collectErrors(page);
    for (const theme of ['light', 'dark']) {
      await page.evaluate((value) => document.documentElement.setAttribute('data-theme', value), theme);
      await metric(page, '能量').click();
      const selector = page.getByRole('listbox', { name: '選擇能量' }); await expect(selector).toBeVisible();
      expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBe(0);
      const sizes = await page.evaluate(() => ({ cards: Array.from(document.querySelectorAll<HTMLElement>('.tw-status-metric>button')).map((node) => node.getBoundingClientRect().height), selector: document.querySelector<HTMLElement>('.tw-status-selector')!.getBoundingClientRect() }));
      expect(Math.min(...sizes.cards)).toBeGreaterThanOrEqual(44); expect(sizes.selector.width).toBeLessThanOrEqual(viewport.width <= 430 ? viewport.width - 38 : 300);
      await page.screenshot({ path: `e2e/screenshots/tidewatch-current-status-${viewport.width}-${theme}.png`, fullPage: true });
      await page.keyboard.press('Escape');
    }
    expect(errors.consoleErrors).toEqual([]); expect(errors.pageErrors).toEqual([]);
    expect(await page.evaluate(() => (window as Window & { __twUnhandled?: string[] }).__twUnhandled ?? [])).toEqual([]);
  });
});

test.describe('TIDEWATCH Current Status consistency / geometry / safe-region', () => {
  test.beforeEach(async ({ page }) => { await boot(page); });

  test('active metric 與 option group 一致，且 active ≠ selected', async ({ page }) => {
    // Seed an ENERGY selection first: its is-selected highlight must never
    // masquerade as the active card while another selector is open.
    await metric(page, '能量').click();
    await page.getByRole('option', { name: '高', exact: true }).click();
    await expect(metric(page, '能量')).toContainText('高');
    // Open MOOD: mood card is-open, energy card stays selected but not open,
    // and the visible group is mood-only.
    await metric(page, '心情').click();
    const probe = await page.evaluate(() => ({
      open: Array.from(document.querySelectorAll('.tw-status-metric.is-open')).map((m) => m.getAttribute('data-metric')),
      selected: Array.from(document.querySelectorAll('.tw-status-metric.is-selected')).map((m) => m.getAttribute('data-metric')),
      label: document.querySelector('.tw-status-selector')!.getAttribute('aria-label'),
      options: Array.from(document.querySelectorAll('.tw-status-selector button')).map((b) => b.textContent),
      safeRegion: document.querySelector('.tw-status-selector')!.getAttribute('data-pet-safe-region'),
      title: document.querySelector('.tw-status-selector__title')!.textContent,
    }));
    expect(probe.open).toEqual(['mood']);
    expect(probe.selected).toEqual(['energy']);
    expect(probe.label).toBe('選擇心情');
    expect(probe.options).toEqual(['很差', '偏低', '普通', '不錯', '很好']);
    expect(probe.safeRegion).toBe('interactive');
    expect(probe.title).toContain('心情');
    await page.keyboard.press('Escape');
    // Open FOCUS: same invariants.
    await metric(page, '專注').click();
    const probe2 = await page.evaluate(() => ({
      open: Array.from(document.querySelectorAll('.tw-status-metric.is-open')).map((m) => m.getAttribute('data-metric')),
      label: document.querySelector('.tw-status-selector')!.getAttribute('aria-label'),
      options: Array.from(document.querySelectorAll('.tw-status-selector button')).map((b) => b.textContent),
    }));
    expect(probe2.open).toEqual(['focus']);
    expect(probe2.label).toBe('選擇專注');
    expect(probe2.options).toEqual(['渙散', '普通', '良好', '深度']);
  });

  test('mobile selector reflows content and collapses back without overlap', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.waitForTimeout(200);
    const before = await page.evaluate(() => ({
      reportTop: Math.round(document.querySelector('[data-testid="tidewatch-today-report"]')!.getBoundingClientRect().top),
      overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
    }));
    await metric(page, '能量').click();
    await page.locator('.tw-status-selector').waitFor();
    await page.waitForTimeout(150);
    const openState = await page.evaluate(() => {
      const sel = document.querySelector('.tw-status-selector')!.getBoundingClientRect();
      const reportTop = document.querySelector('[data-testid="tidewatch-today-report"]')!.getBoundingClientRect().top;
      return {
        selectorInFlow: getComputedStyle(document.querySelector('.tw-status-selector')!).position === 'relative',
        reflowed: reportTop > sel.bottom,
        reportTop: Math.round(reportTop),
        overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
        minCardGrowth: document.querySelector('[data-testid="tidewatch-current-status"]')!.getBoundingClientRect().height,
      };
    });
    expect(openState.selectorInFlow).toBe(true);
    expect(openState.reflowed).toBe(true);
    expect(openState.overflow).toBe(0);
    expect(openState.reportTop).toBeGreaterThan(before.reportTop);
    await page.keyboard.press('Escape');
    await page.waitForTimeout(150);
    const after = await page.evaluate(() => Math.round(document.querySelector('[data-testid="tidewatch-today-report"]')!.getBoundingClientRect().top));
    expect(after).toBe(before.reportTop);
  });

  test('post check-in：energy 與 focus 修改同樣保持 same record id', async ({ page }) => {
    await page.getByTestId('tidewatch-today-report').getByRole('button', { name: '去打卡' }).click();
    const first = await records(page); expect(first).toHaveLength(1);
    await metric(page, '能量').click(); await page.getByRole('option', { name: '高', exact: true }).click();
    await expect(page.getByRole('status', { name: '' }).filter({ hasText: '已更新今日狀態' })).toBeVisible();
    let updated = await records(page);
    expect(updated).toHaveLength(1); expect(updated[0].id).toBe(first[0].id); expect(updated[0].energy).toBe(4);
    await metric(page, '專注').click(); await page.getByRole('option', { name: '深度' }).click();
    await expect(page.getByRole('status', { name: '' }).filter({ hasText: '已更新今日狀態' })).toBeVisible();
    updated = await records(page);
    expect(updated).toHaveLength(1); expect(updated[0].id).toBe(first[0].id); expect(updated[0].focus).toBe(4);
    expect(updated[0].energy).toBe(4);
  });

  test('selector 狀態截圖矩陣：closed / mood / energy / focus / selected', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    const shot = (name: string) => page.screenshot({ path: `e2e/screenshots/tidewatch-current-status-state-${name}.png`, fullPage: false });
    await shot('closed-1440-light');
    await metric(page, '心情').click(); await page.waitForTimeout(120); await shot('mood-open-1440-light');
    await page.getByRole('option', { name: '不錯' }).click();
    await metric(page, '能量').click(); await page.waitForTimeout(120); await shot('energy-open-1440-light');
    await page.getByRole('option', { name: '高', exact: true }).click();
    await metric(page, '專注').click(); await page.waitForTimeout(120); await shot('focus-open-1440-light');
    await page.getByRole('option', { name: '深度' }).click();
    await page.waitForTimeout(120); await shot('selected-1440-light');
    await page.evaluate(() => document.documentElement.setAttribute('data-theme', 'dark'));
    await shot('selected-1440-dark');
    // Mobile pair with mood open.
    await page.setViewportSize({ width: 390, height: 844 });
    await page.waitForTimeout(200);
    await metric(page, '心情').click(); await page.waitForTimeout(150); await shot('mood-open-390-light');
    await page.keyboard.press('Escape');
    await shot('closed-390-light');
    await page.evaluate(() => document.documentElement.setAttribute('data-theme', 'dark'));
    await shot('closed-390-dark');
  });
});
