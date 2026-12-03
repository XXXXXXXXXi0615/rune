import { expect, test, type Page } from '@playwright/test';
import path from 'node:path';
import { decodePng } from './helpers/png';

// p95 neighbour-pixel contrast of a pixel band: sharp high-contrast backdrop
// text bleeding through the column scores high; a readable content-safety
// layer (with or without a rendered backdrop blur) keeps ghosts faint.
function bandContrast(buf: Buffer): number {
  const { width, height, channels, data } = decodePng(buf);
  const diffs: number[] = [];
  for (let y = 1; y < height - 1; y += 1) {
    for (let x = 1; x < width - 1; x += 1) {
      const i = (y * width + x) * channels;
      diffs.push(Math.abs(data[i] - data[i + channels]), Math.abs(data[i] - data[i + width * channels]));
    }
  }
  diffs.sort((a, b) => a - b);
  return diffs[Math.floor(diffs.length * 0.95)] ?? 0;
}

const evidence = path.join('docs', 'reports', 'evidence', 'selene-column-phase1');
const storageKey = 'lunartide_period_records_v1';
const ticketKey = 'lunartide_period_tickets_v1';
const privacyKey = 'lunartide_selene_privacy_v1';
const today = '2026-11-11';

const closed = (id: string, startDate: string, endDate = startDate) => ({
  id, startDate, endDate, flowLevel: '中', mood: 'calm',
  notes: 'synthetic-selene-note', symptoms: [], createdAt: 1, _schemaVersion: 1,
});

async function setup(page: Page, theme: 'light' | 'dark', records: unknown[], viewport = { width: 390, height: 844 }) {
  const errors: string[] = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.route('http://127.0.0.1:47832/events', route =>
    route.fulfill({ contentType: 'text/event-stream', headers: { 'Access-Control-Allow-Origin': '*' }, body: ': fixture\n\n' }));
  await page.setViewportSize(viewport);
  await page.addInitScript(({ theme, key, data }) => {
    sessionStorage.setItem('lunartide_auth_unlocked', 'true');
    localStorage.setItem('lunartide_update_seen_version_v1', '2026.06.15');
    if (!localStorage.getItem('lunartide_data')) localStorage.setItem('lunartide_data', JSON.stringify({ state: { auth: { authEnabled: false }, theme }, version: 0 }));
    if (!localStorage.getItem(key)) localStorage.setItem(key, JSON.stringify(data));
  }, { theme, key: storageKey, data: records });
  await page.clock.install({ time: new Date('2026-11-11T04:00:00Z') });
  await page.goto('/calendar?date=2026-11-11&range=month');
  await expect(page.locator('#pre-splash')).toHaveCount(0, { timeout: 20_000 });
  await expect(page.locator('html')).toHaveAttribute('data-theme', theme);
  return errors;
}

const entry = (page: Page) => page.getByRole('button', { name: 'Selene', exact: true });
const panel = (page: Page) => page.getByRole('dialog', { name: 'Selene', exact: true });
const readKey = (page: Page, key: string) => page.evaluate(k => localStorage.getItem(k), key);

async function openSelene(page: Page) {
  await entry(page).click();
  await expect(panel(page)).toBeVisible();
}

async function swipeRow(page: Page, row: ReturnType<Page['locator']>, dx: number) {
  const box = await row.boundingBox();
  if (!box) throw new Error('row has no box');
  const x = box.x + box.width / 2;
  const y = box.y + box.height / 2;
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x + dx, y, { steps: 10 });
  await page.mouse.up();
}

