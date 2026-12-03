import { expect, test, type Page } from '@playwright/test';

async function seed(page: Page) {
  await page.addInitScript(() => {
    sessionStorage.setItem('lunartide_session', 'true');
    sessionStorage.setItem('lunartide_auth_unlocked', 'true');
    localStorage.setItem('lunartide_update_seen_version_v1', '2026.06.15');
    localStorage.setItem('lunartide_data', JSON.stringify({ state: { auth: { authEnabled: false }, profile: { displayName: 'Scope QA' }, memoryEntries: [], activityLogs: [], subscriptions: [], agentTools: [], chatContacts: [], providers: [], conversations: [], messages: [], aiPrompting: { worldBookEntries: [] } }, version: 0 }));
  });
}

async function ready(page: Page, path = '/') {
  await page.goto(path, { waitUntil: 'commit' });
  await expect(page.locator('html')).toHaveAttribute('data-shell-ready', 'true', { timeout: 15_000 });
  await expect(page.locator('html')).not.toHaveAttribute('data-boot-splash-active', 'true', { timeout: 15_000 });
  await expect(page.locator('#pre-splash')).toHaveCount(0, { timeout: 15_000 });
}

async function setTheme(page: Page, theme: 'light' | 'dark') {
  await page.locator('html').evaluate((node, nextTheme) => node.setAttribute('data-theme', nextTheme), theme);
  await expect(page.locator('html')).toHaveAttribute('data-theme', theme);
}

test.beforeEach(async ({ page }) => seed(page));

test('single global host survives Home → Chat → Calendar → Settings → CLAWD Settings → Home', async ({ page }) => {
  await ready(page);
  const host = page.getByTestId('companion-pet-host');
  await expect(host).toHaveCount(1);
  await page.evaluate(() => {
    const raw = JSON.parse(localStorage.getItem('lunartide-companion-pet-v1') || '{}');
    raw.state ??= {}; raw.state.preferences ??= {};
  });
  const before = await page.getByRole('button', { name: '月潮陪伴寵物' }).boundingBox();
  await page.goto('/chat'); await expect(page.locator('html')).toHaveAttribute('data-shell-ready', 'true');
  await expect(host).toHaveCount(1);
  await page.goto('/calendar'); await expect(host).toHaveCount(1);
  await page.goto('/settings'); await expect(host).toHaveCount(1);
  await page.goto('/settings/companion'); await expect(host).toHaveCount(1);
  await page.goto('/'); await expect(host).toHaveCount(1);
  const after = await page.getByRole('button', { name: '月潮陪伴寵物' }).boundingBox();
  expect(after?.x).toBeCloseTo(before?.x ?? 0, 0); expect(after?.y).toBeCloseTo(before?.y ?? 0, 0);
});

test('Settings card opens canonical companion view and gallery assets are approved', async ({ page }) => {
  await ready(page, '/settings');
  const card = page.locator('[data-settings-entry="clawd"]');
  await expect(card).toContainText('桌寵'); await expect(card).toContainText('角色、動畫、互動、位置與顯示');
  await card.click(); await expect(page).toHaveURL(/\/settings\/companion$/);
  const view = page.getByTestId('companion-pet-settings-view');
  await expect(view).toContainText('顯示'); await expect(view).toContainText('動畫'); await expect(view).toContainText('互動'); await expect(view).toContainText('位置');
  const cards = view.locator('[data-clawd-animation-id]'); expect(await cards.count()).toBeGreaterThan(12);
  await expect(page.getByTestId('clawd-preview-well')).toBeVisible();
  await expect(page.locator('[data-testid="companion-pet-host"]')).toHaveCount(1);
  await expect(view.locator('[data-testid="companion-pet-host"]')).toHaveCount(0);
  for (const category of ['daily', 'work', 'reaction', 'mini']) await expect(view.locator(`[data-clawd-catalog-group="${category}"]`)).toBeVisible();
  for (let i = 0; i < await cards.count(); i++) expect(await cards.nth(i).locator('img').getAttribute('src')).toContain('/vendor/clawd-pet/pets/');
  await setTheme(page, 'light'); await page.screenshot({ path: 'artifacts/clawd-settings-closure-desktop-light.png', fullPage: true });
  await setTheme(page, 'dark'); await page.screenshot({ path: 'artifacts/clawd-settings-closure-desktop-dark.png', fullPage: true });
});

