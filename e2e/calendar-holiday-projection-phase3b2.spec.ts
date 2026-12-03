import { expect, test, type Page } from '@playwright/test';
import { unlockWithDefaults } from './helpers/unlock';

/**
 * Rune Calendar Phase 3B-2 — read-only Holiday projection acceptance.
 *
 * The frozen provider (3B-1) is consumed as-is; the projection adds presentation
 * only. Covered here: null region → nothing, CN/2026 → real markers, unsupported
 * year → empty, day-off vs 補班 semantics, same-date identity preservation,
 * inspector read-only section, customEvents/persistence isolation, and no
 * horizontal overflow on phone frames.
 */

const EVIDENCE = 'docs/reports/evidence/calendar-phase3b2';

async function boot(page: Page, region: 'CN' | null, viewport = { width: 1440, height: 900 }, path = '/calendar?date=2026-09-25&view=schedule') {
  const errors: string[] = [];
  page.on('console', (message) => { if (message.type() === 'error') errors.push(message.text()); });
  page.on('pageerror', (error) => errors.push(error.message));
  await page.setViewportSize(viewport);
  await unlockWithDefaults(page);
  await page.addInitScript(({ region: regionValue }) => {
    const raw = JSON.parse(localStorage.getItem('lunartide_data') || '{}');
    raw.state = { ...(raw.state || {}), holidayRegion: regionValue };
    localStorage.setItem('lunartide_data', JSON.stringify(raw));
  }, { region });
  await page.goto(path, { waitUntil: 'commit' });
  await expect(page.locator('#pre-splash')).toHaveCount(0, { timeout: 15_000 });
  await expect(page.getByTestId('calendar-main-stage')).toBeVisible({ timeout: 15_000 });
  await page.waitForTimeout(150);
  return errors;
}

/** Calendar-domain keys only (the companion pet legitimately persists its own position). */
const calendarStorageSnapshot = (page: Page) => page.evaluate(() => JSON.stringify(['lunartide_data', 'lunartide-quests', 'lunartide-calendar-daily-settlements-v1', 'lunartide-health-v1', 'lunartide-hydration-v1'].map((key) => [key, localStorage.getItem(key)])));

test('null region projects nothing — no marks, no inspector section, no writes', async ({ page }) => {
  const errors = await boot(page, null);
  const before = await calendarStorageSnapshot(page);
  expect(await page.locator('.cal-holiday-mark').count()).toBe(0);
  await page.locator('.cal-day[data-date="2026-09-25"]').click();
  // C3-A: the compact header identity is the single Holiday presentation; with no
  // region nothing renders at all.
  await expect(page.getByTestId('inspector-holiday-identity')).toHaveCount(0);
  // Calendar-domain persistence is byte-identical (the companion pet persists its
  // own route position timeline independently and is out of this contract).
  expect(await calendarStorageSnapshot(page)).toBe(before);
  expect(errors).toEqual([]);
});

