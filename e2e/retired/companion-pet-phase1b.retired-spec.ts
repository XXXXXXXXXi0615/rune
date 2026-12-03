import { test, expect, type Page } from '@playwright/test';

async function seed(page: Page) {
  await page.addInitScript(() => {
    sessionStorage.setItem('lunartide_session', 'true');
    sessionStorage.setItem('lunartide_auth_unlocked', 'true');
    localStorage.setItem('lunartide_update_seen_version_v1', '2026.06.15');
    localStorage.setItem('lunartide_data', JSON.stringify({ state: {
      auth: { authEnabled: false, username: '', passwordHash: '', isUnlocked: false },
      profile: { displayName: '測試使用者', avatarInitial: '測', avatarColor: 'user' },
      memoryEntries: [], activityLogs: [], subscriptions: [], agentTools: [], chatContacts: [], providers: [], conversations: [], messages: [], aiPrompting: { worldBookEntries: [] },
    }, version: 0 }));
  });
}

function errors(page: Page) {
  const consoleErrors: string[] = []; const pageErrors: string[] = []; const unhandledRejections: string[] = [];
  page.on('console', (message) => { if (message.type() === 'error') (message.text().includes('[unhandledrejection]') ? unhandledRejections : consoleErrors).push(message.text()); });
  page.on('pageerror', (error) => pageErrors.push(error.message));
  return { consoleErrors, pageErrors, unhandledRejections };
}

async function ready(page: Page, path = '/') {
  await page.goto(path, { waitUntil: 'commit' });
  await expect(page.locator('html')).toHaveAttribute('data-shell-ready', 'true', { timeout: 15_000 });
}

async function spaNavigate(page: Page, path: string) {
  await page.evaluate((next) => { history.pushState({}, '', next); dispatchEvent(new PopStateEvent('popstate')); }, path);
  await expect(page).toHaveURL(new RegExp(path.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')));
}

test.beforeEach(async ({ page }) => { await seed(page); await page.emulateMedia({ reducedMotion: 'no-preference' }); });

test('desktop canonical host survives routes, persists position, and honors manual expression', async ({ page }) => {
  const runtimeErrors = errors(page);
  await page.setViewportSize({ width: 1440, height: 900 }); await ready(page);
  const host = page.getByTestId('companion-pet-host'); const pet = page.getByRole('button', { name: '月潮陪伴寵物' });
  await expect(host).toHaveCount(1); await expect(pet).toBeVisible();

  await spaNavigate(page, '/calendar');
  const start = await pet.boundingBox();
  await page.mouse.move(start!.x + 30, start!.y + 30); await page.mouse.down(); await page.mouse.move(1000, 300, { steps: 10 }); await page.mouse.up();
  await page.waitForTimeout(300);
  const moved = await pet.boundingBox(); expect(Math.abs(moved!.x - start!.x)).toBeGreaterThan(30);

  for (const [path, context] of [['/forum/profile', 'forum'], ['/calendar', 'calendar'], ['/chat', 'chat'], ['/', 'home']] as const) {
    await spaNavigate(page, path); await expect(host).toHaveAttribute('data-route-context', context); await expect(pet).toBeVisible();
    const current = await pet.boundingBox(); expect(current).not.toBeNull();
  }

  await pet.click({ button: 'right' });
  const palette = page.getByRole('menu', { name: '寵物表情與控制' }); await expect(palette).toBeVisible();
  await page.screenshot({ path: 'artifacts/companion-pet-phase1b-desktop-palette.png' });
  await palette.getByRole('menuitemradio', { name: '揮手' }).click(); await expect(pet).toHaveAttribute('data-expression', 'waving');
  await page.waitForTimeout(3200); await expect(pet).toHaveAttribute('data-expression', 'waving');
  await palette.getByRole('menuitemradio', { name: '自動' }).click(); await expect(pet).toHaveAttribute('data-expression', 'idle');
  await page.keyboard.press('Escape'); await expect(palette).toHaveCount(0); await expect(pet).toBeFocused();

  await pet.click(); await expect(pet.getByRole('status')).toBeVisible(); await page.locator('main').click({ position: { x: 20, y: 20 } }); await expect(pet.getByRole('status')).toHaveCount(0);
  await page.reload({ waitUntil: 'commit' }); await expect(page.locator('html')).toHaveAttribute('data-shell-ready', 'true');
  const reloaded = await page.getByRole('button', { name: '月潮陪伴寵物' }).boundingBox(); expect(reloaded).not.toBeNull();
  const persistedPosition = await page.evaluate(() => JSON.parse(localStorage.getItem('lunartide-companion-pet-v1') || '{}')?.state?.preferences?.position?.desktop);
  expect(persistedPosition).not.toEqual({ x: .94, y: .78 });
  await page.getByRole('button', { name: '月潮陪伴寵物' }).click();
  await host.screenshot({ path: 'artifacts/companion-pet-phase1b-desktop.png' });
  expect(runtimeErrors.consoleErrors).toEqual([]); expect(runtimeErrors.pageErrors).toEqual([]); expect(runtimeErrors.unhandledRejections).toEqual([]);
});

test('390px long press holds the pet while context menu, drag, and short tap stay distinct', async ({ page }) => {
  const runtimeErrors = errors(page);
  await page.setViewportSize({ width: 390, height: 844 }); await ready(page);
  const host = page.getByTestId('companion-pet-host'); const pet = page.getByRole('button', { name: '月潮陪伴寵物' });
  await expect(host).toHaveAttribute('data-breakpoint', 'mobile');
  const initial = await pet.boundingBox(); expect(initial!.width).toBeLessThanOrEqual(72);

  await page.mouse.move(initial!.x + 25, initial!.y + 25); await page.mouse.down(); await page.waitForTimeout(560); await page.mouse.up();
  await expect(pet).toHaveAttribute('data-clawd-interaction', 'none');
  await pet.click({ button: 'right' });
  const sheet = page.getByRole('dialog', { name: '寵物表情與控制' }); await expect(sheet).toBeVisible();
  await page.screenshot({ path: 'artifacts/companion-pet-phase1b-mobile-palette.png' });
  await sheet.getByRole('button', { name: '關閉表情面板' }).click();

  const beforeDrag = await pet.boundingBox(); await page.mouse.move(beforeDrag!.x + 20, beforeDrag!.y + 20); await page.mouse.down(); await page.mouse.move(145, 360, { steps: 8 }); await page.mouse.up();
  await expect(sheet).toHaveCount(0); const afterDrag = await pet.boundingBox(); expect(Math.abs(afterDrag!.x - beforeDrag!.x)).toBeGreaterThan(20);
  await pet.click(); await expect(pet.getByRole('status')).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
  await host.screenshot({ path: 'artifacts/companion-pet-phase1b-mobile.png' });
  expect(runtimeErrors.consoleErrors).toEqual([]); expect(runtimeErrors.pageErrors).toEqual([]); expect(runtimeErrors.unhandledRejections).toEqual([]);
});

test('call suppression restores without mutating preferences', async ({ page }) => {
  await page.setViewportSize({ width: 1200, height: 800 }); await ready(page);
  const pet = page.getByRole('button', { name: '月潮陪伴寵物' }); await expect(pet).toBeVisible();
  const before = await page.evaluate(() => localStorage.getItem('lunartide-companion-pet-v1'));
  await spaNavigate(page, '/call'); await expect(pet).toHaveCount(0);
  await spaNavigate(page, '/'); await expect(pet).toBeVisible();
  const after = await page.evaluate(() => localStorage.getItem('lunartide-companion-pet-v1')); expect(after).toBe(before);
});

test('Daily Check-in acts as context adapter and triggers the shared success expression', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 }); await ready(page);
  const widget = page.locator('[data-widget-id="home-checkin"]'); await widget.click();
  const host = page.getByTestId('companion-pet-host'); const pet = page.getByRole('button', { name: '月潮陪伴寵物' });
  await expect(host).toHaveAttribute('data-route-context', 'checkin');
  await widget.getByRole('button', { name: '留下今日潮印', exact: true }).click();
  await expect(pet).toHaveAttribute('data-expression', 'jumping');
  await expect(pet).toHaveAttribute('data-expression', 'review', { timeout: 3_000 });
});

