/**
 * TIDECOUNT Phase 1.2 — Data Flow & Synchronization Acceptance.
 * Verifies: create/edit/delete/pin sync across Calendar + Home,
 *           hydration, migration, tab count, fallback logic.
 *
 * Calendar C4 recalibration (date-scoped projection):
 *  - the Day Inspector is scoped to the selected date and hides its countdown
 *    section entirely when nothing is bound to that day, so the create entry and
 *    the empty state both moved to the global `/calendar/countdowns` list;
 *  - `.timehub-tabs` (Phase C0) and `.countdown-empty-capsule` are retired, so the
 *    count assertions read the section badge and the empty state respectively;
 *  - the delete confirmation is the Calendar C3 portalled `alertdialog`, not the
 *    native `confirm()` this spec used to auto-accept.
 */

import { test, expect, type Page } from '@playwright/test';
import { unlockWithDefaults, collectErrors } from './helpers/unlock';

const CALENDAR_TAB = '/calendar?tab=countdowns';
const COUNTOWNS = '/calendar/countdowns';

test.beforeEach(async ({ page }) => {
  // Home mounts the optional Tidewatch telemetry consumer. This Countdown
  // suite does not exercise that external relay, so keep its absence from
  // polluting otherwise-clean runtime error assertions.
  await page.route('http://127.0.0.1:47832/events', route => route.fulfill({
    contentType: 'text/event-stream',
    headers: { 'Access-Control-Allow-Origin': 'http://127.0.0.1:5173' },
    body: ': optional telemetry relay fixture\n\n',
  }));
});

async function gotoCalendarCountdowns(page: Page) {
  await unlockWithDefaults(page);
  await page.goto(CALENDAR_TAB, { waitUntil: 'commit' });
  await expect(page.locator('html')).toHaveAttribute('data-shell-ready', 'true', { timeout: 15000 });
  await page.waitForTimeout(400);
}

async function gotoHome(page: Page) {
  await unlockWithDefaults(page);
  await page.goto('/', { waitUntil: 'commit' });
  await expect(page.locator('html')).toHaveAttribute('data-shell-ready', 'true', { timeout: 15000 });
  await page.waitForTimeout(400);
}

async function openEditorFromCalendar(page: Page) {
  // C4: the Day Inspector is date-scoped and hides itself entirely when nothing
  // is bound to the selected day, so it no longer offers a create entry while
  // empty. The canonical create entry is the global countdown page; its editor
  // defaults the target date to today, which is the day the Day Inspector shows
  // for `/calendar?tab=countdowns` (no explicit date), so the created event is
  // bound to the selected day and remains visible there.
  await page.goto(COUNTOWNS, { waitUntil: 'commit' });
  await expect(page.locator('html')).toHaveAttribute('data-shell-ready', 'true', { timeout: 15000 });
  await page.waitForTimeout(400);
  await page.locator('.countdown-view-add-btn').click();
  await expect(page.locator('.cde-sheet')).toBeVisible({ timeout: 5000 });
}

async function saveEvent(page: Page, label: '建立' | '更新' = '建立') {
  await page.getByRole('button', { name: label }).last().click();
  await page.waitForTimeout(500);
  // C4: these tests assert on the Day Inspector, so return to it after saving.
  await page.goto(CALENDAR_TAB, { waitUntil: 'commit' });
  await expect(page.locator('html')).toHaveAttribute('data-shell-ready', 'true', { timeout: 15000 });
  await page.waitForTimeout(400);
}

/**
 * Delete a countdown through the real ⋯ menu.
 *
 * Calendar C3 replaced the native `confirm()` this spec used to auto-accept with
 * a portalled `alertdialog` (`[data-testid="countdown-delete-confirm"]`), so the
 * flow is now two deliberate steps: 刪除 (menu item) → 刪除 (confirmation).
 * Both surfaces are portalled into `document.body`, so the steps dispatch their
 * clicks rather than relying on hit-testing against a floating overlay.
 */
async function deleteEvent(page: Page, title: string) {
  await page.locator('.countdown-section-item', { hasText: title }).locator('.countdown-section-more').dispatchEvent('click');
  await page.waitForTimeout(200);
  await page.getByRole('menuitem', { name: '刪除' }).dispatchEvent('click');
  const confirm = page.locator('[data-testid="countdown-delete-confirm"]');
  await expect(confirm).toBeVisible({ timeout: 5000 });
  await confirm.getByRole('button', { name: '刪除' }).dispatchEvent('click');
  await page.waitForTimeout(300);
}

