import { expect, test, type Page } from '@playwright/test';

async function seed(page: Page) {
  await page.addInitScript(() => {
    sessionStorage.setItem('lunartide_session', 'true');
    sessionStorage.setItem('lunartide_auth_unlocked', 'true');
    localStorage.setItem('lunartide_update_seen_version_v1', '2026.06.15');
    localStorage.setItem('lunartide_data', JSON.stringify({ state: { auth: { authEnabled: false }, profile: { displayName: 'logos QA' }, memoryEntries: [], activityLogs: [], subscriptions: [], agentTools: [], chatContacts: [], providers: [], conversations: [], messages: [], aiPrompting: { worldBookEntries: [] } }, version: 0 }));
  });
}

async function ready(page: Page, path = '/') {
  await page.goto(path, { waitUntil: 'commit' });
  await expect(page.locator('html')).toHaveAttribute('data-shell-ready', 'true', { timeout: 15_000 });
}

async function seedCompanion(page: Page, selectedPetPackId: 'clawd' | 'logos', overrides: Record<string, unknown> = {}) {
  await page.addInitScript(({ packId, values }) => {
    if (sessionStorage.getItem('__logos_companion_seeded')) return;
    localStorage.setItem('lunartide-companion-pet-v1', JSON.stringify({ state: { preferences: { version: 4, selectedPetPackId: packId, ...values } }, version: 4 }));
    sessionStorage.setItem('__logos_companion_seeded', 'true');
  }, { packId: selectedPetPackId, values: overrides });
}

test.beforeEach(async ({ page }) => seed(page));

test('existing user defaults to CLAWD; Settings exposes exactly CLAWD and logos', async ({ page }) => {
  await ready(page, '/settings/companion');
  const host = page.getByTestId('companion-pet-host');
  await expect(host).toHaveCount(1);
  await expect(host).toHaveAttribute('data-pet-pack', 'clawd');
  const selector = page.getByRole('radiogroup', { name: '桌寵角色' });
  await expect(selector.getByRole('radio')).toHaveCount(2);
  await expect(selector.getByRole('radio', { name: 'CLAWD' })).toBeVisible();
  await expect(selector.getByRole('radio', { name: 'logos' })).toBeVisible();
  await expect(page.getByTestId('clawd-preview-well').locator('[data-testid="companion-pet-host"]')).toHaveCount(0);
});

test('selecting logos updates one host and reload persists without changing geometry preferences', async ({ page }) => {
  await seedCompanion(page, 'clawd', { scale: 1.2, position: { desktop: { x: .35, y: .42 } }, presentationMode: { desktop: 'mini-left' }, miniOffset: { desktop: .4 } });
  await ready(page, '/settings/companion');
  const host = page.getByTestId('companion-pet-host');
  await page.getByRole('radio', { name: 'logos' }).click();
  await expect(host).toHaveAttribute('data-pet-pack', 'logos');
  await expect(host).toHaveAttribute('data-clawd-asset-id', 'logos-idle');
  await expect(host.locator('[data-companion-rendered-asset="logos-idle"]')).toBeVisible();
  const before = await page.evaluate(() => JSON.parse(localStorage.getItem('lunartide-companion-pet-v1')!).state.preferences);
  await page.reload();
  await expect(page.locator('html')).toHaveAttribute('data-shell-ready', 'true');
  await expect(page.getByTestId('companion-pet-host')).toHaveAttribute('data-pet-pack', 'logos');
  const after = await page.evaluate(() => JSON.parse(localStorage.getItem('lunartide-companion-pet-v1')!).state.preferences);
  expect(after.scale).toBe(before.scale);
  expect(after.position.desktop).toEqual(before.position.desktop);
  expect(after.presentationMode.desktop).toBe(before.presentationMode.desktop);
});

test('logos runtime failure and deterministic fallback never render CLAWD artwork', async ({ page }) => {
  await seedCompanion(page, 'logos');
  await ready(page);
  const host = page.getByTestId('companion-pet-host');
  await page.evaluate(async () => {
    const mod = await import('/src/features/agentActivity/agentActivityState.ts');
    mod.emitAgentActivity({ type: 'request_started', requestId: 'logos-error', at: 1 } as never);
    mod.emitAgentActivity({ type: 'request_failed', requestId: 'logos-error', at: 2 } as never);
  });
  await expect(host).toHaveAttribute('data-clawd-asset-id', 'logos-failed');
  await expect(host.locator('.companion-sprite>img')).toHaveAttribute('src', /assets\/companion-pets\/logos\/spritesheet\.webp/);
  await expect(host.locator('img[src*="vendor/clawd-pet"]')).toHaveCount(0);
});

