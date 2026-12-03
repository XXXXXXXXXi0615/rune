import { expect, test, type Page } from '@playwright/test';
import { collectErrors, expectClean, prepareInteractiveApp } from './helpers/unlock';

const EVIDENCE = 'docs/reports/evidence/selene-v1.1';
const STORAGE_KEY = 'lunartide_period_records_v1';

function dateKey(offsetDays: number) {
  const date = new Date();
  date.setDate(date.getDate() + offsetDays);
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
}

function record(id: string, offset: number, flowLevel = '中', mood = 'calm') {
  return {
    id,
    startDate: dateKey(offset),
    endDate: dateKey(offset + 4),
    symptoms: ['腹痛'],
    notes: 'synthetic-selene-v1.1',
    mood,
    flowLevel,
    createdAt: Math.abs(offset),
    _schemaVersion: 1,
  };
}

function dataset() {
  return [
    record('selene-closed-1', -30, '中', 'calm'),
    record('selene-closed-2', -60, '輕', 'gentle'),
    record('selene-closed-3', -90, '重', 'turbulent'),
    {
      id: 'selene-ongoing', startDate: dateKey(-2), endDate: null,
      symptoms: [], notes: 'synthetic-selene-v1.1', mood: 'gentle', flowLevel: '輕',
      createdAt: 999, _schemaVersion: 1,
    },
  ];
}

/** Closed records only — 「編輯上次」 is hidden while an ongoing record exists. */
function closedDataset() {
  return dataset().filter(item => item.id !== 'selene-ongoing');
}

async function boot(page: Page, options: {
  records?: unknown[];
  theme?: 'light' | 'dark';
  pearl?: boolean;
  width?: number;
  height?: number;
  route?: string;
} = {}) {
  const { records = dataset(), theme = 'light', pearl = false, width = 390, height = 844, route = '/period' } = options;
  await page.setViewportSize({ width, height });
  await page.addInitScript(({ data, theme }) => {
    sessionStorage.setItem('lunartide_auth_unlocked', 'true');
    localStorage.setItem('lunartide_update_seen_version_v1', '2026.06.15');
    if (!localStorage.getItem('lunartide_data')) {
      localStorage.setItem('lunartide_data', JSON.stringify({ state: { auth: { authEnabled: false }, theme }, version: 0 }));
    }
    if (!localStorage.getItem('lunartide_period_records_v1')) {
      localStorage.setItem('lunartide_period_records_v1', JSON.stringify(data));
    }
  }, { data: records, theme });
  await page.goto(route, { waitUntil: 'domcontentloaded' });
  await prepareInteractiveApp(page);
  if (pearl) await page.evaluate(() => document.documentElement.setAttribute('data-wallpaper-image', 'true'));
}

function stateRecord(page: Page, id: string) {
  return page.evaluate(({ key, id }) => {
    const records = JSON.parse(localStorage.getItem(key) || '[]');
    return records.find((item: { id: string }) => item.id === id);
  }, { key: STORAGE_KEY, id });
}

test('quick navigation enters Selene as one AppShell route page', async ({ page }) => {
  const errors = collectErrors(page);
  await boot(page, { route: '/' });
  await page.getByTestId('route-status-island').click();
  const entry = page.getByTestId('rune-cycle-entry');
  await expect(entry).toBeVisible();
  await entry.click();
  await expect(page).toHaveURL(/\/period$/);
  await expect(page.getByTestId('selene-page')).toBeVisible();
  await expect(page.getByTestId('cycle-studio-panel')).toBeVisible();
  await expect(page.locator('.cycle-popover, .cycle-popover-layer, .cal-create-backdrop, [role="dialog"]')).toHaveCount(0);
  expect(await page.locator('#app').count()).toBe(1);
  expect(await page.locator('.mobile-tab-bar').count()).toBe(1);
  await page.getByRole('button', { name: '返回 Rune' }).click();
  await expect(page).toHaveURL(/\/$/);
  expectClean(errors.pageErrors, errors.consoleErrors);
});

