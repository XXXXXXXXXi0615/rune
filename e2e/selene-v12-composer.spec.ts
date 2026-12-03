import { expect, test, type Page } from '@playwright/test';
import { collectErrors, expectClean, prepareInteractiveApp } from './helpers/unlock';

const EVIDENCE = 'docs/reports/evidence/selene-v1.2';
const RECORDS_KEY = 'lunartide_period_records_v1';

function dateKey(offsetDays: number) {
  const date = new Date();
  date.setDate(date.getDate() + offsetDays);
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
}

function record(id: string, offset: number, flowLevel = '重', mood = 'stormy') {
  return {
    id,
    startDate: dateKey(offset),
    endDate: dateKey(offset + 4),
    symptoms: ['腹痛'],
    notes: 'synthetic-selene-v1.2',
    mood,
    flowLevel,
    createdAt: Math.abs(offset),
    _schemaVersion: 1,
  };
}

function ongoing(id: string) {
  return {
    id,
    startDate: dateKey(-2),
    endDate: null,
    symptoms: [],
    notes: 'synthetic-selene-v1.2',
    mood: 'calm',
    flowLevel: '輕',
    createdAt: 777,
    _schemaVersion: 1,
  };
}

/** Closed records only — 「編輯上次」 hides while an ongoing record exists. */
function closedOnly(list: ReturnType<typeof record>[]) {
  return list.filter((item) => item.endDate);
}

function defaultRecords() {
  return [record('v12-closed', -30), record('v12-closed-2', -60, '中', 'turbulent'), ongoing('v12-ongoing')];
}

async function boot(page: Page, options: {
  route?: string;
  records?: unknown[];
  theme?: 'light' | 'dark';
  width?: number;
  height?: number;
} = {}) {
  const {
    route = '/period',
    records = defaultRecords(),
    theme = 'light',
    width = 390,
    height = 844,
  } = options;
  await page.setViewportSize({ width, height });
  await page.addInitScript(({ data, theme }) => {
    sessionStorage.setItem('lunartide_auth_unlocked', 'true');
    localStorage.setItem('lunartide_update_seen_version_v1', '2026.06.15');
    localStorage.setItem('lunartide_data', JSON.stringify({ state: { auth: { authEnabled: false }, theme }, version: 0 }));
    localStorage.setItem('lunartide_period_records_v1', JSON.stringify(data));
  }, { data: records, theme });
  await page.goto(route, { waitUntil: 'domcontentloaded' });
  await prepareInteractiveApp(page);
}

test('period surfaces speak in the E.V. monitor register, other routes do not', async ({ page }) => {
  const errors = collectErrors(page);
  await boot(page);
  await expect(page.getByTestId('selene-page')).toBeVisible();
  const capsule = page.locator('[data-daily-status-anchor]');
  await expect(capsule).toContainText('SYSTEM · 生理期同步');
  await expect(capsule).toContainText('E.V. MONITOR');
  await expect(capsule).not.toContainText('今天还没有喝水');
  // Interaction contract is untouched: the same anchor still opens Daily Status.
  await expect(capsule).toHaveAttribute('aria-controls', 'daily-status-surface');

  await page.goto('/', { waitUntil: 'domcontentloaded' });
  await prepareInteractiveApp(page);
  await expect(page.locator('[data-daily-status-anchor]')).toContainText('今天还没有喝水');
  expectClean(errors.pageErrors, errors.consoleErrors);
});

test('flow scale drags, steps by keyboard and clears back to unrecorded', async ({ page }) => {
  const errors = collectErrors(page);
  await boot(page, { records: closedOnly(defaultRecords()) });
  await page.getByTestId('cycle-studio-edit-last').click();
  const sheet = page.getByTestId('period-record-sheet');
  const slider = sheet.getByTestId('period-flow-scale').getByRole('slider', { name: '經量' });
  const scale = sheet.getByTestId('period-flow-scale');

  await expect(scale.locator('.period-scale-value')).toHaveText('重');
  await slider.focus();
  await slider.press('Home');
  await expect(slider).toHaveAttribute('aria-valuetext', '無');
  await slider.press('ArrowRight');
  await slider.press('ArrowRight');
  await expect(slider).toHaveAttribute('aria-valuetext', '輕');

  // Pointer drag: press on the rail and move to the far right stop.
  const rail = scale.locator('.period-scale-rail');
  const box = await rail.boundingBox();
  await page.mouse.move(box!.x + box!.width * 0.2, box!.y + box!.height / 2);
  await page.mouse.down();
  await page.mouse.move(box!.x + box!.width * 0.98, box!.y + box!.height / 2, { steps: 12 });
  await page.mouse.up();
  await expect(slider).toHaveAttribute('aria-valuetext', '重');
  await expect(scale.locator('.period-scale-value')).toHaveText('重');

  await scale.getByRole('button', { name: '清除' }).click();
  await expect(slider).toHaveAttribute('aria-valuetext', '未紀錄');
  await expect(scale).toHaveAttribute('data-unset', 'true');
  expectClean(errors.pageErrors, errors.consoleErrors);
});

