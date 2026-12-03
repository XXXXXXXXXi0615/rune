import { expect, test, type Page } from '@playwright/test';
import { mkdir } from 'node:fs/promises';
import { unlockWithDefaults, prepareInteractiveApp, collectErrors, expectClean } from './helpers/unlock';

const evidence = 'docs/reports/evidence/rune-daily-status-d1-p3';

type ProbeWindow = Window & {
  __settleCount?: number;
  __settleObs?: MutationObserver;
  __failMoodWrites?: boolean;
  __origSetItem?: typeof Storage.prototype.setItem;
};

async function boot(page: Page, width = 390) {
  const errors = collectErrors(page);
  await unlockWithDefaults(page);
  await page.route('http://127.0.0.1:47832/**', route => route.fulfill({ status: 200, contentType: 'text/event-stream', headers: { 'Access-Control-Allow-Origin': '*' }, body: ': test relay\n\n' }));
  await page.addInitScript(() => {
    if (!localStorage.getItem('rp-seeded')) {
      const date = new Date();
      const today = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
      localStorage.setItem('lunartide-daily-mood-v1', JSON.stringify({ version: 2, moods: { [today]: { valence: 6 }, '2020-01-01': { legacyMood: 'calm' } } }));
      localStorage.setItem('rp-seeded', 'yes');
    }
  });
  await page.setViewportSize({ width, height: 900 });
  await page.goto('/'); await prepareInteractiveApp(page);
  await page.getByTestId('top-utility-main').click();
  const dialog = page.getByRole('dialog', { name: '每日報備', exact: true });
  await expect(dialog).toHaveAttribute('data-motion', 'open');
  return { dialog, errors };
}
async function watchSettling(page: Page) {
  await page.locator('.dt-mood-spectrum').first().evaluate(el => {
    const w = window as ProbeWindow;
    w.__settleCount = 0;
    w.__settleObs?.disconnect();
    w.__settleObs = new MutationObserver(() => {
      if (el.getAttribute('data-settling') === 'true') w.__settleCount = (w.__settleCount ?? 0) + 1;
    });
    w.__settleObs.observe(el, { attributes: true, attributeFilter: ['data-settling'] });
  });
}
const settleCount = (page: Page) => page.evaluate(() => (window as ProbeWindow).__settleCount ?? 0);
const saved = (page: Page) => page.evaluate(() => localStorage.getItem('lunartide-daily-mood-v1'));

test.beforeAll(async () => { await mkdir(evidence, { recursive: true }); });

test('slider blur never re-triggers the release rebound', async ({ page }) => {
  const { dialog, errors } = await boot(page, 1440);
  await dialog.getByRole('button', { name: '編輯心境', exact: true }).click();
  const slider = dialog.getByRole('slider');
  await expect(slider).toBeVisible();
  await watchSettling(page);
  // Keyboard path (blur included) must never start the rebound.
  await slider.press('ArrowRight');
  await slider.press('Tab');
  await page.waitForTimeout(400);
  expect(await settleCount(page)).toBe(0);
  // Pointer release fires exactly one rebound.
  await slider.dispatchEvent('pointerdown', { pointerId: 7, pointerType: 'mouse', isPrimary: true, button: 0 });
  await slider.dispatchEvent('pointerup', { pointerId: 7, pointerType: 'mouse', isPrimary: true, button: 0 });
  await page.waitForTimeout(400);
  expect(await settleCount(page)).toBe(1);
  // Blur after release must not fire a second rebound.
  await slider.press('Tab');
  await page.waitForTimeout(400);
  expect(await settleCount(page)).toBe(1);
  expectClean(errors.pageErrors, errors.consoleErrors);
});

test('keyboard arrows keep the 1-10 scale and update the rune line without rebound', async ({ page }) => {
  const { dialog, errors } = await boot(page);
  await dialog.getByRole('button', { name: '編輯心境', exact: true }).click();
  const slider = dialog.getByRole('slider');
  await expect(slider).toHaveValue('6');
  await watchSettling(page);
  await slider.press('ArrowRight');
  await expect(slider).toHaveValue('7');
  await expect(slider).toHaveAttribute('aria-valuenow', '7');
  await expect(dialog.locator('.rp-mood-response > p')).toHaveText('狀態偏穩。記下來，別浪費這段可用訊號。');
  await page.waitForTimeout(400);
  expect(await settleCount(page)).toBe(0);
  const raw = await slider.inputValue();
  expect(Number.isInteger(Number(raw))).toBe(true);
  expect(Number(raw)).toBeGreaterThanOrEqual(1);
  expect(Number(raw)).toBeLessThanOrEqual(10);
  expectClean(errors.pageErrors, errors.consoleErrors);
});

test('canonical 1-10 endpoints clamp under keyboard input without persisting a draft', async ({ page }) => {
  const { dialog, errors } = await boot(page);
  const before = await saved(page);
  await dialog.getByRole('button', { name: '編輯心境', exact: true }).click();
  const slider = dialog.getByRole('slider');
  await expect(slider).toHaveAttribute('min', '1');
  await expect(slider).toHaveAttribute('max', '10');
  await expect(slider).toHaveAttribute('step', '1');
  await slider.press('Home');
  await expect(slider).toHaveValue('1');
  await slider.press('ArrowLeft');
  await expect(slider).toHaveValue('1');
  await slider.press('End');
  await expect(slider).toHaveValue('10');
  await slider.press('ArrowRight');
  await expect(slider).toHaveValue('10');
  expect(await saved(page)).toBe(before);
  expectClean(errors.pageErrors, errors.consoleErrors);
});

