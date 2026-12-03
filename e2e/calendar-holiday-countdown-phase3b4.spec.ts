import { expect, test, type Page } from '@playwright/test';
import { prepareInteractiveApp, unlockWithDefaults } from './helpers/unlock';

/**
 * Calendar Phase 3B-4 — Upcoming Holiday Countdown acceptance.
 *
 * Frozen pieces only: holidayRegion preference, the provider, getNextHoliday()
 * and the 3B-2 projection path. The section is a read-only Day Inspector card
 * placed immediately above the user-created 重要日 section (named 倒數日 before
 * C4); it creates no persistence owner, no CountdownEvent and no CalendarEvent.
 */

const EVIDENCE = 'docs/reports/evidence/calendar-phase3b4';

async function boot(page: Page, options: { region: 'CN' | null; time: Date; viewport?: { width: number; height: number }; path?: string }) {
  const errors: string[] = [];
  page.on('console', (message) => { if (message.type() === 'error') errors.push(message.text()); });
  page.on('pageerror', (error) => errors.push(error.message));
  await page.clock.install({ time: options.time });
  await page.setViewportSize(options.viewport ?? { width: 1440, height: 900 });
  await unlockWithDefaults(page);
  await page.addInitScript(({ region }) => {
    const raw = JSON.parse(localStorage.getItem('lunartide_data') || '{}');
    raw.state = { ...(raw.state || {}), holidayRegion: region };
    localStorage.setItem('lunartide_data', JSON.stringify(raw));
  }, { region: options.region });
  await page.goto(options.path ?? `/calendar?date=${options.time.getFullYear()}-${String(options.time.getMonth()+1).padStart(2,'0')}-${String(options.time.getDate()).padStart(2,'0')}&view=schedule`, { waitUntil: 'commit' });
  await expect(page.locator('#pre-splash')).toHaveCount(0, { timeout: 15_000 });
  await expect(page.getByTestId('calendar-main-stage')).toBeVisible({ timeout: 15_000 });
  await page.waitForTimeout(200);
  return errors;
}

const calendarStorage = (page: Page) => page.evaluate(() => JSON.stringify(['lunartide_data', 'lunartide_countdown_v1', 'lunartide-quests'].map((key) => [key, localStorage.getItem(key)])));

test('D-3: CN/2026 shows 中秋节假期 three days out, directly above the 重要日 section', async ({ page }, testInfo) => {
  // C4: the 重要日 section only renders when at least one countdown is bound to
  // the selected day, so seed one — otherwise there is no header to sit below.
  await page.addInitScript(() => {
    if (sessionStorage.getItem('c3b4-important-seeded')) return;
    sessionStorage.setItem('c3b4-important-seeded', '1');
    localStorage.setItem('lunartide_countdown_v1', JSON.stringify({
      version: 1,
      state: {
        events: [{
          id: 'c3b4-important', title: '重要日種子', targetAt: '2026-09-22',
          timezone: 'Asia/Taipei', direction: 'until', recurrence: { type: 'none' },
          includeTargetDay: false, showTime: false, pinnedToHome: false, createdAt: 1, updatedAt: 1,
        }],
        schemaVersion: 1,
        widgetConfig: {},
      },
    }));
  });
  const errors = await boot(page, { region: 'CN', time: new Date('2026-09-22T09:00:00') });
  const section = page.getByTestId('holiday-countdown');
  await expect(section).toBeVisible();
  await expect(section.locator('.calendar-holiday-countdown-title')).toHaveText('下一個節假日');
  await expect(section.locator('.calendar-holiday-countdown-head strong')).toHaveText('中秋节假期');
  await expect(section.locator('.calendar-holiday-countdown-badge')).toHaveText('法定休假');
  await expect(section.locator('time')).toHaveText('2026.09.25');
  await expect(section.getByTestId('holiday-countdown-days')).toHaveText('所選日期後 3 天');
  await expect(section.locator('.calendar-holiday-countdown-card')).toHaveAttribute('data-days-until', '3');

  // Placed immediately above the existing user-created 重要日 section:
  // same board, direct previous sibling, no overlap.
  const order = await page.evaluate(() => {
    const countdown = document.querySelector('[data-testid="holiday-countdown"]') as HTMLElement;
    const header = document.querySelector('.countdown-section-header') as HTMLElement;
    const countdownBox = countdown.getBoundingClientRect();
    const headerBox = header.getBoundingClientRect();
    return {
      sameBoard: countdown.closest('#calendar-workspace-schedule') === header.closest('#calendar-workspace-schedule'),
      directPredecessor: countdown.nextElementSibling === header,
      above: Math.round(countdownBox.bottom) <= Math.round(headerBox.top),
    };
  });
  expect(order.sameBoard).toBe(true);
  expect(order.directPredecessor).toBe(true);
  expect(order.above).toBe(true);

  // Read-only: no edit/delete/new affordances inside the section.
  await expect(section.getByRole('button')).toHaveCount(0);
  await page.screenshot({ path: `${EVIDENCE}/c3b4-countdown-1440-${testInfo.project.name}.png` });
  expect(errors).toEqual([]);
});

