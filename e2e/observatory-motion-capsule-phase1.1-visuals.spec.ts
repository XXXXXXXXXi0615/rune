/**
 * Rune Observatory Motion Capsule — Phase 1.1 visual acceptance (P6).
 *
 * Real-Rune-UI screenshots only. Header and Daily Status are always captured
 * from the SAME browser context, the SAME persisted profile, the SAME local
 * date and the SAME timezone, so the two surfaces can be compared directly.
 *
 * Resting-state shots are taken with focus released: after a keyboard Escape the
 * capsule legitimately shows its focus-visible ring, and that ring must not be
 * mistaken for a persistent border. A dedicated shot documents the focus ring.
 */
import { expect, test, type Page } from '@playwright/test';
import { mkdirSync } from 'node:fs';
import { prepareInteractiveApp, unlockWithDefaults } from './helpers/unlock';

const OUT = 'docs/reports/evidence/observatory-motion-capsule-phase1.1';
const FIXED_NOW = new Date(2026, 9, 12, 9, 5, 0); // 2026-10-12 09:05 local
const RECEIPT = '09:05';

test.use({ timezoneId: 'Asia/Shanghai', locale: 'zh-TW' });

async function ready(page: Page) {
  await page.route('http://127.0.0.1:47832/events', route => route.fulfill({
    status: 200,
    contentType: 'text/event-stream',
    headers: { 'Access-Control-Allow-Origin': 'http://127.0.0.1:5173' },
    body: ': transport fixture\n\n',
  }));
  await page.clock.install({ time: FIXED_NOW });
  await page.addInitScript(() => {
    if (!sessionStorage.getItem('obs-11-fixture')) {
      localStorage.removeItem('lunartide-check-in');
      sessionStorage.setItem('obs-11-fixture', '1');
    }
  });
  await unlockWithDefaults(page);
}

async function setTheme(page: Page, theme: 'light' | 'dark') {
  if (await page.locator('html').getAttribute('data-theme') !== theme) {
    await page.locator('.home-theme-toggle').click();
  }
  await expect(page.locator('html')).toHaveAttribute('data-theme', theme);
}

/**
 * Release focus so the resting appearance is captured without the focus ring.
 * The Daily Status owner returns focus to its trigger on the next animation
 * frame, so poll until the release actually sticks.
 */
async function releaseFocus(page: Page) {
  await expect.poll(async () => {
    await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
    return page.evaluate(() => document.activeElement?.getAttribute('data-testid') ?? '');
  }, { timeout: 5000, message: 'focus released from the capsule' }).not.toBe('top-utility-main');
}

async function reportToday(page: Page) {
  await page.getByTestId('top-utility-main').click();
  const dialog = page.getByRole('dialog', { name: '今日狀態' });
  await expect(dialog).toBeVisible();
  await dialog.getByTestId('report-action').click();
  await expect(dialog.getByTestId('report-today-result')).toContainText('今日已報備');
  await page.keyboard.press('Escape');
  await expect(dialog).toHaveCount(0);
}

async function openPanel(page: Page) {
  await page.getByTestId('top-utility-main').click();
  const dialog = page.getByRole('dialog', { name: '今日狀態' });
  await expect(dialog).toBeVisible();
  await dialog.locator('.dt-dock-tab[aria-label="報備"]').click();
  return dialog;
}

test.beforeAll(() => { mkdirSync(OUT, { recursive: true }); });

test('1 — Light · Pending', async ({ page }) => {
  await ready(page);
  await page.setViewportSize({ width: 430, height: 900 });
  await page.goto('/');
  await prepareInteractiveApp(page);
  await setTheme(page, 'light');
  await releaseFocus(page);

  await expect(page.getByTestId('top-utility-main')).toContainText('今日未報備');
  await page.locator('.system-top-bar').screenshot({ path: `${OUT}/01-light-pending.png` });
});

test('2 — Light · Confirmed', async ({ page }) => {
  await ready(page);
  await page.setViewportSize({ width: 430, height: 900 });
  await page.goto('/');
  await prepareInteractiveApp(page);
  await setTheme(page, 'light');

  await reportToday(page);
  await page.clock.runFor(1600);
  await expect(page.getByTestId('top-utility-main')).toContainText(`今日已報備 · ${RECEIPT}`);
  await releaseFocus(page);
  await page.locator('.system-top-bar').screenshot({ path: `${OUT}/02-light-confirmed.png` });
});

test('3 — Dark · Pending', async ({ page }) => {
  await ready(page);
  await page.setViewportSize({ width: 430, height: 900 });
  await page.goto('/');
  await prepareInteractiveApp(page);
  await setTheme(page, 'dark');
  await releaseFocus(page);

  await expect(page.getByTestId('top-utility-main')).toContainText('今日未報備');
  await page.locator('.system-top-bar').screenshot({ path: `${OUT}/03-dark-pending.png` });
});

test('4 — Dark · Confirmed', async ({ page }) => {
  await ready(page);
  await page.setViewportSize({ width: 430, height: 900 });
  await page.goto('/');
  await prepareInteractiveApp(page);
  await setTheme(page, 'dark');

  await reportToday(page);
  await page.clock.runFor(1600);
  await expect(page.getByTestId('top-utility-main')).toContainText(`今日已報備 · ${RECEIPT}`);
  await releaseFocus(page);
  await page.locator('.system-top-bar').screenshot({ path: `${OUT}/04-dark-confirmed.png` });
});

