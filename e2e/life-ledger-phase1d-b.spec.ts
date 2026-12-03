/**
 * Phase 1D-B — Canonical Writer → Life Ledger Read (post-MoonDiet retarget)
 *
 * The retired LifeLedgerPage surface is no longer routed: `/life-ledger` is a
 * legacy compatibility redirect to the canonical Calendar Life workspace
 * (`/calendar?view=life`). Since Phase D the Tide Ledger writer page is retired
 * too: `/ledger` is a compatibility redirect to Home. This spec keeps its
 * integration intent — the /objects writer page stays reachable, the Life Ledger
 * read surface resolves after visiting it, legacy redirect targets resolve
 * canonically, and the routes produce zero runtime errors.
 */
import { test, expect, type Page } from '@playwright/test';
import { unlockWithDefaults } from './helpers/unlock';

const BASE = 'http://localhost:5173';

async function boot(page: Page, path: string) {
  await unlockWithDefaults(page);
  await page.goto(`${BASE}${path}`);
  await expect(page.locator('#pre-splash')).toHaveCount(0, { timeout: 20_000 });
}

test.describe('Phase 1D-B: Canonical Writer → LifeLedger Read', () => {
  test('the retired finance writer page redirects Home and the read surface resolves', async ({ page }) => {
    // Phase D: the Tide Ledger shell is retired; /ledger is a compatibility redirect.
    await boot(page, '/ledger');
    expect(new URL(page.url()).pathname).toBe('/');

    await boot(page, '/life-ledger');
    await expect(page).toHaveURL(/\/calendar\?view=life$/);
    await expect(page.getByTestId('life-workspace')).toBeVisible();
  });

  test('item writer page stays reachable and the read surface resolves', async ({ page }) => {
    await boot(page, '/objects');
    expect(new URL(page.url()).pathname).toBe('/objects');

    await boot(page, '/life-ledger');
    await expect(page).toHaveURL(/\/calendar\?view=life$/);
    await expect(page.getByTestId('life-workspace')).toBeVisible();
  });

  test('the retired /ledger route redirects Home even with a returnTo param', async ({ page }) => {
    await boot(page, '/ledger?returnTo=/life-ledger');
    // Phase D: no shell renders, so the returnTo back button no longer exists.
    await expect(page.getByTestId('tide-ledger-shell')).toHaveCount(0);
    await expect(page).toHaveURL(/\/$/);
  });

  test('Life Ledger read surface resolves on the canonical Calendar Life workspace', async ({ page }) => {
    await boot(page, '/life-ledger');
    await expect(page).toHaveURL(/\/calendar\?view=life$/);
    await expect(page.getByTestId('life-workspace')).toBeVisible();
  });

  test('zero runtime errors on writer pages', async ({ page }) => {
    const errors: string[] = [];
    page.on('pageerror', (err) => errors.push(err.message));

    for (const url of ['/ledger', '/objects', '/life-ledger']) {
      await boot(page, url);
    }

    const criticalErrors = errors.filter((e) =>
      !e.includes('ResizeObserver') &&
      !e.includes('favicon') &&
      !e.includes('WebSocket') &&
      !e.includes('Failed to fetch') &&
      !e.includes('NetworkError'),
    );
    expect(criticalErrors).toEqual([]);
  });
});
