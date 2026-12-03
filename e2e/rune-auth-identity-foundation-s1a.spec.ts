import { completeEntryChallenge } from './helpers/entryChallenge';
/**
 * S1A — single-user local identity foundation (runtime).
 *
 * Scope: the legacy migration path only; S1A adds no UI.
 *   - a pre-S1A store gains `localIdentity` (sha256-legacy) on boot,
 *   - legacy fields (passwordHash / accessString / onboardingComplete) are preserved,
 *   - the returning gate verifies through the canonical seam,
 *   - an unlocked session is never forced out by the backfill.
 */
import { expect, test, type Page } from '@playwright/test';
import { isEnvironmentalNoise } from './helpers/unlock';

const ORIGIN = 'http://127.0.0.1:5173';
const STORAGE_KEY = 'lunartide_data';
const LEGACY_PASSWORD = 'moon1234';
const LEGACY_PASSWORD_HASH = '7a37a86203ff85b19476f7d052349e1d57e50bded313cccdea99b9601e1ace5d';
const LEGACY_ACCESS_STRING = 'LegacyAccessString1234';
const UPDATE_SEEN = '2026.06.15';
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

test.beforeEach(async ({ page }) => {
  await page.route('http://127.0.0.1:47832/events', route => route.fulfill({ status: 200, contentType: 'text/event-stream', body: '' }));
});

function collectErrors(page: Page) {
  const consoleErrors: string[] = [];
  const pageErrors: string[] = [];
  page.on('console', (message) => {
    if (message.type() !== 'error') return;
    if (isEnvironmentalNoise(message.text())) return;
    consoleErrors.push(message.text());
  });
  page.on('pageerror', (error) => {
    if (isEnvironmentalNoise(error.message)) return;
    pageErrors.push(error.message);
  });
  return { consoleErrors, pageErrors };
}

async function readAuth(page: Page): Promise<Record<string, unknown>> {
  return page.evaluate((key) => {
    const parsed = JSON.parse(localStorage.getItem(key) ?? '{}') as { state?: { auth?: Record<string, unknown> } };
    return parsed.state?.auth ?? {};
  }, STORAGE_KEY);
}

/** Seed a pre-S1A store once per tab so reloads preserve the migrated state. */
async function seedLegacyReturning(page: Page, options: { unlocked?: boolean } = {}) {
  await page.addInitScript(({ seen, hash, accessString, unlocked }) => {
    if (sessionStorage.getItem('__s1aSeeded')) return;
    sessionStorage.setItem('__s1aSeeded', '1');
    sessionStorage.removeItem('lunartide_auth_unlocked');
    sessionStorage.removeItem('lunartide_session');
    if (unlocked) sessionStorage.setItem('lunartide_session', 'true');
    localStorage.setItem('lunartide_data', JSON.stringify({
      state: {
        auth: {
          authEnabled: true,
          username: 'QA',
          passwordHash: hash,
          accessString,
          onboardingComplete: true,
          legacyOnboarded: false,
          isUnlocked: false,
        },
        memoryEntries: [], todos: [], conversations: [], messages: [], activityLogs: [], subscriptions: [],
        agentTools: [], chatContacts: [], providers: [], aiPrompting: { worldBookEntries: [] },
      },
      version: 0,
    }));
    localStorage.setItem('lunartide_update_seen_version_v1', seen);
  }, { seen: UPDATE_SEEN, hash: LEGACY_PASSWORD_HASH, accessString: LEGACY_ACCESS_STRING, unlocked: !!options.unlocked });
}

test('S1A-1. legacy credential backfills sha256-legacy metadata without touching legacy fields', async ({ page }) => {
  await seedLegacyReturning(page);
  await page.goto(`${ORIGIN}/`, { waitUntil: 'domcontentloaded' });

  const gate = page.getByTestId('rune-login-gate');
  await expect(gate).toBeVisible({ timeout: 20000 });
  await expect(gate).toHaveAttribute('data-rune-mode', 'returning');

  await expect.poll(async () => {
    const auth = await readAuth(page);
    return (auth.localIdentity as { verifierScheme?: string } | undefined)?.verifierScheme;
  }).toBe('sha256-legacy');

  const auth = await readAuth(page);
  const identity = auth.localIdentity as Record<string, string>;
  expect(identity.credentialVerifier).toBe(LEGACY_PASSWORD_HASH);
  expect(identity.credentialSalt).toBe('');
  expect(identity.accountId).toMatch(UUID_PATTERN);
  expect(identity.profileId).toMatch(UUID_PATTERN);
  expect(identity.version).toBe(1);
  expect(auth.passwordHash).toBe(LEGACY_PASSWORD_HASH);
  expect(auth.accessString).toBe(LEGACY_ACCESS_STRING);
  expect(auth.onboardingComplete).toBe(true);

  // still gated: the backfill must not unlock the app on its own
  await expect(gate).toBeVisible();
});

test('S1A-2. legacy credential unlocks through the canonical seam and reload keeps the session', async ({ page }) => {
  const errors = collectErrors(page);
  await seedLegacyReturning(page);
  await page.goto(`${ORIGIN}/login`);
  const gate = page.getByTestId('rune-login-gate');
  await expect(gate).toBeVisible({ timeout: 20000 });
  await expect(page.locator('#pre-splash')).toHaveCount(0);

  const input = page.getByTestId('rune-access-input');
  await input.click();
  await input.pressSequentially(LEGACY_PASSWORD, { delay: 5 });
  await page.getByTestId('rune-enter').click();
  await completeEntryChallenge(page);

  await expect(page.getByTestId('app-shell-ready')).toBeVisible({ timeout: 15000 });
  await expect(page).toHaveURL(/\/$/);
  expect(await page.getByTestId('rune-login-gate').count()).toBe(0);

  await page.reload();
  await expect(page.getByTestId('app-shell-ready')).toBeVisible({ timeout: 15000 });
  expect(await page.getByTestId('rune-login-gate').count()).toBe(0);

  expect(errors.pageErrors).toEqual([]);
  expect(errors.consoleErrors).toEqual([]);
});

test('S1A-3. an unlocked session is not forced out by the backfill', async ({ page }) => {
  await seedLegacyReturning(page, { unlocked: true });
  await page.goto(`${ORIGIN}/`, { waitUntil: 'domcontentloaded' });

  await expect(page.getByTestId('app-shell-ready')).toBeVisible({ timeout: 20000 });
  expect(await page.getByTestId('rune-login-gate').count()).toBe(0);

  await page.reload();
  await expect(page.getByTestId('app-shell-ready')).toBeVisible({ timeout: 15000 });

  const auth = await readAuth(page);
  expect((auth.localIdentity as { verifierScheme?: string } | undefined)?.verifierScheme).toBe('sha256-legacy');
  expect(await page.evaluate(() => sessionStorage.getItem('lunartide_session'))).toBe('true');
});