test('Selene page has the corrected summary, history and explanation layout', async ({ page }) => {
  const errors = collectErrors(page);
  await boot(page);
  await expect(page.getByRole('heading', { name: 'Selene', exact: true })).toBeVisible();
  await expect(page.locator('.selene-facts')).toContainText('本次開始');
  await expect(page.getByTestId('cycle-studio-estimate')).toContainText('月');
  await expect(page.locator('.selene-summary')).toContainText('記錄中');
  // No inline list and no ticket surface remain.
  await expect(page.getByTestId('cycle-studio-records')).toHaveCount(0);
  await expect(page.locator('.selene-row')).toHaveCount(0);
  await expect(page.getByRole('button', { name: /查看全部|收合紀錄/ })).toHaveCount(0);
  await expect(page.getByRole('heading', { name: '最近紀錄' })).toHaveCount(0);
  await expect(page.getByRole('heading', { name: '關於 Selene' })).toHaveCount(0);
  await expect(page.locator('.selene-about')).toHaveCount(0);
  // The disclaimer survives only inside the collapsed 「關於預估」 details of the
  // hidden more panel; it is no longer a page-level block.
  await expect(page.locator('.selene-disclaimer')).toBeHidden();
  await expect(page.getByRole('link', { name: /週期票根/ })).toHaveCount(0);
  const more = page.getByRole('button', { name: '更多' });
  await more.click();
  const panel = page.getByTestId('cycle-studio-settings');
  await expect(panel).toBeVisible();
  await expect(panel.getByRole('link')).toHaveCount(0);
  await expect(panel).not.toContainText('週期票根');
  await more.click();
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
  await page.screenshot({ path: `${EVIDENCE}/selene-page-390-light.png`, fullPage: false });
  expectClean(errors.pageErrors, errors.consoleErrors);
});

test('edit sheet uses one-line dates and five warm capsules without portrait images', async ({ page }) => {
  const errors = collectErrors(page);
  await boot(page, { records: closedDataset() });
  await page.getByTestId('cycle-studio-edit-last').click();
  const sheet = page.getByTestId('period-record-sheet');
  await expect(sheet).toBeVisible();

  const dateFields = sheet.locator('.pc-date-row .cal-picker-value');
  await expect(dateFields).toHaveCount(2);
  for (const field of await dateFields.all()) {
    const metrics = await field.evaluate((node) => ({ height: node.getBoundingClientRect().height, scroll: node.scrollWidth, client: node.clientWidth }));
    expect(metrics.height).toBeLessThan(26);
    expect(metrics.scroll).toBeLessThanOrEqual(metrics.client + 1);
  }

  const flowScale = sheet.getByTestId('period-flow-scale');
  const moodScale = sheet.getByTestId('period-mood-scale');
  await expect(flowScale).toBeVisible();
  await expect(moodScale).toBeVisible();
  await expect(sheet.locator('.period-flow-pill, .period-mood-pill, .pf-orb-image, .period-flow-pills img')).toHaveCount(0);
  for (const scale of [flowScale, moodScale]) {
    const rail = scale.locator('.period-scale-rail');
    const box = await rail.boundingBox();
    // Measured while the sheet's 0.22s scale-in is still settling; 36px keeps
    // the assertion meaningful without racing the entrance animation.
    expect(box!.height).toBeGreaterThanOrEqual(36);
    const hit = await scale.getByRole('slider').boundingBox();
    expect(hit!.height).toBeGreaterThanOrEqual(40);
  }

  const flowInput = flowScale.getByRole('slider', { name: '經量' });
  await flowInput.focus();
  await flowInput.press('End');
  await expect(flowInput).toHaveAttribute('aria-valuetext', '重');
  const moodInput = moodScale.getByRole('slider', { name: '心情' });
  await moodInput.focus();
  await moodInput.press('End');
  await expect(moodInput).toHaveAttribute('aria-valuetext', '風暴');
  await sheet.screenshot({ path: `${EVIDENCE}/selene-sheet-390-light.png` });

  const before = await stateRecord(page, 'selene-closed-1');
  await sheet.getByRole('button', { name: '儲存' }).click();
  await expect(sheet).toHaveCount(0);
  const after = await stateRecord(page, 'selene-closed-1');
  expect(after).toMatchObject({
    id: before.id,
    startDate: before.startDate,
    endDate: before.endDate,
    symptoms: before.symptoms,
    notes: before.notes,
    flowLevel: '重',
    mood: 'stormy',
  });
  expectClean(errors.pageErrors, errors.consoleErrors);
});

