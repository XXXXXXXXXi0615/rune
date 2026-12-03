import { expect, test, type Page } from '@playwright/test';

/**
 * Login layout — fixed panel contract (Owner phase 2026-11-29).
 *
 * The panel is no longer draggable: no handle, no reset, no keyboard movement.
 * Desktop: right column, vertically centred. Mobile: below the artwork, inside
 * the existing scrollport. Auth / Entry Challenge / Reception are unchanged.
 */

const LEGACY_HASH = '7a37a86203ff85b19476f7d052349e1d57e50bded313cccdea99b9601e1ace5d';

async function seed(page: Page, theme: 'light' | 'dark' = 'dark') {
  await page.addInitScript(({ hash, theme: t }) => {
    if (sessionStorage.getItem('__layout_seeded')) return;
    sessionStorage.setItem('__layout_seeded', '1');
    localStorage.clear();
    localStorage.setItem('lunartide_update_seen_version_v1', '2026.06.15');
    localStorage.setItem('lunartide_data', JSON.stringify({
      state: {
        theme: t,
        auth: { authEnabled: true, onboardingComplete: true, username: 'QA', passwordHash: hash, isUnlocked: false },
      },
      version: 3,
    }));
  }, { hash: LEGACY_HASH, theme });
}

async function open(page: Page, width = 1440, height = 900) {
  await page.setViewportSize({ width, height });
  await seed(page);
  await page.goto('/login');
  await expect(page.locator('#pre-splash')).toHaveCount(0, { timeout: 20_000 });
  await expect(page.getByTestId('rune-login-gate')).toBeVisible();
}

async function dragPanel(page: Page, dx: number, dy: number) {
  const panel = page.locator('.rlg-panel');
  const box = (await panel.boundingBox())!;
  await page.mouse.move(box.x + box.width / 2, box.y + 12);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width / 2 + dx, box.y + 12 + dy, { steps: 8 });
  await page.mouse.up();
  return box;
}

test('desktop: the panel is fixed on the right, vertically centred, and cannot be dragged', async ({ page }) => {
  await open(page);
  const panel = page.locator('.rlg-panel');
  const box = (await panel.boundingBox())!;
  expect(box.x).toBeGreaterThan(720);
  expect(Math.abs((box.y + box.height / 2) - 450)).toBeLessThan(12);

  const before = await dragPanel(page, -220, 120);
  const after = (await panel.boundingBox())!;
  expect(Math.abs(after.x - before.x)).toBeLessThan(1);
  expect(Math.abs(after.y - before.y)).toBeLessThan(1);

  await expect(page.getByTestId('rune-name-input')).toBeVisible();
  await page.getByTestId('rune-name-input').fill('Shuri');
  await page.getByTestId('rune-access-input').fill('drag-does-not-submit');
  await expect(page.getByTestId('rune-login-gate')).toHaveAttribute('data-rune-gate-state', 'returning');
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(1440);
  await expect(page.getByTestId('login-pet-trigger')).toBeVisible();
});

test('no drag affordance or drag state exists anywhere on the panel', async ({ page }) => {
  await open(page);
  await expect(page.getByTestId('rune-login-drag-controls')).toHaveCount(0);
  await expect(page.getByTestId('rune-login-drag-handle')).toHaveCount(0);
  await expect(page.getByTestId('rune-login-drag-reset')).toHaveCount(0);
  await expect(page.locator('.rlg-drag-handle')).toHaveCount(0);
  await expect(page.locator('.rlg-panel')).not.toHaveAttribute('data-drag-enabled', /.+/);
  await expect(page.locator('.rlg-panel')).not.toHaveAttribute('data-dragging', /.+/);
  const style = await page.locator('.rlg-panel').evaluate((n) => ({
    translate: getComputedStyle(n).translate,
    styleAttr: n.getAttribute('style') ?? '',
  }));
  expect(style.translate === 'none' || style.translate === '0px').toBe(true);
  expect(style.styleAttr).not.toContain('translate');
});

for (const viewport of [
  { width: 320, height: 720 },
  { width: 360, height: 800 },
  { width: 390, height: 844 },
  { width: 430, height: 932 },
  { width: 390, height: 500 },
]) {
  test(`${viewport.width}x${viewport.height}: responsive fixed panel keeps the form operable`, async ({ page }) => {
    await open(page, viewport.width, viewport.height);
    const panel = page.locator('.rlg-panel');
    const box = (await panel.boundingBox())!;
    expect(box.x).toBeGreaterThanOrEqual(0);
    expect(box.x + box.width).toBeLessThanOrEqual(viewport.width + 1);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(1);
    await expect(page.getByTestId('rune-name-input')).toBeEditable();
    await expect(page.getByTestId('rune-access-input')).toBeEditable();
    await expect(page.getByTestId('guest-lounge-trigger')).toBeVisible();
    expect(await page.getByTestId('rune-login-drag-controls').count()).toBe(0);
    if (viewport.height >= 840) expect(box.y).toBeGreaterThan(viewport.height * 0.45);
    const cta = page.getByTestId('rune-enter');
    await cta.scrollIntoViewIfNeeded();
    await expect(cta).toBeInViewport();
  });
}

test('Entry Ritual and Reception keep the panel fixed and the form untouched', async ({ page }) => {
  await open(page);
  const panel = page.locator('.rlg-panel');
  const before = (await panel.boundingBox())!;
  await page.getByTestId('rune-access-input').fill('not-the-real-key');
  await page.getByTestId('rune-enter').click();
  await expect(panel).toHaveClass(/has-entry-challenge/);
  const during = (await panel.boundingBox())!;
  expect(Math.abs(during.x - before.x)).toBeLessThan(1);
  await page.getByRole('button', { name: '返回登入' }).click();
  await expect(panel).not.toHaveClass(/has-entry-challenge/);
  await page.getByTestId('guest-lounge-trigger').click();
  await expect(page.getByTestId('login-message-board')).toBeVisible();
  const reception = (await panel.boundingBox())!;
  expect(Math.abs(reception.x - before.x)).toBeLessThan(1);
  await page.getByRole('button', { name: '關閉留言板' }).click();
});

test('reduced motion keeps the fixed panel and the wallpaper toggle contract', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await open(page);
  const transition = await page.locator('[data-testid="login-wallpaper-light"]').evaluate((n) => getComputedStyle(n).transitionDuration);
  expect(Number.parseFloat(transition)).toBe(0);
  const before = (await page.locator('.rlg-panel').boundingBox())!;
  await dragPanel(page, -120, 90);
  const after = (await page.locator('.rlg-panel').boundingBox())!;
  expect(Math.abs(after.x - before.x)).toBeLessThan(1);
  await page.getByTestId('rune-login-theme-toggle').click();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
  await expect(page.getByTestId('login-wallpaper-light')).toBeVisible();
});
