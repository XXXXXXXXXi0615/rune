import { expect, type Page } from '@playwright/test';
import { test } from './helpers/headerClosure';

test.use({ trace: 'off', screenshot: 'off', video: 'off' });
async function prepare(page: Page) {
  const errors: string[] = [];

  page.on('pageerror', () => errors.push('pageerror'));
  await page.addInitScript(() => {
    (window as any).__authRejections = 0;
    addEventListener('unhandledrejection', () => (window as any).__authRejections++);
    localStorage.setItem('lunartide_update_seen_version_v1', '2026.06.15');
  });
  await page.goto('/login');
  await expect(page.locator('#pre-splash')).toHaveCount(0);
  return async () => {
    expect(errors).toEqual([]);
    expect(await page.evaluate(() => (window as any).__authRejections)).toBe(0);
  };
}
for (const width of [390, 1440]) {
  test(`5B verified session / protected routes / lock / Login-only Companion ${width}`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    const assertErrors = await prepare(page);
    await page.evaluate(async () => {
      const useAppStore = (window as any).__store;
      const { generateRuneAccessKey } = await import('/src/features/auth/runeIdentity.ts');
      const key = generateRuneAccessKey();
      (window as any).__authTestKey = key;
      await useAppStore.getState().establishRuneLocalIdentity({ username: 'QA', accessKey: key });
      useAppStore.getState().lockAuth();
    });
    await expect(page.getByTestId('rune-login-gate')).toBeVisible();
    await expect(page.getByTestId('app-shell-ready')).toHaveCount(0);
    await expect(page.getByTestId('companion-pet-host')).toBeVisible();
    expect(await page.evaluate(async () => {
      const useAppStore = (window as any).__store;
      return useAppStore.getState().unlockAuth((window as any).__authTestKey);
    })).toBe(true);
    await expect(page.getByTestId('app-shell-ready')).toBeVisible();
    await expect(page.getByTestId('companion-pet-host')).toHaveCount(0);
    await page.goto('/calendar');
    await expect(page.getByTestId('app-shell-ready')).toBeVisible();
    await expect(page.getByTestId('companion-pet-host')).toHaveCount(0);
    await page.reload();
    await expect(page.getByTestId('app-shell-ready')).toBeVisible();
    await page.evaluate(async () => {
      const useAppStore = (window as any).__store;
      useAppStore.getState().lockAuth();
    });
    await expect(page.getByTestId('rune-login-gate')).toBeVisible();
    await page.goto('/chat');
    await expect(page.getByTestId('rune-login-gate')).toBeVisible();
    await expect(page.getByTestId('app-shell-ready')).toHaveCount(0);
    await assertErrors();
  });
}

test('5B unknown persisted identity remains gated and retained', async ({ page }) => {
  const assertErrors = await prepare(page);
  await page.evaluate(() => {
    sessionStorage.setItem('lunartide_session', 'true');
    localStorage.setItem('lunartide_data', JSON.stringify({ version: 3, state: { auth: {
      authEnabled: false, username: 'QA', passwordHash: 'a'.repeat(64), isUnlocked: true,
      onboardingComplete: true, localIdentity: { version: 99, verifierScheme: 'future' },
    } } }));
  });
  await page.goto('/calendar');
  await expect(page.getByTestId('rune-login-gate')).toBeVisible();
  await expect(page.getByTestId('app-shell-ready')).toHaveCount(0);
  expect(await page.evaluate(() => {
    const auth = JSON.parse(localStorage.getItem('lunartide_data')!).state.auth;
    return auth.quarantine?.payload.localIdentity.version === 99 && !auth.isUnlocked;
  })).toBe(true);
  await assertErrors();
});