test('mood rail follows the five-stop palette and reports the active label', async ({ page }) => {
  const errors = collectErrors(page);
  await boot(page, { records: closedOnly(defaultRecords()) });
  await page.getByTestId('cycle-studio-edit-last').click();
  const mood = page.getByTestId('period-mood-scale');
  const slider = mood.getByRole('slider', { name: '心情' });

  await slider.focus();
  await slider.press('Home');
  await expect(slider).toHaveAttribute('aria-valuetext', '平穩');
  for (const label of ['輕柔', '明亮', '暗湧', '風暴']) {
    await slider.press('ArrowRight');
    await expect(slider).toHaveAttribute('aria-valuetext', label);
    await expect(mood.locator('.period-scale-value')).toHaveText(label);
  }
  const railColor = await mood.locator('.period-scale-rail').evaluate((node) => getComputedStyle(node, '::before').backgroundImage);
  expect(railColor).toContain('linear-gradient');
  expect(railColor).toMatch(/93,\s*184,\s*166|5db8a6/i);
  await page.screenshot({ path: `${EVIDENCE}/mood-rail-390-light.png` });
  expectClean(errors.pageErrors, errors.consoleErrors);
});

test('switch, hairline date and widened footer replace the old controls', async ({ page }) => {
  const errors = collectErrors(page);
  await boot(page);
  await page.getByTestId('cycle-studio-edit-ongoing').click();
  const sheet = page.getByTestId('period-record-sheet');

  const toggle = sheet.getByTestId('period-ended-toggle');
  await expect(toggle).not.toBeChecked();
  await expect(sheet.locator('.pc-ended-toggle')).toHaveCount(0);
  await toggle.check();
  await expect(toggle).toBeChecked();
  await expect(sheet.locator('.pc-date-row .cal-picker-value')).toHaveCount(2);

  const dateField = sheet.locator('.pc-date-row .cal-picker-field').first();
  const dateStyle = await dateField.evaluate((node) => {
    const style = getComputedStyle(node);
    return { background: style.backgroundColor, radius: style.borderTopLeftRadius, bottom: style.borderBottomWidth };
  });
  expect(dateStyle.background).toMatch(/rgba\(0,\s*0,\s*0,\s*0\)|transparent/);
  expect(dateStyle.radius).toBe('0px');
  expect(Number.parseFloat(dateStyle.bottom)).toBeGreaterThan(0);

  const cancel = await sheet.getByRole('button', { name: '取消' }).boundingBox();
  const confirm = await sheet.getByRole('button', { name: '儲存' }).boundingBox();
  expect(confirm!.width).toBeGreaterThan(cancel!.width);
  // Delete lives outside the primary row.
  await expect(sheet.locator('.cal-create-footer-left .cal-create-danger-btn')).toHaveCount(0);
  await expect(sheet.getByRole('button', { name: '刪除這筆紀錄' })).toBeVisible();
  await page.screenshot({ path: `${EVIDENCE}/sheet-controls-390-light.png` });
  expectClean(errors.pageErrors, errors.consoleErrors);
});

test('delete confirm sits in the body and keeps the record until confirmed', async ({ page }) => {
  const errors = collectErrors(page);
  await boot(page, { records: closedOnly(defaultRecords()) });
  await page.getByTestId('cycle-studio-edit-last').click();
  const sheet = page.getByTestId('period-record-sheet');
  await sheet.getByRole('button', { name: '刪除這筆紀錄' }).click();
  await expect(sheet.getByRole('alert')).toContainText('刪掉這筆紀錄？');
  // Two closed records are seeded for this case.
  expect(await page.evaluate((key) => JSON.parse(localStorage.getItem(key) || '[]').length, RECORDS_KEY)).toBe(2);
  await sheet.getByRole('button', { name: '保留' }).click();
  await expect(sheet.getByRole('alert')).toHaveCount(0);
  expect(await page.evaluate((key) => JSON.parse(localStorage.getItem(key) || '[]').length, RECORDS_KEY)).toBe(2);
  expectClean(errors.pageErrors, errors.consoleErrors);
});

