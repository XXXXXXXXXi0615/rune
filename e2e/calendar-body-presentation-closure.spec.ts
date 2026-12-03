import { expect, test, type Page } from '@playwright/test';
import { collectErrors } from './helpers/unlock';

/**
 * Body ownership closure after the Calendar utility retirement.
 *
 * Canonical ownership is unchanged: `useHealthStore` (`lunartide-health-v1`) owns
 * every record; `/health/body` is the surviving management surface, and the
 * composer composes canonical timestamps from its record date
 * (sleep clock fields roll the wake day over when it is not after the sleep time).
 */

const DATE = '2026-09-15';
const NEXT_DAY = '2026-09-16';
const VIEWPORTS = [
  { width: 360, height: 800 },
  { width: 390, height: 844 },
  { width: 430, height: 932 },
  { width: 1440, height: 900 },
];

async function boot(page: Page, viewport = VIEWPORTS[1], path = '/health/body') {
  await page.setViewportSize(viewport);
  await page.clock.setFixedTime(new Date(`${DATE}T04:00:00.000Z`));
  await page.addInitScript(() => {
    sessionStorage.setItem('lunartide_auth_unlocked', 'true');
    localStorage.setItem('lunartide_update_seen_version_v1', '2026.06.15');
    localStorage.setItem('lunartide_data', JSON.stringify({ state: { auth: { authEnabled: false } }, version: 3 }));
    localStorage.setItem('lunartide-companion-pet-v1', JSON.stringify({ state: { preferences: { enabled: false } }, version: 5 }));
  });
  await page.goto(path, { waitUntil: 'commit' });
  await expect(page.locator('#pre-splash')).toHaveCount(0, { timeout: 20_000 });
  await expect(page.getByTestId('body-workspace')).toBeVisible({ timeout: 15_000 });
}

const composer = (page: Page) => page.getByTestId('body-record-composer');
const healthRecords = (page: Page) => page.evaluate(() => (JSON.parse(localStorage.getItem('lunartide-health-v1') || 'null')?.state?.records ?? []) as Array<{ type: string; occurredOn: string; value: Record<string, unknown> }>);

/** Keyboard entry path: WebKit does not focus buttons on pointer click, so the
 *  focus-return contract is validated through the keyboard (as a keyboard user). */
async function openComposer(page: Page) {
  const entry = page.getByRole('button', { name: '新增身體紀錄' });
  await entry.focus();
  await page.keyboard.press('Enter');
  await expect(composer(page)).toBeVisible();
  await composer(page).evaluate(async (element) => { await Promise.all(element.getAnimations().map((animation) => animation.finished)); });
}

for (const viewport of VIEWPORTS) {
  test(`${viewport.width}x${viewport.height}: compact panel + composer geometry, type switch keeps shell and selected date`, async ({ page }) => {
    const errors = collectErrors(page);
    await boot(page, viewport);

    // Compact read/action panel: heading, action, empty copy, low-weight ownership note.
    const panel = page.getByTestId('body-workspace');
    await expect(panel.getByRole('heading', { name: '身體紀錄' })).toBeVisible();
    await expect(panel.locator('.health-panel-meta')).toHaveCount(0);
    await expect(panel.getByText('尚無身體紀錄。')).toBeVisible();
    await expect(panel.getByText('身體資料由 HealthStore 管理，不會複製到 Calendar。')).toBeAttached();

    await openComposer(page);
    const sheet = composer(page);
    const box = await sheet.boundingBox();
    if (!box) throw new Error('composer geometry missing');
    // Compact modal: 420px desktop ceiling, `100vw - 32px` on mobile, centered, never near-fullscreen.
    expect(Math.abs(box.width - Math.min(420, viewport.width - 32))).toBeLessThanOrEqual(1);
    expect(Math.abs((box.x + box.width / 2) - viewport.width / 2)).toBeLessThanOrEqual(1);
    expect(box.height).toBeLessThanOrEqual(viewport.height * 0.85);
    if (viewport.width <= 640) expect(box.height).toBeLessThanOrEqual(Math.min(viewport.height * 0.78, 680) + 1);
    // Single internal scroll owner.
    const scrollers = await sheet.evaluate((element) => [element, ...element.querySelectorAll('*')].filter((node) => {
      const style = getComputedStyle(node);
      return /(auto|scroll)/.test(style.overflowY) && node.scrollHeight > node.clientHeight + 1;
    }).length);
    expect(scrollers).toBeLessThanOrEqual(1);

    // Runtime local date is the standalone Health composer's default.
    await expect(sheet.locator('input[name="date"]')).toHaveValue(DATE);

    // Type switch only replaces the content area: same shell instance, date retained.
    await sheet.evaluate((element) => { (element as HTMLElement).dataset.instanceProof = 'body-composer'; });
    for (const [tab, label] of [['血壓', '收縮壓 (mmHg)'], ['睡眠', '入睡時間'], ['症狀', '症狀名稱'], ['體重', '體重 (kg)']] as const) {
      await sheet.getByRole('tab', { name: tab }).click();
      await expect(sheet.getByRole('tab', { name: tab })).toHaveAttribute('aria-selected', 'true');
      await expect(sheet.getByLabel(label)).toBeVisible();
      await expect(sheet.locator('input[name="date"]')).toHaveValue(DATE);
      await expect(sheet).toHaveAttribute('data-instance-proof', 'body-composer');
    }

    // Escape closes and focus returns to the entry action.
    await page.keyboard.press('Escape');
    await expect(composer(page)).toHaveCount(0);
    await expect(page.getByRole('button', { name: '新增身體紀錄' })).toBeFocused();

    expect(await page.evaluate(() => ({ horizontal: document.documentElement.scrollWidth - document.documentElement.clientWidth, documentTop: document.documentElement.scrollTop }))).toEqual({ horizontal: 0, documentTop: 0 });
    expect(errors.consoleErrors).toEqual([]);
    expect(errors.pageErrors).toEqual([]);
  });
}

