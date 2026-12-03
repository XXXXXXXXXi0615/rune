import { expect, test, type Page } from '@playwright/test';
import { unlockWithDefaults, prepareInteractiveApp } from './helpers/unlock';

async function boot(page: Page, date: string, width = 1440, view = 'schedule') {
  const errors: string[] = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.setViewportSize({ width, height: 1000 });
  await page.clock.install({ time: new Date('2026-10-06T10:00:00+08:00') });
  await unlockWithDefaults(page);
  await page.addInitScript(() => {
    if (sessionStorage.getItem('retirement-seeded')) return;
    sessionStorage.setItem('retirement-seeded', '1');
    const raw = JSON.parse(localStorage.getItem('lunartide_data') || '{}');
    raw.state = { ...raw.state, holidayRegion: 'CN', customEvents: [], calendarNotes: [{ id: 'keep-note', dateKey: '2026-10-08', author: 'user', content: '保留便簽', createdAt: '2026-10-06', updatedAt: '2026-10-06' }], calendarDayElements: [{ id: 'legacy-photo', assetId: 'keep-asset', dateKey: '2026-10-08', type: 'photo' }], calendarDaySnapshots: [{ dateKey: '2026-10-08', assetId: 'keep-snapshot' }] };
    localStorage.setItem('lunartide_data', JSON.stringify(raw));
    localStorage.setItem('lunartide_period_records_v1', JSON.stringify([{ id:'keep-period', startDate:'2026-10-06', endDate:'2026-10-08', symptoms:[], notes:'keep', createdAt:1 }]));
  });
  await page.goto(`/calendar?date=${date}&view=${view}`);
  await prepareInteractiveApp(page);
  await expect(page.getByTestId('calendar-main-stage')).toBeVisible();
  return errors;
}

for (const [date, expected] of [
  ['2026-09-22', '2026-09-25'], ['2026-09-30', '2026-10-01'],
  ['2026-10-01', null], ['2026-10-04', null], ['2026-10-07', null],
  ['2026-10-08', null], ['2026-10-12', null],
  ['2025-12-31', '2026-01-01'], ['2026-12-31', null], ['2027-01-01', null],
] as const) {
  test(`selected-date holiday semantics ${date}`, async ({ page }) => {
    const errors = await boot(page, date);
    const card = page.getByTestId('holiday-countdown');
    if (expected) {
      await expect(card.locator('time')).toHaveAttribute('datetime', expected);
      await expect(card.getByTestId('holiday-countdown-days')).not.toHaveText('今天');
    } else await expect(card).toHaveCount(0);
    if (['2026-10-01','2026-10-04','2026-10-07'].includes(date)) {
      await expect(page.locator('#calendar-utility-panel')).toContainText('国庆节假期');
    }
    await page.reload();
    await prepareInteractiveApp(page);
    await expect(page).toHaveURL(new RegExp(`date=${date}`));
    if (expected) await expect(card.locator('time')).toHaveAttribute('datetime', expected);
    else await expect(card).toHaveCount(0);
    expect(errors).toEqual([]);
  });
}

