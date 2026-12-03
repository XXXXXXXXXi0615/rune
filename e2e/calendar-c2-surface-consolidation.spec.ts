import { expect, test, type Page } from '@playwright/test';
import { prepareInteractiveApp, unlockWithDefaults } from './helpers/unlock';

/**
 * Calendar C2 — Surface Consolidation acceptance.
 *
 * 1.  the rail Canvas opens only the Quick Float; no Full Canvas transition remains
 * 2/3. 「展開畫布」 and every other full-workspace entry are gone
 * 4/5. in-place Quick Float editing works and survives reload
 * 6/7/8. a Countdown custom cover survives save/reload, renders on the Calendar
 *      card, and a cover-less event falls back (never a broken image)
 * 9-14. pin-to-home uses the canonical `pinnedToHome` field: pinned events render
 *      on Home from the same records, reload preserves the pin, unpin removes the
 *      row without deleting the event, and Home stores no event copy
 * 15-17. the settlement rail surface is gone, its future-date workspace is
 *      unreachable, and the underlying receipt data is untouched
 */

const EVIDENCE = 'docs/reports/evidence/calendar-c2';
const DATE = '2026-09-25';
const FUTURE = '2026-10-08';

type SeededCountdown = {
  id: string;
  title: string;
  targetAt: string;
  pinnedToHome?: boolean;
  iconId?: string;
  colorToken?: string;
};

async function seedCountdowns(page: Page, events: SeededCountdown[]) {
  // Init scripts re-run on every navigation: seed once per tab, otherwise a
  // reload would silently restore the pre-test state.
  await page.addInitScript((payload) => {
    if (sessionStorage.getItem('c2-countdown-seeded')) return;
    sessionStorage.setItem('c2-countdown-seeded', '1');
    localStorage.setItem('lunartide_countdown_v1', JSON.stringify({
      version: 1,
      state: { events: payload, schemaVersion: 1, widgetConfig: {} },
    }));
  }, events);
}

async function boot(page: Page, path = `/calendar?date=${DATE}`, viewport = { width: 1440, height: 900 }) {
  const errors: string[] = [];
  page.on('console', (message) => { if (message.type() === 'error') errors.push(message.text()); });
  page.on('pageerror', (error) => errors.push(error.message));
  await page.setViewportSize(viewport);
  await unlockWithDefaults(page);
  await page.goto(path, { waitUntil: 'commit' });
  await prepareInteractiveApp(page);
  await expect(page.getByTestId('calendar-main-stage')).toBeVisible({ timeout: 15_000 });
  return errors;
}

const rail = (page: Page) => page.getByRole('navigation', { name: '日曆工具' });
const countdownStorage = (page: Page) => page.evaluate(() => JSON.parse(localStorage.getItem('lunartide_countdown_v1') || '{}').state?.events ?? []);

