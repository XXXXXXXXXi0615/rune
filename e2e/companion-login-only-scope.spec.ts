import { expect, test, type Page } from '@playwright/test';
import { companionBox, companionHitPoint, dragCompanion } from './helpers/companion';

const ACCESS_KEY = 'moon1234';
const ACCESS_HASH = '7a37a86203ff85b19476f7d052349e1d57e50bded313cccdea99b9601e1ace5d';

async function seedLockedLogin(page: Page) {
  await page.addInitScript(({ accessHash, accessKey }) => {
    if (sessionStorage.getItem('__companionLoginOnlySeeded')) return;
    sessionStorage.setItem('__companionLoginOnlySeeded', '1');
    sessionStorage.removeItem('lunartide_auth_unlocked');
    sessionStorage.removeItem('lunartide_session');
    localStorage.setItem('lunartide_update_seen_version_v1', '2026.06.15');
    localStorage.setItem('lunartide_data', JSON.stringify({
      state: {
        auth: {
          authEnabled: true,
          onboardingComplete: true,
          username: 'QA',
          passwordHash: accessHash,
          accessString: accessKey,
          isUnlocked: false,
        },
        todos: [], conversations: [], messages: [], activityLogs: [], subscriptions: [],
        agentTools: [], chatContacts: [], providers: [], aiPrompting: { worldBookEntries: [] },
      },
      version: 3,
    }));
    localStorage.setItem('lunartide-companion-pet-v1', JSON.stringify({
      state: {
        preferences: {
          version: 6,
          enabled: true,
          manuallyHidden: false,
          pinned: false,
          scale: 1,
          selectedPetPackId: 'clawd',
          routePresentation: { '/login': { x: 0.48, y: 0.48 } },
        },
      },
      version: 6,
    }));
  }, { accessHash: ACCESS_HASH, accessKey: ACCESS_KEY });
}

async function openLogin(page: Page, viewport: { width: number; height: number }) {
  await page.setViewportSize(viewport);
  await seedLockedLogin(page);
  await page.goto('/login');
  await expect(page.locator('#pre-splash')).toHaveCount(0);
  await expect(page.getByTestId('rune-login-gate')).toBeVisible();
  await expect(page.getByTestId('companion-pet-host')).toHaveAttribute('data-companion-route', '/login');
  await expect(page.locator('.companion-pet')).toBeVisible();
}

async function expectNoOverlap(page: Page) {
  await expect.poll(() => page.evaluate(() => {
    const pet = document.querySelector<HTMLElement>('.companion-pet')!.getBoundingClientRect();
    return Array.from(document.querySelectorAll<HTMLElement>(
      '[data-pet-safe-region="login-panel"], [data-pet-safe-region="login-theme-toggle"], [data-pet-safe-region="login-portrait-face"]',
    )).map((element) => element.getBoundingClientRect())
      .filter((rect) => pet.right > rect.left && pet.left < rect.right && pet.bottom > rect.top && pet.top < rect.bottom)
      .length;
  })).toBe(0);
  const result = await page.evaluate(() => {
    const pet = document.querySelector<HTMLElement>('.companion-pet')!.getBoundingClientRect();
    const regions = Array.from(document.querySelectorAll<HTMLElement>(
      '[data-pet-safe-region="login-panel"], [data-pet-safe-region="login-theme-toggle"], [data-pet-safe-region="login-portrait-face"]',
    )).map((element) => ({ name: element.getAttribute('data-pet-safe-region'), rect: element.getBoundingClientRect() }));
    return {
      regions: regions.map(({ name, rect }) => ({
        name,
        overlap: pet.right > rect.left && pet.left < rect.right && pet.bottom > rect.top && pet.top < rect.bottom,
      })),
      pet: { left: pet.left, top: pet.top, right: pet.right, bottom: pet.bottom },
      viewport: { width: innerWidth, height: innerHeight },
      overflow: document.documentElement.scrollWidth - innerWidth,
    };
  });
  expect(result.regions).toHaveLength(3);
  expect(result.regions.filter((region) => region.overlap)).toEqual([]);
  expect(result.pet.left).toBeGreaterThanOrEqual(0);
  expect(result.pet.top).toBeGreaterThanOrEqual(0);
  expect(result.pet.right).toBeLessThanOrEqual(result.viewport.width + 1);
  expect(result.pet.bottom).toBeLessThanOrEqual(result.viewport.height + 1);
  expect(result.overflow).toBeLessThanOrEqual(1);
}