test('logos drag direction uses existing movement signal', async ({ page }) => {
  await seedCompanion(page, 'logos');
  await ready(page);
  const pet = page.getByRole('button', { name: /月潮陪伴寵物/ });
  const box = await pet.boundingBox();
  if (!box) throw new Error('missing pet');
  await page.mouse.move(box.x + 30, box.y + 30);
  await page.mouse.down();
  await page.mouse.move(box.x - 30, box.y + 30, { steps: 3 });
  await expect(page.getByTestId('companion-pet-host')).toHaveAttribute('data-clawd-asset-id', 'logos-running-left');
  await page.mouse.move(box.x + 60, box.y + 30, { steps: 4 });
  await expect(page.getByTestId('companion-pet-host')).toHaveAttribute('data-clawd-asset-id', 'logos-running-right');
  await page.mouse.up();
});

test('logos quick palette is pack-specific and manual preview restores current semantics', async ({ page }) => {
  await seedCompanion(page, 'logos');
  await ready(page);
  const host = page.getByTestId('companion-pet-host');
  await page.getByRole('button', { name: '月潮陪伴寵物' }).click({ button: 'right' });
  const palette = page.locator('[data-companion-palette]');
  await expect(palette).toHaveAttribute('data-pet-pack', 'logos');
  await expect(palette.getByRole('menuitemradio')).toHaveCount(6);
  await expect(palette).toContainText('揮手');
  await expect(palette).not.toContainText('生氣');
  await palette.getByRole('menuitemradio', { name: '揮手，暫時預覽' }).click();
  await expect(host).toHaveAttribute('data-clawd-asset-id', 'logos-waving');
  await page.waitForTimeout(2800);
  await expect(host).toHaveAttribute('data-clawd-asset-id', 'logos-idle');
});

test('SPA route changes keep logos and do not remount the single global host', async ({ page }) => {
  await ready(page, '/settings/companion');
  await page.getByRole('radio', { name: 'logos' }).click();
  await page.evaluate(() => { (window as Window & { __companionHostNode?: Element }).__companionHostNode = document.querySelector('[data-testid="companion-pet-host"]') ?? undefined; });
  for (const path of ['/', '/chat', '/calendar', '/settings/companion', '/']) {
    await page.evaluate((nextPath) => { history.pushState({}, '', nextPath); window.dispatchEvent(new PopStateEvent('popstate')); }, path);
    await expect(page.locator('html')).toHaveAttribute('data-shell-ready', 'true');
    await expect(page.getByTestId('companion-pet-host')).toHaveCount(1);
    await expect(page.getByTestId('companion-pet-host')).toHaveAttribute('data-pet-pack', 'logos');
    expect(await page.evaluate(() => (window as Window & { __companionHostNode?: Element }).__companionHostNode === document.querySelector('[data-testid="companion-pet-host"]'))).toBe(true);
  }
});

test('Reduced Motion freezes logos sprite without switching packs', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await seedCompanion(page, 'logos');
  await ready(page);
  const host = page.getByTestId('companion-pet-host');
  await expect(host).toHaveAttribute('data-pet-pack', 'logos');
  const sprite = host.locator('.companion-sprite');
  await expect(sprite).toHaveClass(/is-frozen/);
  expect(await sprite.locator('img').evaluate((node) => getComputedStyle(node).animationName)).toBe('none');
  await expect(host.locator('img[src*="vendor/clawd-pet"]')).toHaveCount(0);
});

test('390px logos, selector and palette stay inside viewport and runtime is clean', async ({ page }) => {
  const consoleErrors: string[] = [];
  const pageErrors: string[] = [];
  page.on('console', (message) => { if (message.type() === 'error') consoleErrors.push(message.text()); });
  page.on('pageerror', (error) => pageErrors.push(error.message));
  await page.addInitScript(() => {
    (window as Window & { __logosUnhandled?: string[] }).__logosUnhandled = [];
    window.addEventListener('unhandledrejection', (event) => (window as Window & { __logosUnhandled: string[] }).__logosUnhandled.push(String(event.reason)));
  });
  await page.setViewportSize({ width: 390, height: 844 });
  await ready(page, '/settings/companion');
  await page.getByRole('radio', { name: 'logos' }).click();
  await page.getByRole('button', { name: '月潮陪伴寵物' }).click({ button: 'right' });
  const box = await page.locator('[data-companion-palette]').boundingBox();
  expect(box).not.toBeNull();
  expect(box!.x).toBeGreaterThanOrEqual(11);
  expect(box!.x + box!.width).toBeLessThanOrEqual(379);
  expect(box!.y + box!.height).toBeLessThanOrEqual(756);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  expect(consoleErrors).toEqual([]);
  expect(pageErrors).toEqual([]);
  expect(await page.evaluate(() => (window as Window & { __logosUnhandled?: string[] }).__logosUnhandled ?? [])).toEqual([]);
  await page.screenshot({ path: 'artifacts/logos-pet-mobile-390.png', fullPage: true });
});

test('desktop logos screenshot', async ({ page }) => {
  await ready(page, '/settings/companion');
  await page.getByRole('radio', { name: 'logos' }).click();
  await page.screenshot({ path: 'artifacts/logos-pet-desktop.png', fullPage: true });
});