test('closing the sheet returns to the page without writing a draft', async ({ page }) => {
  await boot(page, { records: closedDataset() });
  const before = await stateRecord(page, 'selene-closed-1');
  await page.getByTestId('cycle-studio-edit-last').click();
  const sheet = page.getByTestId('period-record-sheet');
  const flowInput = sheet.getByTestId('period-flow-scale').getByRole('slider', { name: '經量' });
  await flowInput.focus();
  await flowInput.press('End');
  await expect(flowInput).toHaveAttribute('aria-valuetext', '重');
  await sheet.getByRole('button', { name: '取消' }).click();
  await expect(page.getByText('捨棄變更？')).toBeVisible();
  await page.getByRole('button', { name: '捨棄' }).click();
  await expect(sheet).toHaveCount(0);
  await expect(page.getByTestId('selene-page')).toBeVisible();
  expect(await stateRecord(page, 'selene-closed-1')).toEqual(before);
  await expect(page.locator('.cal-create-backdrop, [role="dialog"]')).toHaveCount(0);
});

test('saved values survive reload and edit restores them', async ({ page }) => {
  await boot(page, { records: closedDataset() });
  await page.getByTestId('cycle-studio-edit-last').click();
  let sheet = page.getByTestId('period-record-sheet');
  let flowInput = sheet.getByTestId('period-flow-scale').getByRole('slider', { name: '經量' });
  let moodInput = sheet.getByTestId('period-mood-scale').getByRole('slider', { name: '心情' });
  await flowInput.focus();
  await flowInput.press('End');
  await moodInput.focus();
  await moodInput.press('End');
  await expect(flowInput).toHaveAttribute('aria-valuetext', '重');
  await expect(moodInput).toHaveAttribute('aria-valuetext', '風暴');
  await sheet.getByRole('button', { name: '儲存' }).click();
  await page.reload({ waitUntil: 'domcontentloaded' });
  await prepareInteractiveApp(page);
  await page.getByTestId('cycle-studio-edit-last').click();
  sheet = page.getByTestId('period-record-sheet');
  flowInput = sheet.getByTestId('period-flow-scale').getByRole('slider', { name: '經量' });
  moodInput = sheet.getByTestId('period-mood-scale').getByRole('slider', { name: '心情' });
  await expect(flowInput).toHaveAttribute('aria-valuetext', '重');
  await expect(moodInput).toHaveAttribute('aria-valuetext', '風暴');
});