const viewports = [
  { name: 'desktop-1440', width: 1440, height: 900 },
  { name: 'desktop-1024', width: 1024, height: 768 },
  { name: 'mobile-430', width: 430, height: 932 },
  { name: 'mobile-390', width: 390, height: 844 },
  { name: 'mobile-360', width: 360, height: 800 },
] as const;

for (const viewport of viewports) {
  test(`${viewport.name}: Login owns the only visible Companion and protects controls`, async ({ page }) => {
    const consoleErrors: string[] = [];
    const pageErrors: string[] = [];
    page.on('console', (message) => { if (message.type() === 'error') consoleErrors.push(message.text()); });
    page.on('pageerror', (error) => pageErrors.push(error.message));
    await page.addInitScript(() => window.addEventListener('unhandledrejection', (event) => {
      (window as Window & { __companionUnhandled?: string[] }).__companionUnhandled ??= [];
      (window as Window & { __companionUnhandled?: string[] }).__companionUnhandled!.push(String(event.reason));
    }));

    await openLogin(page, viewport);
    await expectNoOverlap(page);
    await expect(page.getByTestId('rune-access-input')).toBeEnabled();
    await expect(page.getByTestId('rune-enter')).toBeVisible();
    await expect(page.getByTestId('rune-login-recovery-link')).toBeVisible();
    await expect(page.getByTestId('guest-lounge-trigger')).toBeVisible();
    await expect(page.getByTestId('rune-login-theme-toggle')).toBeVisible();

    expect(consoleErrors).toEqual([]);
    expect(pageErrors).toEqual([]);
    expect(await page.evaluate(() => (window as Window & { __companionUnhandled?: string[] }).__companionUnhandled ?? [])).toEqual([]);
  });
}

test('canonical drag, clamp and persistence run on /login', async ({ page }) => {
  await openLogin(page, { width: 1440, height: 900 });
  const before = await companionBox(page);
  await dragCompanion(page, 70, -35);
  const after = await companionBox(page);
  expect(Math.hypot(after.x - before.x, after.y - before.y)).toBeGreaterThan(8);

  const persisted = await page.evaluate(() => JSON.parse(localStorage.getItem('lunartide-companion-pet-v1') || '{}')?.state?.preferences?.routePresentation?.['/login']);
  expect(persisted).toMatchObject({ x: expect.any(Number), y: expect.any(Number) });

  await page.evaluate(async () => {
    const { useCompanionPetStore } = await import('/src/store/useCompanionPetStore.ts');
    useCompanionPetStore.getState().setRoutePresentation('/login', { x: 1, y: 1 });
  });
  await expect.poll(() => page.evaluate(() => {
    const pet = document.querySelector<HTMLElement>('.companion-pet')!.getBoundingClientRect();
    return Array.from(document.querySelectorAll<HTMLElement>('[data-pet-safe-region]'))
      .map((element) => element.getBoundingClientRect())
      .filter((rect) => pet.right > rect.left && pet.left < rect.right && pet.bottom > rect.top && pet.top < rect.bottom)
      .length;
  })).toBe(0);
  await expectNoOverlap(page);
});

test('left click, hold and sub-threshold movement never open or write', async ({ page }) => {
  await openLogin(page, { width: 1440, height: 900 });
  await page.waitForTimeout(250);
  const pet = page.locator('.companion-pet');
  const menu = page.getByTestId('companion-menu');
  const before = await page.evaluate(() => localStorage.getItem('lunartide-companion-pet-v1'));
  const hit = await companionHitPoint(page);

  await page.mouse.click(hit.x, hit.y);
  await expect(menu).toHaveCount(0);

  await page.mouse.move(hit.x, hit.y);
  await page.mouse.down();
  await page.waitForTimeout(650);
  await expect(menu).toHaveCount(0);
  await page.mouse.up();

  await page.mouse.move(hit.x, hit.y);
  await page.mouse.down();
  await page.mouse.move(hit.x + 2, hit.y + 2);
  await page.mouse.up();
  await expect(menu).toHaveCount(0);
  expect(await page.evaluate(() => localStorage.getItem('lunartide-companion-pet-v1'))).toBe(before);
  await expect(pet).not.toHaveClass(/is-dragging/);
});

