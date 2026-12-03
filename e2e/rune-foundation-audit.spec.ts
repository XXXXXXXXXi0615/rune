import { expect, test } from '@playwright/test';
import { collectErrors, expectClean, prepareInteractiveApp, unlockWithDefaults } from './helpers/unlock';

test('captures representative controls without changing their runtime contract', async ({ page }, testInfo) => {
  const errors = collectErrors(page);
  await page.setViewportSize(testInfo.project.name === 'webkit' ? { width: 430, height: 932 } : { width: 390, height: 844 });
  await unlockWithDefaults(page);
  await page.goto('/settings');
  await prepareInteractiveApp(page);

  await expect(page.locator('.settings-entry-card').first()).toBeVisible();
  await expect(page.locator('html')).toHaveAttribute('data-shell-ready', 'true');
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
  await page.screenshot({ path: `docs/reports/evidence/rune-foundation-audit/settings-controls-${testInfo.project.name}.png`, fullPage: true });
  expectClean(errors.pageErrors, errors.consoleErrors);
});