test('swipe left deletes with ticket cleanup, undo restores record and ticket exactly', async ({ page }) => {
  const errors = await setup(page, 'light', []);
  await openSelene(page);
  await panel(page).getByTestId('cycle-studio-add').click();
  const sheet = page.getByTestId('period-record-sheet');
  await sheet.getByRole('button', { name: '記錄開始' }).click();
  await expect(page.getByText('已經替你記下了')).toBeVisible();
  const reveal = page.getByTestId('period-ticket-reveal');
  if (await reveal.count()) await reveal.getByRole('button', { name: '知道' }).click();
  await expect(reveal).toHaveCount(0);

  const before = await readKey(page, storageKey);
  const ticketsBefore = await readKey(page, ticketKey);
  expect(ticketsBefore).toBeTruthy();
  expect(JSON.parse(ticketsBefore!)[0].sourceRecordId).toBeTruthy();

  const row = panel(page).locator('.selene-row').first();
  await swipeRow(page, row, -75);
  const deleteBtn = panel(page).getByRole('button', { name: /^刪除紀錄/ });
  await expect(deleteBtn).toBeVisible();
  await expect.poll(() => row.evaluate(node => getComputedStyle(node).transform)).not.toBe('none');
  await deleteBtn.click();
  expect(await readKey(page, storageKey)).toBe('[]');
  expect(JSON.parse((await readKey(page, ticketKey)) ?? '[]')).toHaveLength(0);
  const undo = panel(page).getByRole('status').filter({ hasText: '已刪除這筆紀錄' });
  await expect(undo).toBeVisible();
  await undo.getByRole('button', { name: '撤銷' }).click();
  expect(await readKey(page, storageKey)).toBe(before);
  const ticketsAfter = JSON.parse((await readKey(page, ticketKey)) ?? '[]');
  const ticketsOriginal = JSON.parse(ticketsBefore!);
  expect(ticketsAfter.map((t: { id: string }) => t.id)).toEqual(ticketsOriginal.map((t: { id: string }) => t.id));
  expect(ticketsAfter[0].sourceRecordId).toBe(ticketsOriginal[0].sourceRecordId);
  await expect(panel(page).getByRole('button', { name: /^編輯紀錄/ })).toHaveCount(1);
  expect(errors).toEqual([]);
});

test('undo window expires after six seconds', async ({ page }) => {
  await setup(page, 'light', [closed('synthetic-expire', '2026-10-17', '2026-10-21')]);
  await openSelene(page);
  await swipeRow(page, panel(page).locator('.selene-row').first(), -75);
  await panel(page).getByRole('button', { name: /^刪除紀錄/ }).click();
  const undo = panel(page).getByRole('status').filter({ hasText: '已刪除這筆紀錄' });
  await expect(undo).toBeVisible();
  await page.clock.runFor(6200);
  await expect(undo).toHaveCount(0);
  expect(await readKey(page, storageKey)).toBe('[]');
});

test('swipe right opens the editor prefilled; cancel writes nothing', async ({ page }) => {
  const errors = await setup(page, 'dark', [closed('synthetic-right', '2026-10-17', '2026-10-21')]);
  await openSelene(page);
  const before = await readKey(page, storageKey);
  await swipeRow(page, panel(page).locator('.selene-row').first(), 75);
  const sheet = page.getByTestId('period-record-sheet');
  await expect(sheet).toBeVisible();
  await expect(sheet.locator('h2')).toHaveText('Selene · 編輯紀錄');
  await expect(sheet.getByRole('button', { name: '開始日期' })).toContainText('2026 年 10 月 17 日');
  await sheet.getByRole('button', { name: '取消' }).click();
  await expect(sheet).toHaveCount(0);
  await expect(panel(page)).toBeVisible();
  expect(await readKey(page, storageKey)).toBe(before);
  expect(errors).toEqual([]);
});

test('a tap still edits, and a short drag snaps back without opening anything', async ({ page }) => {
  await setup(page, 'light', [closed('synthetic-tap', '2026-10-17')]);
  await openSelene(page);
  const row = panel(page).locator('.selene-row').first();
  await swipeRow(page, row, -20);
  await expect(page.getByTestId('period-record-sheet')).toHaveCount(0);
  await expect.poll(() => row.evaluate(node => getComputedStyle(node).transform)).toMatch(/^(none|matrix\(1, 0, 0, 1, 0, 0\))$/);
  await panel(page).getByRole('button', { name: /^編輯紀錄/ }).click();
  await expect(page.getByTestId('period-record-sheet')).toBeVisible();
});