for (const theme of ['light', 'dark'] as const) {
  test(`production visual states — ${theme}`, async ({ page }, info) => {
    const { dialog, errors } = await boot(page);
    await page.evaluate(value => document.documentElement.setAttribute('data-theme', value), theme);
    await dialog.getByRole('button', { name: '編輯心境', exact: true }).click();
    const slider = dialog.getByRole('slider');
    await expect(slider).toBeVisible();
    await page.screenshot({ path: `${evidence}/${theme}-editor-expanded-${info.project.name}.png` });
    await slider.focus();
    await expect(slider).toBeFocused();
    await page.screenshot({ path: `${evidence}/${theme}-slider-focus-${info.project.name}.png` });
    await slider.press('End');
    await dialog.getByRole('button', { name: '確認心境', exact: true }).click();
    await expect(dialog.locator('.rp-mood-message')).toHaveText('心境已儲存');
    await expect(dialog.locator('.rp-mood')).toHaveAttribute('data-expanded', 'false');
    await expect(dialog.locator('.rp-mood-reveal')).toHaveCSS('height', '0px');
    await page.screenshot({ path: `${evidence}/${theme}-save-success-${info.project.name}.png` });
    expectClean(errors.pageErrors, errors.consoleErrors);
  });
}

test('save failure retains the draft and keeps the editor open', async ({ page }) => {
  const { dialog, errors } = await boot(page);
  await page.evaluate(() => {
    const w = window as ProbeWindow;
    w.__origSetItem = Storage.prototype.setItem;
    Storage.prototype.setItem = function (this: Storage, key: string, value: string) {
      if (key === 'lunartide-daily-mood-v1') throw new Error('quota exceeded');
      w.__origSetItem!.call(this, key, value);
    };
  });
  const before = await saved(page);
  await dialog.getByRole('button', { name: '編輯心境', exact: true }).click();
  const slider = dialog.getByRole('slider');
  await slider.press('End');
  await dialog.getByRole('button', { name: '確認心境', exact: true }).click();
  await expect(dialog.locator('.rp-mood-message')).toHaveText('變更尚未儲存，請重試。');
  await expect(dialog.locator('.rp-mood')).toHaveAttribute('data-expanded', 'true');
  await expect(slider).toHaveValue('10');
  expect(await saved(page)).toBe(before);
  await expect(dialog.locator('.rp-mood-message')).not.toHaveAttribute('data-saved', 'true');
  expectClean(errors.pageErrors, errors.consoleErrors);
});

test('dirty discard confirm resets the draft without touching canonical storage', async ({ page }) => {
  const { dialog, errors } = await boot(page);
  const before = await saved(page);
  await dialog.getByRole('button', { name: '編輯心境', exact: true }).click();
  await dialog.getByRole('slider').press('End');
  page.once('dialog', d => d.accept());
  await dialog.getByRole('button', { name: '收合心境', exact: true }).click();
  await expect(dialog.locator('.rp-mood')).toHaveAttribute('data-expanded', 'false');
  expect(await saved(page)).toBe(before);
  await dialog.getByRole('button', { name: '編輯心境', exact: true }).click();
  await expect(dialog.getByRole('slider')).toHaveValue('6');
  expectClean(errors.pageErrors, errors.consoleErrors);
});

test('cancel stays operable through the expand animation and discards nothing saved', async ({ page }) => {
  const { dialog, errors } = await boot(page, 1440);
  const before = await saved(page);
  await dialog.getByRole('button', { name: '編輯心境', exact: true }).click();
  await page.waitForTimeout(60); // land mid-spring, while the reveal is still moving
  await dialog.getByRole('button', { name: '取消', exact: true }).click();
  await expect(dialog.locator('.rp-mood')).toHaveAttribute('data-expanded', 'false');
  await expect(dialog.locator('.rp-mood-reveal')).toHaveCSS('height', '0px');
  expect(await saved(page)).toBe(before);
  await dialog.getByRole('button', { name: '編輯心境', exact: true }).click();
  await expect(dialog.getByRole('slider')).toHaveValue('6');
  expectClean(errors.pageErrors, errors.consoleErrors);
});

test('reduced motion disables the rebound and completion animations', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  const { dialog, errors } = await boot(page);
  await dialog.getByRole('button', { name: '編輯心境', exact: true }).click();
  await dialog.getByRole('slider').press('End');
  await dialog.getByRole('button', { name: '確認心境', exact: true }).click();
  await expect(dialog.locator('.rp-mood')).toHaveAttribute('data-expanded', 'false');
  const message = dialog.locator('.rp-mood-message');
  await expect(message).toHaveText('心境已儲存');
  expect(await message.evaluate(el => getComputedStyle(el).animationName)).toBe('none');
  expectClean(errors.pageErrors, errors.consoleErrors);
});
