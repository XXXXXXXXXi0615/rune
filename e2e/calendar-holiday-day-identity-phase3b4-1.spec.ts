import { expect, test, type Page } from '@playwright/test';
import { unlockWithDefaults } from './helpers/unlock';

/**
 * Calendar Phase 3B-4.1 — Holiday Day Identity acceptance.
 *
 * The selected day's holiday identity is a compact row in the Day Inspector
 * header area, derived purely from the frozen CN/2026 provider records.
 *
 * A. 2026-09-25 day off + traditional festival   B. 2026-09-26 mid-holiday run
 * C. 2026-09-20 makeup workday                   D. 2026-10-10 makeup workday
 * E. 2026-12-25 observance                       F. same-date preservation
 * G. unsupported region/year                     H. region = null
 * + month-cell marker semantics and frozen-area isolation (no writes at all).
 */

const EVIDENCE = 'docs/reports/evidence/calendar-3b41';

async function boot(page: Page, path: string, region: 'CN' | 'TW' | null, viewport = { width: 1440, height: 900 }) {
  const errors: string[] = [];
  page.on('console', (message) => { if (message.type() === 'error') errors.push(message.text()); });
  page.on('pageerror', (error) => errors.push(error.message));
  await page.setViewportSize(viewport);
  await unlockWithDefaults(page);
  await page.addInitScript(({ region: regionValue }) => {
    // Once per region per tab: later navigations must read what the app wrote.
    const guardKey = `3b41-region-seeded:${String(regionValue)}`;
    if (sessionStorage.getItem(guardKey)) return;
    sessionStorage.setItem(guardKey, '1');
    const raw = JSON.parse(localStorage.getItem('lunartide_data') || '{}');
    raw.state = { ...(raw.state || {}), holidayRegion: regionValue ?? undefined };
    localStorage.setItem('lunartide_data', JSON.stringify(raw));
  }, { region });
  await page.goto(path, { waitUntil: 'commit' });
  await expect(page.locator('#pre-splash')).toHaveCount(0, { timeout: 15_000 });
  await expect(page.getByTestId('calendar-main-stage')).toBeVisible({ timeout: 15_000 });
  await page.waitForTimeout(150);
  return errors;
}

/** Frozen-area storage: holiday browsing may not write any of these. */
const FROZEN_KEYS = ['lunartide_data', 'lunartide-quests', 'lunartide-calendar-daily-settlements-v1', 'lunartide_countdown_v1', 'lunartide-hydration-v1', 'lunartide-health-v1'];
const frozenSnapshot = (page: Page) => page.evaluate((keys) => JSON.stringify(keys.map((key) => [key, localStorage.getItem(key)])), FROZEN_KEYS);

const identity = (page: Page) => page.getByTestId('inspector-holiday-identity');
const badge = (page: Page, value: string) => identity(page).locator(`[data-holiday-badge="${value}"]`);

test('A+F. 2026-09-25: festival + statutory day off, both same-date records preserved', async ({ page }, testInfo) => {
  const errors = await boot(page, '/calendar?date=2026-09-25', 'CN');
  const before = await frozenSnapshot(page);

  const row = identity(page);
  await expect(row).toBeVisible();
  // The festival names the day; the statutory day off qualifies it.
  await expect(row.locator('.calendar-inspector-holiday-name')).toHaveText('中秋节');
  await expect(badge(page, 'legal_day_off')).toHaveText('法定休假');
  await expect(badge(page, 'traditional_festival')).toHaveText('傳統節慶');
  await expect(row).toHaveAttribute('data-holiday-dayoff', 'true');
  await expect(row).toHaveAttribute('data-holiday-workday-override', 'false');
  // Contiguous public holiday run copy.
  await expect(row.locator('.calendar-inspector-holiday-range')).toHaveText('9月25日－9月27日放假');
  // Two canonical records underneath, not merged into one. C3-A retired the
  // duplicate inspector Holiday card, so the compact header identity is now the
  // surface that carries this guarantee (`data-holiday-kinds` preserves the
  // per-record kinds that the retired card listed as rows).
  await expect(row).toHaveAttribute('data-holiday-count', '2');
  expect((await row.getAttribute('data-holiday-kinds'))?.split(',').sort()).toEqual(['public_holiday', 'traditional_festival']);

  // Month cell: day-off mark + festival name coexist; the observance never gets 休.
  const cell = page.locator('.cal-day[data-date="2026-09-25"]');
  await expect(cell.locator('.cal-holiday-mark[data-holiday-kind="public_holiday"]')).toHaveText('休');
  await expect(cell.locator('.cal-holiday-mark[data-holiday-kind="traditional_festival"]')).toHaveText('中秋节');

  await page.screenshot({ path: `${EVIDENCE}/3b41-0925-dayoff-${testInfo.project.name}.png` });
  expect(await frozenSnapshot(page)).toBe(before);
  expect(errors).toEqual([]);
});