test('back, forward and Map/Chat/Settings transitions leave no sheet, portal or scroll lock', async ({ page }) => {
  await boot(page, { route: '/calendar', records: closedDataset() });
  await page.locator('.cycle-entry').click();
  await expect(page).toHaveURL(/\/period\?date=/);
  await expect(page.getByTestId('selene-page')).toBeVisible();
  await page.getByTestId('cycle-studio-edit-last').click();
  await expect(page.getByTestId('period-record-sheet')).toBeVisible();

  await page.goBack();
  await expect(page).toHaveURL(/\/calendar/);
  await expect(page.locator('.cal-create-backdrop, .cycle-popover, .cycle-popover-layer, [role="dialog"]')).toHaveCount(0);
  expect(await page.evaluate(() => document.body.style.overflow)).toBe('');
  expect(await page.evaluate(() => Boolean(document.getElementById('app')?.inert))).toBe(false);

  await page.goForward();
  await expect(page).toHaveURL(/\/period/);
  await expect(page.getByTestId('selene-page')).toBeVisible();
  await expect(page.locator('.cal-create-backdrop, [role="dialog"]')).toHaveCount(0);

  await page.getByTestId('route-status-island').click();
  await page.getByRole('button', { name: '打開Rune Map' }).click();
  await expect(page).toHaveURL(/\/map/);
  await expect(page.locator('.rune-map-page')).toBeVisible();
  await expect(page.getByTestId('selene-page')).toHaveCount(0);
  await expect(page.locator('.cal-create-backdrop, .cycle-popover, .cycle-popover-layer')).toHaveCount(0);
  await page.screenshot({ path: `${EVIDENCE}/selene-to-map-390.png`, fullPage: false });

  await page.getByRole('button', { name: '與 Rune 對話' }).click();
  await expect(page).toHaveURL(/\/chat/);
  await expect(page.locator('.cal-create-backdrop, .cycle-popover')).toHaveCount(0);

  await page.goto('/settings', { waitUntil: 'domcontentloaded' });
  await prepareInteractiveApp(page);
  await expect(page.locator('#settings-view')).toBeVisible();
  await expect(page.locator('.cal-create-backdrop, .cycle-popover, [role="dialog"]')).toHaveCount(0);
});

test('empty and insufficient states stay inside the page', async ({ page }) => {
  await boot(page, { records: [] });
  await expect(page.getByTestId('selene-page')).toContainText('等待記錄');
  await expect(page.getByTestId('selene-page')).not.toContainText('還沒有紀錄。');
  await expect(page.getByTestId('cycle-studio-edit-last')).toHaveCount(0);
  await expect(page.locator('[role="dialog"]')).toHaveCount(0);
  await page.evaluate((data) => localStorage.setItem('lunartide_period_records_v1', JSON.stringify(data)), [record('selene-one', -30)]);
  await page.reload({ waitUntil: 'domcontentloaded' });
  await prepareInteractiveApp(page);
  await expect(page.getByTestId('selene-page')).toContainText('還在熟悉你的節奏');
  await expect(page.getByTestId('cycle-studio-estimate')).toContainText('再記幾次');
  await expect(page.getByTestId('cycle-studio-edit-last')).toBeVisible();
});

test('short viewport keeps the sheet footer visible and the body scrollable', async ({ page }) => {
  await boot(page, { records: dataset().filter(item => item.id !== 'selene-ongoing'), height: 420 });
  await page.getByTestId('cycle-studio-add').click();
  const sheet = page.getByTestId('period-record-sheet');
  await expect(sheet).toBeVisible();
  await sheet.getByTestId('period-ended-toggle').check();
  const metrics = await sheet.evaluate((element) => {
    const body = element.querySelector('.cal-create-body') as HTMLElement;
    const footer = element.querySelector('.cal-create-footer') as HTMLElement;
    return {
      sheetTop: element.getBoundingClientRect().top,
      footerBottom: footer.getBoundingClientRect().bottom,
      bodyScroll: body.scrollHeight,
      bodyClient: body.clientHeight,
      pageOverflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
    };
  });
  expect(metrics.sheetTop).toBeGreaterThanOrEqual(0);
  expect(metrics.footerBottom).toBeLessThanOrEqual(420);
  expect(metrics.bodyScroll).toBeGreaterThanOrEqual(metrics.bodyClient);
  expect(metrics.pageOverflow).toBeLessThanOrEqual(0);
  await expect(sheet.getByRole('button', { name: '儲存' })).toBeVisible();
});

