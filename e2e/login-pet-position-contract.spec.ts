import { expect, test, type Page } from '@playwright/test';

/**
 * Position responsibility gate for the login pet.
 *
 * Contract under test: the login pet and the in-app companion share the existing
 * companion store, but neither scene may overwrite the other's position.
 * Login pet  → `preferences.routePresentation['/login']` (login scene only).
 * Companion  → `preferences.position[breakpoint]` (base) + `routePresentation[route]`.
 *
 * All data here is isolated test data inside a fresh browser context; the Owner's
 * real companion settings are never read or written.
 */

const STORE_KEY = 'lunartide-companion-pet-v1';
const APP_KEY = 'lunartide_data';

const BASE_POSITION = {
  desktop: { x: 0.25, y: 0.35 },
  tablet: { x: 0.3, y: 0.4 },
  mobile: { x: 0.11, y: 0.22 },
};
const HOME_ROUTE = { x: 0.62, y: 0.55, scale: 1 };

type Stored = {
  state: {
    preferences: {
      version: number;
      position: Record<string, { x: number; y: number }>;
      routePresentation: Record<string, Record<string, number | boolean>>;
      [key: string]: unknown;
    };
  };
  version: number;
};

function companionPayload() {
  return {
    state: {
      preferences: {
        version: 6,
        routePresentation: { '/': { ...HOME_ROUTE } },
        selectedPetPackId: 'clawd',
        selectedVisualByPack: {},
        enabled: true,
        manuallyHidden: false,
        expressionMode: 'manual',
        bubbleEnabled: true,
        pinned: false,
        scale: 1,
        position: BASE_POSITION,
        presentationMode: { desktop: 'free', tablet: 'free', mobile: 'free' },
        miniOffset: { desktop: 0, tablet: 0, mobile: 0 },
        placement: { desktop: { mode: 'free' }, tablet: { mode: 'free' }, mobile: { mode: 'free' } },
      },
    },
    version: 6,
  };
}

async function bootLocked(page: Page) {
  await page.addInitScript(({ store, app }) => {
    // Seed once per tab: a reload / in-app navigation must keep the storage the
    // product wrote, otherwise the persistence assertion would be vacuous.
    if (sessionStorage.getItem('__login_pet_seeded')) return;
    sessionStorage.setItem('__login_pet_seeded', '1');
    sessionStorage.clear();
    sessionStorage.setItem('__login_pet_seeded', '1');
    localStorage.clear();
    localStorage.setItem('lunartide-companion-pet-v1', JSON.stringify(store));
    localStorage.setItem('lunartide_data', JSON.stringify({
      state: {
        auth: { authEnabled: true, onboardingComplete: true, username: 'QA', passwordHash: 'x', isUnlocked: false },
        todos: [], conversations: [], messages: [], activityLogs: [], subscriptions: [], agentTools: [], chatContacts: [], providers: [],
      },
      version: 1,
    }));
    localStorage.setItem('lunartide_update_seen_version_v1', '2026.06.15');
    void app;
  }, { store: companionPayload(), app: APP_KEY });
  await page.goto('/login');
  await expect(page.locator('#pre-splash')).toHaveCount(0);
  await expect(page.getByTestId('login-pet')).toBeVisible();
  await expect(page.getByTestId('login-pet')).toHaveAttribute('data-pet-media', 'video');
}

async function unlockToHome(page: Page) {
  const raw = await page.evaluate(({ key }) => localStorage.getItem(key), { key: APP_KEY });
  const payload = raw ? JSON.parse(raw) : { state: {}, version: 1 };
  payload.state = payload.state || {};
  payload.state.auth = { authEnabled: false, isUnlocked: true };
  await page.evaluate(({ key, value }) => localStorage.setItem(key, value), { key: APP_KEY, value: JSON.stringify(payload) });
  await page.goto('/');
  await expect(page.locator('[data-testid="rune-login-gate"]')).toHaveCount(0, { timeout: 20_000 });
  await expect(page.locator('#app main').first()).toBeVisible({ timeout: 20_000 });
}

async function relock(page: Page) {
  const raw = await page.evaluate(({ key }) => localStorage.getItem(key), { key: APP_KEY });
  const payload = JSON.parse(raw!);
  payload.state.auth = { authEnabled: true, onboardingComplete: true, username: 'QA', passwordHash: 'x', isUnlocked: false };
  await page.evaluate(({ key, value }) => localStorage.setItem(key, value), { key: APP_KEY, value: JSON.stringify(payload) });
}

async function readStore(page: Page): Promise<Stored> {
  const raw = await page.evaluate(({ key }) => localStorage.getItem(key), { key: STORE_KEY });
  expect(raw).not.toBeNull();
  return JSON.parse(raw!) as Stored;
}