test('D-1 and D0 copy: 明天 and 今天', async ({ page }) => {
  const errorsTomorrow = await boot(page, { region: 'CN', time: new Date('2026-09-24T09:00:00') });
  await expect(page.getByTestId('holiday-countdown').getByTestId('holiday-countdown-days')).toHaveText('所選日期後 1 天');
  expect(errorsTomorrow).toEqual([]);

  const errorsToday = await boot(page, { region: 'CN', time: new Date('2026-09-25T09:00:00') });
  await expect(page.getByTestId('holiday-countdown')).toHaveCount(0);
  await expect(page.locator('#calendar-utility-panel')).toContainText('中秋');
  expect(errorsToday).toEqual([]);
});

test('makeup workday is never the main countdown', async ({ page }) => {
  // 2026-09-20 is 国庆节调休补班 (a workday override) — the countdown must skip it.
  const errors = await boot(page, { region: 'CN', time: new Date('2026-09-19T09:00:00') });
  const card = page.getByTestId('holiday-countdown').locator('.calendar-holiday-countdown-card');
  await expect(card).toHaveAttribute('data-holiday-id', 'cn-2026-public-mid-autumn-09-25');
  await expect(card.locator('time')).toHaveText('2026.09.25');
  await expect(page.getByTestId('holiday-countdown').getByTestId('holiday-countdown-days')).toHaveText('所選日期後 6 天');
  await expect(page.getByTestId('holiday-countdown')).not.toContainText('补班');
  expect(errors).toEqual([]);
});

test('null region hides the section; unsupported year hides it quietly', async ({ page }) => {
  const nullErrors = await boot(page, { region: null, time: new Date('2026-09-22T09:00:00') });
  await expect(page.getByTestId('holiday-countdown')).toHaveCount(0);
  // C4: the 重要日 section is date-scoped — with nothing bound to 2026-09-22 it
  // is hidden entirely rather than rendering a large empty state.
  await expect(page.locator('.countdown-section-header')).toHaveCount(0);
  expect(nullErrors).toEqual([]);

  const yearErrors = await boot(page, { region: 'CN', time: new Date('2027-01-05T09:00:00'), path: '/calendar?view=schedule' });
  await expect(page.getByTestId('holiday-countdown')).toHaveCount(0);
  await expect(page.locator('.toast')).toHaveCount(0);
  expect(yearErrors).toEqual([]);
});

test('no new owner: CountdownEvent list, customEvents and persistence stay unchanged', async ({ page }) => {
  const errors = await boot(page, { region: 'CN', time: new Date('2026-09-22T09:00:00') });
  const before = await calendarStorage(page);

  // The holiday countdown adds nothing to the countdown store.
  expect(await page.evaluate(() => localStorage.getItem('lunartide_countdown_v1'))).toBeNull();

  // A user-created countdown renders below the holiday card and persists alone.
  // C4: the Day Inspector is date-scoped and hides itself when nothing is bound
  // to the selected day, so it no longer offers a create entry while empty. The
  // event is created on the global page — whose editor defaults the target date
  // to today (2026-09-22, the selected day) — and then verified in the Day
  // Inspector, where the scoped projection must surface it.
  await page.goto('/calendar/countdowns', { waitUntil: 'commit' });
  await prepareInteractiveApp(page);
  await page.getByRole('button', { name: '建立第一個倒數' }).click();
  const editor = page.getByRole('dialog', { name: '建立倒數' });
  await expect(editor).toBeVisible();
  await editor.getByPlaceholder('例如：在一起紀念日').fill('使用者建立的倒數');
  await editor.getByRole('button', { name: '建立' }).click();
  await expect(editor).toHaveCount(0);

  await page.goto('/calendar?date=2026-09-22&view=schedule', { waitUntil: 'commit' });
  await prepareInteractiveApp(page);
  await expect(page.locator('.countdown-section-header')).toContainText('1 個事件');
  await expect(page.locator('.countdown-section-item[data-event-id]')).toHaveCount(1);
  await expect(page.getByTestId('holiday-countdown')).toBeVisible();
  const storedCountdowns = await page.evaluate(() => JSON.parse(localStorage.getItem('lunartide_countdown_v1') || '{}'));
  expect(storedCountdowns.state.events).toHaveLength(1);
  expect(storedCountdowns.state.events[0].title).toBe('使用者建立的倒數');
  expect(JSON.stringify(storedCountdowns)).not.toContain('cn-2026');

  // customEvents untouched, no holiday storage key, reload creates no records.
  expect(await page.evaluate(() => JSON.stringify(JSON.parse(localStorage.getItem('lunartide_data') || '{}').state?.customEvents ?? []))).toBe('[]');
  expect(await page.evaluate(() => Object.keys(localStorage).filter((key) => /holiday/i.test(key)))).toEqual([]);
  const afterCreate = await calendarStorage(page);
  expect(afterCreate).not.toBe(before);
  await page.reload();
  await expect(page.locator('#pre-splash')).toHaveCount(0, { timeout: 15_000 });
  await expect(page.getByTestId('holiday-countdown')).toBeVisible();
  expect(await calendarStorage(page)).toBe(afterCreate);
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem('lunartide_countdown_v1') || '{}').state.events)).toHaveLength(1);
  expect(errors).toEqual([]);
});