test('B. 2026-09-26: inside the Mid-Autumn run, no invented festival identity', async ({ page }, testInfo) => {
  const errors = await boot(page, '/calendar?date=2026-09-26', 'CN');
  const row = identity(page);
  await expect(row).toBeVisible();
  await expect(row.locator('.calendar-inspector-holiday-name')).toHaveText('中秋节假期');
  await expect(badge(page, 'legal_day_off')).toBeVisible();
  await expect(badge(page, 'traditional_festival')).toHaveCount(0);
  await expect(row).toHaveAttribute('data-holiday-dayoff', 'true');
  await expect(row).toHaveAttribute('data-holiday-count', '1');
  await expect(row.locator('.calendar-inspector-holiday-range')).toHaveText('9月25日－9月27日放假');
  await expect(page.locator('.cal-day[data-date="2026-09-26"] .cal-holiday-mark[data-holiday-kind="public_holiday"]')).toHaveText('休');
  await page.screenshot({ path: `${EVIDENCE}/3b41-0926-run-${testInfo.project.name}.png` });
  expect(errors).toEqual([]);
});

for (const dateKey of ['2026-09-20', '2026-10-10']) {
  test(`C+D. ${dateKey}: 調休上班 never reads as a holiday`, async ({ page }, testInfo) => {
    const errors = await boot(page, `/calendar?date=${dateKey}`, 'CN');
    const before = await frozenSnapshot(page);
    const row = identity(page);
    await expect(row).toBeVisible();
    await expect(row.locator('.calendar-inspector-holiday-name')).toHaveText('調休上班');
    await expect(badge(page, 'makeup_workday')).toHaveText('補班');
    await expect(row).toHaveAttribute('data-holiday-dayoff', 'false');
    await expect(row).toHaveAttribute('data-holiday-workday-override', 'true');
    // No day-off vocabulary and no day-off styling anywhere in the row.
    await expect(badge(page, 'legal_day_off')).toHaveCount(0);
    await expect(row.locator('.cal-holiday-badge.is-legal_day_off')).toHaveCount(0);
    await expect(row).not.toContainText('放假');
    await expect(row.locator('.calendar-inspector-holiday-range')).toHaveCount(0);
    const colors = await badge(page, 'makeup_workday').evaluate((node) => {
      const style = getComputedStyle(node);
      return { color: style.color, background: style.backgroundColor };
    });
    // Neutral badge tone (never the day-off palette).
    expect(colors.background).not.toBe('rgb(226, 239, 233)');
    await expect(page.locator(`.cal-day[data-date="${dateKey}"] .cal-holiday-mark[data-holiday-kind="makeup_workday"]`)).toHaveText('班');
    await page.screenshot({ path: `${EVIDENCE}/3b41-${dateKey.replaceAll('-', '')}-makeup-${testInfo.project.name}.png` });
    expect(await frozenSnapshot(page)).toBe(before);
    expect(errors).toEqual([]);
  });
}

test('E. 2026-12-25: observance is named but is not a statutory day off', async ({ page }, testInfo) => {
  const errors = await boot(page, '/calendar?date=2026-12-25', 'CN');
  const row = identity(page);
  await expect(row).toBeVisible();
  await expect(row.locator('.calendar-inspector-holiday-name')).toHaveText('圣诞节');
  await expect(badge(page, 'observance')).toHaveText('紀念日');
  await expect(badge(page, 'legal_day_off')).toHaveCount(0);
  await expect(row).toHaveAttribute('data-holiday-dayoff', 'false');
  await expect(row).toHaveAttribute('data-holiday-workday-override', 'false');
  await expect(row.locator('.calendar-inspector-holiday-range')).toHaveCount(0);
  // The month cell shows the observance dot and never a 休 marker.
  const cell = page.locator('.cal-day[data-date="2026-12-25"]');
  await expect(cell.locator('.cal-holiday-mark.is-observance')).toHaveCount(1);
  await expect(cell.locator('.cal-holiday-mark.is-rest')).toHaveCount(0);
  await page.screenshot({ path: `${EVIDENCE}/3b41-1225-observance-${testInfo.project.name}.png` });
  expect(errors).toEqual([]);
});