async function charRect(page: Page) {
  const attr = await page.getByTestId('login-pet').getAttribute('data-pet-char-rect');
  const [x, y, width, height] = attr!.split(',').map(Number);
  return { x, y, width, height };
}

async function hitCenter(page: Page) {
  const box = await page.locator('.login-pet__hit').boundingBox();
  return { x: box!.x + box!.width / 2, y: box!.y + box!.height / 2 };
}

/** Push the character onto the bottom-right limit with a pointer that stays on-screen. */
async function dragToBottomRight(page: Page) {
  const rect = await charRect(page);
  const viewport = page.viewportSize()!;
  await dragPet(page, viewport.width - 8 - rect.width - rect.x, viewport.height - 8 - rect.height - rect.y);
}

async function dragPet(page: Page, dx: number, dy: number) {
  const centre = await hitCenter(page);
  const target = { x: centre.x + dx, y: centre.y + dy };
  const viewport = page.viewportSize()!;
  expect(target.x).toBeGreaterThan(2);
  expect(target.y).toBeGreaterThan(2);
  expect(target.x).toBeLessThan(viewport.width - 2);
  expect(target.y).toBeLessThan(viewport.height - 2);
  await page.mouse.move(centre.x, centre.y);
  await page.mouse.down();
  await page.mouse.move(centre.x + dx / 2, centre.y + dy / 2, { steps: 5 });
  await page.mouse.move(target.x, target.y, { steps: 5 });
  await page.mouse.up();
  await expect(page.getByTestId('login-pet')).toHaveAttribute('data-pet-state', 'idle', { timeout: 4_000 });
}

