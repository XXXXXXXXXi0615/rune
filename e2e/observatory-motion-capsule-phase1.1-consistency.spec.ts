/**
 * Rune Observatory Motion Capsule — Phase 1.1 · P0 controlled consistency.
 *
 * Answers one question: is the reported "Top Status = 今日已報備 / Daily Status =
 * 今日未報備" mismatch a real state regression, or two different fixtures?
 *
 * Everything runs in ONE browser context with ONE persisted profile, ONE local
 * date, ONE timezone and the ONE canonical store (`lunartide-check-in`). Both
 * surfaces are asserted and photographed at every step of the same session.
 */
import { expect, test, type Page } from '@playwright/test';
import { mkdirSync } from 'node:fs';
import { prepareInteractiveApp, unlockWithDefaults } from './helpers/unlock';

const OUT = 'docs/reports/evidence/observatory-motion-capsule-phase1.1';

// ONE timezone and locale for every step of the comparison.
test.use({ timezoneId: 'Asia/Shanghai', locale: 'zh-TW' });

const DAY_ONE = new Date(2026, 9, 12, 9, 5, 0); // 2026-10-12 09:05 local
const DAY_TWO = new Date(2026, 9, 13, 9, 5, 0); // 2026-10-13 09:05 local
const RECEIPT = '09:05';

test.beforeAll(() => { mkdirSync(OUT, { recursive: true }); });

/** The canonical store snapshot, read straight out of persistence. */
async function canonical(page: Page) {
  return page.evaluate(() => {
    const raw = localStorage.getItem('lunartide-check-in');
    const records = raw ? (JSON.parse(raw).state?.records ?? []) : [];
    return records
      .filter((record: { kind: string }) => record.kind === 'clock_in')
      .map((record: { date: string; status: string; clockInAt: string | null }) => ({
        date: record.date, status: record.status, clockInAt: record.clockInAt,
      }));
  });
}

/** Header capsule text and the Daily Status receipt text, read together. */
async function surfaces(page: Page) {
  const header = (await page.getByTestId('top-utility-main').innerText()).replace(/\s+/g, ' ').trim();
  const anchor = page.getByTestId('observatory-status-anchor');
  const dailyStatus = page.getByTestId('report-today-result');
  const hasReceipt = await dailyStatus.count() > 0;
  const pending = page.getByTestId('report-today-pending');
  const hasPending = await pending.count() > 0;
  return {
    header,
    phase: await anchor.getAttribute('data-phase'),
    reported: await anchor.evaluate((node) => node.closest('[data-testid="top-utility-main"]')
      ?.querySelector('.obs-value')?.textContent?.includes('已報備') ?? false),
    checkOpacity: await anchor.locator('.obs-check').evaluate((node) => getComputedStyle(node).opacity),
    dailyStatus: hasReceipt
      ? (await dailyStatus.innerText()).replace(/\s+/g, ' ').trim()
      : hasPending
        ? (await pending.innerText()).replace(/\s+/g, ' ').trim()
        : '(none)',
  };
}

async function openDailyStatus(page: Page) {
  const capsule = page.getByTestId('top-utility-main');
  if (await page.getByRole('dialog', { name: '今日狀態' }).count() === 0) await capsule.click();
  const dialog = page.getByRole('dialog', { name: '今日狀態' });
  await expect(dialog).toBeVisible();
  await dialog.locator('.dt-dock-tab[aria-label="報備"]').click();
  return dialog;
}

async function closeDailyStatus(page: Page) {
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog', { name: '今日狀態' })).toHaveCount(0);
}

/**
 * Release focus so a resting capture never shows the focus-visible ring. The
 * Daily Status owner returns focus on a deferred animation frame, and the
 * Playwright clock fakes `requestAnimationFrame`, so poll until it sticks.
 */
async function releaseFocus(page: Page) {
  await expect.poll(async () => {
    await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
    return page.evaluate(() => document.activeElement?.getAttribute('data-testid') ?? '');
  }, { timeout: 5000, message: 'focus released from the capsule' }).not.toBe('top-utility-main');
}

