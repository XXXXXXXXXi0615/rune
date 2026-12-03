import { expect, test, type Page } from '@playwright/test';
import { collectErrors, prepareInteractiveApp, unlockWithDefaults } from './helpers/unlock';

async function boot(page: Page, options: { canonical?: unknown; width?: number } = {}) {
  const width = options.width ?? 1280;
  await page.setViewportSize({ width, height: width === 390 ? 844 : 900 });
  await unlockWithDefaults(page);
  await page.addInitScript(() => {
    window.addEventListener('unhandledrejection', (event) => {
      const errors = JSON.parse(sessionStorage.getItem('__hydration_b2_unhandled') || '[]') as string[];
      errors.push(String(event.reason instanceof Error ? event.reason.message : event.reason));
      sessionStorage.setItem('__hydration_b2_unhandled', JSON.stringify(errors));
    });
  });
  await page.addInitScript(({ canonical }) => {
    const date = new Date().toLocaleDateString('sv-SE');
    localStorage.setItem('lunartide_data', JSON.stringify({ state: { auth: { authEnabled: false }, water: { goalMl: 2600, cupMl: 300, todayMl: 750, updatedDate: date, reminderOn: true, reminderInterval: 45, dailyLogs: { [date]: 750 } } }, version: 0 }));
    localStorage.setItem('lunartide_period_records_v1', JSON.stringify([{
      id: 'hydration-b2-period', startDate: date, endDate: date,
      symptoms: [], notes: '', createdAt: Date.now(),
      mood: 'calm', flowLevel: '中', symptomRawText: '', symptomTags: [],
      _schemaVersion: 1,
    }]));
    if (canonical) localStorage.setItem('lunartide-hydration-v1', JSON.stringify(canonical));
    else localStorage.removeItem('lunartide-hydration-v1');
    localStorage.setItem('lunartide_update_seen_version_v1', '2026.06.15');
  }, { canonical: options.canonical });
  await page.goto('/period');
  await prepareInteractiveApp(page);
}

async function expectNoUnhandledRejections(page: Page) {
  expect(await page.evaluate(() => JSON.parse(sessionStorage.getItem('__hydration_b2_unhandled') || '[]'))).toEqual([]);
}

test.describe('Phase 2C-B2 canonical Hydration closure', () => {
  test('legacy-only user migrates once with totals and target intact', async ({ page }) => {
    const { consoleErrors, pageErrors } = collectErrors(page);
    await boot(page);
    await expect(page.locator('[data-card-id="water"]')).toContainText('750 / 2600 ml');
    const first = await page.evaluate(() => JSON.parse(localStorage.getItem('lunartide-hydration-v1') || '{}'));
    expect(first.state.entries).toHaveLength(1);
    expect(first.state.entries[0]).toMatchObject({ amountMl: 750, source: 'migration' });
    expect(first.state.settings.dailyGoalMl).toBe(2600);
    await page.reload();
    await prepareInteractiveApp(page);
    const second = await page.evaluate(() => JSON.parse(localStorage.getItem('lunartide-hydration-v1') || '{}'));
    expect(second.state.entries).toHaveLength(1);
    await expectNoUnhandledRejections(page);
    expect(pageErrors).toEqual([]); expect(consoleErrors).toEqual([]);
  });

  test('canonical-only data and target are not overwritten by legacy aggregate', async ({ page }) => {
    const { consoleErrors, pageErrors } = collectErrors(page);
    const date = new Date().toLocaleDateString('sv-SE');
    await boot(page, { canonical: { state: { entries: [{ id: 'canonical', dateKey: date, amountMl: 400, recordedAt: Date.now(), source: 'custom' }], settings: { dailyGoalMl: 3100, quickAmounts: [400] }, legacyAppWaterMigrationVersion: 0 }, version: 3 } });
    await expect(page.locator('[data-card-id="water"]')).toContainText('400 / 3100 ml');
    const state = await page.evaluate(() => JSON.parse(localStorage.getItem('lunartide-hydration-v1') || '{}').state);
    expect(state.entries).toHaveLength(1);
    expect(state.settings.dailyGoalMl).toBe(3100);
    await expectNoUnhandledRejections(page);
    expect(pageErrors).toEqual([]); expect(consoleErrors).toEqual([]);
  });

  test('Period +250 and undo update canonical state and reload consistently', async ({ page }) => {
    const { consoleErrors, pageErrors } = collectErrors(page);
    await boot(page);
    const card = page.locator('[data-card-id="water"]');
    await card.locator('.pb-water-quick-add').click();
    await expect(card).toContainText('1000 / 2600 ml');
    await page.getByRole('button', { name: '撤銷' }).click();
    await expect(card).toContainText('750 / 2600 ml');
    await page.reload();
    await prepareInteractiveApp(page);
    await expect(page.locator('[data-card-id="water"]')).toContainText('750 / 2600 ml');
    await expectNoUnhandledRejections(page);
    expect(pageErrors).toEqual([]); expect(consoleErrors).toEqual([]);
  });

  test('390px Period hydration control remains usable', async ({ page }) => {
    const { consoleErrors, pageErrors } = collectErrors(page);
    await boot(page, { width: 390 });
    const quick = page.locator('.pb-water-quick-add');
    await expect(quick).toBeVisible();
    await quick.click();
    await expect(page.locator('[data-card-id="water"]')).toContainText('1000 / 2600 ml');
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(1);
    await expectNoUnhandledRejections(page);
    expect(pageErrors).toEqual([]); expect(consoleErrors).toEqual([]);
  });
});
