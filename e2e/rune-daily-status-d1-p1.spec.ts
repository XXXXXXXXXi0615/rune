import { expect, test, type Page } from '@playwright/test';
import { mkdir } from 'node:fs/promises';
import { collectErrors, expectClean, prepareInteractiveApp, unlockWithDefaults } from './helpers/unlock';

const evidence = 'docs/reports/evidence/rune-daily-status-d1-p1';

async function openCompact(page: Page, viewport: { width: number; height: number }) {
  const errors = collectErrors(page);
  await unlockWithDefaults(page);
  await page.setViewportSize(viewport);
  await page.goto('/');
  await prepareInteractiveApp(page);
  const protectedData = await page.evaluate(() => ({
    checkin: localStorage.getItem('lunartide-check-in-v1'),
    mood: localStorage.getItem('lunartide-daily-mood-v1'),
  }));
  const trigger = page.getByTestId('top-utility-main');
  await expect(trigger).toContainText(/已報備|未報備/);
  await trigger.click();
  const dialog = page.getByRole('dialog', { name: '每日報備', exact: true });
  await expect(dialog).toHaveAttribute('data-motion', 'open');
  return { dialog, errors, protectedData, trigger };
}

test.beforeAll(async () => { await mkdir(evidence, { recursive: true }); });

for (const viewport of [
  { width: 360, height: 844 },
  { width: 390, height: 844 },
  { width: 430, height: 932 },
  { width: 390, height: 500 },
]) {
  test(`compact production geometry ${viewport.width}x${viewport.height}`, async ({ page }, info) => {
    const { dialog, errors, protectedData } = await openCompact(page, viewport);
    await expect(dialog).toHaveAttribute('data-rune-glass-variant', 'moon');
    await expect(dialog).toHaveAttribute('data-rune-glass-scrim', 'local');
    await expect(dialog.getByTestId('report-calendar')).toBeHidden();
    await expect(dialog.getByRole('button', { name: '查看詳細紀錄' })).toBeVisible();
    await expect(dialog.getByTestId('report-streak')).toBeVisible();
    await expect(dialog.getByTestId('report-rail-value')).toBeVisible();
    await expect(dialog.getByTestId('daily-mood-summary')).toBeVisible();
    await expect(dialog.locator('.rp-rune-copy > p')).toBeVisible();
    await expect(dialog.locator('.rp-rune-copy details')).not.toHaveAttribute('open', '');

    const geometry = await dialog.evaluate((element) => {
      const rect = element.getBoundingClientRect();
      return { width: rect.width, height: rect.height, left: rect.left, right: rect.right, viewport: innerWidth, overflow: element.scrollWidth - element.clientWidth };
    });
    expect(geometry.overflow).toBeLessThanOrEqual(1);
    expect(geometry.left).toBeGreaterThanOrEqual(0);
    expect(geometry.right).toBeLessThanOrEqual(geometry.viewport + 1);
    expect(geometry.height).toBeLessThanOrEqual(viewport.height - 12);
    if (viewport.height >= 844) expect(geometry.height).toBeLessThanOrEqual(520);

    const opticalLayers = await page.evaluate(() => Array.from(document.querySelectorAll<HTMLElement>('.rp-surface, .rp-surface *'))
      .filter((element) => {
        const style = getComputedStyle(element);
        return Boolean(style.backdropFilter && style.backdropFilter !== 'none');
      }).map((element) => element.className));
    expect(opticalLayers).toHaveLength(1);
    expect(await page.locator('.dt-sheet-backdrop').evaluate((element) => getComputedStyle(element).backdropFilter)).toBe('none');
    expect(await page.evaluate(() => ({
      checkin: localStorage.getItem('lunartide-check-in-v1'),
      mood: localStorage.getItem('lunartide-daily-mood-v1'),
    }))).toEqual(protectedData);
    console.log(`D1-P1 ${info.project.name} ${viewport.width}x${viewport.height}: ${Math.round(geometry.width)}x${Math.round(geometry.height)}, blurLayers=${opticalLayers.length}`);
    expectClean(errors.pageErrors, errors.consoleErrors);
  });
}

