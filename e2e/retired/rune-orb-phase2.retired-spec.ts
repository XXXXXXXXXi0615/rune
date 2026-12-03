import { expect, test, type Page } from '@playwright/test';
import { getMobileDockModules } from '../src/features/navigation/appModuleRegistry';

const EVIDENCE = 'docs/reports/evidence/rune-orb-phase2a-orbit';

async function unlock(page: Page) {
  await page.addInitScript(() => {
    sessionStorage.setItem('lunartide_auth_unlocked', 'true');
    sessionStorage.setItem('lunartide_session', 'true');
    localStorage.setItem('lunartide_update_seen_version_v1', '2026.06.15');
    if (!localStorage.getItem('lunartide_data')) {
      localStorage.setItem(
        'lunartide_data',
        JSON.stringify({
          state: { auth: { authEnabled: false, isUnlocked: true }, conversations: [], providers: [], aiRoles: {} },
          version: 2,
        }),
      );
    }
  });
}

async function ready(page: Page, width = 1440, height = 900) {
  // Block external Google Fonts so the dev HMR fontsheet does not stall
  // `page.goto`'s `load` event in offline / network-restricted test envs.
  await page.route('**/*', (route) => {
    const url = route.request().url();
    if (url.includes('fonts.googleapis.com') || url.includes('fonts.gstatic.com')) {
      return route.abort();
    }
    return route.continue();
  });
  await page.setViewportSize({ width, height });
  await unlock(page);
  await page.goto('/');
  await page.waitForSelector('#pre-splash', { state: 'detached' });
}

function collectErrors(page: Page) {
  const ENV_NOISE = /ERR_(CONNECTION_(CLOSED|RESET|REFUSED)|FAILED)|chrome-extension:\/\//;
  const errors: string[] = [];
  page.on('console', (m) => {
    if (m.type() !== 'error') return;
    if (ENV_NOISE.test(m.text())) return;
    errors.push(`console:${m.text()}`);
  });
  page.on('pageerror', (err) => errors.push(`pageerror:${err.message}`));
  return errors;
}

/**
 * Phase 2A regression — these invariants survived the radial orbit rebuild.
 * The old 5-utility menu and 10-app launcher panel were replaced by the
 * radial orbit (8 fixed slots) and are validated in
 * `rune-orb-phase2a-orbit.spec.ts`. This file owns the surrounding
 * structural invariants that should not change.
 */

test('Home keeps the four-item canonical Dock and has no in-page launcher', async ({ page }) => {
  const errors = collectErrors(page);
  await ready(page);
  await expect(page.locator('.home-app-launcher')).toHaveCount(0);
  await expect(page.getByRole('navigation', { name: '所有應用程式' })).toHaveCount(0);
  await expect(page.getByTestId('companion-board')).toBeVisible();
  expect(getMobileDockModules().map((module) => module.id)).toEqual(['home', 'chat', 'music', 'calendar']);
  await expect(page.locator('.mobile-tab-bar__item')).toHaveCount(4);
  expect(errors).toEqual([]);
});

test('desktop Orb collapses to just the main ball when not expanded', async ({ page }) => {
  const errors = collectErrors(page);
  await ready(page);
  await expect(page.getByTestId('rune-orb-host')).toBeVisible();
  // No menu and no slots in the collapsed state.
  await expect(page.getByRole('menu', { name: 'Rune 快捷工具' })).toHaveCount(0);
  await expect(page.locator('.rune-orb-slot')).toHaveCount(0);
  // The 8-slot orbit appears only after the main ball is tapped.
  await page.locator('.rune-orb').click();
  await page.waitForTimeout(280);
  await expect(page.locator('.rune-orb-slot')).toHaveCount(7);
  expect(errors).toEqual([]);
});

test('390px viewport does not mount the desktop orb; the mobile trigger opens the sheet', async ({ page }) => {
  const errors = collectErrors(page);
  await ready(page, 390, 844);
  await expect(page.locator('.home-app-launcher')).toHaveCount(0);
  await expect(page.getByTestId('rune-orb-host')).toHaveCount(0);
  await page.getByRole('button', { name: '開啟 Rune 快捷工具' }).click();
  const sheet = page.getByRole('dialog', { name: 'Rune 快捷工具' });
  await expect(sheet).toBeVisible();
  // Sheet hosts the same 8 orbit slots in a 4-col grid.
  await expect(sheet.locator('.rune-orb-slot')).toHaveCount(7);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  expect(errors).toEqual([]);
});

test('orbit slot route owners still navigate to canonical module routes', async ({ page }) => {
  const errors = collectErrors(page);
  await ready(page);
  const targets: Array<{ slot: number; route: RegExp }> = [
    { slot: 0, route: /\/chat(?:$|[?#/])/ },
    { slot: 1, route: /\/music(?:$|[?#/])/ },
    { slot: 2, route: /\/stash(?:$|[?#/])/ },
    { slot: 3, route: /\/calendar(?:$|[?#/])/ },
    { slot: 4, route: /\/settings(?:$|[?#/])/ },
    { slot: 5, route: /\/moonlex(?:$|[?#/])/ },
    { slot: 6, route: /\/tidewatch(?:$|[?#/])/ },
  ];
  for (const { slot, route } of targets) {
    await page.locator('.rune-orb').click();
    await page.waitForTimeout(220);
    await page.locator(`.rune-orb-slot[data-orbit-slot="${slot}"]`).click();
    await expect(page).toHaveURL(route);
    await expect(page.locator('.rune-orb-slot')).toHaveCount(0);
  }
  expect(errors).toEqual([]);
});
