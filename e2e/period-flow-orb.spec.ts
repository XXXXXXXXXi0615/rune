import { expect, test, type Page } from '@playwright/test';
import { collectErrors, expectClean, prepareInteractiveApp, unlockWithDefaults } from './helpers/unlock';

const OUT = 'docs/reports/evidence/period-quick-record';
const FLOW_LEVELS = ['無', '點滴', '輕', '中', '重'];
const MOODS = ['平穩', '輕柔', '明亮', '暗湧', '風暴'];

async function boot(page: Page, viewport = { width: 430, height: 900 }) {
  await page.setViewportSize(viewport);
  await unlockWithDefaults(page);
  await page.goto('/calendar');
  await prepareInteractiveApp(page);
  await page.locator('.cal-day.today').click({ button: 'right' });
}

async function openQuickRecord(page: Page) {
  const context = page.getByRole('dialog', { name: '選擇日期操作' });
  await context.getByRole('button', { name: /記錄生理周期/ }).click();
  const sheet = page.getByTestId('period-record-sheet');
  await expect(sheet).toBeVisible();
  return sheet;
}

test.describe('Calendar Period Quick Record compact closure', () => {
  test('day context exposes only the two action routes', async ({ page }) => {
    const errors = collectErrors(page);
    await boot(page);
    const context = page.getByRole('dialog', { name: '選擇日期操作' });
    await expect(context.getByRole('button', { name: /新增日程/ })).toBeVisible();
    await expect(context.getByRole('button', { name: /記錄生理周期/ })).toBeVisible();
    await expect(context.getByText('查看', { exact: true })).toHaveCount(0);
    await expect(context.getByRole('button', { name: /當日日程/ })).toHaveCount(0);
    await expect(context.getByRole('button', { name: /^週期/ })).toHaveCount(0);
    await page.screenshot({ path: `${OUT}/day-context-simplified.png` });
    expectClean(errors.pageErrors, errors.consoleErrors);
  });

  test('compact dialog uses five warm capsules and removes legacy inputs', async ({ page }) => {
    const errors = collectErrors(page);
    await boot(page);
    const sheet = await openQuickRecord(page);
    const box = await sheet.boundingBox();
    expect(box?.width).toBeLessThanOrEqual(360);
    await expect(sheet.getByLabel('身體狀態')).toHaveCount(0);
    await expect(sheet.getByLabel('備註')).toHaveCount(0);
    await expect(sheet.getByText('整理描述重點', { exact: true })).toHaveCount(0);
    const flowScale = sheet.getByTestId('period-flow-scale');
    const flowSlider = flowScale.getByRole('slider', { name: '經量' });
    await expect(flowSlider).toHaveAttribute('min', '0');
    await expect(flowSlider).toHaveAttribute('max', '4');
    await expect(flowSlider).toHaveAttribute('step', '1');
    await expect(sheet.locator('.period-flow-pill, .pf-orb-image')).toHaveCount(0);
    await flowSlider.focus();
    await flowSlider.press('Home');
    await expect(flowSlider).toHaveAttribute('aria-valuetext', FLOW_LEVELS[0]);
    await flowSlider.press('End');
    await expect(flowSlider).toHaveAttribute('aria-valuetext', FLOW_LEVELS[FLOW_LEVELS.length - 1]);
    await page.screenshot({ path: `${OUT}/compact-five-capsules-light.png` });
    await page.evaluate(() => document.documentElement.setAttribute('data-theme', 'dark'));
    await page.screenshot({ path: `${OUT}/compact-five-capsules-dark.png` });
    expectClean(errors.pageErrors, errors.consoleErrors);
  });

  test('mood uses five accessible segments and supports keyboard navigation', async ({ page }) => {
    const errors = collectErrors(page);
    await boot(page);
    const sheet = await openQuickRecord(page);
    const moodSlider = sheet.getByTestId('period-mood-scale').getByRole('slider', { name: '心情' });
    await expect(moodSlider).toHaveAttribute('min', '0');
    await expect(moodSlider).toHaveAttribute('max', '4');
    await moodSlider.focus();
    await moodSlider.press('Home');
    await expect(moodSlider).toHaveAttribute('aria-valuetext', MOODS[0]);
    await page.screenshot({ path: `${OUT}/mood-calm.png` });
    for (let index = 1; index < MOODS.length; index += 1) {
      await moodSlider.press('ArrowRight');
      await expect(moodSlider).toHaveAttribute('aria-valuetext', MOODS[index]);
      if (MOODS[index] === '明亮') await page.screenshot({ path: `${OUT}/mood-radiant.png` });
    }
    await expect(moodSlider).toHaveAttribute('aria-valuetext', '風暴');
    await page.screenshot({ path: `${OUT}/mood-stormy.png` });
    expectClean(errors.pageErrors, errors.consoleErrors);
  });

  test('save, reload, edit restore and hidden legacy fields remain intact', async ({ page }) => {
    const errors = collectErrors(page);
    await boot(page);
    const today = await page.locator('.cal-day.today').getAttribute('data-date');
    const legacy = {
      id: 'legacy-period', startDate: today, endDate: today, symptoms: ['腹痛'], notes: '不可清空',
      createdAt: 1, mood: 'gentle', flowLevel: '點滴', symptomRawText: '舊身體描述', symptomTags: ['腹痛'], _schemaVersion: 1,
    };
    await page.evaluate((record) => localStorage.setItem('lunartide_period_records_v1', JSON.stringify([record])), legacy);
    await page.reload();
    await prepareInteractiveApp(page);
    await page.locator('.cal-day.today').click({ button: 'right' });
    const sheet = await openQuickRecord(page);
    await expect(sheet.getByTestId('period-flow-scale').getByRole('slider', { name: '經量' })).toHaveAttribute('aria-valuetext', '點滴');
    await expect(sheet.getByTestId('period-mood-scale').getByRole('slider', { name: '心情' })).toHaveAttribute('aria-valuetext', '輕柔');
    const flowSlider = sheet.getByTestId('period-flow-scale').getByRole('slider', { name: '經量' });
    const moodSlider = sheet.getByTestId('period-mood-scale').getByRole('slider', { name: '心情' });
    await flowSlider.focus();
    await flowSlider.press('End');
    await moodSlider.focus();
    await moodSlider.press('End');
    await sheet.getByRole('button', { name: '儲存' }).click();
    const saved = await page.evaluate(() => JSON.parse(localStorage.getItem('lunartide_period_records_v1') || '[]')[0]);
    expect(saved).toMatchObject({ symptoms: ['腹痛'], notes: '不可清空', symptomRawText: '舊身體描述', symptomTags: ['腹痛'], flowLevel: '重', mood: 'stormy' });
    await page.reload();
    await prepareInteractiveApp(page);
    await page.locator('.cal-day.today').click({ button: 'right' });
    const restored = await openQuickRecord(page);
    await expect(restored.getByTestId('period-flow-scale').getByRole('slider', { name: '經量' })).toHaveAttribute('aria-valuetext', '重');
    await expect(restored.getByTestId('period-mood-scale').getByRole('slider', { name: '心情' })).toHaveAttribute('aria-valuetext', '風暴');
    expectClean(errors.pageErrors, errors.consoleErrors);
  });

  test('390px remains centered, compact and free of inner scrolling', async ({ page }) => {
    const errors = collectErrors(page);
    await boot(page, { width: 390, height: 844 });
    const sheet = await openQuickRecord(page);
    const metrics = await sheet.evaluate((element) => {
      const body = element.querySelector('.cal-create-body') as HTMLElement;
      const rect = element.getBoundingClientRect();
      return { width: rect.width, height: rect.height, top: rect.top, overflow: body.scrollHeight - body.clientHeight, pageOverflow: document.documentElement.scrollWidth - document.documentElement.clientWidth };
    });
    expect(metrics.width).toBeLessThanOrEqual(360);
    expect(metrics.top).toBeGreaterThan(0);
    expect(metrics.overflow).toBeLessThanOrEqual(1);
    expect(metrics.pageOverflow).toBeLessThanOrEqual(0);
    await page.screenshot({ path: `${OUT}/compact-390.png` });
    expectClean(errors.pageErrors, errors.consoleErrors);
  });
});