test('CN/2026: day-off, 補班 and festival markers render with distinct semantics', async ({ page }, testInfo) => {
  const errors = await boot(page, 'CN');

  // 2026-09-26 public day off
  const rest = page.locator('.cal-day[data-date="2026-09-26"] .cal-holiday-mark[data-holiday-kind="public_holiday"]');
  await expect(rest).toHaveText('休');

  // 2026-09-20 makeup workday: outlined 班 mark, never a day-off mark
  const makeupCell = page.locator('.cal-day[data-date="2026-09-20"]');
  await expect(makeupCell.locator('.cal-holiday-mark[data-holiday-kind="makeup_workday"]')).toHaveText('班');
  await expect(makeupCell.locator('.cal-holiday-mark.is-rest')).toHaveCount(0);
  await expect(makeupCell.locator('.cal-holiday-mark.is-work')).toHaveCount(1);

  // 2026-09-25 public holiday + traditional festival keep separate marks
  const dualCell = page.locator('.cal-day[data-date="2026-09-25"]');
  await expect(dualCell.locator('.cal-holiday-mark')).toHaveCount(2);
  await expect(dualCell.locator('.cal-holiday-mark[data-holiday-kind="public_holiday"]')).toHaveText('休');
  await expect(dualCell.locator('.cal-holiday-mark[data-holiday-kind="traditional_festival"]')).toHaveText('中秋节');
  const ids = await dualCell.locator('.cal-holiday-mark').evaluateAll((nodes) => nodes.map((node) => node.getAttribute('data-holiday-id')));
  expect(new Set(ids).size).toBe(2);

  // Accessible naming carries the holiday names; 補班 never reads as a rest day.
  await expect(page.locator('.cal-day[data-date="2026-09-25"]')).toHaveAttribute('aria-label', /中秋节假期/);
  await expect(page.locator('.cal-day[data-date="2026-09-25"]')).toHaveAttribute('aria-label', /中秋节/);
  await expect(page.locator('.cal-day[data-date="2026-09-20"]')).toHaveAttribute('aria-label', /国庆节调休补班（補班）/);

  // Cell geometry unchanged: marker row is absolutely positioned, cell height untouched.
  // (Compare two unselected cells — the selected cell carries its own inset styling.)
  const geometry = await page.evaluate(() => {
    const plain = document.querySelector('.cal-day[data-date="2026-09-19"]')!.getBoundingClientRect();
    const marked = document.querySelector('.cal-day[data-date="2026-09-26"]')!.getBoundingClientRect();
    return { plainHeight: Math.round(plain.height), markedHeight: Math.round(marked.height) };
  });
  expect(geometry.markedHeight).toBe(geometry.plainHeight);

  await page.screenshot({ path: `${EVIDENCE}/calendar-3b2-month-cn-1440-${testInfo.project.name}.png` });
  expect(errors).toEqual([]);
});

test('unsupported year projects an empty month without fabricated data or toasts', async ({ page }) => {
  const errors = await boot(page, 'CN');
  const nav = page.getByRole('button', { name: '下個月' });
  for (let step = 0; step < 4; step += 1) await nav.click();
  await expect(page.locator('.cal-month-label')).toContainText('2027');
  expect(await page.locator('.cal-holiday-mark').count()).toBe(0);
  await expect(page.locator('.toast')).toHaveCount(0);
  expect(errors).toEqual([]);
});

test('Day Inspector shows every occurrence read-only, and keeps them across modes', async ({ page }, testInfo) => {
  const errors = await boot(page, 'CN');
  // C3-A retired the duplicate inspector Holiday card. The compact header
  // identity is now the single Holiday surface, and it carries the same frozen
  // guarantees: every occurrence of the day, unmerged, with its own kind.
  const identity = page.getByTestId('inspector-holiday-identity');
  await expect(identity).toBeVisible();
  await expect(identity).toHaveAttribute('data-holiday-count', '2');
  expect((await identity.getAttribute('data-holiday-kinds'))?.split(',').sort()).toEqual(['public_holiday', 'traditional_festival']);
  await expect(identity).toHaveAttribute('data-holiday-dayoff', 'true');
  await expect(identity).toHaveAttribute('data-holiday-workday-override', 'false');
  await expect(identity.locator('[data-holiday-badge="legal_day_off"]')).toHaveText('法定休假');
  await expect(identity.locator('[data-holiday-badge="traditional_festival"]')).toHaveText('傳統節慶');

  // Read-only: no edit/delete/conversion controls, no provenance fields in the UI.
  await expect(identity.getByRole('button')).toHaveCount(0);
  await expect(identity).not.toContainText('cn-2026');
  await expect(identity).not.toContainText(/sourceId|sourceYear/);

  // The identity is selected-date detail — it survives inspector mode switching
  // inside the panel (Phase C1 presents the Canvas mode as its own Quick Float,
  // so the canvas mode is intentionally not part of this loop).
  const rail = page.getByRole('navigation', { name: '日曆工具' });
  for (const mode of ['身體', '生活', '日程'] as const) {
    await rail.getByRole('button', { name: mode }).click();
    await expect(identity).toBeVisible();
  }
  await page.screenshot({ path: `${EVIDENCE}/calendar-3b2-inspector-1440-${testInfo.project.name}.png` });

  // A 補班 day shows the workday override and never claims a day off.
  await page.locator('.cal-day[data-date="2026-09-20"]').click();
  await expect(identity).toHaveAttribute('data-holiday-count', '1');
  await expect(identity).toHaveAttribute('data-holiday-dayoff', 'false');
  await expect(identity).toHaveAttribute('data-holiday-workday-override', 'true');
  expect(errors).toEqual([]);
});