test('migrates the Phase 1A normalized position without deleting legacy data', async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.removeItem('lunartide-companion-pet-v1');
    localStorage.setItem('lunartide-checkin-pet-v1', JSON.stringify({ state: { position: { x: .31, y: .27 } }, version: 0 }));
  });
  await page.setViewportSize({ width: 1440, height: 900 }); await ready(page);
  const pet = await page.getByRole('button', { name: '月潮陪伴寵物' }).boundingBox();
  expect(pet).not.toBeNull();
  expect(await page.evaluate(() => localStorage.getItem('lunartide-checkin-pet-v1'))).not.toBeNull();
  const migrated = await page.evaluate(() => JSON.parse(localStorage.getItem('lunartide-companion-pet-v1') || '{}'));
  expect(migrated.state.preferences.position.desktop).toEqual({ x: .31, y: .27 });
});

test('rapid route switch, drag, and palette stress keeps one host and no runtime errors', async ({ page }) => {
  const runtimeErrors = errors(page); await page.setViewportSize({ width: 1280, height: 800 }); await ready(page);
  for (let index = 0; index < 8; index++) {
    await spaNavigate(page, index % 2 ? '/calendar' : '/forum/profile');
    const pet = page.getByRole('button', { name: '月潮陪伴寵物' }); const box = await pet.boundingBox();
    await page.mouse.move(box!.x + 20, box!.y + 20); await page.mouse.down(); await page.mouse.move(700 + index * 5, 450, { steps: 2 }); await page.mouse.up();
    await pet.click({ button: 'right' }); await expect(page.getByRole('menu', { name: '寵物表情與控制' })).toBeVisible(); await page.keyboard.press('Escape');
    await expect(page.getByTestId('companion-pet-host')).toHaveCount(1);
  }
  expect(runtimeErrors.consoleErrors.filter((message) => message.includes('Maximum update depth'))).toEqual([]);
  expect(runtimeErrors.consoleErrors).toEqual([]); expect(runtimeErrors.pageErrors).toEqual([]); expect(runtimeErrors.unhandledRejections).toEqual([]);
});
