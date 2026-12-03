import { test, expect } from '@playwright/test';
import { writeFileSync } from 'node:fs';
import { unlockWithDefaults, prepareInteractiveApp } from './helpers/unlock';

const evidence = '/Users/shidaoxiang/Documents/Rune-Calendar-Glass-20261107';
for (const width of [390, 430]) test(`important badge, filters and agenda scroll ${width}`, async ({ page }, info) => {
  await page.setViewportSize({ width, height: width === 390 ? 844 : 932 });
  const errors: string[] = []; page.on('pageerror', e => errors.push(e.message));
  await unlockWithDefaults(page);
  await page.addInitScript(() => {
    const raw = JSON.parse(localStorage.getItem('lunartide_data')!);
    raw.state.customEvents = Array.from({ length: 30 }, (_, i) => ({ id: `agenda-${i}`, title: `日程 ${i + 1}`, date: '2026-11-07', type: 'event', isAllDay: false, startTime: '14:00', endTime: '15:00', calendarId: i % 2 ? 'work' : 'default', completed: false, description: '' }));
    localStorage.setItem('lunartide_data', JSON.stringify(raw));
    localStorage.setItem('lunartide_countdown_v1', JSON.stringify({ version: 2, state: { schemaVersion: 2, _hydrated: true, widgetConfig: {}, events: [{ id: 'calendar-important', title: '重要日子', targetAt: '2020-11-10', timezone: 'Asia/Shanghai', direction: 'since', recurrence: { type: 'yearly' }, kind: 'anniversary', subjects: [], includeTargetDay: false, showTime: false, pinnedToHome: false, createdAt: 1, updatedAt: 1 }] } }));
    Object.defineProperty(navigator, 'vibrate', { value: (ms: number) => { (window as Window & { calendarHaptic?: number }).calendarHaptic = ms; return true; }, configurable: true });
  });
  await page.goto('/calendar?date=2026-11-07&range=month'); await prepareInteractiveApp(page); await page.waitForTimeout(750);
  await expect(page.locator('.ct-important')).toHaveText('重要日期 1');
  const header = await page.locator('.ct-month>header').evaluate(n => [...n.children].map(c => c.getBoundingClientRect().toJSON()));
  for (let i = 1; i < header.length; i++) expect(header[i].left).toBeGreaterThanOrEqual(header[i - 1].right);
  await page.screenshot({ path: `${evidence}/acceptance/${width}-important-${info.project.name}.png` });
  await page.locator('.ct-important').click(); await expect(page.getByRole('dialog')).toContainText('重要日子'); await page.keyboard.press('Escape');
  await expect(page.locator('.ct-month-agenda-event')).toHaveCount(30);
  const scroll = await page.locator('.ct-month-overview').evaluate(async n => {
    const intervals: number[] = []; let previous = performance.now();
    for (let i = 0; i < 60; i++) {
      await new Promise(requestAnimationFrame); const now = performance.now(); intervals.push(now - previous); previous = now; n.scrollTop = i * 20;
    }
    n.scrollTop = 0;
    return { samples: intervals.length, meanMs: intervals.reduce((a, b) => a + b) / intervals.length, maxMs: Math.max(...intervals), framesOver33ms: intervals.filter(ms => ms > 33.4).length, intervals };
  });
  writeFileSync(`${evidence}/acceptance/${width}-scroll-${info.project.name}.json`, JSON.stringify(scroll, null, 2));
  const cell = page.locator('[data-date="2026-11-07"]'); await cell.focus(); await page.keyboard.press('Shift+F10');
  await page.getByRole('button', { name: '日曆分類', exact: true }).click();
  await page.getByRole('switch', { name: '顯示工作日曆', exact: true }).click();
  await page.getByRole('combobox', { name: '一週開始', exact: true }).selectOption('0');
  await page.keyboard.press('Escape');
  await expect(page.locator('.ct-month-agenda-event')).toHaveCount(15);
  await expect(page.locator('.ct-month-grid>span').first()).toHaveText('日');
  await page.getByRole('button', { name: '下個月', exact: true }).click();
  expect(await page.evaluate(() => (window as Window & { calendarHaptic?: number }).calendarHaptic)).toBe(8);
  expect(errors).toEqual([]);
});