test('privacy mask blurs dates, persists across reload, and toggles off', async ({ page }) => {
  const errors = await setup(page, 'light', [closed('synthetic-privacy', '2026-10-17', '2026-10-21')]);
  await openSelene(page);
  const mask = panel(page).locator('.selene-mask').first();
  await expect(mask).toHaveCSS('filter', 'none');
  await panel(page).getByRole('button', { name: '隱私遮罩' }).click();
  await expect(panel(page).getByRole('button', { name: '隱私遮罩' })).toHaveAttribute('aria-pressed', 'true');
  await expect(mask).toHaveCSS('filter', 'blur(7px)');
  expect(await readKey(page, privacyKey)).toBe('1');
  await page.reload();
  await expect(page.locator('#pre-splash')).toHaveCount(0, { timeout: 20_000 });
  await openSelene(page);
  await expect(panel(page).locator('.selene-mask').first()).toHaveCSS('filter', 'blur(7px)');
  await panel(page).getByRole('button', { name: '隱私遮罩' }).click();
  await expect(panel(page).locator('.selene-mask').first()).toHaveCSS('filter', 'none');
  expect(await readKey(page, privacyKey)).toBe('0');
  expect(errors).toEqual([]);
});

test('empty and insufficient states use soft copy; corrupt storage shows a safe error with retry', async ({ page }) => {
  const errors = await setup(page, 'light', []);
  await openSelene(page);
  await expect(panel(page)).toContainText('等待記錄');
  await expect(panel(page)).toContainText('還沒有紀錄。');
  await expect(panel(page)).toContainText('從今天開始，輕輕記一下。');
  await page.keyboard.press('Escape');

  await page.evaluate(key => localStorage.setItem(key, JSON.stringify([
    { id: 'synthetic-one', startDate: '2026-10-17', endDate: '2026-10-21', flowLevel: '中', symptoms: [], notes: '', createdAt: 1 },
  ])), storageKey);
  await openSelene(page);
  await expect(panel(page)).toContainText('還在熟悉你的節奏');
  await expect(panel(page)).toContainText('再記幾次開始日期');
  await page.keyboard.press('Escape');

  const corrupt = '{not-valid-json';
  await page.evaluate(({ key, value }) => localStorage.setItem(key, value), { key: storageKey, value: corrupt });
  await openSelene(page);
  const alert = panel(page).getByRole('alert');
  await expect(alert).toContainText('紀錄暫時讀不到。');
  await expect(alert).toContainText('資料沒有被更動。');
  expect(await readKey(page, storageKey)).toBe(corrupt);
  await page.evaluate(key => localStorage.setItem(key, JSON.stringify([
    { id: 'synthetic-recovered', startDate: '2026-10-17', endDate: '2026-10-21', flowLevel: '中', symptoms: [], notes: '', createdAt: 1 },
  ])), storageKey);
  await alert.getByRole('button', { name: '重試' }).click();
  await expect(panel(page)).toContainText('上次開始');
  await expect(panel(page)).toContainText('2026-10-17');
  expect(errors).toEqual([]);
});

test('more region holds predictions, legend and the collapsed disclaimer', async ({ page }) => {
  await setup(page, 'light', [
    closed('synthetic-m1', '2026-08-22'), closed('synthetic-m2', '2026-09-19'), closed('synthetic-m3', '2026-10-17'),
  ]);
  await openSelene(page);
  await expect(panel(page).locator('.selene-more')).toBeHidden();
  await expect(panel(page).locator('.selene-disclaimer p')).toBeHidden();
  const more = panel(page).getByRole('button', { name: '更多' });
  await expect(more).toHaveAttribute('aria-expanded', 'false');
  await more.click();
  await expect(more).toHaveAttribute('aria-expanded', 'true');
  await expect(panel(page).locator('.cycle-phase-list li')).toHaveCount(4);
  await expect(panel(page)).toContainText('實線：實際紀錄');
  const disclaimer = panel(page).locator('.selene-disclaimer');
  await expect(disclaimer).not.toHaveAttribute('open', '');
  await expect(disclaimer.locator('p')).toBeHidden();
  await disclaimer.locator('summary').click();
  await expect(disclaimer.locator('p')).toBeVisible();
  await expect(disclaimer.locator('p')).toContainText('不能作為可靠避孕或醫療判斷依據');
  await panel(page).getByRole('switch', { name: '顯示週期預測' }).click();
  await expect(panel(page)).toContainText('已隱藏預測');
});