test('canonical saves refresh the panel without reload, roll sleep over midnight, and never duplicate', async ({ page }) => {
  const errors = collectErrors(page);
  await boot(page);
  const panel = page.getByTestId('body-workspace');

  // Weight
  await openComposer(page);
  await composer(page).getByLabel('體重 (kg)').fill('60.5');
  await composer(page).getByRole('button', { name: '儲存' }).click();
  await expect(composer(page)).toHaveCount(0);
  await expect(panel.getByText('體重 60.5 kg')).toBeVisible();

  // Blood pressure
  await openComposer(page);
  await composer(page).getByRole('tab', { name: '血壓' }).click();
  await composer(page).getByLabel('收縮壓 (mmHg)').fill('118');
  await composer(page).getByLabel('舒張壓 (mmHg)').fill('76');
  await composer(page).getByLabel('脈搏 (次/分)').fill('70');
  await composer(page).getByRole('button', { name: '儲存' }).click();
  await expect(panel.getByText('血壓 118/76')).toBeVisible();

  // Sleep: clock fields compose canonical timestamps; wake rolls to the next day.
  await openComposer(page);
  await composer(page).getByRole('tab', { name: '睡眠' }).click();
  await expect(composer(page).locator('.health-sleep-date')).toContainText('2026 / 09 / 15');
  await composer(page).getByLabel('入睡時間').fill('23:40');
  await composer(page).getByLabel('醒來時間').fill('07:20');
  await composer(page).getByLabel('主觀品質 (1–5)').fill('4');
  await composer(page).getByRole('button', { name: '儲存' }).click();
  await expect(panel.getByText('睡眠 7 小時 40 分')).toBeVisible();

  // Symptom
  await openComposer(page);
  await composer(page).getByRole('tab', { name: '症狀' }).click();
  await composer(page).getByLabel('症狀名稱').fill('頭痛');
  await composer(page).getByLabel('程度 (1–5)').fill('3');
  await composer(page).getByRole('button', { name: '儲存' }).click();
  await expect(panel.getByText('頭痛 · 程度 3')).toBeVisible();

  // Canonical persistence: one record per type, sleep composed with midnight rollover.
  const records = await healthRecords(page);
  expect(records.map((record) => record.type).sort()).toEqual(['blood_pressure', 'sleep', 'symptom', 'weight']);
  expect(records.every((record) => record.occurredOn === DATE)).toBe(true);
  const sleep = records.find((record) => record.type === 'sleep')!;
  expect(sleep.value).toMatchObject({ sleptAt: `${DATE}T23:40`, wokeAt: `${NEXT_DAY}T07:20`, durationMinutes: 460, quality: 4 });

  // Reload persistence, still exactly one record per type.
  await page.reload({ waitUntil: 'commit' });
  await expect(page.locator('#pre-splash')).toHaveCount(0, { timeout: 20_000 });
  await expect(page.getByTestId('body-workspace')).toBeVisible();
  for (const label of ['體重 60.5 kg', '血壓 118/76', '睡眠 7 小時 40 分', '頭痛 · 程度 3']) await expect(page.getByText(label)).toBeVisible();
  expect((await healthRecords(page)).length).toBe(4);
  expect(errors.consoleErrors).toEqual([]);
  expect(errors.pageErrors).toEqual([]);
});

