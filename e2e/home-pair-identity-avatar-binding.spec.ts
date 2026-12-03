/**
 * Home Pair Identity — avatar binding closure.
 *
 *  A. pair slots bind canonical Agent and User identity owners
 *  B. Rune Launcher owns the canonical Rune visual outside the pair
 *  C. exactly one pair and one launcher; connection glyph unchanged
 *  D. responsive × theme matrix (360 / 390 / 430 / 1440, light + dark)
 *  E. console.error / pageerror = 0
 */
import { expect, type Page } from '@playwright/test';
import { test, seedHeader, openHeader } from './helpers/headerClosure';

const CANONICAL_RUNE_AVATAR = '/branding/rune/rune-orb-neutral.png';
const CONNECTION_GLYPH_D = 'M1 6c2.2-3 4.4-3 6.6 0s4.4 3 6.6 0 4.4-3 6.6 0 4.4 3 6.2 0';

/** Seed an unlocked profile with NO custom avatar (the canonical-source case). */
const seedUnlockedProfile = seedHeader;
const openHome = openHeader;

const readSlots = (page: Page) => page.evaluate(() => {
  const slot = (sel: string) => {
    const host = document.querySelector(sel);
    if (!host) return null;
    const img = host.querySelector('img');
    const svg = host.querySelector('svg');
    const letter = host.querySelector('.capsule-avatar__initial');
    return {
      hasImg: Boolean(img),
      src: img?.getAttribute('src') ?? null,
      loaded: img ? img.complete && img.naturalWidth > 0 : null,
      isCanonical: img?.classList.contains('capsule-avatar__canonical') ?? null,
      hasSphere: Boolean(svg),
      letter: letter?.textContent ?? null,
    };
  };
  const capsule = document.querySelector('[data-testid="pair-identity-capsule"]');
  return {
    left: slot('[data-testid="agent-avatar-button"]'),
    rune: slot('[data-testid="route-status-island"]'),
    right: slot('[data-testid="user-avatar"]'),
    avatarSlots: capsule?.querySelectorAll('.pair-identity-capsule__avatar').length ?? 0,
    glyphD: capsule?.querySelector('.pair-identity-capsule__link svg path')?.getAttribute('d') ?? null,
    capsuleCount: document.querySelectorAll('[data-testid="pair-identity-capsule"]').length,
    overflowX: document.documentElement.scrollWidth - window.innerWidth,
  };
});

test('A — pair slots bind Agent and User identity owners', async ({ page }) => {
  await seedUnlockedProfile(page);
  await openHome(page);
  const m = await readSlots(page);

  /* left = canonical Agent identity (initial when no image is uploaded) */
  expect(m.left?.hasImg).toBe(false);
  expect(m.left?.letter).toBe('智');
  expect(m.left?.hasSphere).toBe(false);

  /* right = canonical user avatar (initial letter, since none is uploaded) */
  expect(m.right?.hasSphere).toBe(false);
  expect(m.right?.letter).toBe('S');
  expect(m.right?.hasImg).toBe(false);
});

test('B — Rune Launcher owns the canonical Rune visual outside the pair', async ({ page }) => {
  await seedUnlockedProfile(page);
  /* Serve a broken asset rather than aborting the request: WebKit does not
     reliably surface `route.abort()` as an <img> error. */
  await page.route('**/branding/rune/rune-orb-neutral.png', (route) => route.fulfill({
    status: 404,
    contentType: 'text/plain',
    body: 'missing',
  }));
  await openHome(page);
  await page.waitForTimeout(600);

  const m = await readSlots(page);
  expect(m.rune?.hasImg).toBe(false);
  expect(m.rune?.hasSphere).toBe(true);
  expect(m.left?.letter).toBe('智');
  expect(m.right?.hasSphere).toBe(false);
  expect(m.right?.letter).toBe('S');
});

test('C — one identity presentation, and the connection glyph is unchanged', async ({ page }) => {
  await seedUnlockedProfile(page);
  await openHome(page);
  const m = await readSlots(page);

  expect(m.capsuleCount).toBe(1);
  expect(m.avatarSlots).toBe(2);
  await expect(page.getByTestId('route-status-island')).toHaveCount(1);
  await expect(page.getByTestId('agent-avatar-button')).toHaveCount(1);
  expect(m.glyphD).toBe(CONNECTION_GLYPH_D);
});

test('D — responsive × theme matrix keeps the capsule intact', async ({ page }) => {
  const frames = [
    { width: 360, height: 800 },
    { width: 390, height: 844 },
    { width: 430, height: 932 },
    { width: 1024, height: 768 },
    { width: 1440, height: 900 },
  ];
  for (const theme of ['light', 'dark'] as const) {
    await page.emulateMedia({ colorScheme: theme });
    for (const frame of frames) {
      await page.setViewportSize(frame);
      await seedUnlockedProfile(page);
      await openHome(page);
      if (await page.locator('html').getAttribute('data-theme') !== theme) await page.locator('.home-theme-toggle').click();
      await expect(page.locator('html')).toHaveAttribute('data-theme', theme);
      const m = await readSlots(page);

      expect(m.overflowX, `${frame.width}x${frame.height} ${theme} overflow`).toBeLessThanOrEqual(0);
      expect(m.rune?.src, `${frame.width}x${frame.height} ${theme} rune avatar`).toBe(CANONICAL_RUNE_AVATAR);
      expect(m.left?.letter, `${frame.width}x${frame.height} ${theme} agent avatar`).toBe('智');
      expect(m.right?.letter, `${frame.width}x${frame.height} ${theme} user avatar`).toBe('S');
      expect(m.glyphD, `${frame.width}x${frame.height} ${theme} glyph`).toBe(CONNECTION_GLYPH_D);
    }
  }
});

test('E — console.error / pageerror = 0', async ({ page }) => {
  // The automatic Header audit records every application error and external failure.
  await seedUnlockedProfile(page);
  await openHome(page);
  /* exercise the binding across a resize, which re-renders both slots */
  await page.setViewportSize({ width: 390, height: 844 });
  await page.waitForTimeout(400);
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.waitForTimeout(400);

});
