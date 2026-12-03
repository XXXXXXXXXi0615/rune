import { test, expect } from '@playwright/test';
import { unlockWithDefaults, prepareInteractiveApp } from './helpers/unlock';

test('life os production probe', async ({ page }) => {
  const errors: string[] = [];
  page.on('console', m => { if (m.type() === 'error') errors.push(m.text().slice(0, 160)); });
  page.on('pageerror', e => errors.push('PAGEERROR ' + e.message.slice(0, 160)));
  await page.setViewportSize({ width: 390, height: 844 });
  await page.route('http://127.0.0.1:47832/**', route => route.fulfill({ status: 503 }));
  await page.addInitScript(() => {
    const now = new Date();
    const date = [now.getFullYear(), now.getMonth() + 1, now.getDate()].map(v => String(v).padStart(2, '0')).join('-');
    localStorage.setItem('lunartide-hydration-v1', JSON.stringify({
      state: { entries: [{ id: 'w1', dateKey: date, amountMl: 300, recordedAt: +now, source: 'quick_add' }], settings: { dailyGoalMl: 2000, quickAmounts: [200, 100, 250, 500] }, legacyAppWaterMigrationVersion: 1 },
      version: 3,
    }));
    localStorage.setItem('lunartide-check-in', JSON.stringify({ version: 1, state: { records: [{
      id: 'c1', date, kind: 'clock_in', status: 'completed', clockInAt: new Date(now.getFullYear(), now.getMonth(), now.getDate(), 7, 20).toISOString(),
      clockOutAt: null, isLate: false, graceMinutesUsed: 0, report: null, makeupReason: null, moonDewAwarded: 0, ticketNumber: 't1', createdAt: now.toISOString(), updatedAt: now.toISOString(),
    }] } }));
  });
  await unlockWithDefaults(page);
  await page.goto('/tidewatch');
  await expect(page.getByTestId('tidewatch-page-root')).toBeVisible();
  await prepareInteractiveApp(page);
  await page.waitForTimeout(500);
  console.log('TODAY ' + (await page.locator('[data-testid="life-os-today"]').innerText()).replace(/\n/g, ' | ').slice(0, 500));
  console.log('ERRORS ' + JSON.stringify(errors.slice(0, 4)));
  await page.screenshot({ path: '/tmp/lifeos-prod-390.png', fullPage: false });
  await page.getByTestId('life-os-tab-review').click();
  await page.waitForTimeout(200);
  console.log('REVIEW ' + (await page.locator('[data-testid="life-os-panel-review"]').innerText()).replace(/\n/g, ' | ').slice(0, 300));
  await page.screenshot({ path: '/tmp/lifeos-prod-390-review.png' });
  await page.getByTestId('life-os-tab-rules').click();
  await page.waitForTimeout(200);
  await page.screenshot({ path: '/tmp/lifeos-prod-390-rules.png' });
  await page.getByTestId('life-os-tab-quests').click();
  const panel = page.locator('.terminal-panel');
  await panel.evaluate(el => el.scrollTo ? el.scrollTo(0, 420) : window.scrollTo(0, 420));
  await page.waitForTimeout(300);
  await page.screenshot({ path: '/tmp/lifeos-prod-390-lower.png' });
});