test('1-5: the rail Canvas opens only the Quick Float, edits in place, and persists across reload', async ({ page }, testInfo) => {
  const errors = await boot(page);
  await rail(page).getByRole('button', { name: '畫布' }).click();

  const float = page.getByTestId('canvas-quick-float');
  await expect(float).toBeVisible();
  await expect(float.locator('.calendar-day-canvas-shell')).toHaveAttribute('data-variant', 'quick');
  // Other inspector modes still use the docked panel.
  await expect(page.getByTestId('calendar-utility-panel')).toHaveCount(0);
  // No full-canvas surface is reachable from anywhere in the Calendar UI.
  await expect(page.getByRole('button', { name: '展開畫布' })).toHaveCount(0);
  await expect(page.getByRole('button', { name: '打開當日畫布' })).toHaveCount(0);
  await expect(page.getByRole('dialog', { name: '當日畫布工作區' })).toHaveCount(0);
  await expect(page.locator('.calendar-canvas-workspace')).toHaveCount(0);

  // Editing keeps working in place: note + sticker, then drag through the artboard.
  await float.getByLabel('便箋內容').fill('C2 就地編輯便箋');
  await float.getByRole('button', { name: '新增便箋' }).click();
  const note = float.locator('.calendar-canvas-note').filter({ hasText: 'C2 就地編輯便箋' });
  await expect(note).toHaveCount(1);
  await float.getByRole('button', { name: '貼紙' }).click();
  // C3-D: the sticker picker is portalled into document.body as a labelled menu,
  // so it is queried at page scope with its `menuitem` role.
  await page.getByRole('menuitem', { name: '潮浪貼紙' }).click();
  await expect(float.locator('.calendar-canvas-element.is-sticker')).toHaveCount(1);

  const box = await note.boundingBox();
  expect(box).not.toBeNull();
  const beforeX = await page.evaluate((dateKey) => (JSON.parse(localStorage.getItem('lunartide_data') || '{}').state?.calendarNotes ?? []).find((entry: { dateKey: string }) => entry.dateKey === dateKey)?.x, DATE);
  await note.dispatchEvent('pointerdown', { pointerId: 1, clientX: box!.x + 20, clientY: box!.y + 18 });
  await float.locator('.calendar-day-artboard').dispatchEvent('pointermove', { pointerId: 1, clientX: box!.x + 52, clientY: box!.y + 44 });
  await float.locator('.calendar-day-artboard').dispatchEvent('pointerup', { pointerId: 1, clientX: box!.x + 52, clientY: box!.y + 44 });
  await expect.poll(async () => page.evaluate((dateKey) => (JSON.parse(localStorage.getItem('lunartide_data') || '{}').state?.calendarNotes ?? []).find((entry: { dateKey: string }) => entry.dateKey === dateKey)?.x, DATE)).not.toBe(beforeX);

  await page.screenshot({ path: `${EVIDENCE}/c2-quick-float-1440-${testInfo.project.name}.png` });

  // Reload: the canonical canvas document still carries every item.
  await page.reload();
  await prepareInteractiveApp(page);
  await expect(page.getByTestId('canvas-quick-float').locator('.calendar-canvas-note')).toHaveCount(1);
  await expect(page.getByTestId('canvas-quick-float').locator('.calendar-canvas-element.is-sticker')).toHaveCount(1);
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem('lunartide_data') || '{}').state?.calendarDayElements?.length ?? 0)).toBeGreaterThan(0);
  // Reading/editing the canvas never resurrects a workspace container.
  await expect(page.locator('.calendar-canvas-workspace')).toHaveCount(0);
  expect(errors).toEqual([]);
});

test('6-8: a custom cover is stored on the event and rendered on the Calendar card; no cover falls back', async ({ page }, testInfo) => {
  test.skip(test.info().project.name === 'webkit', 'WebKit IDB 無法儲存 Blob 資產（已記錄限制）：封面走資產儲存');
  // C4: the Day Inspector projects only the countdowns bound to the selected date
  // and hides the section entirely when there are none — so seed one, otherwise
  // the section's 新建 action (which defaults the new target date to DATE) is absent.
  await seedCountdowns(page, [{ id: 'c2-anchor', title: 'C2 錨點倒數', targetAt: DATE }]);
  const errors = await boot(page, `/calendar?date=${DATE}&tab=countdowns`);

  // Create a covered event through the real editor.
  await page.getByRole('button', { name: '新建', exact: true }).click();
  const editor = page.getByRole('dialog', { name: '建立倒數' });
  await expect(editor).toBeVisible();
  await editor.locator('input[type="text"]').fill('C2 有封面倒數');
  await editor.locator('.cde-cover-card input[type="file"]').setInputFiles('public/branding/lunartide-logo-primary.png');
  await expect(editor.locator('.cde-cover-card-has')).toBeVisible();
  await editor.getByRole('button', { name: '建立' }).click();
  await expect(editor).toHaveCount(0);

  const card = page.locator('.countdown-section-item').filter({ hasText: 'C2 有封面倒數' });
  await expect(card).toHaveCount(1);
  // The stored event carries the canonical cover field…
  const stored = await countdownStorage(page);
  const covered = stored.find((event: SeededCountdown) => event.title === 'C2 有封面倒數');
  expect(typeof covered?.coverAssetId).toBe('string');
  expect(covered.coverAssetId.length).toBeGreaterThan(0);
  // …and the card renders it as a real image tile, not a placeholder.
  const cover = card.locator('.countdown-cover');
  await expect(cover).toHaveAttribute('data-cover', 'image');
  const coverBox = await cover.boundingBox();
  expect(coverBox!.width).toBeGreaterThanOrEqual(52);
  expect(coverBox!.width).toBeLessThanOrEqual(60);
  expect(Math.abs(coverBox!.width - coverBox!.height)).toBeLessThanOrEqual(1);
  const image = cover.locator('img');
  await expect(image).toHaveAttribute('src', /^blob:/);
  expect(await image.evaluate((node) => (node as HTMLImageElement).complete && (node as HTMLImageElement).naturalWidth > 0)).toBe(true);

  await page.screenshot({ path: `${EVIDENCE}/c2-countdown-cover-card-1440-${testInfo.project.name}.png` });

  // Reload keeps the cover (persisted on the event + the asset store).
  await page.reload();
  await prepareInteractiveApp(page);
  const reloaded = page.locator('.countdown-section-item').filter({ hasText: 'C2 有封面倒數' });
  await expect(reloaded.locator('.countdown-cover')).toHaveAttribute('data-cover', 'image');
  await expect(reloaded.locator('.countdown-cover img')).toHaveAttribute('src', /^blob:/);

  // A cover-less event uses the canonical colour/icon fallback — never a broken image.
  const fallbackCard = page.locator('.countdown-section-item').filter({ hasText: 'C2 無封面倒數' });
  if (await fallbackCard.count() === 0) {
    // Seed a second, cover-less event and reload to assert the fallback tile.
    await page.evaluate((targetAt) => {
      const raw = JSON.parse(localStorage.getItem('lunartide_countdown_v1') || '{}');
      raw.state = raw.state || {};
      raw.state.events = [...(raw.state.events || []), { id: 'c2-no-cover', title: 'C2 無封面倒數', targetAt, iconId: 'star', colorToken: 'amber' }];
      localStorage.setItem('lunartide_countdown_v1', JSON.stringify(raw));
    }, DATE);
    await page.reload();
    await prepareInteractiveApp(page);
  }
  const noCover = page.locator('.countdown-section-item').filter({ hasText: 'C2 無封面倒數' });
  await expect(noCover).toHaveCount(1);
  const fallback = noCover.locator('.countdown-cover');
  await expect(fallback).toHaveAttribute('data-cover', 'fallback');
  await expect(fallback).toHaveAttribute('data-color-token', 'amber');
  await expect(fallback.locator('img')).toHaveCount(0);
  await expect(fallback.locator('svg')).toHaveCount(1);
  expect(errors).toEqual([]);
});