test('right click and context-menu keyboard open transient action switching only', async ({ page }) => {
  await openLogin(page, { width: 1440, height: 900 });
  await page.waitForTimeout(250);
  const pet = page.locator('.companion-pet');
  const menu = page.getByTestId('companion-menu');
  const before = await page.evaluate(() => localStorage.getItem('lunartide-companion-pet-v1'));
  const hit = await companionHitPoint(page);

  await page.mouse.click(hit.x, hit.y, { button: 'right' });
  await expect(menu).toHaveAccessibleName('Companion 動作切換');
  await expect(page.getByTestId('companion-action-picker')).toBeVisible();
  await expect(menu.getByText('logos', { exact: true })).toHaveCount(0);
  await menu.getByRole('button', { name: 'happy', exact: true }).click();
  await expect(page.getByTestId('companion-pet-host')).toHaveAttribute('data-companion-rendered-asset', 'clawd-happy');
  expect(await page.evaluate(() => localStorage.getItem('lunartide-companion-pet-v1'))).toBe(before);
  await expect(page.getByTestId('companion-pet-host')).toHaveAttribute('data-companion-rendered-asset', 'clawd-idle', { timeout: 4000 });

  await pet.focus();
  await page.keyboard.press('Enter');
  await expect(menu).toHaveCount(0);
  await page.keyboard.press('Shift+F10');
  await expect(menu).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(menu).toHaveCount(0);
  await expect(pet).toBeFocused();
  await page.keyboard.press('ContextMenu');
  await expect(menu).toBeVisible();
});

test('touch tap and hold never open the action menu', async ({ page }) => {
  await openLogin(page, { width: 390, height: 844 });
  const hit = await companionHitPoint(page);
  const target = page.getByTestId('companion-hit');
  await target.dispatchEvent('pointerdown', { pointerId: 41, pointerType: 'touch', button: 0, buttons: 1, clientX: hit.x, clientY: hit.y });
  await page.waitForTimeout(650);
  await expect(page.getByTestId('companion-menu')).toHaveCount(0);
  await page.evaluate(({ x, y }) => window.dispatchEvent(new PointerEvent('pointerup', {
    bubbles: true, pointerId: 41, pointerType: 'touch', button: 0, buttons: 0, clientX: x, clientY: y,
  })), hit);
  await expect(page.getByTestId('companion-menu')).toHaveCount(0);
});

test('Guest Lounge suppresses the Login host and Recovery unmounts it', async ({ page }) => {
  await openLogin(page, { width: 390, height: 844 });
  await page.getByTestId('guest-lounge-trigger').click();
  await expect(page.getByTestId('guest-lounge-panel')).toBeVisible();
  await expect(page.getByTestId('companion-pet-host')).toHaveCount(0);
  await page.getByRole('button', { name: '關閉待客廳' }).last().click();
  await expect(page.getByTestId('companion-pet-host')).toBeVisible();

  await page.getByTestId('rune-login-recovery-link').click();
  await expect(page).toHaveURL(/\/recovery$/);
  await expect(page.getByTestId('companion-pet-host')).toHaveCount(0);
});

test('auth success unmounts without a Home flash; all authenticated routes stay empty', async ({ page }) => {
  await openLogin(page, { width: 1440, height: 900 });
  await page.evaluate(() => {
    const probe = window as Window & { __postAuthPetAdds?: number };
    probe.__postAuthPetAdds = 0;
    new MutationObserver((records) => {
      if (!document.querySelector('[data-testid="app-shell-ready"]')) return;
      for (const record of records) for (const node of Array.from(record.addedNodes)) {
        if (node instanceof Element && (node.matches('[data-testid="companion-pet-host"]') || node.querySelector('[data-testid="companion-pet-host"]'))) probe.__postAuthPetAdds! += 1;
      }
    }).observe(document.body, { childList: true, subtree: true });
  });
  await page.getByTestId('rune-access-input').fill(ACCESS_KEY);
  await page.getByTestId('rune-enter').click();
  await expect(page.getByTestId('app-shell-ready')).toBeVisible({ timeout: 15000 });
  await expect(page.getByTestId('companion-pet-host')).toHaveCount(0);
  expect(await page.evaluate(() => (window as Window & { __postAuthPetAdds?: number }).__postAuthPetAdds)).toBe(0);

  for (const route of ['/', '/chat', '/calendar', '/stash', '/settings', '/music']) {
    await page.goto(route);
    await expect(page.getByTestId('app-shell-ready')).toBeVisible();
    await expect(page.getByTestId('companion-pet-host')).toHaveCount(0);
  }

  await page.evaluate(() => {
    sessionStorage.removeItem('lunartide_auth_unlocked');
    sessionStorage.removeItem('lunartide_session');
  });
  await page.goto('/login');
  await expect(page.getByTestId('rune-login-gate')).toBeVisible();
  await expect(page.getByTestId('companion-pet-host')).toBeVisible();
});