test('projection is isolated: customEvents, persistence and reload stay unchanged', async ({ page }) => {
  const errors = await boot(page, 'CN');
  const dataBefore = await page.evaluate(() => localStorage.getItem('lunartide_data'));
  const calendarBefore = await calendarStorageSnapshot(page);
  const eventsBefore = await page.evaluate(() => JSON.stringify(JSON.parse(localStorage.getItem('lunartide_data') || '{}').state?.customEvents ?? []));

  // Month/year navigation + holiday selection must not create or persist records.
  const next = page.getByRole('button', { name: '下個月' });
  const prev = page.getByRole('button', { name: '上個月' });
  for (let step = 0; step < 3; step += 1) await next.click();
  for (const date of ['2026-12-25', '2026-12-01']) {
    const cell = page.locator(`.cal-day[data-date="${date}"]`);
    if (await cell.count()) await cell.first().click();
  }
  for (let step = 0; step < 3; step += 1) await prev.click();

  expect(await page.evaluate(() => localStorage.getItem('lunartide_data'))).toBe(dataBefore);
  expect(await calendarStorageSnapshot(page)).toBe(calendarBefore);
  expect(await page.evaluate(() => JSON.stringify(JSON.parse(localStorage.getItem('lunartide_data') || '{}').state?.customEvents ?? []))).toBe(eventsBefore);
  expect(await page.evaluate(() => Object.keys(localStorage).filter((key) => /holiday/i.test(key)))).toEqual([]);

  // Reload: identical markers, no duplicated holiday data. Re-select the
  // September date first — URL, visible month and selection stay one truth, so
  // the reload must land on the same month.
  await page.locator('.cal-day[data-date="2026-09-25"]').click();
  const marksBefore = await page.locator('.cal-holiday-mark').count();
  expect(marksBefore).toBe(5);
  await page.reload();
  await expect(page.locator('#pre-splash')).toHaveCount(0, { timeout: 15_000 });
  await expect(page.getByTestId('calendar-main-stage')).toBeVisible();
  expect(await page.locator('.cal-holiday-mark').count()).toBe(marksBefore);
  expect(await page.evaluate(() => localStorage.getItem('lunartide_data'))).toBe(dataBefore);
  expect(errors).toEqual([]);
});

test('390 phone frame: sheet inspector carries the holiday section with no overflow', async ({ page }, testInfo) => {
  const errors = await boot(page, 'CN', { width: 390, height: 844 }, '/calendar?date=2026-09-12');
  await expect(page.locator('.cal-day[data-date="2026-09-25"] .cal-holiday-mark')).toHaveCount(2);
  await page.locator('.cal-day[data-date="2026-09-25"]').click();
  // Open the sheet inspector from the rail (phone frames keep the rail as trigger).
  await page.getByRole('navigation', { name: '日曆工具' }).getByRole('button', { name: '日程' }).click();
  await expect(page.locator('.mobile-shell-overlay--sheet.calendar-inspector-sheet').getByTestId('inspector-holiday-identity')).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBe(0);
  await page.screenshot({ path: `${EVIDENCE}/calendar-3b2-390-sheet-${testInfo.project.name}.png` });
  expect(errors).toEqual([]);
});