test('9-14: pinned countdowns render on Home from the same records (pin → reload → unpin)', async ({ page }, testInfo) => {
  await seedCountdowns(page, [
    { id: 'c2-pinned', title: 'C2 首頁倒數', targetAt: DATE, pinnedToHome: true, iconId: 'moon', colorToken: 'teal' },
  ]);
  const errors = await boot(page, `/calendar?date=${DATE}&tab=countdowns`);

  // 9/11: the Calendar card and the Home widget read the same record.
  const card = page.locator('.countdown-section-item[data-event-id="c2-pinned"]');
  await expect(card).toHaveCount(1);
  // C4: the Day Inspector card is date-scoped, so it presents the D0 state
  // ("<date> · 今天") rather than a day count — on the target date the count is 0.
  // Home remains the global surface and keeps its own canonical day count.
  await expect(card.locator('.countdown-section-days')).toHaveAttribute('data-scope-state', 'today');
  await expect(card.locator('.countdown-section-meta small')).toContainText(DATE);
  await expect(card.locator('.countdown-section-meta small')).toContainText('今天');
  await expect(card.locator('.countdown-section-num')).toHaveCount(0);
  const calendarDate = (await card.locator('.countdown-section-meta small').textContent())?.trim() ?? '';
  await expect(card.locator('.countdown-section-pin')).toHaveAttribute('aria-label', '取消釘選');

  await page.goto('/', { waitUntil: 'commit' });
  await prepareInteractiveApp(page);
  const widget = page.getByTestId('home-countdown-widget');
  await expect(widget).toBeVisible();
  await expect(widget).toHaveAttribute('data-pinned-count', '1');
  const row = widget.locator('.hcap-item[data-event-id="c2-pinned"]');
  await expect(row).toHaveCount(1);
  await expect(row.locator('.hcap-item-meta strong')).toHaveText('C2 首頁倒數');
  await expect(row.locator('.hcap-item-meta small')).toContainText(calendarDate.split(' · ')[0]);
  // 9/11 cross-check: same canonical record, two surfaces — the Day Inspector
  // shows the D0 state while Home reports the canonical day count.
  await expect(row.locator('.hcap-item-count b')).toHaveText(/^\d+$/);
  await expect(row.locator('.countdown-cover')).toHaveAttribute('data-cover', 'fallback');
  await page.screenshot({ path: `${EVIDENCE}/c2-home-countdown-widget-1440-${testInfo.project.name}.png` });

  // 14: Home stores no copy of the event — only the canonical record exists.
  const homeStorage = await page.evaluate(() => JSON.stringify(Object.fromEntries(Object.entries(localStorage).filter(([key]) => key.startsWith('lunartide-home') || key.startsWith('lunartide_data')))));
  expect(homeStorage).not.toContain('C2 首頁倒數');
  const events = await countdownStorage(page);
  expect(events.filter((event: SeededCountdown) => event.title === 'C2 首頁倒數')).toHaveLength(1);
  expect(events.find((event: SeededCountdown) => event.id === 'c2-pinned')?.pinnedToHome).toBe(true);

  // 13: reload preserves the pin (and therefore the Home row).
  await page.reload();
  await prepareInteractiveApp(page);
  await expect(page.getByTestId('home-countdown-widget').locator('.hcap-item[data-event-id="c2-pinned"]')).toHaveCount(1);

  // 12: unpin from the widget removes the row without deleting the event.
  await page.getByTestId('home-countdown-widget').locator('.hcap-item-btn').first().click();
  const detail = page.getByTestId('countdown-popover');
  await expect(detail).toBeVisible();
  await detail.getByRole('button', { name: '取消置頂' }).click();
  await expect(page.getByTestId('home-countdown-widget')).toHaveCount(0);
  const afterUnpin = await countdownStorage(page);
  expect(afterUnpin).toHaveLength(1);
  expect(afterUnpin[0].id).toBe('c2-pinned');
  expect(afterUnpin[0].pinnedToHome).toBe(false);
  await page.reload();
  await prepareInteractiveApp(page);
  await expect(page.getByTestId('home-countdown-widget')).toHaveCount(0);
  expect(errors).toEqual([]);
});

