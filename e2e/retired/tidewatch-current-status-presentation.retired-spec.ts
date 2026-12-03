import { expect, test, type Page } from '@playwright/test';
import { unlockWithDefaults } from './helpers/unlock';

async function boot(page: Page, width: number, height: number) {
  await page.route('**/*', r => { const u=r.request().url(); if (u.includes('fonts.g')) return r.abort(); return r.continue(); });
  await unlockWithDefaults(page);
  await page.setViewportSize({ width, height });
  await page.goto('/tidewatch', { waitUntil: 'commit' });
  await expect(page.locator('#pre-splash')).toHaveCount(0, { timeout: 15000 });
  await expect(page.getByTestId('tidewatch-current-status')).toBeVisible();
}

test('alignment + no floating dot + no card squeeze', async ({ page }) => {
  await boot(page, 1440, 900);
  await page.locator('.tw-status-metric > button').first().click();
  await page.locator('.tw-status-selector').waitFor();
  await page.getByRole('option', { name: '不錯' }).click();
  await page.locator('.tw-status-selector').waitFor({ state: 'detached' });
  await page.locator('.tw-status-metric > button').first().click();
  await page.locator('.tw-status-selector').waitFor();
  const desktop = await page.evaluate(() => {
    const card = document.querySelector<HTMLElement>('[data-testid="tidewatch-current-status"]')!;
    const metrics = Array.from(card.querySelectorAll<HTMLElement>('.tw-status-metric'));
    const sel = card.querySelector<HTMLElement>('.tw-status-selector')!;
    const m0 = metrics[0].getBoundingClientRect();
    const sr = sel.getBoundingClientRect();
    return {
      selectorLeftVsMetricLeft: Math.round(sr.left - m0.left),
      metricHeights: metrics.map(m => Math.round(m.getBoundingClientRect().height)),
      cardAfterPseudo: getComputedStyle(card, '::after').content,
      metricAfterDotOnSelected: getComputedStyle(metrics[0], '::after').content,
      selectorBelowCards: sr.top >= m0.bottom - 2,
    };
  });
  expect(desktop.selectorLeftVsMetricLeft, JSON.stringify(desktop)).toBe(0);
  expect(desktop.selectorBelowCards, JSON.stringify(desktop)).toBe(true);
  expect(Math.min(...desktop.metricHeights)).toBeGreaterThanOrEqual(88);
  expect(desktop.cardAfterPseudo, JSON.stringify(desktop)).toBe('none');
  expect(desktop.metricAfterDotOnSelected, JSON.stringify(desktop)).toBe('""');

  await page.keyboard.press('Escape');
  await page.setViewportSize({ width: 390, height: 844 });
  await page.waitForTimeout(250);
  await page.locator('.tw-status-metric > button').nth(1).click();
  await page.locator('.tw-status-selector').waitFor();
  const mobile = await page.evaluate(() => {
    const card = document.querySelector<HTMLElement>('[data-testid="tidewatch-current-status"]')!;
    const metrics = Array.from(card.querySelectorAll<HTMLElement>('.tw-status-metric'));
    const sel = card.querySelector<HTMLElement>('.tw-status-selector')!;
    const inFlow = getComputedStyle(sel).position === 'relative';
    const selRect = sel.getBoundingClientRect();
    const overflow = document.documentElement.scrollWidth - document.documentElement.clientWidth;
    return { inFlow, selW: Math.round(selRect.width), viewportW: innerWidth, overflow, metricHeights: metrics.map(m => Math.round(m.getBoundingClientRect().height)) };
  });
  expect(mobile.inFlow, JSON.stringify(mobile)).toBe(true);
  expect(mobile.overflow, JSON.stringify(mobile)).toBe(0);
  expect(mobile.selW, JSON.stringify(mobile)).toBeLessThanOrEqual(390);
  expect(Math.min(...mobile.metricHeights)).toBeGreaterThanOrEqual(88);
});
