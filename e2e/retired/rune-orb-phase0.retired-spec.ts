import { expect, test, type Page } from '@playwright/test';

async function unlock(page: Page) {
  await page.addInitScript(() => {
    window.addEventListener('unhandledrejection', event => console.error('unhandledrejection', String(event.reason)));
    sessionStorage.setItem('lunartide_auth_unlocked', 'true');
    sessionStorage.setItem('lunartide_session', 'true');
    localStorage.setItem('lunartide_update_seen_version_v1', '2026.06.15');
    if (!localStorage.getItem('lunartide_data')) localStorage.setItem('lunartide_data', JSON.stringify({ state: { auth: { authEnabled: false, isUnlocked: true }, conversations: [], providers: [], aiRoles: {} }, version: 2 }));
  });
}

function collectErrors(page: Page) {
  const errors: string[] = [];
  page.on('console', message => { if (message.type() === 'error') errors.push(`console:${message.text()}`); });
  page.on('pageerror', error => errors.push(`pageerror:${error.message}`));
  return errors;
}

test('desktop Rune Orb expands, dispatches, drags, snaps and restores', async ({ page }) => {
  const errors = collectErrors(page);
  await page.setViewportSize({ width: 1440, height: 900 });
  await unlock(page);
  await page.goto('/');
  await page.waitForSelector('#pre-splash', { state: 'detached' });
  const orb = page.locator('.rune-orb');
  await expect(orb).toBeVisible();
  await expect(page.getByTestId('rune-orb-host')).toHaveAttribute('data-edge', 'right');

  const collision = await page.getByTestId('rune-orb-host').evaluate(element => {
    const rect = element.getBoundingClientRect();
    const dock = document.querySelector('.mobile-tab-bar')?.getBoundingClientRect();
    const pet = document.querySelector('.companion-pet')?.getBoundingClientRect();
    const hit = (other?: DOMRect) => Boolean(other && rect.right > other.left && rect.left < other.right && rect.bottom > other.top && rect.top < other.bottom);
    return { dock: hit(dock), pet: hit(pet), inside: rect.left >= 0 && rect.top >= 0 && rect.right <= innerWidth && rect.bottom <= innerHeight };
  });
  expect(collision).toEqual({ dock: false, pet: false, inside: true });

  await orb.click();
  const menu = page.getByRole('menu', { name: 'Rune 快捷工具' });
  await expect(menu.getByRole('menuitem')).toHaveCount(5);
  await expect(menu.getByRole('menuitem').allTextContents()).resolves.toEqual(['搜尋', '外觀', 'Rune', '快捷操作', '應用']);
  await page.screenshot({ path: 'test-results/rune-orb-phase0-desktop.png', fullPage: true });
  await menu.getByRole('menuitem', { name: '開啟搜尋' }).click();
  await expect(page).toHaveURL(/\/chat\?utility=search/);
  await expect(page.locator('.conv-search-input')).toBeVisible();

  const orbAfterRoute = page.locator('.rune-orb');
  const before = await orbAfterRoute.boundingBox();
  expect(before).not.toBeNull();
  await orbAfterRoute.hover();
  await page.mouse.down();
  await page.mouse.move(120, 360, { steps: 12 });
  await page.mouse.up();
  await expect(page.getByTestId('rune-orb-host')).toHaveAttribute('data-edge', 'left');
  const persisted = await page.evaluate(() => JSON.parse(localStorage.getItem('lunartide-rune-orb-position-v1') || 'null'));
  expect(persisted.edge).toBe('left');
  expect(persisted.normalizedY).toBeGreaterThanOrEqual(0);
  expect(persisted.normalizedY).toBeLessThanOrEqual(1);
  await page.reload();
  await expect(page.getByTestId('rune-orb-host')).toHaveAttribute('data-edge', 'left');
  const normalizedBeforeResize = await page.getByTestId('rune-orb-host').getAttribute('data-normalized-y');
  await page.setViewportSize({ width: 1100, height: 700 });
  await expect(page.getByTestId('rune-orb-host')).toHaveAttribute('data-normalized-y', normalizedBeforeResize!);

  await page.evaluate(() => {
    const dialog = document.createElement('div');
    dialog.id = 'orb-test-dialog'; dialog.setAttribute('role', 'dialog'); dialog.setAttribute('aria-modal', 'true'); dialog.textContent = '測試 Dialog'; document.body.append(dialog);
  });
  await expect(page.getByTestId('rune-orb-host')).toHaveCount(0);
  await page.evaluate(() => document.getElementById('orb-test-dialog')?.remove());
  await expect(page.getByTestId('rune-orb-host')).toBeVisible();
  await page.evaluate(() => {
    const popover = document.createElement('div');
    popover.id = 'orb-test-popover'; popover.className = 'msg-popover-overlay'; document.body.append(popover);
  });
  await expect(page.getByTestId('rune-orb-host')).toHaveCount(0);
  await page.evaluate(() => document.getElementById('orb-test-popover')?.remove());
  await expect(page.getByTestId('rune-orb-host')).toBeVisible();
  expect(errors).toEqual([]);
});

test('keyboard and reduced motion contracts remain usable', async ({ page }) => {
  const errors = collectErrors(page);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.setViewportSize({ width: 1440, height: 900 });
  await unlock(page);
  await page.goto('/');
  await page.waitForSelector('#pre-splash', { state: 'detached' });
  const orb = page.locator('.rune-orb');
  await orb.focus();
  await page.keyboard.press('Enter');
  const menu = page.getByRole('menu', { name: 'Rune 快捷工具' });
  await expect(menu).toBeVisible();
  await page.keyboard.press('ArrowDown');
  await expect(menu.getByRole('menuitem').first()).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(menu).toHaveCount(0);
  await expect(orb).toBeFocused();
  expect(await orb.evaluate(element => getComputedStyle(element.querySelector('.rune-orb__avatar')!).transitionDuration)).toBe('0s');
  expect(errors).toEqual([]);
});

test('390px hides permanent orb and reuses registry in a bottom sheet', async ({ page }) => {
  const errors = collectErrors(page);
  await page.setViewportSize({ width: 390, height: 844 });
  await unlock(page);
  await page.goto('/');
  await page.waitForSelector('#pre-splash', { state: 'detached' });
  await expect(page.getByTestId('rune-orb-host')).toHaveCount(0);
  const trigger = page.getByRole('button', { name: '開啟 Rune 快捷工具' });
  await expect(trigger).toBeVisible();
  await trigger.click();
  const sheet = page.getByRole('dialog', { name: 'Rune 快捷工具' });
  await expect(sheet.getByRole('menuitem')).toHaveCount(5);
  await expect(sheet.getByRole('menuitem').allTextContents()).resolves.toEqual(['搜尋', '外觀', 'Rune', '快捷操作', '應用']);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await expect(page.locator('.mobile-tab-bar')).toBeVisible();
  await page.screenshot({ path: 'test-results/rune-orb-phase0-mobile.png', fullPage: true });
  expect(errors).toEqual([]);
});