test('15-17: the settlement rail surface is gone, unreachable on a future date, and its data is untouched', async ({ page }) => {
  await page.addInitScript(() => {
    if (sessionStorage.getItem('c2-settlement-seeded')) return;
    sessionStorage.setItem('c2-settlement-seeded', '1');
    localStorage.setItem('lunartide-calendar-daily-settlements-v1', JSON.stringify({ version: 1, receipts: [
      { id: 'c2-receipt', date: '2026-09-21', generatedAt: '2026-09-21T21:00:00.000Z', revision: 1, sourceFingerprint: 'fnv1a-deadbeef', snapshot: { lines: [{ key: 'focus', label: '專注', value: '25 分鐘' }] } },
    ] }));
  });
  const errors = await boot(page, `/calendar?date=${FUTURE}&view=settlement`);

  // 15: no rail entry, no panel mode.
  await expect(rail(page).getByRole('button', { name: '結算' })).toHaveCount(0);
  // 16: the retired future-date workspace is not reachable — the docked inspector
  // falls back to the canonical 日程 mode and renders no settlement presentation.
  await expect(page.getByTestId('calendar-utility-panel')).toHaveAttribute('data-utility', 'schedule');
  await expect(page.getByTestId('settlement-summary-slot')).toHaveCount(0);
  await expect(page.getByRole('dialog', { name: '今日結算票根' })).toHaveCount(0);
  await expect(page.locator('body')).not.toContainText('尚未到這一天');

  // 17: the immutable receipt data is byte-identical after browsing the calendar.
  const receipts = await page.evaluate(() => localStorage.getItem('lunartide-calendar-daily-settlements-v1'));
  expect(JSON.parse(receipts!)).toEqual({ version: 1, receipts: [
    { id: 'c2-receipt', date: '2026-09-21', generatedAt: '2026-09-21T21:00:00.000Z', revision: 1, sourceFingerprint: 'fnv1a-deadbeef', snapshot: { lines: [{ key: 'focus', label: '專注', value: '25 分鐘' }] } },
  ] });
  await rail(page).getByRole('button', { name: '生活' }).click();
  await expect(page.getByTestId('calendar-utility-panel').getByTestId('life-workspace')).toBeVisible();
  expect(await page.evaluate(() => localStorage.getItem('lunartide-calendar-daily-settlements-v1'))).toBe(receipts);
  expect(errors).toEqual([]);
});