test('P0 — one session, one profile: header and Daily Status never disagree', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(`pageerror: ${error.message}`));
  page.on('console', (message) => {
    if (message.type() === 'error' && !/ERR_(FAILED|CONNECTION_CLOSED|RESET|REFUSED)/.test(message.text())) {
      errors.push(`console: ${message.text()}`);
    }
  });
  await page.route('http://127.0.0.1:47832/events', route => route.fulfill({
    status: 200, contentType: 'text/event-stream',
    headers: { 'Access-Control-Allow-Origin': 'http://127.0.0.1:5173' },
    body: ': transport fixture\n\n',
  }));

  await page.clock.install({ time: DAY_ONE });
  await page.addInitScript(() => {
    if (!sessionStorage.getItem('p0-fixture')) {
      localStorage.removeItem('lunartide-check-in');
      sessionStorage.setItem('p0-fixture', '1');
    }
  });
  await unlockWithDefaults(page);
  await page.setViewportSize({ width: 430, height: 900 });
  await page.goto('/');
  await prepareInteractiveApp(page);

  // ── 1. Initial PENDING ───────────────────────────────────────────────────
  expect(await canonical(page), 'no receipt before check-in').toEqual([]);
  let both = await surfaces(page);
  expect(both.header).toContain('未報備');
  expect(both.header).toContain(RECEIPT);
  expect(both.phase).toBe('pending');
  expect(both.reported).toBe(false);
  expect(both.checkOpacity).toBe('0');
  await releaseFocus(page);
  await page.locator('.system-top-bar').screenshot({ path: `${OUT}/p0-01-pending-top.png` });

  // ── 2. Open Daily Status ────────────────────────────────────────────────
  const dialog = await openDailyStatus(page);
  both = await surfaces(page);
  expect(both.header, 'header while the panel is open, before check-in').toContain('未報備');
  expect(both.dailyStatus, 'panel while pending').toContain('今日未報備');
  await page.screenshot({ path: `${OUT}/p0-02-pending-daily-status.png` });

  // ── 3. Complete check-in ────────────────────────────────────────────────
  await dialog.getByTestId('report-action').click();
  await expect(dialog.getByTestId('report-today-result')).toContainText('今日已報備');

  // ── 4/5. BOTH surfaces CONFIRMED in the same session, same instant ──────
  both = await surfaces(page);
  expect(both.header, 'header after check-in').toContain(`已報備 · ${RECEIPT}`);
  expect(['morph', 'seal', 'confirmed']).toContain(both.phase);
  expect(both.reported).toBe(true);
  expect(both.dailyStatus, 'panel after check-in').toContain('今日已報備');
  expect(both.dailyStatus, 'panel shows the canonical receipt time').toContain(RECEIPT);

  const after = await canonical(page);
  expect(after, 'exactly one canonical record').toHaveLength(1);
  expect(after[0]).toMatchObject({ date: '2026-10-12', status: 'completed' });
  await page.screenshot({ path: `${OUT}/p0-03-confirmed-both-surfaces.png` });
  await closeDailyStatus(page);
  await releaseFocus(page);
  await page.locator('.system-top-bar').screenshot({ path: `${OUT}/p0-04-confirmed-top.png` });

  // ── 6. Close and reopen the float ───────────────────────────────────────
  await openDailyStatus(page);
  both = await surfaces(page);
  expect(both.header).toContain(`已報備 · ${RECEIPT}`);
  expect(both.dailyStatus).toContain('今日已報備');
  await page.screenshot({ path: `${OUT}/p0-05-reopened-daily-status.png` });
  await closeDailyStatus(page);

  // ── 7/8. Reload keeps both surfaces consistent ──────────────────────────
  await page.reload();
  await prepareInteractiveApp(page);
  both = await surfaces(page);
  expect(both.header, 'header after reload').toContain(`已報備 · ${RECEIPT}`);
  expect(both.phase).toBe('confirmed');
  expect(both.checkOpacity).toBe('1');
  await releaseFocus(page);
  await page.locator('.system-top-bar').screenshot({ path: `${OUT}/p0-06-reload-top.png` });
  await openDailyStatus(page);
  both = await surfaces(page);
  expect(both.dailyStatus, 'panel after reload').toContain('今日已報備');
  expect(both.dailyStatus, 'panel keeps the original receipt time').toContain(RECEIPT);
  await page.screenshot({ path: `${OUT}/p0-07-reload-daily-status.png` });
  await closeDailyStatus(page);

  // ── 9. Next-day rollover ────────────────────────────────────────────────
  await page.clock.setFixedTime(DAY_TWO);
  await page.reload();
  await prepareInteractiveApp(page);
  both = await surfaces(page);
  expect(both.header, 'header on the next day').toContain('未報備');
  expect(both.phase).toBe('pending');
  expect(both.reported).toBe(false);
  expect(both.checkOpacity).toBe('0');
  expect(both.header, 'header shows the new clock').toContain(RECEIPT);
  await releaseFocus(page);
  await page.locator('.system-top-bar').screenshot({ path: `${OUT}/p0-08-nextday-top.png` });
  await openDailyStatus(page);
  both = await surfaces(page);
  expect(both.dailyStatus, 'panel on the next day').toContain('今日未報備');
  await page.screenshot({ path: `${OUT}/p0-09-nextday-daily-status.png` });
  await closeDailyStatus(page);

  // Yesterday's receipt is preserved as history.
  const history = await canonical(page);
  expect(history.some((record) => record.date === '2026-10-12' && record.status === 'completed')).toBe(true);

  expect(errors).toEqual([]);
});
