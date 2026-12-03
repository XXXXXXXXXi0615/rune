/**
 * Rune Observatory Motion Capsule — Phase 1 visual acceptance.
 *
 * Produces the real-Rune-UI screenshots required by the brief. Every image is
 * captured from the running application (auth-gated Home dashboard), never from
 * the standalone HTML prototype.
 */
import { expect, test, type Page } from '@playwright/test';
import { mkdirSync } from 'node:fs';
import { prepareInteractiveApp, unlockWithDefaults } from './helpers/unlock';

const OUT = 'docs/reports/evidence/observatory-motion-capsule-phase1';
const FIXED_NOW = new Date(2026, 9, 12, 9, 5, 0); // 2026-10-12 09:05 local
const REPORTED_TIME = '09:05';

async function ready(page: Page) {
  await page.route('http://127.0.0.1:47832/events', route => route.fulfill({
    status: 200,
    contentType: 'text/event-stream',
    headers: { 'Access-Control-Allow-Origin': 'http://127.0.0.1:5173' },
    body: ': transport fixture\n\n',
  }));
  await page.clock.install({ time: FIXED_NOW });
  await page.addInitScript(() => {
    if (!sessionStorage.getItem('observatory-visual-fixture')) {
      localStorage.removeItem('lunartide-check-in');
      sessionStorage.setItem('observatory-visual-fixture', '1');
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

async function reportToday(page: Page) {
  await page.getByTestId('top-utility-main').click();
  const dialog = page.getByRole('dialog', { name: '今日狀態' });
  await expect(dialog).toBeVisible();
  await dialog.getByTestId('report-action').click();
  await expect(dialog.getByTestId('report-today-result')).toContainText('今日已報備');
  await page.keyboard.press('Escape');
  await expect(dialog).toHaveCount(0);
}

test.beforeAll(() => { mkdirSync(OUT, { recursive: true }); });

test('1 — Light · Pending', async ({ page }) => {
  await ready(page);
  await page.setViewportSize({ width: 430, height: 900 });
  await page.goto('/');
  await prepareInteractiveApp(page);
  await setTheme(page, 'light');

  const capsule = page.getByTestId('top-utility-main');
  await expect(capsule).toContainText('今日未報備');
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
  await expect(page.getByTestId('top-utility-main')).toContainText(`今日已報備 · ${REPORTED_TIME}`);
  await page.locator('.system-top-bar').screenshot({ path: `${OUT}/02-light-confirmed.png` });
});

test('3 — Dark · Pending', async ({ page }) => {
  await ready(page);
  await page.setViewportSize({ width: 430, height: 900 });
  await page.goto('/');
  await prepareInteractiveApp(page);
  await setTheme(page, 'dark');

  const capsule = page.getByTestId('top-utility-main');
  await expect(capsule).toContainText('今日未報備');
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
  await expect(page.getByTestId('top-utility-main')).toContainText(`今日已報備 · ${REPORTED_TIME}`);
  await page.locator('.system-top-bar').screenshot({ path: `${OUT}/04-dark-confirmed.png` });
});

test('5 — Mobile 390px', async ({ page }) => {
  await ready(page);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/');
  await prepareInteractiveApp(page);

  // Pending, with the Daily Status sheet open the way a phone user sees it.
  await expect(page.getByTestId('top-utility-main')).toContainText('今日未報備');
  await page.getByTestId('top-utility-main').click();
  await expect(page.getByRole('dialog', { name: '今日狀態' })).toBeVisible();
  await expect(page.locator('.dt-sheet')).toBeVisible();
  await page.screenshot({ path: `${OUT}/05-mobile-390-daily-status-sheet.png` });

  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog', { name: '今日狀態' })).toHaveCount(0);
  await reportToday(page);
  await page.clock.runFor(1600);
  await page.screenshot({ path: `${OUT}/06-mobile-390-confirmed.png` });
});

test('6 — Confirmation animation key frames', async ({ page }) => {
  await ready(page);
  await page.setViewportSize({ width: 430, height: 900 });
  await page.goto('/');
  await prepareInteractiveApp(page);
  await setTheme(page, 'light');

  const capsule = page.getByTestId('top-utility-main');
  const visual = page.getByTestId('observatory-motion-capsule');

  await capsule.click();
  const dialog = page.getByRole('dialog', { name: '今日狀態' });
  await expect(dialog).toBeVisible();
  await dialog.getByTestId('report-action').click();
  await page.keyboard.press('Escape');
  await expect(dialog).toHaveCount(0);

  // Frame 1 — Observation Star / morph, immediately after the commit event.
  const phaseAt = async () => (await visual.getAttribute('data-phase')) ?? '';
  expect(['morph', 'seal'], 'phase right after the commit event').toContain(await phaseAt());
  await page.locator('.capsule-status').screenshot({ path: `${OUT}/07-frame-1-morph.png` });

  // Frame 2 — mid morph: the star has scaled up and the halo has bloomed.
  await page.clock.runFor(180);
  expect(['morph', 'seal'], 'phase during the morph window').toContain(await phaseAt());
  await page.locator('.capsule-status').screenshot({ path: `${OUT}/08-frame-2-morph-peak.png` });

  // Frame 3 — Celestial Seal: the star contracts while the ring sweeps in.
  await page.clock.runFor(260);
  expect(['seal', 'confirmed'], 'phase during the seal window').toContain(await phaseAt());
  await page.locator('.capsule-status').screenshot({ path: `${OUT}/09-frame-3-seal.png` });

  // Frame 4 — steady Confirmed state (no looping pulse).
  await page.clock.runFor(400);
  await expect(visual).toHaveAttribute('data-phase', 'confirmed');
  await expect(capsule).toContainText(`今日已報備 · ${REPORTED_TIME}`);
  await expect(visual).toHaveAttribute('data-confirming', 'false');
  await page.locator('.capsule-status').screenshot({ path: `${OUT}/10-frame-4-confirmed.png` });
});
