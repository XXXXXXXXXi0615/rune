import { expect, test, type Page } from '@playwright/test';
import { mkdirSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { collectErrors, prepareInteractiveApp, unlockWithDefaults } from './helpers/unlock';

const COUNTDOWN_KEY = 'lunartide_countdown_v1';
const EVIDENCE = fileURLToPath(new URL('../reports/calendar-c0-2026-10-19/', import.meta.url));

const countdownEvents = [
  { id:'future-birthday', title:'未來生日', targetAt:'2026-11-10', timezone:'Asia/Shanghai', direction:'auto', recurrence:{type:'none'}, kind:'birthday', subjects:[], includeTargetDay:false, showTime:false, pinnedToHome:false, createdAt:1, updatedAt:1 },
  { id:'annual-a', title:'年度紀念 A', targetAt:'2020-10-15', timezone:'Asia/Shanghai', direction:'since', recurrence:{type:'yearly'}, kind:'anniversary', subjects:[], includeTargetDay:false, showTime:false, pinnedToHome:false, createdAt:2, updatedAt:2 },
  { id:'annual-b', title:'年度紀念 B', targetAt:'2021-10-15', timezone:'Asia/Shanghai', direction:'since', recurrence:{type:'yearly'}, kind:'anniversary', subjects:[], includeTargetDay:false, showTime:false, pinnedToHome:false, createdAt:3, updatedAt:3 },
  { id:'leap', title:'閏日紀念', targetAt:'2024-02-29', timezone:'Asia/Shanghai', direction:'auto', recurrence:{type:'yearly'}, kind:'anniversary', subjects:[], includeTargetDay:false, showTime:false, pinnedToHome:false, createdAt:4, updatedAt:4 },
  { id:'past-once', title:'過去單次', targetAt:'2026-10-14', timezone:'Asia/Shanghai', direction:'auto', recurrence:{type:'none'}, kind:'important-date', subjects:[], includeTargetDay:false, showTime:false, pinnedToHome:false, createdAt:5, updatedAt:5 },
];

async function seed(page: Page) {
  await unlockWithDefaults(page);
  await page.addInitScript(({ key, events }) => {
    const app = JSON.parse(localStorage.getItem('lunartide_data') || '{"state":{},"version":0}');
    app.state = { ...app.state, customEvents:[], countdowns:[], anniversaries:[], auth:{ authEnabled:false, localIdentity:null } };
    localStorage.setItem('lunartide_data', JSON.stringify(app));
    localStorage.setItem(key, JSON.stringify({ version:2, state:{ schemaVersion:2, _hydrated:true, widgetConfig:{ size:'medium', secondaryCount:1, showBackgroundImage:false, hideElapsed:false }, events } }));
  }, { key:COUNTDOWN_KEY, events:countdownEvents });
}

async function boot(page: Page, width: number, date = '2026-11-10') {
  await page.setViewportSize({ width, height:width === 360 ? 800 : width === 390 ? 844 : 932 });
  await page.clock.setFixedTime(new Date('2026-10-15T04:00:00.000Z'));
  await seed(page);
  const errors = collectErrors(page);
  await page.goto(`/calendar?date=${date}`, { waitUntil:'commit' });
  await prepareInteractiveApp(page);
  if (width === 1200) await page.addStyleTag({ content:'#app{width:430px!important;max-width:430px!important;margin-inline:auto!important}' });
  return errors;
}

test.beforeAll(() => mkdirSync(EVIDENCE, { recursive:true }));

for (const width of [360, 390, 430, 1200]) {
  test(`semantic detail and geometry ${width}`, async ({ page }, testInfo) => {
    const errors = await boot(page, width);
    const storageBefore = await page.evaluate((key) => ({ app:localStorage.getItem('lunartide_data'), countdown:localStorage.getItem(key) }), COUNTDOWN_KEY);
    const day = page.locator('.cal-day[data-date="2026-11-10"]');
    await expect(day).toHaveAttribute('data-anniversary-count', '1');
    await expect(day).toHaveAttribute('aria-label', /紀念日 1 項/);
    await day.click();
    await expect(page).toHaveURL(/view=anniversary/);
    const panel = page.getByTestId('anniversary-panel');
    const hero = panel.locator('.anniversary-hero');
    await expect(hero).toHaveAttribute('data-event-id', 'future-birthday');
    await expect(hero).toContainText('單次生日');
    await expect(hero).toContainText('距離首次發生26 天');
    await expect(hero).not.toContainText('已經經過0 天');
    await expect(hero).toContainText('此生日目前儲存為單次日期；未自動改為每年。');
    await expect(panel.getByRole('button', { name:'查看 未來生日' })).toHaveCount(0);
    await page.screenshot({ path:`${EVIDENCE}${testInfo.project.name}-${width}-detail.png`, fullPage:false });
    await panel.getByRole('button', { name:'查看 年度紀念 A' }).click();
    await expect(hero).toHaveAttribute('data-event-id', 'annual-a');
    await expect(panel.getByRole('button', { name:'查看 未來生日' })).toBeVisible();
    await panel.getByText('其他詳細資料').click();
    await expect(hero).toContainText('資料來源倒數事件');
    const geometry = await page.evaluate(() => ({ viewport:innerWidth, shell:document.querySelector<HTMLElement>('#app')!.getBoundingClientRect().width, documentOverflow:document.documentElement.scrollWidth-document.documentElement.clientWidth }));
    expect(geometry.shell).toBe(Math.min(width, 430));
    expect(geometry.documentOverflow).toBeLessThanOrEqual(1);
    const dock = await page.locator('.mobile-tab-bar').boundingBox();
    const body = await page.locator('.calendar-utility-panel__body').boundingBox();
    expect(dock).not.toBeNull(); expect(body).not.toBeNull();
    await page.locator('.calendar-utility-panel__body').evaluate((node) => { node.scrollTop = node.scrollHeight; });
    await expect(panel.locator('.anniversary-list-item').last()).toBeInViewport();
    const storageAfter = await page.evaluate((key) => ({ app:localStorage.getItem('lunartide_data'), countdown:localStorage.getItem(key) }), COUNTDOWN_KEY);
    expect(JSON.parse(storageAfter.app!).state.customEvents).toEqual(JSON.parse(storageBefore.app!).state.customEvents);
    expect(JSON.parse(storageAfter.countdown!).state.events).toEqual(JSON.parse(storageBefore.countdown!).state.events);
    writeFileSync(`${EVIDENCE}${testInfo.project.name}-${width}-geometry.json`, JSON.stringify(geometry, null, 2));
    expect(errors.pageErrors).toEqual([]); expect(errors.consoleErrors).toEqual([]);
  });
}

test('cross-year, leap fallback, same-day multi-event, unbound identity and route re-entry', async ({ page }) => {
  const errors = await boot(page, 390, '2026-10-15');
  const day = page.locator('.cal-day[data-date="2026-10-15"]');
  await expect(day).toHaveAttribute('data-anniversary-count', '2');
  await day.click();
  const panel = page.getByTestId('anniversary-panel');
  await expect(panel).toContainText('2026-10-15 有 2 個重要日期');
  await expect(panel.locator('.anniversary-hero')).toHaveAttribute('data-event-id', 'annual-a');
  await panel.getByRole('button', { name:'查看 年度紀念 B' }).click();
  await expect(panel.locator('.anniversary-hero')).toHaveAttribute('data-event-id', 'annual-b');
  await expect(panel.locator('.anniversary-hero')).toContainText('未綁定身份');
  await page.goto('/calendar?date=2027-02-28&view=anniversary');
  await prepareInteractiveApp(page);
  await expect(page.getByTestId('anniversary-panel')).toContainText('2027-02-28 有 1 個重要日期');
  await expect(page.getByTestId('anniversary-panel').locator('.anniversary-hero')).toHaveAttribute('data-event-id', 'leap');
  await page.goto('/calendar?date=2026-10-15&view=anniversary');
  await prepareInteractiveApp(page);
  await expect(page.getByTestId('anniversary-panel').locator('.anniversary-hero')).toHaveAttribute('data-event-id', 'annual-a');
  expect(errors.pageErrors).toEqual([]); expect(errors.consoleErrors).toEqual([]);
});
