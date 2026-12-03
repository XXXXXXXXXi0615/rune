import { expect, test, type Page } from '@playwright/test';
import { collectErrors, expectClean, prepareInteractiveApp, unlockWithDefaults } from './helpers/unlock';

const OUT = 'docs/reports/evidence/calendar-health-phase2a';
const viewports = [
  { name: '360x800', width: 360, height: 800 },
  { name: '390x844', width: 390, height: 844 },
  { name: '430x932', width: 430, height: 932 },
  { name: '1440x900', width: 1440, height: 900 },
] as const;

async function boot(page: Page, path: string, viewport: { width: number; height: number }) {
  await page.setViewportSize(viewport);
  await unlockWithDefaults(page);
  await page.addInitScript(() => {
    localStorage.setItem('lunartide-companion-pet-v1', JSON.stringify({ state: { preferences: { enabled: false } }, version: 5 }));
  });
  await page.goto(path);
  await prepareInteractiveApp(page);
  await expect(page.locator('#calendar-view')).toBeVisible({ timeout: 15_000 });
}

for (const viewport of viewports) {
  test(`${viewport.name}: mixed health layout is overflow-free and uses compact hierarchy`, async ({ page }, testInfo) => {
    const errors = collectErrors(page);
    await boot(page, '/calendar?view=overview', viewport);
    const panel = page.getByTestId('health-overview-panel');
    await expect(panel).toBeVisible();
    await panel.scrollIntoViewIfNeeded();
    await expect.poll(() => panel.locator('.health-core-grid').evaluate((node) => getComputedStyle(node).gridTemplateColumns.split(' ').length)).toBe(2);
    await expect(panel.getByText('趨勢僅使用既有健康、週期與生活記錄，不建立資料副本。')).toBeVisible();
    await expect(panel.getByRole('heading', { name: '健康摘要' })).toBeVisible();
    await expect(panel.locator('.health-sharing-list')).toHaveCount(0);
    await expect(panel.locator('.moon-health-grid')).toHaveCount(0);

    const geometry = await page.evaluate(() => {
      const root = document.documentElement;
      const water = document.querySelector('.health-core-card--water')!.getBoundingClientRect();
      const sleep = document.querySelector('.health-core-card--compact')!.getBoundingClientRect();
      const period = document.querySelector('.health-core-card--period')!.getBoundingClientRect();
      const actions = [...document.querySelectorAll('.health-summary-actions a')].map((node) => node.getBoundingClientRect().height);
      return { overflow: root.scrollWidth - root.clientWidth, water, sleep, period, actions };
    });
    expect(geometry.overflow).toBeLessThanOrEqual(1);
    expect(geometry.water.width).toBeGreaterThan(geometry.sleep.width);
    expect(geometry.period.width).toBeGreaterThan(geometry.sleep.width);
    expect(geometry.actions.every((height) => height >= 44)).toBe(true);
    await page.screenshot({ path: `${OUT}/${testInfo.project.name}-${viewport.name}-health.png`, fullPage: false, timeout: 30_000 });
    expectClean(errors.pageErrors, errors.consoleErrors);
  });
}

test('period emotion control is a five-stop ruler with native pointer and keyboard behavior', async ({ page }, testInfo) => {
  const errors = collectErrors(page);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await boot(page, '/calendar?action=period', { width: 390, height: 844 });
  const sheet = page.getByTestId('period-record-sheet');
  const ruler = sheet.getByRole('slider', { name: '心情' });
  await expect(ruler).toHaveAttribute('min', '0');
  await expect(ruler).toHaveAttribute('max', '4');
  await expect(ruler).toHaveAttribute('step', '1');
  await expect(sheet.locator('.period-mood-ticks span')).toHaveCount(5);
  await expect.poll(() => sheet.evaluate((node) => ({ width: node.getBoundingClientRect().width, boxSizing: getComputedStyle(node).boxSizing }))).toEqual({ width: 352, boxSizing: 'border-box' });
  const rulerBox = await ruler.boundingBox();
  expect(rulerBox).not.toBeNull();
  if (rulerBox) {
    await page.mouse.move(rulerBox.x + 2, rulerBox.y + rulerBox.height / 2);
    await page.mouse.down();
    await page.mouse.move(rulerBox.x + rulerBox.width - 2, rulerBox.y + rulerBox.height / 2, { steps: 5 });
    await page.mouse.up();
    await expect(ruler).toHaveAttribute('aria-valuetext', '風暴');
  }
  await ruler.focus();
  await ruler.press('End');
  await expect(ruler).toHaveAttribute('aria-valuetext', '風暴');
  await ruler.press('ArrowLeft');
  await expect(ruler).toHaveAttribute('aria-valuetext', '暗湧');
  const geometry = await sheet.evaluate((node) => {
    const rect = node.getBoundingClientRect();
    const slider = node.querySelector('.period-mood-ruler')!.getBoundingClientRect();
    const flowTargets = [...node.querySelectorAll('.period-flow-orb')].map((item) => item.getBoundingClientRect());
    return { rect, slider, flowTargets, overflow: node.scrollWidth - node.clientWidth };
  });
  expect(geometry.rect.width).toBeLessThanOrEqual(360);
  expect(geometry.slider.height).toBeGreaterThanOrEqual(44);
  expect(geometry.flowTargets).toHaveLength(5);
  expect(geometry.flowTargets.every((rect) => rect.width >= 44 && rect.height >= 44)).toBe(true);
  expect(geometry.overflow).toBeLessThanOrEqual(1);
  await expect(sheet.locator('.period-mood-ticks span').first()).toHaveCSS('transition-duration', '0s');
  await page.screenshot({ path: `${OUT}/${testInfo.project.name}-390x844-period-ruler.png`, fullPage: false, timeout: 30_000 });
  expectClean(errors.pageErrors, errors.consoleErrors);
});

test('430px alternate theme keeps the health hierarchy readable and overflow-free', async ({ page }, testInfo) => {
  const errors = collectErrors(page);
  await boot(page, '/calendar?view=overview', { width: 430, height: 932 });
  const before = await page.locator('html').getAttribute('data-theme');
  await page.getByRole('button', { name: /切換至.*模式/ }).click();
  await expect.poll(() => page.locator('html').getAttribute('data-theme')).not.toBe(before);
  const panel = page.getByTestId('health-overview-panel');
  await panel.scrollIntoViewIfNeeded();
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(1);
  await page.screenshot({ path: `${OUT}/${testInfo.project.name}-430x932-alternate-theme.png`, fullPage: false, timeout: 30_000 });
  expectClean(errors.pageErrors, errors.consoleErrors);
});
