import { expect, test, type Page } from '@playwright/test';
import { collectErrors, expectClean, prepareInteractiveApp, unlockWithDefaults } from './helpers/unlock';

const VIEWPORTS = [
  { width: 360, height: 800 },
  { width: 390, height: 844 },
  { width: 430, height: 932 },
  { width: 1440, height: 900 },
] as const;

async function seed(page: Page, withData: boolean) {
  await unlockWithDefaults(page);
  await page.addInitScript(({ withData }) => {
    const today = new Date();
    const dateKey = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`;
    const aiSharing = { sleepSummary: true, menstrualCycle: true, weight: false, bloodPressure: false, detailedSymptoms: false };
    localStorage.setItem('lunartide-health-v1', JSON.stringify({ state: {
      records: withData ? [
        { id: 'sleep', occurredOn: dateKey, type: 'sleep', value: { kind: 'sleep', sleptAt: `${dateKey}T00:00:00.000Z`, wokeAt: `${dateKey}T07:20:00.000Z`, durationMinutes: 440, quality: 4 }, source: 'manual', createdAt: `${dateKey}T07:20:00.000Z`, updatedAt: `${dateKey}T07:20:00.000Z` },
        { id: 'weight', occurredOn: dateKey, type: 'weight', value: { kind: 'weight', kilograms: 52.4 }, source: 'manual', createdAt: `${dateKey}T08:00:00.000Z`, updatedAt: `${dateKey}T08:00:00.000Z` },
        { id: 'symptom', occurredOn: dateKey, type: 'symptom', value: { kind: 'symptom', name: '頭痛', severity: 2 }, source: 'manual', createdAt: `${dateKey}T09:00:00.000Z`, updatedAt: `${dateKey}T09:00:00.000Z` },
      ] : [], weightUnit: 'kg', aiSharing,
    }, version: 0 }));
    localStorage.setItem('lunartide-hydration-v1', JSON.stringify({ state: {
      entries: withData ? [{ id: 'water', dateKey, amountMl: 1200, recordedAt: Date.now(), source: 'custom' }] : [],
      settings: { dailyGoalMl: 2000, quickAmounts: [100, 250, 500] }, legacyAppWaterMigrationVersion: 1,
    }, version: 3 }));
    const app = JSON.parse(localStorage.getItem('lunartide_data') || '{"state":{}}');
    app.state.conversations = [];
    app.state.messages = [];
    localStorage.setItem('lunartide_data', JSON.stringify(app));
    localStorage.setItem('lunartide_period_records_v1', JSON.stringify(withData ? [{ id: 'period', startDate: dateKey, endDate: dateKey, symptoms: [], notes: '', flowLevel: '輕', symptomRawText: '', symptomTags: [], _schemaVersion: 1, createdAt: Date.now() }] : []));
    localStorage.setItem('lunartide-companion-pet-v1', JSON.stringify({ state: { preferences: { enabled: false } }, version: 5 }));
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: async (text: string) => { (window as Window & { __copiedHealth?: string }).__copiedHealth = text; } } });
    (window as Window & { __healthUnhandled?: string[] }).__healthUnhandled = [];
    window.addEventListener('unhandledrejection', (event) => (window as Window & { __healthUnhandled?: string[] }).__healthUnhandled?.push(String(event.reason)));
  }, { withData });
}

async function openOverview(page: Page) {
  await page.goto('/calendar?view=overview');
  await prepareInteractiveApp(page);
  await expect(page.getByTestId('health-overview-panel')).toBeVisible();
}

for (const viewport of VIEWPORTS) {
  test(`${viewport.width}x${viewport.height}: compact health summary is safe and copyable`, async ({ page }) => {
    const errors = collectErrors(page);
    await page.setViewportSize(viewport);
    await seed(page, true);
    await openOverview(page);
    const panel = page.getByTestId('health-overview-panel');
    const card = panel.locator('.health-copy-card');
    await card.scrollIntoViewIfNeeded();

    await expect(panel.getByText('健康資料 AI 分享')).toHaveCount(0);
    await expect(panel.locator('.health-sharing-list, input[type="checkbox"]')).toHaveCount(0);
    await expect(panel.getByText(/已授權：|缺少資料：|blood_pressure|detailedSymptoms/)).toHaveCount(0);
    await expect(card.getByText('不會自動傳送給 AI。')).toBeVisible();
    const buttons = card.getByRole('button');
    await expect(buttons).toHaveCount(2);
    expect(await buttons.evaluateAll((nodes) => nodes.every((node) => node.getBoundingClientRect().height >= 44))).toBe(true);

    const before = await page.evaluate(() => ({
      health: localStorage.getItem('lunartide-health-v1'), hydration: localStorage.getItem('lunartide-hydration-v1'),
      period: localStorage.getItem('lunartide_period_records_v1'), app: localStorage.getItem('lunartide_data'),
    }));
    await card.getByRole('button', { name: '複製今日摘要' }).click();
    await expect(card.getByText('✓ 已複製')).toBeVisible();
    const copied = await page.evaluate(() => (window as Window & { __copiedHealth?: string }).__copiedHealth);
    expect(copied).toContain('今日健康摘要｜');
    expect(copied).toContain('睡眠：7 小時 20 分');
    expect(copied).toContain('飲水：1200 / 2000 ml');
    expect(copied).toContain('週期：第 1 天，經量輕');
    expect(copied).toContain('體重：52.4 kg');
    expect(copied).toContain('身體信號：頭痛');
    expect(copied).not.toMatch(/缺少|unavailable|blood_pressure/);
    expect(await page.evaluate(() => ({
      health: localStorage.getItem('lunartide-health-v1'), hydration: localStorage.getItem('lunartide-hydration-v1'),
      period: localStorage.getItem('lunartide_period_records_v1'), app: localStorage.getItem('lunartide_data'),
    }))).toEqual(before);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBe(0);
    await page.locator('.app-main').evaluate((node) => { node.scrollTop = node.scrollHeight; });
    const cardBox = await card.boundingBox();
    const dockBox = await page.locator('.mobile-tab-bar').boundingBox();
    expect(cardBox && dockBox && cardBox.y + cardBox.height <= dockBox.y).toBe(true);
    expect(await page.evaluate(() => (window as Window & { __healthUnhandled?: string[] }).__healthUnhandled ?? [])).toEqual([]);
    expectClean(errors.pageErrors, errors.consoleErrors);
  });
}

test('empty summary disables both actions and omits unavailable fields', async ({ page }) => {
  await seed(page, false);
  await openOverview(page);
  const card = page.locator('.health-copy-card');
  await expect(card.getByText('今天還沒有可整理的健康紀錄。')).toBeVisible();
  await expect(card.getByRole('button', { name: '複製今日摘要' })).toBeDisabled();
  await expect(card.getByRole('button', { name: '複製並前往 Chat' })).toBeDisabled();
});

test('copy and Chat navigation does not create or send a message', async ({ page }) => {
  await seed(page, true);
  await openOverview(page);
  const before = await page.evaluate(() => JSON.parse(localStorage.getItem('lunartide_data') || '{"state":{}}').state.messages ?? []);
  await page.locator('.health-copy-card').getByRole('button', { name: '複製並前往 Chat' }).click();
  await expect(page).toHaveURL(/\/chat$/);
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem('lunartide_data') || '{"state":{}}').state.messages ?? [])).toEqual(before);
  expect(await page.evaluate(() => (window as Window & { __copiedHealth?: string }).__copiedHealth)).toContain('今日健康摘要｜');
});