for (const width of [1440,390]) {
  test(`retirement and canonical CRUD at ${width}px`, async ({ page }, info) => {
    const errors = await boot(page, '2026-10-08', width, 'canvas');
    await expect(page.getByRole('button', {name:'畫布',exact:true})).toHaveCount(0);
    await expect(page.locator('.calendar-day-artboard,.calendar-canvas-quick-float')).toHaveCount(0);
    await expect(page.locator('#calendar-workspace-schedule')).toBeVisible();
    await expect(page.getByTestId('holiday-countdown')).toHaveCount(0);
    await expect(page.locator('#calendar-utility-panel')).toContainText('農曆');
    await expect(page.locator('[data-date="2026-10-08"]')).toHaveAttribute('data-period-kind','actual');
    await expect(page.locator('[data-date="2026-10-08"] .cal-day-stem')).not.toBeEmpty();
    const initial = await page.evaluate(() => {
      const s=JSON.parse(localStorage.getItem('lunartide_data')!).state;
      return {notes:s.calendarNotes,elements:s.calendarDayElements,snapshots:s.calendarDaySnapshots,period:localStorage.getItem('lunartide_period_records_v1')};
    });
    await page.getByRole('button',{name:'新增日程',exact:true}).click();
    await page.locator('#calendar-entry-title').fill('退役回歸日程');
    await page.getByRole('button',{name:'建立',exact:true}).click();
    const event = page.locator('.timehub-event-card').filter({hasText:'退役回歸日程'});
    await expect(event).toBeVisible();
    await event.click();
    await page.locator('#calendar-entry-title').fill('已更新日程');
    await page.getByRole('button',{name:'更新',exact:true}).click();
    await expect(page.locator('.timehub-event-card').filter({hasText:'已更新日程'})).toBeVisible();
    await page.reload(); await prepareInteractiveApp(page);
    await page.locator('.timehub-event-card').filter({hasText:'已更新日程'}).click();
    await page.getByRole('button',{name:'刪除',exact:true}).click();
    await expect(page.locator('.timehub-empty-line').filter({hasText:'這一天還沒有日程'})).toBeVisible();
    const after = await page.evaluate(() => {
      const s=JSON.parse(localStorage.getItem('lunartide_data')!).state;
      return {notes:s.calendarNotes,elements:s.calendarDayElements,snapshots:s.calendarDaySnapshots,period:localStorage.getItem('lunartide_period_records_v1')};
    });
    expect(after).toEqual(initial);
    // Close phone sheet before month/selection controls, respecting the real overlay.
    if (width===390) await page.getByRole('button',{name:/關閉.*面板/}).click();
    await page.getByRole('button',{name:'週',exact:true}).click();
    await expect(page.locator('.cal-grid.is-week .cal-day')).toHaveCount(7);
    await page.getByRole('button',{name:'月',exact:true}).click();
    await page.getByRole('button',{name:'上個月'}).click();
    await expect(page.locator('.cal-month-label')).toContainText('2026年9月');
    await page.getByRole('button',{name:'下個月'}).click();
    await expect(page.locator('.cal-month-label')).toContainText('2026年10月');
    await expect(page.locator('.cal-day.today')).toHaveAttribute('data-date','2026-10-06');
    await page.locator('[data-date="2026-10-09"]').click();
    await expect(page).toHaveURL(/date=2026-10-09/);
    await expect(page.locator('#calendar-utility-panel')).toContainText('2026.10.09');
    await page.getByRole('button',{name:'身體',exact:true}).click();
    await expect(page.locator('#calendar-utility-panel')).toContainText('身體');
    await page.getByRole('button',{name:'日程',exact:true}).click();
    await expect(page.locator('#calendar-workspace-schedule')).toBeVisible();
    await expect(page.locator('#calendar-utility-panel')).toHaveCount(1);
    await expect(page.locator('#calendar-utility-panel')).toHaveAttribute('data-utility', 'schedule');
    await expect(page.locator('#calendar-utility-panel')).toHaveCSS('opacity', '1');
    await page.waitForTimeout(350);
    expect(await page.evaluate(()=>document.documentElement.scrollWidth<=document.documentElement.clientWidth)).toBe(true);
    await page.screenshot({path:`docs/reports/evidence/calendar-retirement/${width}-${info.project.name}.png`});
    expect(errors).toEqual([]);
  });
}

test('changing selection recomputes the holiday without a reload', async ({ page }) => {
  await boot(page, '2026-09-30');
  await expect(page.getByTestId('holiday-countdown').locator('time')).toHaveAttribute('datetime', '2026-10-01');
  await page.getByRole('button', { name: '下個月' }).click();
  await page.locator('[data-date="2026-10-08"]').click();
  await expect(page).toHaveURL(/date=2026-10-08/);
  await expect(page.getByTestId('holiday-countdown')).toHaveCount(0);
  await expect(page.locator('#calendar-utility-panel')).toContainText('2026.10.08');
});