test('local preview is isolated; explicit global preview preserves preferences and restores runtime', async ({ page }) => {
  await ready(page, '/settings/companion');
  const host = page.getByTestId('companion-pet-host');
  const before = await page.evaluate(async () => {
    const mod = await import('/src/store/useCompanionPetStore.ts');
    return JSON.stringify(mod.useCompanionPetStore.getState().preferences);
  });
  const runtimeBefore = await host.getAttribute('data-clawd-runtime-state');
  await page.getByRole('button', { name: '開心，可預覽', exact: true }).click();
  await expect(page.getByTestId('clawd-preview-well')).toHaveAccessibleName(/開心/);
  await expect(host).not.toHaveAttribute('data-clawd-manual-preview', /.+/);
  await expect(host).toHaveAttribute('data-clawd-runtime-state', runtimeBefore ?? 'idle');
  await page.locator('[data-preview-global-clawd]').click();
  await expect(host).toHaveAttribute('data-clawd-manual-preview', 'attention');
  await expect(host).toHaveAttribute('data-clawd-asset-id', 'attention');
  await page.waitForTimeout(2750);
  await expect(host).not.toHaveAttribute('data-clawd-manual-preview', /.+/);
  expect(await page.evaluate(async () => {
    const mod = await import('/src/store/useCompanionPetStore.ts');
    return JSON.stringify(mod.useCompanionPetStore.getState().preferences);
  })).toBe(before);
});

test('display controls update the existing global CLAWD and persist scale', async ({ page }) => {
  await ready(page, '/settings/companion');
  const host = page.getByTestId('companion-pet-host');
  const pet = page.getByRole('button', { name: '月潮陪伴寵物' });
  const slider = page.getByRole('slider', { name: '桌寵大小' });
  await slider.evaluate((node) => {
    const input = node as HTMLInputElement;
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set?.call(input, '1.2');
    input.dispatchEvent(new Event('input', { bubbles: true }));
    input.dispatchEvent(new Event('change', { bubbles: true }));
  });
  await expect(slider).toHaveValue('1.2');
  await expect(page.getByText('120%', { exact: true })).toBeVisible();
  expect(await pet.evaluate((node) => getComputedStyle(node).getPropertyValue('--companion-scale').trim())).toBe('1.2');
  await page.reload(); await expect(page.getByRole('slider', { name: '桌寵大小' })).toHaveValue('1.2');
  await page.getByRole('switch', { name: '氣泡顯示' }).click();
  await expect(page.getByRole('switch', { name: '氣泡顯示' })).toHaveAttribute('aria-checked', 'false');
  await page.getByRole('switch', { name: '啟用桌寵' }).click(); await expect(host).toHaveCount(0);
});

test('desktop and 390px remain clean with no pink CLAWD or overflow', async ({ page }) => {
  const errors: string[] = [];
  await page.addInitScript(() => {
    (window as unknown as { __clawdUnhandled: string[] }).__clawdUnhandled = [];
    window.addEventListener('unhandledrejection', (event) => (window as unknown as { __clawdUnhandled: string[] }).__clawdUnhandled.push(String(event.reason)));
  });
  page.on('console', (msg) => { if (msg.type() === 'error') errors.push(`console:${msg.text()}`); });
  page.on('pageerror', (error) => errors.push(`pageerror:${error.message}`));
  await ready(page);
  await expect(page.getByTestId('companion-pet-host').locator('img')).toHaveAttribute('src', /vendor\/clawd-pet\/pets/);
  await page.screenshot({ path: 'artifacts/clawd-global-desktop.png', fullPage: true });
  await page.setViewportSize({ width: 390, height: 844 }); await ready(page, '/settings/companion'); await expect(page.getByTestId('companion-pet-settings-view')).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);
  await setTheme(page, 'light'); await page.screenshot({ path: 'artifacts/clawd-settings-closure-mobile-390-light.png', fullPage: true });
  await setTheme(page, 'dark'); await page.screenshot({ path: 'artifacts/clawd-settings-closure-mobile-390-dark.png', fullPage: true });
  await expect(page.getByTestId('clawd-preview-well')).toBeVisible();
  const contrast = await page.getByTestId('companion-pet-settings-view').evaluate((node) => ({ color: getComputedStyle(node).color, background: getComputedStyle(node.querySelector('.clawd-settings__section')!).backgroundColor }));
  expect(contrast.color).not.toBe(contrast.background);
  expect(errors).toEqual([]);
  expect(await page.evaluate(() => (window as unknown as { __clawdUnhandled: string[] }).__clawdUnhandled)).toEqual([]);
});