test('failed validation keeps the composer open, writes nothing, and never duplicates', async ({ page }) => {
  const errors = collectErrors(page);
  await boot(page);
  await openComposer(page);
  await composer(page).getByLabel('體重 (kg)').fill('-1');
  await composer(page).getByRole('button', { name: '儲存' }).click();
  await expect(composer(page).getByRole('alert')).toContainText('合理的體重');
  await expect(composer(page)).toBeVisible();
  expect(await healthRecords(page)).toEqual([]);

  await composer(page).getByLabel('體重 (kg)').fill('60');
  await composer(page).getByRole('button', { name: '儲存' }).click();
  await expect(composer(page)).toHaveCount(0);
  await expect(page.getByText('體重 60.0 kg')).toBeVisible();
  expect((await healthRecords(page)).length).toBe(1);
  expect(errors.consoleErrors).toEqual([]);
  expect(errors.pageErrors).toEqual([]);
});

test('accessibility: 44px close, focus trap, focus return, and reduced motion', async ({ page }) => {
  const errors = collectErrors(page);
  await boot(page);
  await openComposer(page);
  const sheet = composer(page);

  const closeBox = await sheet.locator('.cal-create-close-btn').boundingBox();
  if (!closeBox) throw new Error('close button missing');
  expect(closeBox.width).toBeGreaterThanOrEqual(44);
  expect(closeBox.height).toBeGreaterThanOrEqual(44);

  // Tab stays trapped inside the dialog.
  await sheet.locator('button').last().focus();
  await page.keyboard.press('Tab');
  expect(await page.evaluate(() => Boolean(document.activeElement?.closest('[data-testid="body-record-composer"]')))).toBe(true);
  await page.keyboard.press('Escape');
  await expect(composer(page)).toHaveCount(0);
  await expect(page.getByRole('button', { name: '新增身體紀錄' })).toBeFocused();

  // Reduced motion drops the entrance animation.
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await openComposer(page);
  expect(await composer(page).evaluate((element) => getComputedStyle(element).animationName)).toBe('none');
  await page.keyboard.press('Escape');
  await expect(composer(page)).toHaveCount(0);
  expect(errors.consoleErrors).toEqual([]);
  expect(errors.pageErrors).toEqual([]);
});

test('dock and Rune collisions stay at zero around the body panel and composer', async ({ page }) => {
  const errors = collectErrors(page);
  await boot(page, { width: 390, height: 844 });
  await openComposer(page);
  const sheet = composer(page);
  await sheet.evaluate(async (element) => { await Promise.all(element.getAnimations().map((animation) => animation.finished)); });
  await page.waitForTimeout(320);

  const intersects = (a: { x: number; y: number; width: number; height: number }, b: { x: number; y: number; width: number; height: number }) =>
    a.x < b.x + b.width && a.x + a.width > b.x && a.y < b.y + b.height && a.y + a.height > b.y;

  const sheetBox = await sheet.boundingBox();
  if (!sheetBox) throw new Error('composer geometry missing');
  const dock = page.locator('.mobile-tab-bar');
  if (await dock.isVisible().catch(() => false)) {
    const dockBox = await dock.boundingBox();
    expect(dockBox).not.toBeNull();
    expect(sheetBox.y + sheetBox.height).toBeLessThanOrEqual(dockBox!.y + 1);
  }
  for (const rune of [page.getByTestId('route-status-island')]) {
    if (!await rune.isVisible().catch(() => false)) continue;
    const runeBox = await rune.boundingBox();
    expect(runeBox).not.toBeNull();
    expect(intersects(runeBox!, sheetBox)).toBe(false);
  }
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBe(0);
  expect(errors.consoleErrors).toEqual([]);
  expect(errors.pageErrors).toEqual([]);
});