test('privacy mask stays inside the page and persists across reload', async ({ page }) => {
  await boot(page);
  const mask = page.locator('.selene-mask').first();
  await expect(mask).toHaveCSS('filter', 'none');
  await page.getByRole('button', { name: '隱私遮罩' }).click();
  await expect(page.getByRole('button', { name: '隱私遮罩' })).toHaveAttribute('aria-pressed', 'true');
  await expect(mask).toHaveCSS('filter', 'blur(7px)');
  expect(await page.evaluate(() => localStorage.getItem('lunartide_selene_privacy_v1'))).toBe('1');
  await page.reload({ waitUntil: 'domcontentloaded' });
  await prepareInteractiveApp(page);
  await expect(page.getByTestId('selene-page')).toBeVisible();
  await expect(page.locator('.selene-mask').first()).toHaveCSS('filter', 'blur(7px)');
  await page.getByRole('button', { name: '隱私遮罩' }).click();
  await expect(page.locator('.selene-mask').first()).toHaveCSS('filter', 'none');
});

test('delete goes through the edit sheet and leaves no undo affordance', async ({ page }) => {
  await boot(page, { records: closedDataset() });
  await page.getByTestId('cycle-studio-edit-last').click();
  const sheet = page.getByTestId('period-record-sheet');
  await sheet.getByRole('button', { name: '刪除這筆紀錄' }).click();
  await sheet.getByRole('button', { name: '確認刪除' }).click();
  await expect(page.getByText('已刪除這筆紀錄')).toBeVisible();
  expect(await stateRecord(page, 'selene-closed-1')).toBeUndefined();
  // The inline list (and its swipe-to-undo) is gone by design.
  await expect(page.locator('.selene-undo')).toHaveCount(0);
  await expect(page.getByRole('button', { name: '撤銷' })).toHaveCount(0);
  await expect(page.getByTestId('selene-page')).toBeVisible();
});

for (const theme of ['light', 'dark'] as const) {
  for (const width of [360, 390, 430, 1440]) {
    test(`Selene page ${width}px ${theme}`, async ({ page }) => {
      const errors = collectErrors(page);
      await boot(page, { theme, width, height: width === 1440 ? 900 : 844 });
      const title = page.locator('.selene-title');
      await expect(title).toHaveCSS('font-style', 'italic');
      await expect(title).toHaveCSS('font-weight', '700');
      expect(await title.evaluate(node => getComputedStyle(node).fontFamily)).toContain('Playfair Display');
      expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
      const buttons = await page.locator('#selene-view .selene-header button, #selene-view .selene-cta').evaluateAll(nodes => nodes.map(node => {
        const rect = node.getBoundingClientRect();
        return { width: rect.width, height: rect.height };
      }));
      expect(buttons.every(box => box.width >= 44 && box.height >= 44)).toBe(true);
      if (width === 390) await page.screenshot({ path: `${EVIDENCE}/selene-page-390-${theme}.png`, fullPage: false });
      expectClean(errors.pageErrors, errors.consoleErrors);
    });
  }
}

test('Pearl fallback remains readable and unboxed', async ({ page }) => {
  const errors = collectErrors(page);
  await boot(page, { pearl: true, width: 390 });
  await expect(page.getByTestId('selene-page')).toBeVisible();
  await expect(page.locator('.selene--page')).toBeVisible();
  await expect(page.locator('.cycle-popover')).toHaveCount(0);
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
  await page.screenshot({ path: `${EVIDENCE}/selene-page-390-pearl.png`, fullPage: false });
  expectClean(errors.pageErrors, errors.consoleErrors);
});

test('reduced motion disables page animation', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await boot(page, { theme: 'dark' });
  await expect(page.locator('.selene--page')).toHaveCSS('animation-name', 'none');
  await expect(page.locator('.selene-summary')).toBeVisible();
});

test('reduced transparency keeps the page usable', async ({ page, browserName }) => {
  test.skip(browserName === 'webkit', 'Reduced transparency emulation is not available in this WebKit runner.');
  await boot(page);
  const client = await page.context().newCDPSession(page);
  await client.send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-transparency', value: 'reduce' }] });
  expect(await page.evaluate(() => matchMedia('(prefers-reduced-transparency: reduce)').matches)).toBe(true);
  await expect(page.getByTestId('selene-page')).toBeVisible();
  await expect(page.getByTestId('cycle-studio-add')).toBeEnabled();
});