test.describe('TIDECOUNT Phase 1.2 — data flow', () => {
  /* ── Create → sync ── */
  test('1. create event → Calendar list appears immediately', async ({ page }) => {
    const { consoleErrors, pageErrors } = collectErrors(page);
    await page.setViewportSize({ width: 1280, height: 800 });
    await gotoCalendarCountdowns(page);

    const title = `FlowTest ${Date.now()}`;
    await openEditorFromCalendar(page);
    await page.locator('input[type="text"]').first().fill(title);
    await saveEvent(page);

    // Event must appear without refresh
    await expect(page.locator('.countdown-section-item', { hasText: title })).toBeVisible({ timeout: 3000 });
    expect(consoleErrors).toEqual([]);
    expect(pageErrors).toEqual([]);
  });

  test('2. create event → the count badge updates immediately', async ({ page }) => {
    const { consoleErrors, pageErrors } = collectErrors(page);
    await page.setViewportSize({ width: 1280, height: 800 });
    await gotoCalendarCountdowns(page);

    // Calendar C0 retired the `.timehub-tabs` tab bar this test used to read its
    // count from. The surviving count surface is the Day Inspector section's own
    // badge, which is derived from the canonical store.
    await expect(page.locator('.countdown-section-count')).toHaveCount(0);

    const title = `TabCount ${Date.now()}`;
    await openEditorFromCalendar(page);
    await page.locator('input[type="text"]').first().fill(title);
    await saveEvent(page);

    // No refresh: the badge reflects the new event straight away.
    await expect(page.locator('.countdown-section-count')).toHaveText('1 個事件');
    expect(consoleErrors).toEqual([]);
    expect(pageErrors).toEqual([]);
  });

  test('3. create pinned event → Home Capsule updates', async ({ page }) => {
    const { consoleErrors, pageErrors } = collectErrors(page);
    await page.setViewportSize({ width: 1280, height: 800 });
    await gotoCalendarCountdowns(page);

    const title = `HomePin ${Date.now()}`;
    await openEditorFromCalendar(page);
    await page.locator('input[type="text"]').first().fill(title);
    // Enable pin toggle
    await page.locator('.cde-settings-row', { hasText: '置頂到月潮首頁' }).locator('input[type="checkbox"]').check();
    await saveEvent(page);

    // Go home without refresh
    await gotoHome(page);
    await expect(page.locator('[data-testid="home-countdown-widget"]')).toBeVisible({ timeout: 5000 });
    await expect(page.locator('[data-testid="home-countdown-widget"]')).toContainText(title);
    expect(consoleErrors).toEqual([]);
    expect(pageErrors).toEqual([]);
  });

  test('4. create since event and pin → Home shows it', async ({ page }) => {
    const { consoleErrors, pageErrors } = collectErrors(page);
    await page.setViewportSize({ width: 1280, height: 800 });
    await gotoCalendarCountdowns(page);

    const title = `SincePin ${Date.now()}`;
    await openEditorFromCalendar(page);
    await page.locator('input[type="text"]').first().fill(title);
    // Select since direction
    await page.locator('.cde-dir-card', { hasText: '紀念日' }).click();
    // Pin it
    await page.locator('.cde-settings-row', { hasText: '置頂到月潮首頁' }).locator('input[type="checkbox"]').check();
    await saveEvent(page);

    await gotoHome(page);
    await expect(page.locator('[data-testid="home-countdown-widget"]')).toContainText(title);
    expect(consoleErrors).toEqual([]);
    expect(pageErrors).toEqual([]);
  });

  test('5. edit title → Calendar and Home sync', async ({ page }) => {
    const { consoleErrors, pageErrors } = collectErrors(page);
    await page.setViewportSize({ width: 1280, height: 800 });
    await gotoCalendarCountdowns(page);

    const oldTitle = `PreEdit ${Date.now()}`;
    await openEditorFromCalendar(page);
    await page.locator('input[type="text"]').first().fill(oldTitle);
    await page.locator('.cde-settings-row', { hasText: '置頂到月潮首頁' }).locator('input[type="checkbox"]').check();
    await saveEvent(page);

    const newTitle = `AfterEdit ${Date.now()}`;
    // The ⋯ menu and the delete confirmation are portalled into `document.body`
    // (Calendar C3) and the pet overlay swallows real pointer clicks, so both
    // steps drive the handlers with a dispatched click instead of a hit-tested one.
    await page.locator('.countdown-section-item', { hasText: oldTitle }).locator('.countdown-section-more').dispatchEvent('click');
    await page.waitForTimeout(300);
    await page.getByRole('menuitem', { name: '編輯' }).dispatchEvent('click');
    await expect(page.locator('.cde-sheet')).toBeVisible({ timeout: 5000 });

    await page.locator('input[type="text"]').first().fill(newTitle);
    await saveEvent(page, '更新');

    // Calendar shows new title
    await expect(page.locator('.countdown-section-item', { hasText: newTitle })).toBeVisible();
    await expect(page.locator('.countdown-section-item', { hasText: oldTitle })).toHaveCount(0);

    // Home shows new title
    await gotoHome(page);
    await expect(page.locator('[data-testid="home-countdown-widget"]')).toContainText(newTitle);
    expect(consoleErrors).toEqual([]);
    expect(pageErrors).toEqual([]);
  });

  test('6. edit date → day count syncs', async ({ page }) => {
    const { consoleErrors, pageErrors } = collectErrors(page);
    await page.setViewportSize({ width: 1280, height: 800 });
    await gotoCalendarCountdowns(page);

    const title = `DayCount ${Date.now()}`;
    await openEditorFromCalendar(page);
    await page.locator('input[type="text"]').first().fill(title);
    // Set to far future date
    await page.locator('.cde-trigger--date').click();
    await page.waitForTimeout(200);
    await page.locator('.cde-popover-nav').last().click(); // next month
    await page.locator('.cde-popover-nav').last().click(); // next month
    await page.locator('.cde-popover-cell:not(.outside)').filter({ hasText: '15' }).first().click();
    await page.waitForTimeout(200);
    await page.locator('.cde-settings-row', { hasText: '置頂到月潮首頁' }).locator('input[type="checkbox"]').check();
    await saveEvent(page);

    // C4: the Day Inspector projects the SELECTED day only. The event now lives
    // two months out, so it must be absent from today's panel — and with nothing
    // left bound to today the whole section is hidden.
    await expect(page.locator('.countdown-section-item', { hasText: title })).toHaveCount(0);
    await expect(page.locator('.countdown-section-header')).toHaveCount(0);

    // The day count itself is a global-list presentation; it still resolves.
    await page.goto(COUNTOWNS, { waitUntil: 'commit' });
    await expect(page.locator('html')).toHaveAttribute('data-shell-ready', 'true', { timeout: 15000 });
    await expect(page.locator('.countdown-section-item', { hasText: title })).toBeVisible();
    const dayCount = await page.locator('.countdown-section-item', { hasText: title }).locator('.countdown-section-num').textContent();
    expect(parseInt(dayCount || '0', 10)).toBeGreaterThan(30);
    expect(consoleErrors).toEqual([]);
    expect(pageErrors).toEqual([]);
  });

  // Calendar C2: unpinning removes the event from the Home widget; there is no
  // implicit fallback to an unpinned event (the widget renders pinned events only).
  test('7. unpin → the Home widget no longer lists the event', async ({ page }) => {
    const { consoleErrors, pageErrors } = collectErrors(page);
    await page.setViewportSize({ width: 1280, height: 800 });
    await gotoCalendarCountdowns(page);

    const title1 = `FallbackA ${Date.now()}`;
    await openEditorFromCalendar(page);
    await page.locator('input[type="text"]').first().fill(title1);
    await saveEvent(page);

    const title2 = `FallbackB ${Date.now()}`;
    await openEditorFromCalendar(page);
    await page.locator('input[type="text"]').first().fill(title2);
    await page.locator('.cde-settings-row', { hasText: '置頂到月潮首頁' }).locator('input[type="checkbox"]').check();
    await saveEvent(page);

    await gotoHome(page);
    await expect(page.locator('[data-testid="home-countdown-widget"]')).toContainText(title2);
    await expect(page.locator('[data-testid="home-countdown-widget"]')).not.toContainText(title1);

    // Unpin from the Calendar card.
    await gotoCalendarCountdowns(page);
    await page.locator('.countdown-section-item', { hasText: title2 }).locator('.countdown-section-pin').dispatchEvent('click');
    await page.waitForTimeout(300);
    await gotoHome(page);
    await expect(page.locator('[data-testid="home-countdown-widget"]')).toHaveCount(0);
    expect(consoleErrors).toEqual([]);
    expect(pageErrors).toEqual([]);
  });

  test('8. delete normal event → only removed from Calendar', async ({ page }) => {
    const { consoleErrors, pageErrors } = collectErrors(page);
    await page.setViewportSize({ width: 1280, height: 800 });
    await gotoCalendarCountdowns(page);

    const title = `DelNormal ${Date.now()}`;
    await openEditorFromCalendar(page);
    await page.locator('input[type="text"]').first().fill(title);
    await saveEvent(page);
    await expect(page.locator('.countdown-section-item', { hasText: title })).toHaveCount(1);

    await deleteEvent(page, title);

    await expect(page.locator('.countdown-section-item', { hasText: title })).toHaveCount(0);
    // C4: with nothing bound to the selected day the whole section goes away.
    await expect(page.locator('.countdown-section-header')).toHaveCount(0);
    expect(consoleErrors).toEqual([]);
    expect(pageErrors).toEqual([]);
  });

  test('9. delete the only pinned event → the Home widget empties', async ({ page }) => {
    const { consoleErrors, pageErrors } = collectErrors(page);
    await page.setViewportSize({ width: 1280, height: 800 });
    await gotoCalendarCountdowns(page);

    // An unpinned sibling exists — it must NOT be promoted into the widget.
    const backup = `Backup ${Date.now()}`;
    await openEditorFromCalendar(page);
    await page.locator('input[type="text"]').first().fill(backup);
    await saveEvent(page);

    // Create and pin the main event.
    const mainTitle = `MainDel ${Date.now()}`;
    await openEditorFromCalendar(page);
    await page.locator('input[type="text"]').first().fill(mainTitle);
    await page.locator('.cde-settings-row', { hasText: '置頂到月潮首頁' }).locator('input[type="checkbox"]').check();
    await saveEvent(page);

    await gotoHome(page);
    await expect(page.locator('[data-testid="home-countdown-widget"]')).toContainText(mainTitle);
    await expect(page.locator('[data-testid="home-countdown-widget"]')).not.toContainText(backup);

    // Go back and delete the main event.
    await gotoCalendarCountdowns(page);
    await deleteEvent(page, mainTitle);

    // Calendar C2: the widget renders pinned events only — deleting the sole
    // pinned event empties it rather than falling back to an unpinned event.
    await gotoHome(page);
    await expect(page.locator('[data-testid="home-countdown-widget"]')).toHaveCount(0);

    // The unpinned sibling itself is untouched.
    await gotoCalendarCountdowns(page);
    await expect(page.locator('.countdown-section-item', { hasText: backup })).toHaveCount(1);
    await expect(page.locator('.countdown-section-item', { hasText: mainTitle })).toHaveCount(0);
    expect(consoleErrors).toEqual([]);
    expect(pageErrors).toEqual([]);
  });

  test('10. delete last event → the day projection empties', async ({ page }) => {
    const { consoleErrors, pageErrors } = collectErrors(page);
    await page.setViewportSize({ width: 1280, height: 800 });
    await gotoCalendarCountdowns(page);

    const title = `LastDel ${Date.now()}`;
    await openEditorFromCalendar(page);
    await page.locator('input[type="text"]').first().fill(title);
    await saveEvent(page);

    await deleteEvent(page, title);

    // C4: the Day Inspector hides the section entirely (there is no large empty
    // state in the panel); the empty state lives on the global list instead.
    await expect(page.locator('.countdown-section-header')).toHaveCount(0);
    await expect(page.getByTestId('countdown-section')).toHaveCount(0);

    await page.goto(COUNTOWNS, { waitUntil: 'commit' });
    await expect(page.locator('html')).toHaveAttribute('data-shell-ready', 'true', { timeout: 15000 });
    await expect(page.locator('.countdown-section-item')).toHaveCount(0);
    await expect(page.getByRole('button', { name: '建立第一個倒數' })).toBeVisible();
    expect(consoleErrors).toEqual([]);
    expect(pageErrors).toEqual([]);
  });

  test('11. reload → Calendar + Home consistent', async ({ page }) => {
    const { consoleErrors, pageErrors } = collectErrors(page);
    await page.setViewportSize({ width: 1280, height: 800 });
    await gotoCalendarCountdowns(page);

    const title = `Reload ${Date.now()}`;
    await openEditorFromCalendar(page);
    await page.locator('input[type="text"]').first().fill(title);
    await page.locator('.cde-settings-row', { hasText: '置頂到月潮首頁' }).locator('input[type="checkbox"]').check();
    await saveEvent(page);

    await page.reload();
    await expect(page.locator('html')).toHaveAttribute('data-shell-ready', 'true', { timeout: 15000 });
    await page.waitForTimeout(400);

    // Both still there
    await expect(page.locator('.countdown-section-item', { hasText: title })).toBeVisible();

    await gotoHome(page);
    await expect(page.locator('[data-testid="home-countdown-widget"]')).toContainText(title);
    expect(consoleErrors).toEqual([]);
    expect(pageErrors).toEqual([]);
  });

  test('12. hydration does not flash wrong empty state', async ({ page }) => {
    const { consoleErrors, pageErrors } = collectErrors(page);
    await page.setViewportSize({ width: 1280, height: 800 });
    await gotoCalendarCountdowns(page);

    // Create an event first
    const title = `Hydrat ${Date.now()}`;
    await openEditorFromCalendar(page);
    await page.locator('input[type="text"]').first().fill(title);
    await saveEvent(page);

    // Reload and check no flash: should see event (not empty capsule)
    await page.reload();
    await expect(page.locator('html')).toHaveAttribute('data-shell-ready', 'true', { timeout: 15000 });
    await page.waitForTimeout(400);

    // Should NOT show the "建立第一個倒數" empty state when data exists
    // after reload (hydration should show actual events)
    await expect(page.locator('.countdown-section-item', { hasText: title })).toBeVisible({ timeout: 5000 });
    expect(consoleErrors).toEqual([]);
    expect(pageErrors).toEqual([]);
  });

  test('13. filter chips narrow the list without changing the canonical count', async ({ page }) => {
    const { consoleErrors, pageErrors } = collectErrors(page);
    await page.setViewportSize({ width: 1280, height: 800 });
    await gotoCalendarCountdowns(page);

    // Create two events, both bound to the selected day.
    await openEditorFromCalendar(page);
    await page.locator('input[type="text"]').first().fill(`FilterA ${Date.now()}`);
    await saveEvent(page);
    await openEditorFromCalendar(page);
    await page.locator('input[type="text"]').first().fill(`FilterB ${Date.now()}`);
    await saveEvent(page);

    // Calendar C0 retired the `.timehub-tabs` tab bar this test used to read its
    // count from. The surviving count surface is the Day Inspector section badge.
    await expect(page.locator('.countdown-section-count')).toHaveText('2 個事件');

    // The chips only exist on the global list. They narrow the rendered list
    // without touching the canonical records the badge counts.
    await page.goto(COUNTOWNS, { waitUntil: 'commit' });
    await expect(page.locator('html')).toHaveAttribute('data-shell-ready', 'true', { timeout: 15000 });
    await expect(page.locator('.countdown-section-item')).toHaveCount(2);
    await page.getByRole('tab', { name: '已過去' }).click();
    await expect(page.locator('.countdown-section-item')).toHaveCount(0);
    const stored = await page.evaluate(
      () => JSON.parse(localStorage.getItem('lunartide_countdown_v1') || '{}').state?.events ?? [],
    );
    expect(stored).toHaveLength(2);
    expect(consoleErrors).toEqual([]);
    expect(pageErrors).toEqual([]);
  });

  test('14. Light / Dark renders without error', async ({ page }) => {
    const { consoleErrors, pageErrors } = collectErrors(page);
    await page.setViewportSize({ width: 1280, height: 800 });
    await gotoCalendarCountdowns(page);
    await expect(page.locator('.timehub-view')).toBeVisible();
    expect(consoleErrors).toEqual([]);
    expect(pageErrors).toEqual([]);
  });

  test('15. Desktop / 390px no overflow', async ({ page }) => {
    const { consoleErrors, pageErrors } = collectErrors(page);
    await page.setViewportSize({ width: 390, height: 844 });
    await gotoCalendarCountdowns(page);
    const view = page.locator('.timehub-view');
    const box = await view.boundingBox();
    expect(box).not.toBeNull();
    if (box) expect(box.x + box.width).toBeLessThanOrEqual(391);
    expect(consoleErrors).toEqual([]);
    expect(pageErrors).toEqual([]);
  });
});