test('G+H. unsupported region/year and region=null render no holiday identity', async ({ page }) => {
  for (const [path, region] of [['/calendar?date=2027-09-25', 'CN'], ['/calendar?date=2026-09-25', 'TW'], ['/calendar?date=2026-09-25', null]] as const) {
    const errors = await boot(page, path, region);
    await expect(identity(page)).toHaveCount(0);
    await expect(page.getByTestId('holiday-section')).toHaveCount(0);
    await expect(page.locator('.cal-holiday-mark')).toHaveCount(0);
    // Nothing was inferred for the selected day: the header keeps its date context only.
    await expect(page.locator('.calendar-inspector-meta')).toBeVisible();
    expect(errors).toEqual([]);
  }
});

test('isolation. holiday identity renders read-only and leaves every frozen area untouched', async ({ page }) => {
  const errors = await boot(page, '/calendar?date=2026-09-25', 'CN');
  const before = await frozenSnapshot(page);
  const readStores = () => page.evaluate(() => ({
    customEvents: JSON.parse(localStorage.getItem('lunartide_data') || '{}').state?.customEvents ?? [],
    canvases: JSON.parse(localStorage.getItem('lunartide_data') || '{}').state?.calendarDayElements ?? [],
    todos: JSON.parse(localStorage.getItem('lunartide-quests') || '{}').state?.quests ?? [],
    countdowns: JSON.parse(localStorage.getItem('lunartide_countdown_v1') || '{}').state?.events ?? [],
  }));
  const storeBefore = await readStores();

  // Browsing several holiday days only reads: no occurrence becomes a CustomEvent.
  for (const date of ['2026-09-25', '2026-09-20', '2026-12-25']) {
    await page.goto(`/calendar?date=${date}`, { waitUntil: 'commit' });
    await expect(page.getByTestId('calendar-main-stage')).toBeVisible({ timeout: 15_000 });
    await expect(identity(page)).toBeVisible();
  }
  const storeAfter = await readStores();
  expect(storeAfter.customEvents).toEqual(storeBefore.customEvents);
  expect(storeAfter.canvases).toEqual(storeBefore.canvases);
  expect(storeAfter.todos).toEqual(storeBefore.todos);
  expect(storeAfter.countdowns).toEqual(storeBefore.countdowns);
  // No holiday id leaks into user-owned records.
  expect(JSON.stringify(storeAfter.customEvents)).not.toContain('cn-2026');
  expect(await frozenSnapshot(page)).toBe(before);

  // The identity row is presentation only: no buttons, no edit affordances.
  await expect(identity(page).getByRole('button')).toHaveCount(0);
  expect(errors).toEqual([]);
});

test('layout. identity stays compact in the header area and survives mode switching', async ({ page }) => {
  const errors = await boot(page, '/calendar?date=2026-09-25', 'CN');
  const header = page.locator('.calendar-inspector-head');
  const box = await header.boundingBox();
  // Compact: a single extra row on a holiday day (non-holiday days keep ≤62px).
  expect(box!.height).toBeLessThanOrEqual(96);
  const row = identity(page);
  const rowBox = await row.boundingBox();
  expect(rowBox!.height).toBeLessThanOrEqual(40);
  // The identity belongs to the selected day, so it follows every panel mode.
  for (const mode of ['身體', '生活', '日程'] as const) {
    await page.getByRole('navigation', { name: '日曆工具' }).getByRole('button', { name: mode }).click();
    await expect(identity(page)).toBeVisible();
    await expect(identity(page)).toHaveAttribute('data-holiday-date', '2026-09-25');
  }
  // Badge text contrast (solid fills) meets WCAG AA in both themes.
  const contrast = async () => row.evaluate((node) => {
    const badges = Array.from(node.querySelectorAll('.cal-holiday-badge'));
    const luminance = (color: string) => {
      const [r, g, b] = color.match(/\d+/g)!.slice(0, 3).map((value) => Number(value) / 255);
      const channel = (value: number) => (value <= 0.03928 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4);
      return 0.2126 * channel(r) + 0.7152 * channel(g) + 0.0722 * channel(b);
    };
    return badges.map((badge) => {
      const style = getComputedStyle(badge);
      const first = luminance(style.color);
      const second = luminance(style.backgroundColor);
      return (Math.max(first, second) + 0.05) / (Math.min(first, second) + 0.05);
    });
  });
  for (const theme of ['light', 'dark'] as const) {
    await page.evaluate((value) => document.documentElement.setAttribute('data-theme', value), theme);
    expect((await contrast()).every((ratio) => ratio >= 4.5)).toBe(true);
  }
  expect(errors).toEqual([]);
});