for (const theme of ['light', 'dark'] as const) {
  test(`production visual ${theme}`, async ({ page }, info) => {
    const { dialog, errors } = await openCompact(page, { width: 390, height: 844 });
    await page.evaluate((value) => document.documentElement.setAttribute('data-theme', value), theme);
    await page.waitForTimeout(350);
    await page.screenshot({ path: `${evidence}/after-390x844-${theme}-${info.project.name}.png` });
    await expect(dialog).toBeVisible();
    expectClean(errors.pageErrors, errors.consoleErrors);
  });
}

test('wide viewport with 430 Rune shell, explicit expand, focus return', async ({ page }, info) => {
  const { dialog, errors, trigger } = await openCompact(page, { width: 1440, height: 900 });
  await page.locator('#app').evaluate((element) => { element.style.width = '430px'; element.style.maxWidth = '430px'; });
  await expect.poll(() => dialog.evaluate((element) => element.getBoundingClientRect().width)).toBeLessThanOrEqual(406);
  await expect(dialog.getByTestId('report-calendar')).toBeHidden();
  await dialog.getByRole('button', { name: '查看詳細紀錄' }).click();
  await expect(dialog.getByTestId('report-calendar')).toBeVisible();
  await dialog.getByRole('button', { name: '收合詳細紀錄' }).click();
  await expect(dialog.getByTestId('report-calendar')).toBeHidden();
  await page.screenshot({ path: `${evidence}/after-1440-shell-430-${info.project.name}.png` });
  await dialog.press('Escape');
  await expect(dialog).toHaveCount(0);
  await expect(trigger).toBeFocused();
  expectClean(errors.pageErrors, errors.consoleErrors);
});

test('reduced motion and single focus treatment', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  const { dialog } = await openCompact(page, { width: 390, height: 844 });
  await dialog.getByRole('button', { name: '編輯心境' }).click();
  const slider = dialog.getByRole('slider');
  await slider.press('ArrowRight');
  await expect(slider).toBeFocused();
  const focus = await slider.evaluate((element) => {
    const style = getComputedStyle(element);
    return { outline: style.outlineStyle, shadow: style.boxShadow };
  });
  expect(focus.outline).not.toBe('none');
  expect(focus.shadow).toBe('none');
});

test('touch activation and outside close', async ({ browser }) => {
  const context = await browser.newContext({ hasTouch: true, viewport: { width: 390, height: 844 } });
  const page = await context.newPage();
  const { dialog, trigger } = await openCompact(page, { width: 390, height: 844 });
  const details = dialog.getByRole('button', { name: '查看詳細紀錄' });
  const box = await details.boundingBox();
  expect(box).not.toBeNull();
  expect(box!.height).toBeGreaterThanOrEqual(44);
  await page.touchscreen.tap(box!.x + box!.width / 2, box!.y + box!.height / 2);
  await expect(dialog.getByTestId('report-calendar')).toBeVisible();
  const backdrop = page.locator('.dt-sheet-backdrop');
  const backdropBox = await backdrop.boundingBox();
  expect(backdropBox).not.toBeNull();
  await page.touchscreen.tap(backdropBox!.x + 4, backdropBox!.y + 4);
  await expect(dialog).toHaveCount(0);
  await expect(trigger).toBeFocused();
  await context.close();
});

for (const scale of [.85, 1, 1.25]) {
  test(`font scale ${Math.round(scale * 100)} percent`, async ({ page }) => {
    const { dialog } = await openCompact(page, { width: 390, height: 844 });
    await page.evaluate((value) => document.documentElement.style.setProperty('--font-scale', String(value)), scale);
    await expect(dialog).toBeVisible();
    expect(await dialog.evaluate((element) => element.scrollWidth - element.clientWidth)).toBeLessThanOrEqual(1);
    expect(await dialog.locator('.dt-dock-body').evaluate((element) => element.scrollWidth - element.clientWidth)).toBeLessThanOrEqual(1);
    for (const name of ['完成今日報備', '編輯心境', '查看詳細紀錄']) {
      const control = dialog.getByRole('button', { name, exact: true });
      if (await control.count()) {
        const box = await control.boundingBox();
        expect(box).not.toBeNull();
        expect(box!.height).toBeGreaterThanOrEqual(44);
      }
    }
  });
}