test('ongoing record switches the primary action to ending and back', async ({ page }) => {
  const errors = await setup(page, 'light', [
    closed('synthetic-o1', '2026-08-22'), closed('synthetic-o2', '2026-09-19'),
    { id: 'synthetic-ongoing', startDate: '2026-11-09', endDate: null, flowLevel: '輕', mood: 'gentle', symptoms: [], notes: '', createdAt: 3, _schemaVersion: 1 },
  ]);
  await openSelene(page);
  await expect(panel(page)).toContainText('記錄中');
  await expect(panel(page)).toContainText('進行中 · 開始於 2026-11-09');
  const primary = panel(page).getByTestId('cycle-studio-add');
  await expect(primary).toHaveText('結束這次');
  await expect(panel(page).getByRole('button', { name: '補充狀態' })).toBeVisible();
  await primary.click();
  const sheet = page.getByTestId('period-record-sheet');
  await expect(sheet.locator('h2')).toHaveText('Selene · 結束這次');
  await sheet.getByRole('button', { name: '確認結束' }).click();
  await expect(page.getByText('已經替你記下結束日')).toBeVisible();
  const stored = JSON.parse((await readKey(page, storageKey))!);
  expect(stored.find((r: { id: string }) => r.id === 'synthetic-ongoing').endDate).toBe(today);
  await expect(panel(page)).not.toContainText('記錄中');
  await expect(primary).toContainText('記一下');
  expect(errors).toEqual([]);
});

test('multiple ongoing records surface recovery copy without deleting anything', async ({ page }) => {
  await setup(page, 'light', [
    { id: 'synthetic-multi-a', startDate: '2026-11-01', endDate: null, flowLevel: '中', symptoms: [], notes: '', createdAt: 1 },
    { id: 'synthetic-multi-b', startDate: '2026-11-05', endDate: null, flowLevel: '中', symptoms: [], notes: '', createdAt: 2 },
  ]);
  const before = await readKey(page, storageKey);
  await openSelene(page);
  await expect(panel(page).getByTestId('cycle-studio-multiple-ongoing')).toContainText('不會自動刪除');
  expect(await readKey(page, storageKey)).toBe(before);
});

for (const theme of ['light', 'dark'] as const) {
  for (const width of [360, 390, 430, 1440]) {
    test(`layout matrix ${width}px (${theme})`, async ({ page }) => {
      const errors = await setup(page, theme, [
        closed('synthetic-matrix-1', '2026-08-22'), closed('synthetic-matrix-2', '2026-09-19'), closed('synthetic-matrix-3', '2026-10-17'),
      ], { width, height: width === 1440 ? 900 : 844 });
      await openSelene(page);
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
      expect(overflow).toBeLessThanOrEqual(0);
      const title = panel(page).locator('.selene-title');
      await expect(title).toHaveText('Selene');
      await expect(title).toHaveCSS('font-style', 'italic');
      await expect(title).toHaveCSS('font-weight', '700');
      expect(await title.evaluate(node => getComputedStyle(node).fontFamily)).toContain('Playfair Display');
      for (const name of ['關閉 Selene', '隱私遮罩', '更多']) {
        const box = await panel(page).getByRole('button', { name }).boundingBox();
        expect(box!.height).toBeGreaterThanOrEqual(43.5);
        expect(box!.width).toBeGreaterThanOrEqual(43.5);
      }
      const ctaBox = await panel(page).getByTestId('cycle-studio-add').boundingBox();
      expect(ctaBox!.height).toBeGreaterThanOrEqual(43.5);
      const band = await page.evaluate(() => {
        const panelRect = document.querySelector('[data-testid="cycle-studio-panel"]')!.getBoundingClientRect();
        const summary = document.querySelector('.selene-summary')!.getBoundingClientRect();
        const head = document.querySelector('.selene-history h3')!.getBoundingClientRect();
        return { x: panelRect.left + 16, y: summary.bottom + 4, width: panelRect.width - 32, height: Math.max(8, head.top - summary.bottom - 8) };
      });
      expect(bandContrast(await page.screenshot({ clip: band }))).toBeLessThan(30);
      await expect(panel(page).getByTestId('cycle-studio-records')).toBeVisible();
      await page.screenshot({ path: path.join(evidence, `selene-${width}-${theme}.png`) });
      expect(errors).toEqual([]);
    });
  }
}

test('reduced motion disables entrance, shimmer and row transitions', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await setup(page, 'dark', [closed('synthetic-reduced', '2026-10-17')]);
  await openSelene(page);
  await expect(panel(page).locator('.selene')).toHaveCSS('animation-name', 'none');
  await expect(panel(page).locator('.selene-row').first()).toHaveCSS('transition-duration', '0s');
  await expect(panel(page).locator('.selene-mask').first()).toHaveCSS('transition-duration', '0s');
});