test('5 — Mobile 390px · Confirmed', async ({ page }) => {
  await ready(page);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/');
  await prepareInteractiveApp(page);

  await reportToday(page);
  await page.clock.runFor(1600);
  await expect(page.getByTestId('top-utility-main')).toContainText(`今日已報備 · ${RECEIPT}`);
  await releaseFocus(page);
  await page.screenshot({ path: `${OUT}/05-mobile-390-confirmed.png` });
  await page.locator('.system-top-bar').screenshot({ path: `${OUT}/05b-mobile-390-top.png` });
});

test('6 — Daily Status · Confirmed (same profile and fixture as the header)', async ({ page }) => {
  await ready(page);
  // Desktop width: the Daily Status is a popover anchored under the capsule, so
  // the header capsule and the panel are both fully visible in one frame.
  await page.setViewportSize({ width: 1024, height: 900 });
  await page.goto('/');
  await prepareInteractiveApp(page);

  await reportToday(page);
  await page.clock.runFor(1600);
  await releaseFocus(page);

  const dialog = await openPanel(page);
  await expect(dialog.getByTestId('report-today-result')).toContainText('今日已報備');
  await expect(dialog.getByTestId('report-today-result')).toContainText(RECEIPT);
  await expect(page.getByTestId('top-utility-main')).toContainText(`今日已報備 · ${RECEIPT}`);
  await page.screenshot({ path: `${OUT}/06-daily-status-confirmed.png` });
  await page.locator('.system-top-bar').screenshot({ path: `${OUT}/06b-header-while-panel-open.png` });

  // Mobile width: the same session viewed as the bottom sheet.
  await page.keyboard.press('Escape');
  await expect(dialog).toHaveCount(0);
  await page.setViewportSize({ width: 430, height: 900 });
  const sheet = await openPanel(page);
  await expect(sheet.getByTestId('report-today-result')).toContainText('今日已報備');
  await page.screenshot({ path: `${OUT}/06c-mobile-daily-status-confirmed.png` });
});

test('7 — Animation key frames: Star → Seal → Confirmed', async ({ page }) => {
  await ready(page);
  await page.setViewportSize({ width: 430, height: 900 });
  await page.goto('/');
  await prepareInteractiveApp(page);
  await setTheme(page, 'light');

  const capsule = page.getByTestId('top-utility-main');
  const visual = page.getByTestId('observatory-motion-capsule');
  const phaseAt = async () => (await visual.getAttribute('data-phase')) ?? '';

  // Star — the resting observation star before the commit.
  await releaseFocus(page);
  await expect(capsule).toContainText('今日未報備');
  await page.locator('.capsule-status').screenshot({ path: `${OUT}/07-frame-0-star.png` });

  await capsule.click();
  const dialog = page.getByRole('dialog', { name: '今日狀態' });
  await expect(dialog).toBeVisible();
  await dialog.getByTestId('report-action').click();
  await page.keyboard.press('Escape');
  await expect(dialog).toHaveCount(0);

  // The Daily Status owner returns focus on a deferred animation frame, and
  // Playwright's clock fakes `requestAnimationFrame` — so the focus return only
  // lands when the clock advances. Advance first, then release focus.
  await page.clock.runFor(60);
  await releaseFocus(page);

  // Morph — the star blooms immediately after the canonical commit.
  expect(['morph', 'seal']).toContain(await phaseAt());
  await page.locator('.capsule-status').screenshot({ path: `${OUT}/08-frame-1-morph.png` });

  // Seal — the one bright celestial-seal moment.
  await page.clock.runFor(360);
  expect(['seal', 'confirmed']).toContain(await phaseAt());
  await releaseFocus(page);
  await page.locator('.capsule-status').screenshot({ path: `${OUT}/09-frame-2-seal.png` });

  // Confirmed — settled, quiet resting state.
  await page.clock.runFor(1200);
  await expect(visual).toHaveAttribute('data-phase', 'confirmed');
  await expect(visual).toHaveAttribute('data-confirming', 'false');
  await releaseFocus(page);
  await page.locator('.capsule-status').screenshot({ path: `${OUT}/10-frame-3-confirmed.png` });
});

test('8 — Focus ring is the only ring on the resting capsule', async ({ page, browserName }) => {
  await ready(page);
  await page.setViewportSize({ width: 430, height: 900 });
  await page.goto('/');
  await prepareInteractiveApp(page);

  await reportToday(page);
  await page.clock.runFor(1600);
  await releaseFocus(page);

  // Blurred resting state: the capsule border is the neutral 1px theme border.
  const resting = await page.getByTestId('top-utility-main').evaluate((el) => {
    const style = getComputedStyle(el);
    return {
      focusVisible: el.matches(':focus-visible'),
      outlineWidth: style.outlineWidth,
      outlineStyle: style.outlineStyle,
      borderWidth: style.borderTopWidth,
      statusBorder: getComputedStyle(el.closest('.capsule-status')!).borderTopColor,
    };
  });
  expect(resting.focusVisible).toBe(false);
  expect(resting.outlineStyle).toBe('none');
  expect(resting.borderWidth).toBe('0px');

  // Keyboard focus return shows the required focus ring (accessibility, not a
  // persistent border) — captured as deliberate evidence.
  // macOS WebKit uses Option+Tab for full control traversal.
  const tabKey = browserName === 'webkit' ? 'Alt+Tab' : 'Tab';
  const shiftTabKey = browserName === 'webkit' ? 'Alt+Shift+Tab' : 'Shift+Tab';
  await page.getByTestId('top-utility-main').focus();
  await page.keyboard.press(tabKey);
  await page.keyboard.press(shiftTabKey);
  await expect(page.getByTestId('top-utility-main')).toBeFocused();
  await page.locator('.system-top-bar').screenshot({ path: `${OUT}/11-focus-ring-visible.png` });
});