test.describe('Login Pet position responsibility', () => {
  test('A · dragging the login pet never touches the companion base or its routes', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await bootLocked(page);
    expect((await readStore(page)).state.preferences.routePresentation['/login']).toBeUndefined();

    await dragPet(page, -110, 150);
    const after = await readStore(page);
    expect(after.state.preferences.position).toEqual(BASE_POSITION);
    expect(after.state.preferences.routePresentation['/']).toEqual(HOME_ROUTE);
    const loginEntry = after.state.preferences.routePresentation['/login'];
    expect(loginEntry).toBeTruthy();
    expect(typeof loginEntry.x).toBe('number');
    expect(typeof loginEntry.y).toBe('number');
    expect(loginEntry.x as number).toBeGreaterThanOrEqual(0);
    expect(loginEntry.x as number).toBeLessThanOrEqual(1);
    expect(loginEntry.y as number).toBeGreaterThanOrEqual(0);
    expect(loginEntry.y as number).toBeLessThanOrEqual(1);
    // The login entry carries coordinates only — no scale/hidden pollution.
    expect(Object.keys(loginEntry).sort()).toEqual(['x', 'y']);
  });

  test('B · reload restores the login position without drift, at the frame edge too', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await bootLocked(page);
    const initial = await charRect(page);
    await dragPet(page, -120, 170);
    const moved = await charRect(page);
    expect(Math.abs(moved.x - initial.x) + Math.abs(moved.y - initial.y)).toBeGreaterThan(60);

    await page.reload();
    await expect(page.getByTestId('login-pet')).toBeVisible();
    const restored = await charRect(page);
    expect(Math.abs(restored.x - moved.x)).toBeLessThanOrEqual(2);
    expect(Math.abs(restored.y - moved.y)).toBeLessThanOrEqual(2);

    // Extreme corner: push the character onto the bottom-right limit.
    await dragToBottomRight(page);
    const corner = await charRect(page);
    await page.reload();
    await expect(page.getByTestId('login-pet')).toBeVisible();
    const cornerRestored = await charRect(page);
    expect(Math.abs(cornerRestored.x - corner.x)).toBeLessThanOrEqual(2);
    expect(Math.abs(cornerRestored.y - corner.y)).toBeLessThanOrEqual(2);
    expect(cornerRestored.x + cornerRestored.width).toBeLessThanOrEqual(390 - 7);
    expect(cornerRestored.y + cornerRestored.height).toBeLessThanOrEqual(844 - 7);
  });

  test('C · reset clears only the login scene entry', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await bootLocked(page);
    const initial = await charRect(page);
    await dragPet(page, -110, 150);
    expect((await readStore(page)).state.preferences.routePresentation['/login']).toBeTruthy();

    await page.getByTestId('login-pet-trigger').click();
    await page.getByTestId('login-pet-menu-reset').click();
    await page.waitForTimeout(250);
    const after = await readStore(page);
    expect(after.state.preferences.routePresentation['/login']).toBeUndefined();
    expect(after.state.preferences.position).toEqual(BASE_POSITION);
    expect(after.state.preferences.routePresentation['/']).toEqual(HOME_ROUTE);

    const reset = await charRect(page);
    expect(Math.abs(reset.x - initial.x)).toBeLessThanOrEqual(26);
    expect(Math.abs(reset.y - initial.y)).toBeLessThanOrEqual(26);

    await page.reload();
    await expect(page.getByTestId('login-pet')).toBeVisible();
    const reloaded = await charRect(page);
    expect(Math.abs(reloaded.x - reset.x)).toBeLessThanOrEqual(26);
    expect(Math.abs(reloaded.y - reset.y)).toBeLessThanOrEqual(26);
  });

  test('D · a stored login position survives a different viewport without escaping the frame', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await bootLocked(page);
    await dragPet(page, -120, 140);
    const stored = (await readStore(page)).state.preferences.routePresentation['/login'];

    await page.setViewportSize({ width: 430, height: 932 });
    await page.waitForTimeout(250);
    let rect = await charRect(page);
    expect(rect.x).toBeGreaterThanOrEqual(0);
    expect(rect.x + rect.width).toBeLessThanOrEqual(430);
    expect(rect.y + rect.height).toBeLessThanOrEqual(932);

    await page.reload();
    await expect(page.getByTestId('login-pet')).toBeVisible();
    rect = await charRect(page);
    expect(rect.x).toBeGreaterThanOrEqual(0);
    expect(rect.x + rect.width).toBeLessThanOrEqual(430);
    expect(rect.y + rect.height).toBeLessThanOrEqual(932);
    const after = (await readStore(page)).state.preferences.routePresentation['/login'];
    expect(after.x).toBeCloseTo(stored.x as number, 5);
    expect(after.y).toBeCloseTo(stored.y as number, 5);
  });

  test('E · app navigation keeps the login entry, and only the login-position reset clears it', async ({ page }) => {
    test.setTimeout(120_000);
    await page.setViewportSize({ width: 390, height: 844 });
    await bootLocked(page);
    await dragPet(page, -120, 150);
    const loginBefore = (await readStore(page)).state.preferences.routePresentation['/login'];

    await unlockToHome(page);
    // No in-app companion host is mounted in this build; the persisted companion
    // preferences are still the owner of the base position, so verify navigation
    // does not touch the login scene entry.
    await expect(page.getByTestId('companion-pet-host')).toHaveCount(0);
    expect((await readStore(page)).state.preferences.routePresentation['/login']).toEqual(loginBefore);
    expect((await readStore(page)).state.preferences.position).toEqual(BASE_POSITION);

    // The companion settings module is the login companion's own settings: its
    // "重設位置" resets the login scene by design (pre-existing behaviour).
    await page.goto('/settings/companion');
    await expect(page.getByTestId('companion-display-settings')).toBeVisible({ timeout: 20_000 });
    await page.getByRole('button', { name: '重設位置' }).click();
    await page.waitForTimeout(300);
    const afterReset = await readStore(page);
    expect(afterReset.state.preferences.routePresentation['/login']).toBeUndefined();
    expect(afterReset.state.preferences.routePresentation['/']).toEqual(HOME_ROUTE);
    expect(afterReset.state.preferences.position.mobile).toEqual({ x: 0.86, y: 0.68 });

    // Back to the login page: the pet is at the default slot again, the home route is intact.
    await relock(page);
    await page.goto('/login');
    await expect(page.getByTestId('login-pet')).toBeVisible();
    const finalStore = await readStore(page);
    expect(finalStore.state.preferences.routePresentation['/login']).toBeUndefined();
    expect(finalStore.state.preferences.routePresentation['/']).toEqual(HOME_ROUTE);
    expect(finalStore.state.preferences.position.mobile).toEqual({ x: 0.86, y: 0.68 });
  });

  test('F · no schema change: same key, same version, no new preference field', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await bootLocked(page);
    await dragPet(page, -100, 120);
    const keys = await page.evaluate(() => Object.keys(localStorage));
    expect(keys.filter(key => /login-pet|lunartide-login/i.test(key))).toEqual([]);
    const store = await readStore(page);
    expect(store.version).toBe(6);
    expect(store.state.preferences.version).toBe(6);
    expect(Object.keys(store.state.preferences).sort()).toEqual([
      'bubbleEnabled', 'enabled', 'expressionMode', 'manualExpression', 'manuallyHidden', 'miniOffset', 'pinned',
      'placement', 'position', 'presentationMode', 'routePresentation', 'scale', 'selectedPetPackId', 'selectedVisualByPack', 'version',
    ]);
  });
});
